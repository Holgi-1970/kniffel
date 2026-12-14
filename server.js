// Kniffel-Server: liefert die Webseite aus und verbindet die Spieler per WebSocket.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const R = require('./public/rules.js');

const PORT = process.env.PORT || 3000;
const PUB = path.join(__dirname, 'public');
const MAX_PLAYERS = 6;
const GRACE_MS = 5 * 60 * 1000; // so lange darf ein Spieler offline sein, bevor er raus ist
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.css': 'text/css', '.png': 'image/png'
};

const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]);
  if (u === '/') u = '/index.html';
  const f = path.join(PUB, path.normalize(u));
  if (!f.startsWith(PUB)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Nicht gefunden'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server });
const clients = new Map(); // token -> { ws, token, name, code }
const rooms = new Map();   // code -> room

const send = (ws, obj) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); };
const rnd = () => 1 + Math.floor(Math.random() * 6);

function newCode() {
  const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  for (;;) {
    let c = '';
    for (let i = 0; i < 4; i++) c += L[Math.floor(Math.random() * L.length)];
    if (!rooms.has(c)) return c;
  }
}

function resetTurn(room) {
  room.game.dice = [0, 0, 0, 0, 0];
  room.game.held = [false, false, false, false, false];
  room.game.rolls = 0;
}

function active(room) { return room.players.filter((p) => !p.left); }

function view(room) {
  return {
    code: room.code, name: room.name, isPublic: room.isPublic, state: room.state,
    host: room.players.findIndex((p) => p.token === room.host),
    players: room.players.map((p) => ({
      name: p.name, connected: !!p.ws, left: p.left, scores: p.scores, ...R.totals(p.scores)
    })),
    game: room.game
  };
}

function sendRoom(room) {
  room.players.forEach((p, i) => { if (p.ws) send(p.ws, { t: 'room', me: i, room: view(room) }); });
}

function publicRooms() {
  return [...rooms.values()]
    .filter((r) => r.isPublic && r.state === 'lobby' && r.players.length < MAX_PLAYERS)
    .map((r) => ({ code: r.code, name: r.name, count: r.players.length, max: MAX_PLAYERS }));
}

function sendLobby(c) { send(c.ws, { t: 'lobby', rooms: publicRooms() }); }
function broadcastLobby() { for (const c of clients.values()) if (!c.code && c.name) sendLobby(c); }

function nextTurn(room) {
  const n = room.players.length;
  const g = room.game;
  let i = g.turn;
  for (let k = 0; k < n; k++) {
    i = (i + 1) % n;
    if (!room.players[i].left && R.CATS.some((c) => room.players[i].scores[c] === undefined)) {
      if (i <= g.turn) g.round++;
      g.turn = i;
      resetTurn(room);
      return;
    }
  }
  room.state = 'finished';
}

function removePlayer(room, token) {
  const idx = room.players.findIndex((p) => p.token === token);
  if (idx < 0) return;
  const p = room.players[idx];
  if (p.timer) clearTimeout(p.timer);
  if (room.state === 'playing') {
    p.left = true; p.ws = null;
    if (active(room).length === 0) { rooms.delete(room.code); broadcastLobby(); return; }
    if (room.game.turn === idx) { room.game.turn = idx; nextTurnFrom(room, idx); }
  } else {
    room.players.splice(idx, 1);
    if (room.players.length === 0) { rooms.delete(room.code); broadcastLobby(); return; }
    if (room.host === token) room.host = room.players[0].token;
  }
  sendRoom(room);
  broadcastLobby();
}

// Spieler am Zug ist weg -> zum nächsten springen
function nextTurnFrom(room, idx) {
  const g = room.game;
  g.turn = idx;
  nextTurn(room);
}

function handle(c, m) {
  const room = c.code ? rooms.get(c.code) : null;
  const me = room ? room.players.findIndex((p) => p.token === c.token) : -1;
  const g = room && room.game;

  switch (m.t) {
    case 'ping': return;

    case 'create': {
      if (room) return;
      const code = newCode();
      const r = {
        code, name: String(m.roomName || '').trim().slice(0, 24) || `Raum von ${c.name}`,
        isPublic: !!m.isPublic, host: c.token, state: 'lobby',
        players: [{ token: c.token, name: c.name, ws: c.ws, scores: {}, left: false }],
        game: { turn: 0, round: 1, dice: [0, 0, 0, 0, 0], held: [false, false, false, false, false], rolls: 0 }
      };
      rooms.set(code, r);
      c.code = code;
      sendRoom(r);
      broadcastLobby();
      return;
    }

    case 'join': {
      if (room) return;
      const r = rooms.get(String(m.code || '').toUpperCase().trim());
      if (!r) return send(c.ws, { t: 'err', msg: 'Diesen Raum gibt es nicht.' });
      if (r.state !== 'lobby') return send(c.ws, { t: 'err', msg: 'Das Spiel läuft schon.' });
      if (r.players.length >= MAX_PLAYERS) return send(c.ws, { t: 'err', msg: 'Der Raum ist voll.' });
      r.players.push({ token: c.token, name: c.name, ws: c.ws, scores: {}, left: false });
      c.code = r.code;
      sendRoom(r);
      broadcastLobby();
      return;
    }

    case 'leave': {
      if (!room) return;
      c.code = null;
      removePlayer(room, c.token);
      sendLobby(c);
      return;
    }

    case 'start': {
      if (!room || room.state !== 'lobby' || room.host !== c.token) return;
      room.state = 'playing';
      room.players.forEach((p) => { p.scores = {}; });
      room.game = { turn: 0, round: 1, dice: [0, 0, 0, 0, 0], held: [false, false, false, false, false], rolls: 0 };
      sendRoom(room);
      broadcastLobby();
      return;
    }

    case 'roll': {
      if (!room || room.state !== 'playing' || g.turn !== me || g.rolls >= 3) return;
      for (let i = 0; i < 5; i++) if (g.rolls === 0 || !g.held[i]) g.dice[i] = rnd();
      g.rolls++;
      if (g.rolls === 3) g.held = [false, false, false, false, false];
      sendRoom(room);
      return;
    }

    case 'hold': {
      if (!room || room.state !== 'playing' || g.turn !== me || g.rolls === 0 || g.rolls >= 3) return;
      const i = m.i | 0;
      if (i >= 0 && i < 5) g.held[i] = !g.held[i];
      sendRoom(room);
      return;
    }

    case 'score': {
      if (!room || room.state !== 'playing' || g.turn !== me || g.rolls === 0) return;
      const p = room.players[me];
      if (!R.CATS.includes(m.cat) || p.scores[m.cat] !== undefined) return;
      p.scores[m.cat] = R.calc(m.cat, g.dice);
      nextTurn(room);
      sendRoom(room);
      broadcastLobby();
      return;
    }

    // Wenn der Spieler am Zug offline ist, darf jeder anderer seinen Zug überspringen
    case 'skip': {
      if (!room || room.state !== 'playing') return;
      const cur = room.players[g.turn];
      if (cur.ws && !cur.left) return;
      const free = R.CATS.find((k) => cur.scores[k] === undefined);
      if (free) cur.scores[free] = 0;
      nextTurn(room);
      sendRoom(room);
      return;
    }

    case 'rematch': {
      if (!room || room.state !== 'finished' || room.host !== c.token) return;
      room.players = room.players.filter((p) => !p.left);
      room.players.forEach((p) => { p.scores = {}; });
      room.state = 'lobby';
      room.game = { turn: 0, round: 1, dice: [0, 0, 0, 0, 0], held: [false, false, false, false, false], rolls: 0 };
      sendRoom(room);
      broadcastLobby();
      return;
    }
  }
}

wss.on('connection', (ws) => {
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  let c = null;

  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== 'string') return;

    if (m.t === 'hello') {
      const token = String(m.token || '').slice(0, 80);
      const name = String(m.name || '').trim().slice(0, 16);
      if (!token || !name) return;
      const old = clients.get(token);
      if (old && old.ws !== ws) { try { old.ws.close(); } catch {} }
      c = old || { token, code: null };
      c.ws = ws; c.name = name;
      clients.set(token, c);
      const room = c.code ? rooms.get(c.code) : null;
      const p = room && room.players.find((x) => x.token === token);
      if (p && !p.left) {
        p.ws = ws; p.name = name;
        if (p.timer) { clearTimeout(p.timer); p.timer = null; }
        sendRoom(room);
      } else {
        c.code = null;
        sendLobby(c);
      }
      return;
    }
    if (c) handle(c, m);
  });

  ws.on('close', () => {
    if (!c || c.ws !== ws) return;
    const room = c.code ? rooms.get(c.code) : null;
    if (!room) { clients.delete(c.token); return; }
    const p = room.players.find((x) => x.token === c.token);
    if (!p) return;
    p.ws = null;
    p.timer = setTimeout(() => {
      if (p.ws) return;
      const cl = clients.get(c.token);
      if (cl) cl.code = null;
      removePlayer(room, c.token);
      clients.delete(c.token);
    }, GRACE_MS);
    sendRoom(room);
  });
});

// tote Verbindungen aufräumen
setInterval(() => {
  wss.clients.forEach((ws) => {
    if (!ws.alive) return ws.terminate();
    ws.alive = false;
    ws.ping();
  });
}, 30000);

server.listen(PORT, () => console.log('Kniffel läuft auf Port ' + PORT));
