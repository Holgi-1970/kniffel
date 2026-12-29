// Schocken: Spiellogik (12 Deckel, zwei Hälften, Finale, Sechser-zu-Eins).
// Der Server ruft diese Funktionen auf; hier wird nichts versendet.
const DECKEL = 12;
const rnd = () => 1 + Math.floor(Math.random() * 6);

// Wert eines Wurfs: höherer rank = besser
function evalHand(dice) {
  const [a, b, c] = [...dice].sort((x, y) => y - x);
  if (a === 1 && b === 1 && c === 1) return { rank: 10000, chips: DECKEL, label: 'Schock out', out: true };
  if (b === 1 && c === 1) return { rank: 9000 + a, chips: a, label: `Schock ${a}` };
  if (a === b && b === c) return { rank: 8000 + a, chips: 3, label: `Pasch ${a}er` };
  if (a - b === 1 && b - c === 1) return { rank: 7000 + a, chips: 2, label: `Straße ${a}-${b}-${c}` };
  return { rank: a * 100 + b * 10 + c, chips: 1, label: `${a}${b}${c}` };
}

// > 0: a ist besser als b. Gleicher Wert: weniger Würfe besser, dann früher dran besser.
function better(a, b) {
  if (a.ev.rank !== b.ev.rank) return a.ev.rank - b.ev.rank;
  if (a.throws !== b.throws) return b.throws - a.throws;
  return b.ord - a.ord;
}

const active = (room) => room.players.filter((p) => !p.left).length;

function seating(room, start, only) {
  const n = room.players.length, out = [];
  for (let k = 0; k < n; k++) {
    const i = (start + k) % n;
    if (!room.players[i].left && (!only || only.includes(i))) out.push(i);
  }
  return out;
}

function resetTurn(sg) {
  sg.dice = [0, 0, 0];
  sg.held = [false, false, false];
  sg.throws = 0;
}

function init(room) {
  room.sg = {
    half: 1, pot: DECKEL, chips: room.players.map(() => 0), halfLosers: [], finalists: null,
    phase: 'throw', round: 1, starter: 0, reveal: null, over: null, timer: null,
    order: [], pos: 0, results: {}, maxThrows: 3, dice: [0, 0, 0], held: [false, false, false], throws: 0
  };
  startRound(room);
}

function abort(room) {
  const sg = room.sg;
  sg.phase = 'over';
  sg.over = { abort: true };
  room.state = 'finished';
}

function startRound(room) {
  const sg = room.sg;
  if (active(room) < 2) return abort(room);
  sg.order = seating(room, sg.starter, sg.finalists);
  if (sg.order.length < 2) return abort(room);
  sg.pos = 0; sg.results = {}; sg.maxThrows = 3; sg.phase = 'throw'; sg.reveal = null;
  resetTurn(sg);
  skipLeft(room);
}

function skipLeft(room) {
  const sg = room.sg;
  while (sg.pos < sg.order.length && room.players[sg.order[sg.pos]].left) sg.pos++;
  if (sg.pos >= sg.order.length) resolve(room);
}

const cur = (room) => room.sg.order[room.sg.pos];

function rollDice(sg) {
  for (let i = 0; i < 3; i++) if (sg.throws === 0 || !sg.held[i]) sg.dice[i] = rnd();
  sg.throws++;
  if (sg.throws >= sg.maxThrows) sg.held = [false, false, false];
}

function roll(room, idx) {
  const sg = room.sg;
  if (sg.phase !== 'throw' || cur(room) !== idx || sg.throws >= sg.maxThrows) return 'Jetzt nicht möglich.';
  rollDice(sg);
  return null;
}

function hold(room, idx, i) {
  const sg = room.sg;
  if (sg.phase !== 'throw' || cur(room) !== idx || sg.throws < 1 || sg.throws >= sg.maxThrows) return 'Jetzt nicht möglich.';
  if (i >= 0 && i < 3) sg.held[i] = !sg.held[i];
  return null;
}

// Einer von mindestens zwei Sechsern wird zur Eins (nie zur Schock out)
function flip(room, idx) {
  const sg = room.sg;
  if (sg.phase !== 'throw' || cur(room) !== idx || sg.throws < 1) return 'Jetzt nicht möglich.';
  const sixes = sg.dice.map((v, i) => (v === 6 ? i : -1)).filter((i) => i >= 0);
  if (sixes.length < 2) return 'Dafür brauchst du zwei Sechsen.';
  const next = [...sg.dice];
  next[sixes[0]] = 1;
  if (next.every((v) => v === 1)) return 'Eine Schock out muss man würfeln.';
  sg.dice = next;
  sg.held[sixes[0]] = true;
  return null;
}

function finishTurn(room) {
  const sg = room.sg;
  const i = cur(room);
  const dice = [...sg.dice].sort((a, b) => b - a);
  sg.results[i] = { dice, throws: sg.throws, ord: sg.pos, ev: evalHand(dice) };
  if (Object.keys(sg.results).length === 1) sg.maxThrows = sg.throws; // erster Spieler legt die Wurfzahl fest
  sg.pos++;
  resetTurn(sg);
  skipLeft(room);
}

function done(room, idx) {
  const sg = room.sg;
  if (sg.phase !== 'throw' || cur(room) !== idx || sg.throws < 1) return 'Jetzt nicht möglich.';
  finishTurn(room);
  return null;
}

// Spieler am Zug ist offline oder weg: Zug mit dem aktuellen Wurf beenden
function skip(room) {
  const sg = room.sg;
  if (sg.phase !== 'throw') return 'Jetzt nicht möglich.';
  const p = room.players[cur(room)];
  if (p.ws && !p.left) return 'Der Spieler ist noch da.';
  if (sg.throws === 0) rollDice(sg);
  finishTurn(room);
  return null;
}

function resolve(room) {
  const sg = room.sg;
  const ids = sg.order.filter((i) => sg.results[i]);
  if (ids.length < 2) return abort(room);
  const sorted = [...ids].sort((a, b) => better(sg.results[b], sg.results[a]));
  const best = sorted[0], worst = sorted[sorted.length - 1];
  const bev = sg.results[best].ev;
  const rv = { winner: best, loser: worst, n: 0, label: bev.label, halfOver: false, gameOver: false };

  if (sg.half === 'final') {
    rv.gameOver = true;
    sg.over = { loser: worst };
  } else if (bev.out) {
    rv.n = DECKEL; rv.halfOver = true;
    sg.chips = sg.chips.map(() => 0);
    sg.chips[worst] = DECKEL; sg.pot = 0;
  } else {
    let take = Math.min(bev.chips, sg.pot);
    sg.pot -= take;
    const rest = bev.chips - take;
    if (rest > 0) { const t2 = Math.min(rest, sg.chips[best]); sg.chips[best] -= t2; take += t2; }
    sg.chips[worst] += take;
    rv.n = take;
    rv.halfOver = sg.chips[worst] >= DECKEL;
  }
  sg.reveal = rv;
  sg.phase = 'reveal';
}

function next(room) {
  const sg = room.sg;
  if (!sg || sg.phase !== 'reveal') return;
  if (sg.timer) { clearTimeout(sg.timer); sg.timer = null; }
  const rv = sg.reveal;
  if (rv.gameOver) { sg.phase = 'over'; room.state = 'finished'; return; }
  sg.round++;
  if (rv.halfOver) {
    sg.halfLosers.push(rv.loser);
    if (sg.half === 1) {
      sg.half = 2; sg.pot = DECKEL; sg.chips = room.players.map(() => 0); sg.starter = rv.loser;
    } else {
      const [a, b] = sg.halfLosers;
      if (a === b) { sg.over = { loser: a }; sg.phase = 'over'; room.state = 'finished'; return; }
      sg.finalists = [a, b]; sg.half = 'final'; sg.starter = a;
    }
  } else {
    sg.starter = rv.loser;
  }
  startRound(room);
}

function playerLeft(room, idx) {
  const sg = room.sg;
  if (!sg || room.state !== 'playing') return;
  if (active(room) < 2) return abort(room);
  if (sg.phase === 'throw' && cur(room) === idx) {
    if (sg.throws === 0) rollDice(sg);
    finishTurn(room);
  }
}

// Sicht für einen Spieler: fremde Würfel bleiben unter dem Becher
function view(room, me) {
  const sg = room.sg;
  const c = sg.phase === 'throw' ? cur(room) : -1;
  const mine = c === me;
  const results = {};
  for (const k of Object.keys(sg.results)) {
    const r = sg.results[k];
    results[k] = sg.phase !== 'throw' || Number(k) === me
      ? { throws: r.throws, dice: r.dice, label: r.ev.label, chips: r.ev.chips }
      : { throws: r.throws };
  }
  return {
    half: sg.half, pot: sg.pot, chips: sg.chips, halfLosers: sg.halfLosers, finalists: sg.finalists,
    phase: sg.phase, round: sg.round, order: sg.order, pos: sg.pos, maxThrows: sg.maxThrows,
    throws: sg.throws, held: sg.held,
    dice: sg.phase === 'throw' && !mine ? sg.dice.map((v, i) => (sg.held[i] ? v : 0)) : sg.dice,
    results, reveal: sg.reveal, over: sg.over
  };
}

module.exports = { init, roll, hold, flip, done, skip, next, playerLeft, view, evalHand, better, DECKEL };
