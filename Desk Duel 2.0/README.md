# Desk Duel 2.0

Desk Duel 2.0 is an independent Canvas game build. It uses the existing vanilla HTML, CSS, JavaScript, and Node.js deployment setup. The parent project, original assets, and its SQLite data stay outside this folder. The current game UI and layout remain the source of truth.

## Architecture

- Browser game: vanilla JavaScript and Canvas 2D in src/.
- Build: src/build.cjs creates dist/DeskDuel.html.
- Online rooms: online-server.cjs, src/online-engine.cjs, and src/socket-transport.cjs.
- Assets: original copies under src/assets/; the server serves them from /assets/*.
- Optional platform adapter: platform.js, served at /platform/sdk.js.
- Runtime: Node.js 24 (pinned in `.node-version`). The `pg` driver is used for hosted PostgreSQL; local SQLite uses Node’s built-in `node:sqlite`.

## Run locally

Use Node.js 24.22.1 or newer in the 24.x line:

    npm ci
    npm run build
    npm test
    npm start

Open http://127.0.0.1:10000. start-local.bat runs the build, starts the Node server, waits for /health, and opens the local game.

## Render deployment from GitHub

This folder is configured as a Render Blueprint for a 30-day free trial: it creates a free Node web service and a free PostgreSQL database, then wires the database connection into `DATABASE_URL`. The service uses Node 24.22.1, runs `npm ci && npm run build`, starts with `npm start`, and checks `/health`.

For the current `PenFightBrowser/Desk Duel 2.0` folder layout, put the `Desk Duel 2.0` folder in a GitHub repository. In Render, choose **New → Blueprint**, connect that GitHub repository, and select `Desk Duel 2.0/render.yaml` as the Blueprint file. Render will create both services from that file; pushes to the linked branch trigger deploys. If this folder itself is the Git repository root, change `rootDir` in `render.yaml` to `.` before syncing the Blueprint.

The free PostgreSQL database is intended for this 30-day trial and expires after 30 days. The free web service also spins down after 15 minutes without traffic. Match data remains in PostgreSQL during the trial, not in the web service's temporary filesystem.

## Classroom Platform adapter

The legacy platform.js API paths and window.ClassroomPlatform methods are preserved. The SDK is available at /platform/sdk.js; it is not loaded automatically, so a standalone deployment keeps its current UI. A host that has the platform contract can load it with:

    <script src="/platform/sdk.js" data-game="desk-duel"></script>

Set CLASSROOM_PLATFORM_API_BASE_URL in the Render environment to the existing Classroom Platform API base URL when that service is available. The Node server proxies /platform/* to that configured base, preserving the SDK paths without a hard-coded localhost port. If the variable is unset, platform requests return 503 and the standalone game continues to work. The legacy Python proxy module was not present in the audited project, so account, ad, reward, and leaderboard calls still require the real upstream API.

## Result storage

Local development stores profiles and match results in `.deskduel/desk-duel.sqlite3`. Hosted deployments use PostgreSQL through `DATABASE_URL`; match history is not written to Render’s ephemeral filesystem. Solo, local multiplayer, and campaign results submitted by the browser are saved with `verified=false`. Online room results are written by the Node server from its authoritative match state and marked `verified=true`. Profile IDs are random 256-bit bearer identifiers kept in browser storage.

The Blueprint supplies `DATABASE_URL` from its PostgreSQL resource. Render Free web services do not provide persistent local files; the database resource is the match-history store during this trial.

The six classroom scenes, supplied trapezoidal table, polygon arena mapping, responsive layout, fixed blockades, persistent pen ownership, six-level local progression, and database-backed match history are in place. Bot accuracy, reaction time, power range, and pen selection rise by level. Numeric pen physics multipliers remain neutral until their magnitudes are approved. Server-side campaign progression validation, final-round presentation, crowd/audio controls, and result sharing remain later phases.

The original source project and source assets remain unchanged.
## Phase 3: fixed blockade layouts

Layouts are configured in src/blockade-config.json and validated against the six classroom ids. Levels 1–3 are clear; Level 4 has one center eraser; Level 5 adds two opposite-corner L-shaped rails; Level 6 keeps both rails and uses three erasers. The normalized table polygons drive rendering and collision. Online rooms publish one server-selected layout and its version to every player.

## Phase 4: pen collection and proportions

The seven supplied 3D pen models and Canvas sprites are registered in src/pen-config.json; the build embeds this config and uses its sprite paths and measured model bounds. New profiles start with The Common Pen. Existing profiles retain their already selected pens during migration. Winning each campaign mission unlocks that rival's pen, and unlocked selections persist locally. Online seats send their equipped pen index to the Node server, which includes both indices in every room snapshot so both screens render the same selections.

All seven pens currently use neutral power, mass, grip, and hitbox values. The ordinal strength order now follows the user-supplied blueprint and drives Workshop rank labels and bot pen progression; numeric physics magnitudes remain neutral because none were specified. This preserves existing scoring and physics behavior while model dimensions and portrait geometry use the shared config.

Desktop rendering keeps the existing pen width expression and shortens only its long axis from 0.74 to 0.59 of the prior multiplier. The workshop preview follows the shorter desktop proportion. Portrait rendering and its one-quarter table-width pen length remain unchanged.

## Phase 5: six-level progression and bot AI

The six ordered level records live in src/progression-config.json. They map to English, Geography, Art, Math, Biology, and Physics, and the quick solo setup now uses the existing level cards to show available, completed, and locked challenges. A player can replay unlocked levels; selecting a level beyond local saved progression is rejected. Previous saved quick-match difficulty values map to Level 1, Level 3, and Level 6 when a saved match resumes.

Each level uses a progressively more accurate, faster-thinking bot with a gradually higher force range. The endpoints preserve the former Easy and Hard bot settings, with four interpolated steps. Bot pens follow the strength order supplied in the blueprint: Glossy, Econo, Iron, Steel, Black Pen-Thor, and Good Luck Mecha. Campaign wins unlock the pen actually used by the defeated rival; the Workshop selector shows its ordinal rank. The ranking is ordinal only; unprovided numeric physics magnitudes remain neutral.

Phase 5 is not complete against the blueprint's security acceptance criteria. Campaign physics and `profile.progress` remain in the browser; the database stores those campaign results as unverified records. Online match outcomes come from the Node room simulation and are marked verified, but profile IDs are anonymous bearer IDs rather than authenticated accounts. Server-authoritative campaign simulation, trusted account identity, and cross-device campaign progression are still pending.