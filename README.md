# Desk Duel

A browser-based pen-flicking game with campaign, CPU practice, local multiplayer and online private rooms for 2–4 players.

The first player to score 3 points wins. Practice and regular campaign matches start with 10 flicks. The final campaign mission starts with 15. Local human players share a flick balance, while online players each have their own balance. Bots do not consume the human balance.

In every mode, players fight until only one pen remains on the table. That survivor earns one point for the round. All players return at the start of the next round, and the match ends as soon as a player reaches 3 points. A match can finish 3–0, 3–1 or 3–2. If all pens fall in the same round, that round is replayed without awarding a point.

The opening screen offers **Start new game** and **Resume game**. New games ask for a player name, then let you choose CPU practice, online multiplayer, or campaign. A local match is saved in the browser after each turn, so Resume returns to the last settled board position. Starting a new match asks before replacing that save.

The playing table uses a 9:16 width-to-height ratio and fits within 90% of the viewport.

## Run locally

Install Node.js 20 or newer. No npm dependencies are required.

~~~sh
npm run build
npm start
~~~

Open http://localhost:10000. On Windows, double-click Start_DeskDuel.bat to start the server and open the browser.

## Online rooms

Choose Online multiplayer and create a room for 2–4 players. Share the room link or its eight-character ID with friends. After joining, every player presses Ready, then the host selects Start match. Players can request a rematch after the match. Leaving closes the room for everyone.

For CPU or local play, open Practice match and choose the mode and number of players before starting.

The server owns turns, physics and scores. Clients receive state over WebSocket and submit shot commands over HTTP. Server-sent events provide a fallback if WebSocket is unavailable. Room tokens authorize commands. Resume can reconnect to an online room while it remains active on the same browser. Rooms are held in memory and expire after 30 minutes without room activity. A server restart clears rooms, so online sessions cannot resume after a restart.

## Deploy to Render

Push this directory to a Git repository. In Render, create a Web Service from the repository and select the Free instance. Use the following settings.

- Runtime: Node
- Build command: `npm run build`
- Start command: `npm start`
- Health check: `/health`

The included render.yaml also supports Blueprint deployment. The server binds to 0.0.0.0 and uses Render's PORT environment variable. Share the service's HTTPS URL with both players. No router configuration is required.

Free Render services can sleep after inactivity and lose in-memory rooms on restart. The first connection may take about a minute. For reliable always-on play, use a paid instance. Multiple instances require a shared room/state service and coordination.

## Development

~~~sh
npm test
npm run build
~~~

- `src/game.js` contains browser gameplay and UI.
- `src/online-engine.cjs` runs the shared game simulation in an isolated Node VM for each room.
- `online-server.cjs` manages rooms and HTTP commands.
- `src/socket-transport.cjs` handles WebSocket state delivery.
- `src/build.cjs` bundles art and game scripts into DeskDuel.html.

To include the developer portrait, place `Badhan Roy.png` in `src/assets/` and run `npm run build`. Until then, the developer card displays the initials BR.

The standalone version uses guest names and browser-local campaign/customization storage. Flicker points and an eight-second local test reward placement are included. It does not include persistent accounts, shared leaderboards, live ads or the previous Python admin dashboard. The legacy Python files remain for reference and require the missing classroom platform module. Online rooms do not persist across restarts. The bundled HTML must be served by the Node server for online play.

Before public production use, add abuse protection, monitoring, durable storage if needed, and test the deployment on the chosen host.

## License and GitHub release

Project code uses Apache License 2.0. See LICENSE and NOTICE. Confirm redistribution rights for bundled artwork before publishing.

The repository includes a GitHub Actions build and test workflow and a SHA-256 file checksum manifest. After changing files, run the following commands from the project directory.

~~~powershell
npm run build
npm test
.\scripts\Update-Checksums.ps1
.\scripts\Update-Checksums.ps1 -Verify
~~~

To prepare a separate checkout of the configured GitHub repository, run

~~~powershell
$checkout = .\scripts\Prepare-GitHub.ps1
git -C $checkout status --short
git -C $checkout diff --stat
~~~

The script verifies the manifest, clones the repository and copies the release files. It requires a SHA-256 Git repository by default. It does not commit or push. Review the changes, then stage, commit and push from the checkout. If the existing repository uses SHA-1, Git cannot push SHA-256 objects to it. If SHA-256 only refers to file checksums, use the `-AllowSha1` switch when preparing the checkout. The checksum manifest remains SHA-256 in either case.
