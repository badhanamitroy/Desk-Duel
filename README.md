# Desk Duel

A browser-based pen-flicking game with campaign, CPU practice, local two-player and online private rooms.

## Run locally

Install Node.js 20 or newer. No npm dependencies are required.

~~~sh
npm run build
npm start
~~~

Open http://localhost:10000. On Windows, double-click Start_DeskDuel.bat to start the server and open the browser.

## Online rooms

Choose Online multiplayer, then Create room. Share the eight-character Room ID with a friend who has opened the same hosted URL. They select Join room and enter the ID. Both players press Ready after joining to start the match. Players can request a rematch after the match. Leaving closes the room for both players.

The server owns turns, physics and scores. Clients receive state over WebSocket and submit shot commands over HTTP. Server-sent events provide a fallback if WebSocket is unavailable. Room tokens authorize commands. Rooms are held in memory and expire after 30 minutes without room activity. A server restart clears rooms.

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
