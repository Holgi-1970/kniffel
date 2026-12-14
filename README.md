# Kniffel online (Handy, ohne App)

Mehrspieler-Kniffel im Browser mit Lobby, Raumcode, Einladungslink und 3D-Würfeln.
Läuft auf iPhone (Safari) und Android (Chrome). Bis zu 6 Spieler pro Raum.

## Lokal testen
    npm install
    npm start
Dann http://localhost:3000 öffnen (zweiter Browser-Tab = zweiter Spieler).

## Kostenlos online stellen (Render.com)
1. Ordner in ein neues GitHub-Repository hochladen.
2. Auf render.com mit GitHub anmelden, "New" > "Web Service", das Repository wählen.
3. Render erkennt render.yaml automatisch. Auf "Deploy" klicken.
4. Nach ein paar Minuten gibt es eine Adresse wie https://kniffel-xxxx.onrender.com. Die an die Kollegen schicken.

Hinweis: Im Gratis-Tarif schläft der Server nach etwa 15 Minuten ohne Besucher ein.
Der erste Aufruf danach dauert dann ca. eine Minute.

## Eigener Server (VPS, z. B. netcup)
Node.js 18+ installieren, `npm install`, dann `PORT=3000 npm start`. Mit nginx oder Caddy
und HTTPS davorschalten (WebSocket-Weiterleitung aktivieren).

## Auf dem iPhone wie eine App
Seite in Safari öffnen > Teilen-Symbol > "Zum Home-Bildschirm".
