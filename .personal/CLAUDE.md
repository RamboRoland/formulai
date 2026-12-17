# Formulai

Go-kart racing simulator designed for AI training. The GAME SERVER owns the
game (physics, tracks, sessions, lobbies) and pushes state; AI agents drive
over WebSocket; the browser App only renders and edits. Agents need no App.

## Tech Stack

**App (`app/`, browser — render + editors, no game logic):**
- React 19 / React Router 7 (routes mount pure-TS views) / TypeScript 5.8
- TailwindCSS 4, Vite 6
- HTML Canvas (2D track) + three.js (3D props, cars, camera modes)
- Own copy of the track geometry code — for the TRACK EDITOR only

**Game server (`server/`, Node):**
- TypeScript 5.3, ts-node / nodemon for dev
- ws (WebSocket, subprotocol `formulai`) + an HTTP API on the same port
- The game engine, cars, tracks, sessions, lobbies

Server and App are totally separate: no shared files. The only contract is
the protocol types, kept as two IDENTICAL copies (`server/src/protocol/`,
`app/src/protocol/`) — change both. Each is its own project folder (own
package.json; run `npm run dev` inside it).

## Pages (App) and roles

| Page | What |
|---|---|
| `/racing/player` | Player mode: own lobby (TrainingOne, auto-advance), keyboard car; `?track=Torslanda&layout=GP&kart=Hyrkart270cc&laps=5` = one track + kart (an inline one-stage session, nothing saved; `SinglePlayerView.playerSession`) |
| `/lobbies`, `/lobbies/:id` | Watch a lobby: follow a client (its front car, past crashed ones), a stage (its leader) or one car; lap records (WR + session best + live delta, click a row to follow that car); delete an empty lobby (list) |
| `/lobby/create` | Create a lobby from a session (optionally fast training) |
| `/session/editor` | Build / save / delete sessions; create a lobby with one |
| `/track/editor` | Track editor; saves through the server (editor password); kerbs on the Outline tab, extra asphalt areas on the Track tab; "Scale track" (Track tab) scales everything + the background to a target lap length |

Roles on the server: **agent** (AI, one or more cars), **player** (the App's
keyboard car), **viewer** (the App watching a lobby). Same GameState for
agent and player.

## Folder Structure

```
server/
├── src/
│   ├── index.ts, websocket.ts    # HTTP + WS on PORT; loads game files
│   ├── config.ts                 # every setting (server/.env)
│   ├── loadGameFiles.ts          # tracks + sessions from S3 → registries
│   ├── storage.ts                # the S3 bucket (the only S3 code)
│   ├── httpApi.ts                # Session, Track, Background API; karts, layouts
│   ├── backgroundStore.ts        # trace backgrounds in S3 (upload, delete if unused)
│   ├── recordStore.ts            # world records in S3 (per track, layout, kart)
│   ├── sessionStore.ts           # sessions in S3; save / delete (all alike)
│   ├── trackStore.ts             # drafts + published tracks; publish = live
│   ├── LobbyGame.ts              # one lobby's engine + clock (timer / lockstep)
│   ├── formulai/                 # FormulaiServer (messages, tokens, sweep),
│   │                             #   Lobby (owners, viewers, progress, laps),
│   │                             #   gameState, renderTrack, incidentLog
│   ├── protocol/                 # the contract (copy in app/src/protocol/)
│   └── game/                     # the game: engine/ (GameEngine, rays,
│                                 #   carBody, trackProps), cars/ (Car, gokarts/,
│                                 #   physics/: tyre, loads, rearAxle,
│                                 #   brakes, drivetrain, resistance, steering,
│                                 #   chassis, kartConstants, constants
│                                 #   + SYMBOLS.md),
│                                 #   sessions/ (Session, SessionProgress,
│                                 #   registry), tracks/ (Track, registry,
│                                 #   serialize, vector/), Player.ts
├── tracks/, sessions/,           # old seed data, git-ignored (local only)
│   backgrounds/
├── scripts/                      # testAgent.ts (protocol only), fetch.ts
│                                 #   (Space → local S3), laptimes.ts
│                                 #   (expectedLapTimes into the Space),
│                                 #   incidents.ts (incident logs, read),
│                                 #   space.ts (SOURCE_S3_* keys), seed.ts,
│                                 #   brakingSuite.ts (npm run braking-suite:
│                                 #   braking / steering scenarios, headless,
│                                 #   --compare old vs new), physicsTrace.ts
│                                 #   (npm run physics-trace: every state field
│                                 #   per tick as exact doubles → cmp),
│                                 #   sensitivity.ts (npm run sensitivity:
│                                 #   each kart value ±10 % → what moves),
│                                 #   racingLine.ts + lineBot.ts (the racing
│                                 #   line + its bot: laptimes' loops),
│                                 #   lineHints.ts (driving knowledge per
│                                 #   layout the line can't find itself),
│                                 #   minTimeLine.ts (lap calc with the exit
│                                 #   drag, a lap-time line, kerbs / rpm
│                                 #   what-ifs), botApex.ts (the bot's apex
│                                 #   speeds + times vs a real video)
└── Dockerfile                    # image, no data (+ app/Dockerfile,
                                  #   docker-compose.yml: s3 = SeaweedFS,
                                  #   server, app; seed service commented out)

app/                              # the App project: package.json, vite /
│                                 #   react-router (appDirectory "src") /
│                                 #   tsconfig, public/, .env
└── src/
    ├── views/                    # HomeView, ServerRacingView (+ SinglePlayer,
    │   │                         #   LobbyViewer), Lobbies, CreateLobby,
    │   │                         #   SessionEditor, TrackEditor + TrackFileMenu
    │   └── editorTabs/           # Track, Outline, Layout (sector lines, tyre walls)
    ├── engine/                   # Renderer, Scene3D, DrawTrack, FrameLoop,
    │                             #   tireMarks, rubberLine, crowd (draw only)
    ├── hud/                      # StatsBox, FastestLaps
    ├── services/                 # formulaiClient (WS), serverApi (HTTP)
    ├── tracks/                   # editor geometry (Track, serialize, vector/),
    │                             #   store.ts = Track API client
    ├── protocol/                 # copy of server/src/protocol
docs/agent-protocol.md            # for agent authors
deploy/                           # production on one Droplet: docker-compose.yml
│                                 #   (Caddy HTTPS + basic auth, one domain:
│                                 #   /api + /ws → server, rest → app; data in
│                                 #   DO Spaces), Caddyfile (a template),
│                                 #   settings.py (GitHub secrets / vars →
│                                 #   server/.env + filled Caddyfile; fails
│                                 #   on a missing one) (README "Hosting")
.github/workflows/deploy.yml      # push to main: type-check → images to ghcr.io
                                  #   → settings.py → SSH: copy, pull + up
                                  #   (skipped until vars are set)
```

Tracks are vector JSON files (see `.personal/vector-tracks.md`). No PNG
assets or collision masks.

## Settings

- App (`app/.env`, build time): `VITE_WS_URL` (the server's PUBLIC WS address;
  hosted: `wss://<domain>/ws`, behind basic auth — the browser reuses the
  page's login, same domain), `VITE_API_URL` (default: WS URL with ws →
  http; hosted: `https://<domain>`).
- Server (`server/.env`): `PORT` (8080), `EMPTY_LOBBY_SECONDS` (600),
  `EDITOR_PASSWORD` (unset = Track API off), `FAST_LOBBIES` (`false` =
  fast lobbies refused with createError; public server), `LOG_INCIDENTS`
  (`true` = incident logs, off by default), `S3_ENDPOINT` (default the
  local S3 `http://localhost:9100`; set but empty = AWS), `S3_REGION`,
  `S3_BUCKET` (formulai), `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY`
  (default the local keys, `seaweedfs/s3.json`), `S3_FORCE_PATH_STYLE`.

## Storage (S3)

All server data is in ONE S3 bucket (`storage.ts`): `tracks/<file>.json`
(published), `tracks/drafts/<file>.json`, `sessions/<file>.json`,
`backgrounds/<file>` (editor trace images, png / jpg / webp),
`records/<track stem>.json` (world records, `recordStore.ts`: `{ layoutId:
{ kart: { name, client, lapTime, at, splits } } }`; real-time lobbies only; read
at start, written on every new WR; reset by hand = edit / delete the
file + restart),
`logs/incidents/<YYYY-MM-DD>/<lobby>-<ms>-<n>.jsonl.gz` (incident logs,
`formulai/incidentLog.ts`: LOG_INCIDENTS=true, not fast lobbies; spin =
> 8 km/h + |body slip| > 20°, or a crash; 3 s before + 2 s after at 20
samples/s; written every minute + on lobby close; the server deletes
days older than 30 at start and every 24 h — the Space key can't set a
lifecycle rule; `npm run incidents` reads them; fetch doesn't copy
logs/; plan `.claude/tasks/incident-logs.md`). Read
into the registries at start (`index.ts` waits up to 60 s for the bucket;
missing → "fill it with npm run fetch"), written through on every save;
one server per bucket. THE SOURCE is the DigitalOcean Space (since
2026-11-10; `.claude/tasks/do-data-sync.md`). Locally: `docker compose up
-d s3` (SeaweedFS 4.09, host port 9100, volume `s3-data`, volumes capped
at 64 MB — uncapped it reserved ~1 GB per volume and filled Docker's
disk), filled by `npm run fetch` = an exact copy of the Space (tracks/,
tracks/drafts/, sessions/, backgrounds/, records/; local extras deleted; the Space
only read via `storage.readOnlyBucket`; keys = `SOURCE_S3_*` in
`server/.env` via `scripts/space.ts` — the server itself only reads
`S3_*`, so it never reaches the Space by mistake). The only scripts that write to the Space
(`storage.writableBucket`): `npm run laptimes [-- --yes]` (only
expectedLapTimes numbers) and `npm run rename-kart -- <old> <new> [--yes]`
(a kart class in sessions' cars + tracks' expectedLapTimes keys; nothing
else, checked; run just BEFORE deploying the code with the new name).
All: restart the server after (registries load at start).
server/tracks, sessions, backgrounds are git-ignored (local only, an old
snapshot; not in the image); `npm run seed` (local folders → empty
bucket) is kept but not the way in any more.

## Game Loop (server)

`LobbyGame` steps the `GameEngine` in fixed `STEP_SECONDS` = 1/60 s steps:
- Real time: a timer that wakes when the next step is due (setTimeout,
  ~60 wakeups/s) + accumulator (at most `MAX_CATCH_UP_STEPS` = 10 in one
  go after a stall). Each agent gets the state every `stateMs` it
  chose in `req:agent/join` (a rejoin / resume can change it;
  `STATE_MS`: default 150, 16–1000; `Owner.stateMs` / `nextState`):
  checked after each step, a fixed schedule
  (next = previous + stateMs, more than one interval behind → now +
  stateMs), answered or not. The race doesn't wait. Players get every tick.
  Input delay (2026-12-03, plan `.claude/tasks/input-delay.md`): an
  agent's `inputDelay` (ticks 0–60, 0 / not set = off; join / rejoin /
  resume, kept in the token's record) → `Lobby.agentControls` queues
  controls answering its tick T for lobby tick tickBase + T + D
  (`Owner.queue`, set by `applyDueControls` in `stepped`); that tick now →
  set at once; past → at once + `late`; a tick not in `Owner.sentAt`
  (cleared at a tick-base change, kept 5 s) → at once, untimed. Restart /
  nextStage drop the cars' queue; pause keeps it (`Owner.pausedAt`,
  2026-12-04, plan `.claude/tasks/pause-keeps-queue.md`: nothing applied
  while paused, answers to states from before the pause queued, later
  ones ignored for the car; resume → due + the paused ticks, a different
  inputDelay → the paused cars' queue dropped); nextStage with a delay also sets
  the moved cars idle (restart: the agent sends `controls` in it). Every state carries `timing {
  rttMs, late }` (sentAt → the answer). Fast lobbies: none of it
  A client that reads slower than the server sends (`FormulaiServer.send`,
  `ws.bufferedAmount`): > 1 MB waiting → its states / viewer frames are
  skipped (not in fast training), everything else still goes; > 16 MB →
  closed (its cars leave). Before 2026-11-14 it all piled up in memory
  and the Droplet's kernel killed the server (`.claude/tasks/server-memory.md`)
- Fast training (`fast` lobby): lockstep — `Lobby` steps, pushes state with
  tick N, waits for every agent's `req:agent/controls { tick: N }`, steps at
  once (no cap). An agent silent 5 s is dropped (close 4000). A finished
  session doesn't step → checked again every 100 ms.

One step (`GameEngine.step` → `tickPlayer` per car):
1. Controls → physics (speed, steering, position); a crashed car
   (hasCollision) skips it: frozen until restart
2. Collision against the track outline + tyre walls (no car vs car)
3. The 12 rays
4. Sector lines / laps, completedMeters, direction
5. `stepped` → Lobby: announce restarts, push agent/player state, push
   viewer frames (10/s: every 6th step, fast ≤ 10/s of real time; a
   player watching its own lobby: every step), re-send members on a stage change

Controls are whatever each car got last. The race starts at the first join;
the last one out pauses it.

## Car Physics (`server/src/game/cars/Car.ts` + `physics/`)

- Properties: speed, angle, position (x, y — NOT the center:
  center = x + widthPx/2, y + lengthPx/2), collision state, rays
- Body points: `game/engine/carBody.ts` — `carPoint(car, fx, fy)` (fx +1 front,
  fy +1 the car's right, in half-length / half-width units) and
  `carCorners(car)` (FL, FR, RR, RL = clockwise on screen)
- Direction (`car.heading` -1|0|1, `car.facing` boolean):
  `GameEngine.updateDirection`, last in tickPlayer. Nearest route point on
  leg `currentSectorLine - 1` (leg 0 before the start → start direction),
  searched ±10 m around the last one (`PlayerStage.nearLeg/nearSample`);
  track direction = that point → 1 m further. c = cos(angle − track dir):
  facing = c > 0; heading = sign(c) × sign(speed), 0 if blocked / speed 0.
  Reset → 0 / true; completed cars keep the values
- `name` = class name (sent as GameState `car.name`); `speed` / `maxSpeed` in km/h
- Sizes in meters (e.g. HyrkartCentralen 1.865 × 1.35 m), 24 px/m
- Karts (`game/cars/gokarts/`, `CAR_CLASSES` in `game/tracks/serialize.ts`,
  `Session.chooseCar`): HyrkartCentralen (Sodi RSX2 electric rental kart,
  Gokartcentralen Gothenburg, 60 km/h), Hyrkart270cc (petrol rental kart,
  Torslanda: Sodi SR5 + 9 hp Honda GX270 since ~2023, Caroli Hammerhead
  before; 80 km/h), Hyrkart390cc (petrol rental kart, Karting Genk's
  "Pro kart": Sodi RT10 / RT8 + Honda GX390; 90 km/h), Racingkart125cc
  (125cc racing kart, 115 km/h). Weights = the kart AS DRIVEN: full tank /
  batteries (Robin 2026-12-09). Hyrkart270cc is VERIFIED against real
  Torslanda GP data (2026-12-09, plan `.claude/tasks/racing-line-bot.md`,
  baseline note `.claude/tasks/torslanda-270cc-reference.md`: lap 59 s,
  video apex splits, venue line); Hyrkart390cc against a real Karting
  Genk GP qualifying lap (2026-12-09, `.claude/tasks/kart-390cc.md`: 1:11.18
  with an on-screen timer, apex times within 0.0–0.4 s, bot best 70.93 s
  vs real 69.98–71.5 s — no tuning, the 270cc's grip + front tyre
  carried over); Centralen + Racingkart wait for Genk (real lap times)
- expectedLapTimes (per layout, per car class, track JSON; GameState
  `track.expectedLapTime`, 0 = not set): fastest clean run of a headless
  bot driving the real GameEngine × 1.3 (corner-speed settings, then the
  crash edge narrowed to 0.3 % — `scripts/lapBot.ts`, shared with
  sensitivity; the coarse grid alone jumped 1.5 %; loops: lap 1 from the grid).
  Since 2026-12-09 (racing-line-bot.md phase 3): LOOP layouts are driven by
  the racing-line bot (`scripts/racingLine.ts`: a minimum-curvature line
  inside the DRIVABLE edges — asphalt + kerbs, as drivers use them (since
  2026-12-14; LINE_KERBS=0 = asphalt only) — half the kart + 0.6 m clear
  (gripG 1.60 was fitted on this line; LINE_MARGIN overrides), kept on the layout's own
  road, + the layout's line hints — `scripts/lineHints.ts`, per track +
  layout name: keep N m more off one edge near a point; Torslanda GP: 2 m
  off apex 9's inside, Robin: "from turn 9 aim at apex 10" (2026-12-10:
  270cc 60.25 → 59.75 s, the bot runs 0.97); `scripts/lineBot.ts`: feed-forward + Stanley + turn-rate steering,
  the front kept within its tyre's peak slip, a speed plan with the
  corner-exit scrub drag and the brakeTable); no clean run on the line →
  the centreline bot (marked †; Helsingborg Vala GP; Jarfalla GP Short has
  none with either, kept). ONE-WAY (training) layouts are skipped
  (kept; Robin: they will be removed). Dry run 2026-12-09: 21 values
  change, not written yet (`--yes` at deploy). The centreline bot (one-way,
  fallback): it
  brakes at 0.7 × brakeLock, planned at 0.65 × the braking at the lock
  point (brakeLock × fullBrakeDeceleration(), m/s²); coasts while
  cornering hard; updated for the new tyre model 2026-11-13 — the old
  √(1 − gripRear²) factor held it back now that gripRear includes the
  braking). Dry run 2026-11-13: 42 values change (mostly +0.5–1.5 %),
  not written yet.
  `npm run laptimes` (Space tracks, all karts; `-- --yes` writes them
  into the Space). Method: `.claude/tasks/expected-lap-times.md`; README
  "Tracks and layouts" has the table. Re-run after physics / layout changes
- Physics in modules (2026-11-13, plan `.claude/tasks/braking-strength.md`
  R1 / R2 / 2f / naming pass): `Car.ts` = the state (speed, angle,
  lateralSpeed, yawRate, wheelSpin, slipRatio, rearLift, …), the public
  API (`applyControls`, `brakeLock()`, `scrub()`, `wheels()`,
  `stopSliding()`, `reset()`; `torqueAt`, `DriveValues` re-exported for
  older imports) and the ORDER of the steps each tick;
  the physics itself = pure functions in `game/cars/physics/`, one module
  per part (below; `constants.ts` = G 9.81; `kartConstants.ts` = what a
  kart works out from its own values alone — a / b, static axle loads,
  the front tyre's curve, rolling force, sin wheelLock, mean track,
  the brake clamp, the full-pedal braking, brakeLock, the reverse brake cap — ONCE per kart class, the first time
  a kart of it asks, reused for the life of the process (Robin
  2026-11-14: "static values calculated once per build"); a kart's values
  must not change after that — scripts/sensitivity.ts builds a class per
  tried value). `physics/SYMBOLS.md` = the
  symbol chart (every short math name: meaning, unit, sign, files; signs
  + = right / forward / turning right). Names are spelled out; only
  standard math / physics symbols (κ, α, δ, ω, Fx, Fz, μ, dt, v) stay
  short. `npm run -s physics-trace [-- <src dir>] > out.txt` dumps every
  state field each tick as exact doubles → `cmp` old / new = proof a
  restructure changes nothing.
- Order each tick (`Car.applyControls`): forward (speed > 0, or standing
  without S alone) → `slide`; otherwise reverse → `longitudinal`. Then
  the steering wheel → wheel angle (steering), then `slide` or
  `stopSliding()` + `steer`. `slide`, per substep (8): axle loads (loads)
  → inner rear lift → front tyres' slip angles + side forces (tyre,
  Ackermann) → rear: κ from the axle's spin + slip angle → Fx, Fy (tyre)
  + the local dFx/dκ → rolling + drag (resistance) → the axle's spin step
  (rearAxle: drive from drivetrain, brake + lift-off) → lock flag, spool +
  outer-brake moments (rearAxle) → lateralG / longitudinalG / grip shares
  → longAccel lag (loads) → the body (chassis)
- tyre (`physics/tyre.ts`: slip + load → force = the grip budget). Front
  of Hyrkart270cc (`slip.frontTyreData`, 2026-12-09), Hyrkart390cc and
  Racingkart125cc (2026-12-10, step-out.md 6h: the source is a racing
  kart; Racingkart peak ~5.3°): `frontKartTyre` =
  the fastest-lap kart front tyre's MF 5.2 lateral shape (C 2.13, E 0.8,
  stiffness from pKy1/2/4 at the kart's static front wheel load, D =
  gripG × load) → peak ~4.9°, 83 % at 13°, 69 % at 20°: overdriven, the
  kart PUSHES (the old curve kept 96 % at 13° → at gripG 1.45 the kart
  spun once the inner rear was fully up); peak in
  `kartConstants.frontPeakSlipDeg` (the lap bot). HyrkartCentralen (until
  checked against real laps): side force only, Pacejka Magic Formula F = peak × sin(C × atan(B × α)):
  most grip (gripG × axle load) at `peakSlipDeg`, less beyond, `slideGrip`
  of it when fully sliding (C from sin(C × 90°) = slideGrip, B puts the
  peak at peakSlipDeg) → steering too much at speed UNDERSTEERS (40 km/h:
  tightest at ~20 % steering on the rental karts, ~30 % on the Racingkart;
  full lock ploughs). peakSlipDeg / slideGrip per kart: rental 8° / 0.75,
  Racingkart 6° / 0.7 (with frontTyreData peakSlipDeg is for the steering
  aids only; slideGrip is the rear's sliding share). Each front wheel its
  own slip angle (`wheelSlip`, Ackermann) from its OWN speed along the
  nose, vx − r × y (y = its place across the kart, ± front track / 2;
  2026-12-10, step-out.md 6b: without it the two Ackermann wheels fought
  at big lock / low speed — hidden while both carried the same load), and
  its own load (axle half ± caster jacking's diagonal transfer, loads) →
  its own peak (load sensitivity). Rear: TMeasy
  (Rill) combined slip, per wheel at half the axle load (computed once,
  doubled) — ONE grip budget per tyre: braking, gas and turning each take
  a share, no priority; over it → the tyre slides (lock / wheelspin / past
  the peak). κ and tan α normalised (ŝx, ŝy), one curve on the combined
  slip s (initial slope dF0 → peak FM at sM → two parabolas → sliding FS
  at sS, FS beyond), each value blended by the slip direction φ; Fx = F
  cos φ, Fy = F sin φ. Equations: no primary Rill text readable; two
  agreeing codes, carpy TMEasy.py (4ca50f1) and uwsbel
  low-fidelity-dynamic-models 18dof/dof18.cpp (992faca); Chrono
  ChTMeasyTire. Values: the curve SHAPES (slopes, κ / α of the peaks, the
  locked Fx) from the kart tyre data in the open-source fastest-lap
  project (github.com/juanmanzanero/fastest-lap commit 0660208,
  roberto-lot-kart-2016.xml, rear tyre, MF 5.2, Fz0 896 N; its only
  reference is Lot & Dal Bianco 2016 — fitted / copied / guessed unknown):
  κ at the peak 0.094 / 0.107 / 0.123 at 627 / 896 / 1165 N; tables every
  20 N to 3000 N, built once; side input sin α instead of its tan α
  (identical < 10°); the shape factors Bx / By per wheel load from tables
  every 1 N, linear between (2026-12-16, Robin "D2": ~1e-7 relative,
  braking suite unchanged; formulas outside 0–3000 N). The front kart tyre
  takes tan α straight from the wheel's velocity (`forceTan`, "D1": no
  atan → tan round trip; α only for the output). Peaks ours: gripG × load both ways (μx = μy, braking-
  strength.md 1), with load sensitivity (loads). Sliding Fx = the data's
  locked (κ = −1) share of the peak; sliding side grip = `slideGrip`
  (Robin 2c — the data's 0.57 read at 45° is past any fit); sxS = syS = 1
  (estimate: fully sliding at κ = −1 / tan α = 1; the data falls faster
  past the peak — that fit NOT taken, 2e / 2f). Slips use ≥ 1 m/s
  (`slipSpeed`). The front stays lateral-only (no front brakes)
- kerb (`physics/kerb.ts`, 2026-12-13, plan `.claude/tasks/kerbs-physics.md`):
  wheel heights on a raised kerb (`Track.kerbHeightAt`, `Car.kerbDiagonalAt`
  each tick) → frame warp → diagonal load (onto the inner front: the front
  wheels' jacking split; off the inner rear: `innerRearLift`'s
  `extraRear`); `kerbInnerFront` / `kerbInnerRear` (N, output). Kerb grip =
  asphalt (1.0, Robin) — the research and sources:
  `.personal/vector-tracks.md` "Kerbs" → "Kerb grip vs asphalt". Rear grip
  PER WHEEL since 2026-12-13 (phase D): inner rear = half the axle ×
  rearLift (0..2), outer = the rest, each its own peak + TMeasy force
  (spool / outer push unchanged) — a light inner rear (roll, jacking, a
  kerb) now loses rear grip
- loads (`physics/loads.ts`: the axle and wheel loads). Static by the
  CoG's place (`rearShare`). Weight transfer m·a·cgHeightMeters/L
  (Beckman, The Physics of Racing 1) from the ACTUAL acceleration along
  the nose (rear tyres' Fx, front scrub, rolling, drag; no cap, braking-
  strength.md 1f), lagged `TRANSFER_SECONDS` 0.08 (`longAccel`; no
  suspension, but the frame flexes — an instant shift feeds back on
  itself) → braking unloads the rear = the braking tyres (rear-only
  brakes), so turning hard on the brake brings it round. `cgHeightMeters`
  0.23 / 0.25 / 0.29 (Centralen / 270cc / Racingkart, estimates from
  Mihalić 2023's 0.32 m for 80 + 50 kg). Inner rear lift (`rearLift`,
  1 = down, 0 = lifted, over `liftSeconds`) = roll (|lateralG| × m·g ×
  cgHeight / mean track, rear static share) + caster jacking
  (`loads.jackingTransfer`: `SlipValues.jacking` × inner static load ×
  sin|δ| / sin wheelLock; 270cc / 390cc 0.25 since 2026-12-11 (from the
  caster geometry + a measured racing frame: 0.19–0.34,
  `.claude/tasks/kart-parts-frontend-research.md`; the old calibrated 0.5
  spun clean turn-ins at gripG 1.55), Centralen 0.5 (calibrated, plan
  `.claude/tasks/braking-spin.md` 2026-11-11), 0 Racingkart; a Racingkart > 0 makes
  it spin, step-out.md 6h). Caster jacking is DIAGONAL (2026-12-10,
  step-out.md: four-corner statics on a stiff frame): the inner front
  gains, the outer front loses rear × rearTrack / frontTrack (capped at
  half the axle) — each front wheel its own peak; the uneven front loses a
  little total grip (load sensitivity), which keeps a rental kart pushing
  at big lock (HAIRPIN) ÷ the inner wheel's load
  (roll alone lifts it fully only past ~2 g: in a kart the steering does
  it, in slow corners; braking unloads the rear → it lifts sooner).
  Lift check 2f: moved share 0.21 / 0.42 / 0.56 at 0.4 / 0.8 / ~1 g
  (rental) — no source supports less. Tyre load sensitivity
  (`tyre.peakGrip`, `SlipValues.loadSensitivity`, Pacejka pDy2): peak =
  gripG × load × (1 + pDy2 × (load − static) / static), front per axle,
  rear per wheel at half the axle load (per-wheel loads with the lift
  were rejected, braking-spin.md); rental −0.10, slicks −0.15 (estimates:
  no kart data; Milliken −0.12, FSAE 10" −0.15; plan
  `.claude/tasks/lift-off.md`)
- rearAxle (`physics/rearAxle.ts`: the rigid rear axle — spool, no
  differential; rear-only brakes, all three karts). ONE spin state ω for
  both wheels (`wheelSpin`, rad/s, ≥ 0): one wheel locks = both lock — as
  TORCS simuv2 wheel.cpp (torcs.sourceforge.net/api/wheel_8cpp_source.html).
  Axle inertia 0.2 kg·m² (fastest-lap project's kart, axle_car_6dof.hpp
  :166). Slip ratio κ = (ωr − vx) / max(|vx|, 1 m/s) (`slipRatio`, − =
  braking, −1 = locked). Spin step per substep (`spinStep`): I·ω̇ = drive
  − brake·sgn ω − r·Fx, semi-implicit, linearised with the tyres' LOCAL
  dFx/dκ (finite difference, ≥ 0 = the linearly implicit Euler Jacobian;
  the slope at κ = 0 acted as extra axle inertia past the peak, 2e / 2f)
  and the kart's own Δvx this substep (without it: fake inertia, −0.03 g;
  2a) → stable at any speed. Brake clamp (TORCS wheel.cpp :408–413): the
  brake only stops ω, never reverses it. Brake + lift-off act on the axle;
  the tyres decide what reaches the road. Locked (`rearLocked`, `isLocked`)
  = κ ≤ −0.5 while moving forward (estimate: well past the peak) — tyre
  marks, scrub, incident logs. The lock isn't instant (the axle has to
  stop): full brake ≈ 0.03–0.05 s on every kart (straight from 60 km/h
  or 50 km/h with steering, 2026-12-10; before the brakes part 0.05–0.17
  s). `brakeLock()` (`lockingBrake`) = the brake at which the rear locks
  with the gas up, analytic: straight, the axle's peak Fx under the
  transfer its own braking makes, + slowing the axle with the kart (I·a /
  r), − lift-off, ÷ the full pedal's torque at that speed (brakes); the
  LOWEST over 5 km/h → top (kartConstants: drag moves load forward at the
  top, the pads bite more as the disc slows; the engine's inertia
  through the gearing, `rearAxle.axleInertia`) → e.g. 270cc ≈ 0.49
  (exact values: `GET /api/karts` kartSpecs, below; they move with every
  grip / brake change). The lock pedal falls a little as the kart slows
  (e.g. 270cc ≈ 0.52 at 60–80 km/h → ≈ 0.49 near standstill): brake hard
  at speed, ease off as it slows. `rearAxle.straightBrakingLimit` = the
  same peak-grip loop alone → its deceleration, the lowest over the same
  speeds = `kartConstants.maxStraightBraking` (an outcome, quasi-static). Spool moment
  (`spoolForce`): both wheels at one speed, the ground under them differs
  by r × track → a moment against the turn ∝ 1 − u² (u = share of the
  inner load moved across = 1 − rearLift; Milliken, Race Car Vehicle
  Dynamics ch. 20), at most the inner wheel's grip. Outer-rear brake
  moment (`outerBrakeMoment`) = the tyres' −Fx × u × rear track / 2:
  braking against the turn, and (2026-12-08, the "gas push") drive INTO
  it — each wheel's Fx follows its own load, so the loaded outer rear
  drives more (oversteer on the gas; Lot & Dal Bianco 2016) — rolling AND locked (each wheel's force
  follows its own load, sliding friction too; Milliken ch. 20, Lot & Dal
  Bianco 2016; 2f — the old "none while locked" made the kart hold, then
  snap). Reverse keeps the old force rule (`reverseBrake`, no spin state;
  the brake = its torque at ω = 0 ÷ wheel radius): brake + lift-off at most `rearBrakeLimit` = μ·g·rear share / (1 + μ·h/L),
  asking more → slideGrip × it (`rearBrakeLimit` also used by
  scripts/laptimes.ts)
- brakes (`physics/brakes.ts`, every kart has `brakes: BrakeValues`;
  plan + sources `.claude/tasks/kart-parts-brakes.md`, 2026-12-10, the
  first kart part): a hydraulic rear disc brake built from its parts.
  Pedal 1.0 = the DRIVER's full foot force, `DRIVER_FOOT_FORCE` 800 N
  (estimate; seated car drivers 592–1241 N, no kart measurement), the
  same in every kart → a light kart with a strong brake locks at a light
  pedal. Clamp per side (`fullClampForce`, once per kart class) = foot ×
  `pedalRatio` × caliper piston area (one side) ÷ master cylinder area;
  torque (`brakeTorque`) = 2 faces × μ × Stribeck(rubbing speed ω ×
  padRadius) × pedal × clamp × `padRadiusMeters` → `rearAxle.spinStep`
  (and reverse at ω = 0). Pad μ = Ferodo Kart Attack KA 0.39 (`FERODO_KA`,
  maker chart, at the only measured kart disc temperatures 139–172 °C,
  Vroomkart 2016) — held there: NO disc temperature, heating, cooling or
  fade (Robin 2026-12-10: "constant optimal braking window"; agents
  don't see temperatures; a full temperature version was built and
  measured, kept out). Stribeck: μ × (1 + 0.108·e^(−v/5.5 m/s)) on the
  rubbing speed = +5 % at 20 vs 80 km/h (estimate, centre of the pad
  data's 0–10 %). New pads and discs always (no wear). Hardware: rental
  karts share `SODI_RENTAL_BRAKES` (`gokarts/sodiRentalBrakes.ts`, each
  kart a copy): TEKNEEX F15 values BORROWED from Sodi's racing karts
  (master Ø19, 2 × Ø25 per side) — the SR5 / RT8 / RT10 / RSX2 brakes
  aren't published (Robin asks Sodi / Karting Genk for the RT10's);
  pedal ratio 3 and pad radius 0.072 m estimates. Racingkart: OTK BSD
  (master 2 × Ø13 together, caliper Ø34.5 per side, disc 206 × 16), pad
  radius 0.085 m estimate. Full pedal at top speed (`kartConstants
  .fullBrakeDeceleration`, `Car.fullBrakeDeceleration()` — the scripts'
  braking plans; replaces `brakeDeceleration`): Centralen 1.26 g, 270cc
  1.43, 390cc 1.31, Racingkart 2.53 g; lock line pressure 270cc 37 bar,
  Racingkart 21 bar (AiM Lonato 2008, a Birel: best braking at ~8–28 bar)
- drivetrain (`physics/drivetrain.ts`, every kart has `drive:
  DriveValues`; plan + sources `.claude/tasks/analog-pedals.md`, Gillespie
  ch. 2–3): pedals `forward` / `backward` / `brake` are 0..1
  (`toCarControls`: true / false → 1 / 0). Full-gas pull (`fullPull`, N)
  = min(torque × ratio × η / r, power × η / v) (torque =
  `torqueAt(torqueCurve, rpm)` from engine rpm = v / r × ratio, linear
  between the maker's points, held outside them; no curve → flat
  `torqueNm`; plan `.claude/tasks/torque-curve.md`). Forward (`slide`):
  the drive on the rear axle (`axleDrive`) = gas × fullPull at the WHEEL
  speed (ω·r: the engine sees the wheels), cut by the governor / limiter
  / rev limit on wheel speed at maxSpeed; it spins the axle, the tyres
  decide what reaches the road (past the budget: wheelspin). Gas and brake
  act together on the Racingkart; the rental karts have Sodi's anti
  gas/brake (`antiGasBrake`, `Car.pedals()`, 2026-12-10, plan
  `.claude/tasks/anti-gas-brake.md`; sodikart.com: "prevents the driver
  to accelerate and to brake at the same time", SR5 / RT10 / RSX2): any
  brake > 0 → the engine gets no gas and no reverse (lift-off / regen act
  as with the gas up); the controls stay as sent (HUD GAS bar, incident
  logs show the foot). Reverse does nothing while the kart rolls forward (none
  of the karts reverses while rolling: the 270cc has none, the Centralen
  backs up from standstill; Robin 2026-11-13) — S alone coasts; standing
  with S and no gas → reverse (`Car.longitudinal`: the same pull
  backwards, gas wins over reverse, capped at −maxSpeed / 2, `governed`).
  Lift-off braking (`liftOffForce`, `liftOffG`, full with the gas up, gone
  at 10 % gas, `LIFT_OFF_FADE`; Rotax only above 35.6 km/h) brakes through
  the rear axle. Engine + centrifugal clutch (`physics/clutch.ts`,
  2026-12-11, plan `.claude/tasks/kart-parts.md` "Next part: the
  engine"; 270cc + 390cc, `drive.clutch` + `drive.engineInertia`): the
  engine spins on its own (`Car.engineSpin`, rad/s at the crank;
  `clutchLocked`); the shoes grip ∝ ω² − ω_engage² from `engageRpm` to the
  engine's full torque at `lockRpm` (Honda's 2:1 reduction: 1800 / 2200
  rpm ≈ 26 / 32 km/h on the 270cc; idle 1400). Locked (`clutchStep`) =
  one inertia, the axle + engine × gearRatio² (`rearAxle.axleInertia`;
  0.02 / 0.03 kg·m² at the crank, estimates) while the clutch can pass
  what that takes; else slipping, each side on its own; the throttle
  closed (gas up, or any brake on the anti gas/brake) → the engine's
  friction (`frictionNm` 2.5 / 3.5, estimates) brakes it, through the
  clutch while locked; below ~26 km/h the clutch lets go and the engine
  idles → back on the gas it has to rev up and the clutch grab first (the
  bog Robin describes when braking too much). Without `clutch` (Centralen,
  Racingkart) the drive goes straight on the axle as before. Derived values are computed in the kart files from their
  inputs (plan `.claude/tasks/kart-values.md`): mass = `weight` +
  `driverKg`, `gearRatioAt(rpm, km/h, r)` (rental karts: 4000 rpm at 60,
  4500 rpm at 80), `speedAtRpm` (Rotax clutch 4000 rpm → 35.6 km/h); a
  kart has EITHER a flat `torqueNm` OR a `torqueCurve`. Per kart (torque /
  power / ratio / CdA / Crr / lift-off):
  HyrkartCentralen 42 Nm / 10 kW / 3.657 / 0.55 / 0.02 / regen 0.1 g;
  Hyrkart270cc (GX270, Honda's curve 18.6 / 19.1 / 18.5 / 17.2 / 16.8 Nm
  at 2000 / 2500 / 3000 / 3500 / 3600 rpm, then 15 / 9 / 9.5 Nm at 4200 /
  4800 / 5510 rpm fitted to the engine sound of Robin's Torslanda video —
  ~4850 rpm flat at the end of the start straight, 2026-12-11; no dyno
  source) curve / 6.3 kW / 3.778 (Sodi
  SR5: Honda 2:1 reduction + 27/51 belt → 80 km/h ≈ 5500 rpm, de-governed;
  was 3.085 = 4500 rpm until 2026-12-09) / 0.55 / 0.02 / 0, efficiency
  0.92, 153 kg (Sodi SR5) + 4.5 kg fuel + driver 75 kg (232.5 kg);
  Hyrkart390cc (GX390, Honda's curve 24.8 / 26.1 / 26.4 / 26.1 / 24.9 /
  23.4 / 22.6 Nm at 2000 / 2250 / 2500 / 3000 / 3250 / 3500 / 3600 rpm)
  curve / 8.7 kW / 44/14 (chain from the crankshaft, Sodi RT8 / RT10
  listings → 90 km/h ≈ 5160 rpm, de-governed) / 0.55 / 0.02 / 0,
  efficiency 0.92, 177.6 kg full tank (Karting Genk's rules) + 75 kg
  (252.6 kg); 0–60 10.5 s, top 89.5 km/h (Genk's GPS: 84 km/h at the end
  of the straight; the 270cc-shaped fall-off capped it at 81.5, so the
  390cc keeps Honda's curve + 8.7 kW);
  Racingkart125cc (Rotax, centrifugal clutch ~4000 rpm + chain) 21 Nm /
  22 kW / 77/13 / 0.45 / 0.018 / 0.05 g. Full gas 0–58 km/h: 5.8 /
  13.9 / 3.5 s, top 59.9 / 79.5 / 114.2 km/h (270cc since 2026-12-11,
  engine part: 0–58 11.4 s, 0–70 19.0 s / 238 m, 79.6 km/h after a long
  straight — 71–72 km/h at the end of Torslanda's; 390cc 0–60 10.5 s,
  0–80 17.5 s) (measured 2026-11-13 / -14;
  before the axle spin 5.5 / 13.3 / 3.3 s, 60.0 / 73.3 / 115.0 —
  the axle spins up, the governor reads wheel speed);
  part gas settles (no fixed acceleration)
- resistance (`physics/resistance.ts`): rolling Crr·m·g + air ½ρ·CdA·v²
  (ρ 1.225); in `slide` only while moving forward; also reverse and
  `brakeLock()`
- steering (`physics/steering.ts`, `Car.applyControls`, shared by every
  car): `controls.steering` is -1..1 (keyboard A/D → ± the App's steering
  aid; agents clamped, not a number → 0, in `FormulaiServer.toCarControls`).
  The car works in DEGREES: `steeringAngle` = steering × `steeringLock`
  (steering wheel, per side), `wheelAngle` = steeringAngle × wheelLock /
  steeringLock. Steering speed limit (`steeringRate`, °/s on the wheel,
  per kart; not set → jumps at once): steeringAngle turns towards
  controls.steering × lock at most that fast — every kart 360 (0 → full
  lock 0.25 s rental karts, 0.17 s Racingkart). Ackermann front
  (`frontWheels`, `frontTrackMeters` 1.05, estimate): each front wheel
  its own angle, both aim at one turn centre on the rear axle line.
  GameState sends steering normalised (steeringAngle / steeringLock =
  where the wheel IS) and wheelAngle in degrees. Per car (steeringLock /
  wheelLock / wheelbase / gripG): HyrkartCentralen 90/32/1.04/1.15 (Sodi
  RSX2 electric, Gokartcentralen Gothenburg), Hyrkart270cc
  90/32/1.07/1.55 (Sodi SR5 GX270, Göteborgs Gokartcenter Torslanda;
  gripG refitted 2026-12-11 with the engine part — one grip for both
  rental petrol karts: Genk 390cc bot 69.97 s vs the fastest amateur laps
  69.98–70.35; Torslanda 270cc bot 60.00 s vs the filmed ~59.5, kerbs not
  in the track yet; was 1.45 from 2026-12-09, fitted with a too-strong
  top end), Hyrkart390cc 90/32/1.07/1.55 (Sodi RT10 / RT8 GX390, Karting
  Genk; as the 270cc), Racingkart125cc 60/35/1.04/1.6 (Rotax 125 Max Senior, D5
  slicks; rear brake only). Values from the real
  karts where published, the rest estimates (sources in the plan). Reset
  → 0; completed cars keep the values. Self-aligning steering (caster)
  = its own later task (braking-strength.md 2d)
- chassis (`physics/chassis.ts`: the body). `slide` (every kart has
  `slip: SlipValues`; plan + sources `.claude/tasks/tyre-slip-steering.md`):
  dynamic bicycle model. The car has `lateralSpeed` (m/s) and `yawRate`
  (rad/s) of its own (+ = right); `speed` = the speed along the nose:
  turning hands it to lateralSpeed (+ vy·r), the steered front tyres pull
  it back (scrub, − front·sin δ); never below 0 while sliding — without it
  a 1–2 Hz full-lock wiggle reached 400–2300 km/h, fixed 2026-11-10 — and
  at most maxSpeed. 8 substeps per tick (`SLIP_SUBSTEPS`: the tyre forces
  are stiff). Below 3 m/s the slide blends into the kinematic model
  (fully below 1 m/s, Kabzan et al. 2019) → a stopped kart stands still.
  Reverse → `steer`: kinematic, turn rate = min(|v| / wheelbase ×
  tan|wheelAngle|, gripG × 9.81 / |v|), reversing turns the other way,
  pivot on the rear axle (`steer` shifts x / y so that point stays put);
  speed 0 → no turn; no spin (the real karts have no reverse gear).
  Measured before 2026-11-13 (load sensitivity, lift-off.md; not re-run
  since): big weaves scrub speed instead of holding a drift (held 2.7–2.9
  s → 1.0–1.5 s), high speed understeers
- Braking result (2026-11-13, `npm run braking-suite`, plan
  braking-strength.md): 64 PASS / 6 ≈ / 20 FAIL vs 54 / 10 / 23 before.
  2026-12-09 (270cc data front + gripG 1.45 + gas push): vs main 0 tests
  worse for the 270cc (270cc g-alarm limits 0.9 / 1.65 g); the Racingkart's
  P4 ≈ / P6 / COAST worse from the gas push — accepted until Genk.
  A lock with a little steering stays roughly straight below ~30 km/h;
  from ~50 km/h almost any steering brings it round (a self-aligning
  steering is the likely missing stabiliser, 2c / 2d). Trail braking:
  edgy but catchable, a caught slide costs speed (Robin, 270cc: "much
  better")
- Outputs (`slide`, last substep; `stopSliding()` zeroes them):
  `lateralG` (tyre side force ÷ weight, + = right), `longitudinalG` (the
  actual acceleration along the nose in g: rear tyres' Fx − rolling −
  drag − front scrub; the same one weight transfer uses, lagged),
  `gripFront` (|front axle force| ÷ its peak; force, not past-the-peak:
  ploughing at full lock shows ~0.9), `gripRear` (the WHOLE rear grip
  budget in use: hypot(Fx, rear side force) ÷ the rear peak — braking,
  gas and turning together), `gripFrontLeft` / `gripFrontRight` (each
  front wheel: |its side force| ÷ its own peak; Ackermann: the
  inner one usually higher; `tyreGrips()` = [FL, FR, gripRear, gripRear]),
  `tyreLoads()` (output only: front = `frontWheelShares` [inner, outer],
  the axle's share ± caster jacking, inner = the side the wheels point
  to; rear inner =
  loadShareRear × rearLift, outer × (2 − rearLift), inner = the side of
  lateralG, as rearAxleMoment's outer brake; the grip still takes half the
  axle per rear wheel), `slipFront` / `slipRear` (rad, the axle slip
  angles the tyre forces use; + = the axle moves right of its tyres, front
  vs the steered wheels; 2026-11-10, plan `.claude/tasks/slip-per-axle.md`),
  `slipRatio` (κ), `wheelSpin` (ω), `rearLocked`. GameState sends them
  normalised (`formulai/gameState.ts`, 4 decimals, -1..1 or 0–1): yawRate
  ÷ (gripG × 9.81 / max(v, 1 m/s)), slipAngle = atan(lateralSpeed /
  max(v, 1)) ÷ 90°, slipAngleFront / slipAngleRear = slipFront /
  slipRear ÷ 90°, lateralG ÷ gripG, longitudinalG ÷ gripG, lateralSpeed ÷
  maxSpeed, tyreGrip = tyreGrips() (replaced gripFront / gripRear
  2026-11-20), tyreLoad = tyreLoads() (all 1 in reverse). All 0 in
  reverse (`steer` untouched). centerAngle = `car.centerAngle` (set in
  updateDirection, same track direction as facing) ÷ 180°. Plan
  `.claude/tasks/gamestate-center-tyre-load.md`
- Methods: applyControls (the order above), slide (forward), longitudinal
  (reverse only: gas / reverse / brake / coast), steer (reverse),
  stopSliding, brakeLock, scrub, wheels, reset (reset places the car in
  its start grid box, `car.gridSlot`, see "Start Grid"; it is also the
  only way out of a crash)
- Position = current + velocity × deltaTime, not applied while crashed or
  colliding where it stands (see "Collision Detection"): velocity = speed
  along the nose + lateralSpeed to its right (`GameEngine.tickPlayer`;
  lateralSpeed 0 for `steer`)

## Collision Detection

- Against the track's stored outline (bezier rings → polylines + grid) plus
  the raced layout's tyre walls (0.6 m bands that close unused roads),
  `GameEngine.checkCarCollision` (one car against the track — despite the
  name). Cars don't collide with each other: they drive through one
  another
- Colliding (CRASH BY WHEELS since 2026-12-13, Robin; plan
  `.claude/tasks/crash-by-wheels.md`): a TYRE's outer edge off the track —
  the quad through the four tyres' outer sides (± half the wheelbase, ±
  half the track + half the tyre width; its corners off or its sides
  crossing the edge) — or the BODY touching a tyre wall. The body may hang
  over the grass, as a real kart's sidepods do (Torslanda's H2 apex kerb).
  Random spawns still check the whole body. "The track" = the DRIVABLE surface
  (2026-12-13, plan `.claude/tasks/kerbs-drivable.md`): the outline +
  every kerb's shape, raised and flat (`vector/drivable.ts`
  drivableGeometry: since 2026-12-16 ONE TrackGeometry = the outline ∪
  every kerb (Clipper union at 1e-6 px, each kerb simple by its own
  even-odd, overlapping kerbs stay kerb; a point of one shape on another's edge — an attached
  kerb node — is added to that edge first, else the rounding left a
  needle hole there that crashed wheels crossing the seam, 2026-12-16), sharing the layout's tyre walls;
  the union, the kerb rings and the kerb height grid are built once per
  track FILE and shared by every lobby's Track (load 1–4 ms after the
  first); vs the old two surfaces: 0 of 236 k near-edge points differ,
  rays ≤ 1e-5 px; a track without kerbs uses the outline geometry itself; kerbs may be ATTACHED to another kerb's side, `vector/kerbRings.ts`,
  `.personal/vector-tracks.md` "Kerbs"). Grass beyond a kerb = crash. The rays and sector lines use it
  too; `Track.castRay` (random spawn, bot scripts) and drawing keep the
  outline. Kerbs still drive like flat asphalt until the kerb physics
  (not deployed until then, Robin's D2)
- Response (2026-11-13, Robin: "once collided, collided until next
  restart"): a crashed car (`hasCollision`) is FROZEN — speed 0,
  `stopSliding()`, no physics, no steering, no reversing out — until
  `car.reset()` (restart / next stage) clears it. Agents must send
  `req:agent/restart` after a crash; Player mode: R / Reset. (Before: the
  car still ran its controls while blocked and could steer / pivot free.)
- Each tick (`tickPlayer`): `blocked` = crashed (hasCollision from the
  tick before) or colliding where it stands → no move; then `hasCollision`
  is checked where the car is AFTER the move — the same position as x/y,
  corners and rays, so a ray at 0 ⇒ hasCollision the same tick

## Ray Casting (AI Input)

- 12 rays: forward, forward-right, right, forward-left, left, back,
  back-right, back-left, then (2026-12-08, appended: 0–7 unchanged)
  forward-right 10° / 25°, forward-left 10° / 25° (`game/engine/rays.ts`,
  index = meaning; offsets 0, 45, 90, −45, −90, 180, 135, −135, 10, 25,
  −10, −25, + = right)
- Each starts on the car's body (`RAY_ORIGINS`): diagonals at a corner,
  straight rays at an edge middle; the narrow front rays (8–11) at the
  front edge middle with the forward ray — one fan that shows where the
  road ahead turns (`carPoint`, `game/engine/carBody.ts`);
  the App draws them from the same points (its own `app/src/engine/rays.ts` +
  `carBody.ts`, render only)
- Exact distance to the edge of the drivable surface (outline + kerbs,
  `Track.castDrivableRay`; 2026-12-13) or a tyre wall, capped at 1000 px; 0
  if the start point is off it
- Sent in GameState `car.rays`
- Debug draw ("Show Bounding Box", isometric only): opaque yellow, 1 CSS
  px with a 0.5 px dark outline, at every zoom (`Renderer.drawRays`)

## Sectors & Lap System

Plan `.claude/tasks/sectors.md` (2026-12-04). SECTOR LINES (were
checkpoints, same behaviour): route + lap check, many per layout. Track
JSON layouts: `sectorLines` (the old key `checkpoints` is still READ, both
serializers, until Robin has re-saved every track; the editor writes
`sectorLines`). MAIN SECTORS S1 / S2 / S3: per layout 2
`mainSectorLines` ({ pos, path, dir }, placed by Robin in the Layout tab)
end S1 and S2 — where the driving line passes within 10 m on that path +
dir (`Track.mainSectorEnds`, shares of the lap, sorted; not 2 / off the
line → thirds by distance). MINI-SECTORS: each main sector cut into equal
parts of ~`MINI_SECTOR_METERS` 50 (≥ 1, `Track.miniSectors`). Times =
the split times (lapSplits, 1/1000 of the lap) at their ends
(`formulai/sectorTimes.ts` SectorTimer, fed after every sample + at a
lap's finish): F1 colours fixed when a sector ends — `wr` faster than
the WR lap's splits there (not fast), `purple` session best (stage +
kart), `green` own best, `yellow`. `evt:view/frame.sectors` (SectorView,
the followed car): its main sector, S1–S3 and mini colours of this lap, mini counts per
main. As F1, THIS LAP only (Robin 2026-12-04): sectors not run yet =
null / grey; the lap just completed stays until the new lap's first
mini-sector (else S3 would end and vanish in one step). GameState: `sector` (1–3, 0 before the line, 3 completed),
`totalSectorLines` / `currentSectorLine` + the old `totalCheckpoints` /
`currentCheckpoint` (same values) until the agents have switched. HUD:
"Sector: 2/3". Editor (Layout tab, `SectorsTab`): "Add main sector (n/2)"
places a line on the driving line (dir = the route's there; off it → not
placeable), purple dashed, labelled "S1 | S2" / "S2 | S3" by where the
lap passes them; select / drag along its path / Delete; list section
"Main sectors" with S1–S3 lengths; Duplicate copies, Reverse flips them.
Viewer (`FastestLaps`): the Live delta rows are an F1 TV timing tower
(place in the list, a stripe in the car's 3D colour — `LapDelta.color`,
NAME in caps + client, the delta; the followed row inverted, white; a scroll box, max 420 px, that keeps
its position through the redraws — only its rows are replaced — and
keeps the followed car's row + sectors in view, scrolling as little as
needed; scrolled by hand — wheel, touch, scrollbar — it stays there 10 s
after the last scroll, `SCROLL_HOLD_MS`; a row click follows at once); under
the followed row three columns S1 / S2 / S3: the box in its colour (this lap
only, "–" not run yet, the sector it is in outlined) over that sector's
minis stretched to the box's width (grey = not yet); `wr` = a white bar
under the box / block (WR pace in the delta: the value underlined).

- Sector lines per layout; the list order IS the lap order (start first).
  Each sits on a path (main loop or a connector road) with a direction
  (`dir`); its line runs across that road to the outline edges (or a tyre wall)
- Car front point checked against sector lines
- Loop layout: lap = all sector lines + back over the start line.
  One-way layout: reaching the finish ends the stage
- Lap clock runs from crossing the start line until the stage is complete
- Times tracked per lap and per stage (Player keeps them in SECONDS)
- completedMeters (GameState `track.completedMeters`): Track builds the
  centreline route at load (`buildRoute`, one leg per sector line gap).
  Counts from the spawn: first the lead-in (`Track.leadIn(carLength,
  gridSlot)` = the spawn's distance to the start line ALONG THE ROAD,
  `Track.behindStart`, cached; lap 1 only, the centre measured the same way
  while behind the start line), then
  `GameEngine.updateCompletedMeters` projects the car CENTRE onto the current
  leg (`currentSectorLine - 1`) each tick, searching 10 m ahead of the best
  point; only goes up, clamped at the leg end until the next line is
  crossed. The line counts the car FRONT (isPointBetween tolerance), so the
  centre is ~2 m before it at the switch: until it moves on along the new
  leg (`routeSample === 0`) the previous leg's last 5 m are searched too
  (`nearestOnLeg`; a loop's new lap → last leg of the lap before) → no jump
  or pause. Loop adds laps × route length. Completed → lead-in + full
  distance, then stops. Restart / resetStage → 0 (`Player.resetMeters`)
- lapDistance (GameState `track.lapDistance`, 0–1, 4 decimals):
  `Player.lapDistance(track)`, derived (no state) — 1 − (completedMeters −
  lead-in − lapsCompleted × route length) / route length, clamped. Counts
  from the start line only: 1 until the centre is past it, only goes down,
  a new lap starts at 1; stage completed → 0 (checked first:
  completedMeters = lead-in + laps × length there); no route → 1
- Lap records (per lobby, while it runs; plan `.claude/tasks/lap-records.md`):
  `Lobby.recordLap` on the engine's `lapCompleted` (one-way: the run) —
  the world record per track + layout id + kart class (`recordStore.
  offerLap`, S3 records/, survives restarts; not in fast lobbies) and the
  session best per stage + kart class. THE SERVER CHOOSES what a viewer
  sees: `evt:view/times { stage, kart, session, wr }` for its stage and the
  followed kart (`Lobby.view`), sent when that differs from what it has
  (`Viewer.timesSent`); `wr` null = none yet, left out in a fast lobby.
  The App only draws it (`FastestLaps`, F1 style: white "WR" label (dark
  text, a dark WR bar under it) + white "SESSION" label, m:ss.mmm, CAR in caps
  + client; both rows alike; click a row → its sectors under it, each on its own, remembered in localStorage: WR = its S1–S3 times in grey boxes; SESSION = the session best's S1–S3 + minis against the WR lap — `wr` faster (white bar), purple equal, yellow slower, grey without a WR; `evt:view/times.wrSectors` / `sessionSectors` (RecordSectors), worked out by the server, `sectorTimes.ts` wrSectorTimes / sessionSectors), while the frame's followed stage + kart match. Hidden in Player mode
- Live delta (`formulai/lapSplits.ts` SplitRecorder): split times = a
  lap's time at every 1/1000 of it (`Player.lapDistance`), sampled after
  every step, a fresh list per lap / restart / stage. The session best
  keeps its splits (memory); the WR its splits in S3 (`splits`, one line
  in the file, never sent to the App; a WR without them → no fallback).
  Delta = the car's time at the last point it passed − the reference's
  there; reference = session best's splits, else the WR's (not fast);
  null ("–") outside a timed lap (before the line, crashed, paused,
  finished) or with no reference. `wrPace` = the projected lap (the
  reference lap's time + delta) beats the WR — one reference, so WR pace
  ⇒ ahead of the session best (never white + underlined; 2026-12-03,
  was "ahead of the WR's splits", which two different laps can break).
  `evt:view/frame.deltas` (`LapDelta[]`, `Lobby.deltas`: the watched
  stage + followed kart, sorted ahead first, "–" last; [] to Player
  mode). App (`FastestLaps`): collapsible "▾ Live delta" (open / closed
  in localStorage), green ahead, white behind, grey "–", underlined on
  WR pace, ▶ + bold the followed car; a row click (pointerdown — rows
  are redrawn 10/s) → `follow: { car }` (`LobbyViewerView.followCar`,
  the Follow dropdown's "Cars" group)

## Sessions

Sessions are JSON objects in the bucket (`sessions/<file>.json`; the
Space is the source); all alike — any can be saved over or deleted in
the session editor (TrainingOne too; Player mode needs it). Loaded at start (`loadGameFiles`) into `SESSION_REGISTRY`;
a lobby builds its own `Session` from one (by name, or a whole session
sent in `req:lobby/create`, validated like a file).

```typescript
// S3 sessions/<stem>.json
{
  name: "TrainingOne",            // id (lobby/protocol value)
  displayName: "Training One",
  cars: ["HyrkartCentralen"],     // kart classes you may join with
  mode: "race",                    // optional: "training" (default) | "race"
  stages: [
    { track: "Torslanda", layout: "Training 1", laps: 1 }, // layout by name (or id)
    { track: "Jarfalla", laps: 3 },                        // no layout → first layout
  ]
}
```

- `track` is the track file's `name` (e.g. "Torslanda", "Jarfalla",
  "Lulea Kallax" — names may contain spaces; file = snake_case stem,
  lulea_kallax.json).
- One-way layouts end the stage at the finish, so `laps` is effectively 1.
- Current layouts (README "Tracks and layouts" has the full table):
  - Torslanda: GP (loop), Training 1–7 (one-way)
  - Jarfalla: GP, GP Short (loops), Training 1–2 (one-way)
  - Lycksele, Lulea Kallax, Skovde: GP (loop)
- TrainingOne (9 stages) = Torslanda Training 1–7, Jarfalla Training 1–2
  (1 run each). Player mode races it.
- TrainingEndless (5 stages) = 5 laps each: Lycksele GP, Lulea Kallax GP,
  Skovde GP, Torslanda GP, Jarfalla GP (endless when an agent joins with
  `repeat: true`).
- Both: training mode, cars HyrkartCentralen, Hyrkart270cc, Racingkart125cc.
- `layout` matches a layout id first, then its name; an ambiguous name
  skips the stage with a warning.
- Invalid files are skipped with a console error (unknown car class, empty
  stages, bad laps, bad mode, old "Name::layoutId" form). Stages whose
  track is missing or has no outline are skipped with a warning.

Progress (`SessionProgress`: current stage, stage flags, announced):
- **training** (default): each CLIENT (agent / player) has its own
  progress (`Lobby.progressFor`, kept after it leaves → a rejoin continues
  there; a new client starts at stage 1). Clients can be on different
  stages at once; a car only meets cars on its own stage.
- **race**: one shared progress (`LobbyGame.progress`) for the lobby.

Stage flow:
- Player mode (`autoAdvance` lobby, engine 'player' mode): a finish flags
  the stage completed and advances.
- Agents: `req:agent/nextStage { completed }` (false = skipped, any time)
  → `Lobby.nextStage` → `GameEngine.nextStage(progress, completed)`:
  training moves ALL of that agent's cars; race moves every car. Only the
  agents on that progress get `evt:agent/stage`. A car that completed the
  stage is removed from the track (not drawn; no physics/controls; values
  kept from the finish tick) until restart or nextStage respawns it.
- Session completed (`isCompleted()`, GameState `session.completed`) = every
  stage flagged `true` → `evt:agent/completed` / `evt:player/completed` to
  the clients on that progress. Completed: `nextStage` only stores the flag.
- `SessionProgress.advance()` picks the next stage. Repeat: always the
  next in order, the last → stage 1 (flags ignored; 2026-11-28, Robin).
  Once through: the next after the current that isn't completed,
  wrapping around (skipped stages replayed, completed ones never redone;
  only the last skipped → it again, fresh);
  every player on it `enterStage`s it fresh (resetStage) + new grid.
  Every stage completed: no repeat → the session ends (e.g. TrainingOne,
  skip 3 and 7: 1…9 → 3 → 7 → end). Repeat: never completed.
  completedMeters stays per stage.
- Repeat is the CLIENT's, not the session's (sessions have no `repeat`; an
  old one in a file is ignored): `SessionProgress.repeat` (default false),
  set by a training client's `req:agent/join { repeat }`
  (`Lobby.progressFor(ownerId, repeat)` when its progress is made; a rejoin
  keeps it; `res:agent/join { repeat }` = the one used). Race lobbies and
  Player mode: always once through.
- Restart: `req:agent/restart { cars: [{ carId, startPosition?,
  startSpeed?, controls? }] }` (only your own listed cars; breaking since 2026-11-21,
  was `{ carIds }`; `controls` 2026-12-03: set at once in `Lobby.restart`,
  also with an input delay; not set → the last ones) / `req:player/restart` (R / Reset button, always the
  grid) → `LobbyGame.restartCars` → `Player.resetLap(RestartStart)`:
  completedLaps, completedMeters, lap times, sector lines → 0
  (stage.completed false again), car back to its grid box; keeps the stage
  clock. Nobody else is touched. After the next step the agent gets
  `evt:agent/restarted { carIds }` (state is real then). Per car (plan
  `.claude/tasks/restart-position-speed.md`): `startSpeed` 0..1 of
  maxSpeed (clamped, default 0; rolling straight, the rear axle starts at
  road speed) — at a random place only: in the grid box (chosen or the
  one-way fallback) always 0. `startPosition` 'grid' (default; anything else too) /
  'random' = `Track.randomSpawn`: evenly along the route, then evenly
  across the free road (castRay left / right − half the car width),
  facing the direction of travel (centreline point → 1 m on); colliding →
  tried again (20, then the grid). Loop layouts only: one-way → the grid
  box (could never finish). Nothing counts until the start line
  (sector lines only check line 0 while currentSectorLine is 0; lap clock
  starts there); `stage.randomStart` → `Player.leadIn` = `randomLeadIn`
  (route length − the spawn's place on the route = spawn → start line;
  completedMeters counts it along the route from the spawn,
  `toStartLine` with routeLeg / routeSample from the spawn, forward only,
  then on as normal — no jump; lapDistance consistent; Robin 2026-11-21:
  "count completedMeters as normal even with a random pos") and
  `updateDirection` follows `nearLeg` from the spawn leg, moving on to the
  next / previous leg (`nearOnNeighbourLeg`) until the line. Not
  remembered: a plain restart / new stage → the grid.
- Pause (2026-11-17, `.claude/tasks/pause-cars.md`): `req:agent/pause` /
  `req:agent/resume { carIds }` (own cars only, batch; no answer) →
  `Lobby.setPaused` → `Player.paused` (on the Player: restart / nextStage
  keep it; a rejoin's new Players start unpaused). `tickPlayer` returns
  before `tick++`: no controls, physics, clocks, rays, sector lines —
  every value kept, resume carries on exactly. Paused cars are left out
  of `evt:agent/state`; a resume sets `Owner.stateNow` → the state after
  the next step, the stateMs schedule from then. `req:agent/resume
  { carIds, stateMs?, inputDelay? }` (2026-12-03): a new interval / input
  delay (agents resync after a latency check while paused) — validated as
  in join (bad → evt:system/error, nothing resumes), set only when a car
  resumed, kept in the token's record for a rejoin. Pause keeps the cars'
  queued controls (moved on by the paused ticks at the resume). Fast lockstep unchanged
  (all paused → `cars: []`, still answered). `RenderCar.paused` → the
  App draws the body grey (`Scene3D`, `PAUSED_CAR_COLOR`); a viewer
  following a client skips paused cars like crashed ones.
- Tick: each client counts its own (`Owner.tickBase` in `Lobby`): the
  state's `tick` is 0 at the first step after its join / rejoin / a restart
  (that step's state is the one `restarted` follows). The lobby's own
  `LobbyGame.tick` stays inside (viewer frames, fast lockstep: `answered`
  adds the base back; the base only changes at a step).
- Joining: the race starts at the first join; a car joining a running race
  starts its progress' stage in the lowest free grid box on that stage. The
  last one out pauses the lobby; the next join: race → stage 1 again;
  training → each client where it was.

Lobbies (server, `FormulaiServer` + `Lobby`):
- Created with `req:lobby/create { session, autoAdvance?, fast? }` (App:
  `/lobby/create`, `/session/editor`, Player mode). Id = 6 hex chars.
- An agent's token (`res:agent/join`) rejoins as the same agent with the
  same carIds (`req:agent/rejoin { token, stateMs? }`, not set → the
  old stateMs); a dropped connection's cars leave at once.
- Deleted when nobody drives or watches for `EMPTY_LOBBY_SECONDS`; a
  single-player lobby as soon as its player is gone. Tokens die with it.
- Or deleted by hand: `req:lobby/delete { lobbyId }` (anyone; App:
  Delete on `/lobbies`, with a confirm) — only when no agent / player is
  in it (`Lobby.isEmpty`; viewers don't count, they stop watching).
  Sweep and request share `FormulaiServer.deleteLobby`.
- Fast training (`fast`): lockstep (see Game Loop); agents only.

Key methods: `progressFor()`, `nextStage()`, `stageInfo()` (Lobby);
`stage()`, `isCompleted()`, `advance()` (SessionProgress);
`chooseCar()` (Session); `addPlayer()`, `restartCars()`, `step()` (LobbyGame)

## Start Grid

Boxes behind the start line (`game/tracks/vector/grid.ts`; the editor has
its own copy in `app/src/tracks/vector/grid.ts`):
- Per track (`TrackJSON.grid`, `GridSettings`, metres; omitted =
  `GRID_DEFAULTS` go-kart): `gapM` start line → front of box 1 (1),
  `rowM` box to box alternating sides (3), `columnM` between the column
  centres (3), `boxLengthM` × `boxWidthM` (2 × 1.2, the OUTSIDE of the
  painted box), `staggered` (true; false = side by side, rows 2 × rowM).
- Per layout: `gridSlots` (≥ 2, default 2), `gridPole` ('left' | 'right'
  seen in the direction of travel, default 'left'). Set in the editor's
  Layout tab ("Start grid" section in the bottom-left list).
- Boxes follow the road BACKWARDS along the start sector line's path
  (`startRoad`: a closed path wraps, an open one stops at its entry end) —
  may sit in a curve. `gridSlots()` → box front-middle + angle + `back`;
  `gridLines()` → the painted lines (front straight across, sides along
  the road, nose-to-tail boxes join into one line per column).
- Spawn: `Track.spawn(carLength, slot)` = car front at the box front.
  `GameEngine.assignGrid` (engine start, after nextStage, restartSession;
  per progress): players shuffled, `car.gridSlot = i % boxes` (more cars →
  round again from pole). A mid-race join → the lowest free box on its
  stage. Restart keeps the box.
- Paint: 10 cm (`GRID_PAINT_M`) INSIDE the box; the track edge line 12 cm (`EDGE_PAINT_M`, the CIK-FIA karting maximum, Circuit Regulations Part I 7.2; 2026-12-11) inside the asphalt (connected kerbs cover it).

## Rendering (App)

- The App draws what the server sends: `evt:view/track` = a `RenderTrack`
  (outline rings, walls, grid lines, sector lines, paint, tyres, props —
  built once per Track by `server/src/formulai/renderTrack.ts`, `key` =
  track::layoutId::sha1 of the file the Track was built from) and
  `evt:view/frame` (cars on the watched stage, followed car, HUD): 10/s
  to watchers (every 6th step, `VIEW_FRAME_TICKS`; 2026-12-01, was 20/s),
  every step to a player watching its own lobby (Player mode). `DrawTrack`
  wraps a RenderTrack for the Renderer; `ServerRacingView` draws every
  browser frame (`LobbyViewerView`: at most 30 fps, `maxFps` → `FrameLoop`;
  Player mode uncapped), the cars blended between the two frames around
  now − `interpDelayMs` (Player mode 25 ms, `LobbyViewerView` 250 ms — 100
  ms between frames, and over the internet a frame now and then comes ~90
  ms late).
- Game canvas 1000 × 700 CSS px at `devicePixelRatio` (Retina 2000 × 1400);
  zoom stays CSS px, `Renderer` scales by its `pixelRatio`.
- Isometric: the track on the 2D canvas every frame (vector, sharp) + the
  3D layer (props, cars) on top.
- Chase / cockpit / orbit / free: no texture — the track is real geometry,
  built once per track (`Scene3D.buildTrack`), sharp at any distance:
  asphalt mesh (`engine/trackGround.ts`, outline rings triangulated,
  even-odd holes), paint mesh with vertex colours (`engine/paintStrips.ts`:
  edge + grid box strips, start / finish squares), tyre walls as instanced
  3D tyres stacked 2 high, kerbs as 3D meshes (`engine/kerbMeshes.ts`,
  2026-12-13, plan `.claude/tasks/kerbs-3d.md`): raised ones rise by their
  profile (`vector/kerbProfile.ts` kerbHeightAt, both copies; sent as
  `RenderTrack.kerbs[].profile`) from their inner edge over the edge line,
  10 cm cells; the red / white stripes cut as geometry (vertex colours, the
  2D pattern), the inner edge cut at the edge line's; hard toon tones: the
  steep rise × 0.55, side wall × 0.45; ~100 k triangles, ~0.9 s per track
  (Torslanda); 2D `DrawTrack` + `vector/kerbs.ts`; `.personal/vector-tracks.md`
  "Kerbs"). The 3D kart rides them (display only, `engine/kerbGround.ts`
  heightAt — the kerb surface, ≤ 1.3 mm from the mesh; `Scene3D.kerbRide`:
  the ground under its four wheels (`wheelsOf`), one plane → lift, pitch,
  roll of the whole kart, ≤ ~4° on a 7 cm kerb). Sector lines aren't shown in 3D. The 3D edge
  strip also reaches 5 cm onto the grass.
- Tyre marks + racing line (3D layer, every camera mode, App only, start
  clean per page view / track; plan `.claude/tasks/tyre-marks-rubber.md`).
  The frame's car sends `wheels` (front / rear track, wheelbase, tyre
  widths, px; `Car.wheels()`, `tyreWidthMeters`), `scrub` per wheel (FL,
  FR, RR, RL: grip in use × axle load share × sliding per metre, sin α;
  locked rear = slideGrip × load share; inner rear × rearLift;
  `Car.scrub()`, `loadShareFront / Rear`) and `locked`
  (`rearLocked`). `engine/tireMarks.ts`: only locked rear wheels mark,
  tyre-wide ribbons, scrub × 0.24 × sliding speed (full from 60 km/h)
  opacity, fading out over 3 min.
  `engine/rubberLine.ts` (plan `.claude/tasks/marbles.md`, after
  `rubber-pickup.md`): two layers on the asphalt mesh. Laid rubber — every
  wheel lays 0.02 + scrub into a texture (5 cm texels, ≤ 4096) UNDER its
  tyre: tyre-wide dark lines (1-texel edge blur), never picked up; ~100
  laps of one car to build (corners ~95 %, straights ~23 %). Marbles
  (`dust`, stored) — each wheel's scrub (none rolling) thrown to the
  OUTSIDE of the turn only (wheel path's sideways acceleration, smoothed;
  full at 1.2 g): nothing within 0.15 m of the tyre's edge (clean buffer),
  75 % in a ridge just outside it (σ 0.08 m at 40 km/h → 0.3 m at 100
  km/h), 25 % a sparse tail toward the kerb (0.5 → 1.2 m); marbles landing
  in other karts' grooves are swept out over time (pick-up + shed); drawn
  as granules (3 cellular-noise scales, STYLISED ~3.5 × real size: grit
  ~1.5, pellets ~5, ribbons ~12 cm — real 2–30 mm are only a few px from
  any camera; more cells hold one the more marbles; #111113 flecks with a
  warm grey-brown edge, rubber smooth #1A1A1C; stretched 1.5× along the
  travel direction, a `dir` texture). No pixel noise: specks only from a 7
  px cell (else their average: a darker band from afar), relief from 12
  px: toon-banded domes lit by `Scene3D.sunDirection` (time of day), a
  contact shadow away from the sun, an AO ring, a hard toon glint where
  the sun reflects to the camera (matte elsewhere); the scene's shadow map
  (lights: true) → none in building / tree shadows. No clear turn
  (straight braking) → away from the kart's centre. A locked rear throws
  none: shavings trail inside its skid (0.1 → 0.45 of its scrub as the
  skid grows 0.5 → 2.5 m), the rest it carries and drops as one tyre-sized
  clump (σ 0.09 m across × 0.1 m along the skid) where the lock ends.
  Wheel-track cuts: a tyre takes 90 % of the dust across exactly its width
  (1 cm soft rim) per pass, pushes 12 % of that into thin ridges at its
  edges (σ 2 cm, via a per-wheel `fresh` texture) and CARRIES the rest
  (GPU carry texture, a texel per wheel, 64 karts); every piece sheds 1 −
  e^(−m × (1/400 + scrub/15)) of it into its marble ribbon (~150 m for 63
  % on a mixed lap; straights clean badly; locked: none) → two bands
  beside the clean corridor; nothing lost. Estimates from Robin's notes.
  The 3D kart model is scaled uniformly to the class's WIDTH (`Scene3D`,
  kart + headlight) so its wheels sit on the class's wheel tracks → drawn
  longer than its box (2.5 vs 1.865 m Centralen). Fast lobbies: neither
  (cars jump > 2 m between viewer frames).
- Crash wreck (`engine/collisionEffects.ts`, App only; plan
  `.claude/tasks/crash-debris.md`): a crashed kart breaks into body + 4
  wheels, each a rigid body against the ground (y 0) — contact points =
  its mesh's hull vertices (128 directions), solid-box inertia, gravity
  9.81 m/s², bounce 0.3 (above 1 m/s), friction 0.6, rolling drag, static
  friction below 0.2 m/s, asleep when still 0.5 s; 1/240 s substeps.
  Launched with 40 % of the kart's velocity (Scene3D measures it frame to
  frame) + 2–4 m/s up, 1–3 m/s out, spin. Parts pass through walls, props
  and each other. Each crash's wreck has its own clock: 10 s, then shrinks
  away over 0.6 s (contact points too, so it stays on the ground) and is
  removed — a respawn or another crash doesn't touch it; a new track
  clears all.
  Half the crashes throw the driver out too (`engine/crashDrivers.ts`, a random crowd
  character, skinned clone + its own clips): flies from seat height with
  60 % of the kart's velocity + 8–12 m/s up under 4 g (its own gravity:
  the arc twice as fast, same height; "fall"), lands, runs around
  ("sprint" at 1.5×, 6 m/s, half of them on fire: 6 looping explosion sprites rise
  off it and trail behind, going out over 0.5 s once it falls; a new direction every 0.4–1.2 s) for 3–7 s, falls
  over ("die", held) and shrinks away on the wreck's clock.
- Body tilt (`Scene3D`, display only; plan `.claude/tasks/body-tilt.md`):
  the frame's car sends `lateralG` / `longitudinalG` (g, 2 decimals,
  blended between frames); the model's `body` node sits in a tilt group
  at its centre, ground level (wheels stay down): pitch 3.2°/g (braking
  dips the nose), roll 3°/g to the outside of a turn (lateralG = the
  tyres' real force ≈ v² / r), each ≤ 5°.
- HUD: `StatsBox` (followed car; "–" when none runs), the controls
  panel, `FastestLaps` (lap records, lobby viewer only), a note when the followed
  client / stage has no car running.
- Controls panel (`RacingView.buildControlPanel` / `setIndicators`,
  Assetto Corsa style, display only): BRK (red) + GAS (green) bars, the
  steering wheel + °, gear letter, Reset (Player mode only). The bars
  fill by how far each pedal is pressed (0..1), as the physics uses
  them: GAS = forward, else backward (gear R); BRK = brake (both can
  show at once). Gear from the HUD's signed speed: R < 0, N = 0, D > 0,
  "–" when no car runs. Player mode: its own keys; the lobby viewer: the
  followed car's controls from the frame HUD (`HudStats.forward /
  backward / brake` = what it drove with on its last step).
- Keyboard (`KeyboardControls`, Player mode; `.claude/tasks/analog-pedals.md`,
  `keyboard-aid-best.md`): W / S ramp 0 → 1 in 0.3 s (S only reverses
  from standstill), Space 0 → the BEST brake for the speed and |steering|
  in 0.6 s (`handling.braking`, bilinear; Robin 2026-12-08 "my spacebar
  should always brake max what it can"; no table → 0.8 × brakeLock),
  Shift + Space 0 → 1 in 0.6 s (the full pedal, no aid: the rear can lock;
  releasing Shift drops back to the aid's cap; Robin 2026-11-13), released
  → 0 in 0.1 s. A / D: steering aid = ± the BEST steering for the speed
  (`handling.steering`, between its coasting and full-gas rows by the gas
  pedal; no table → the old (wheelbase · gripG · g / v² + peakSlipDeg) /
  wheelLock) + countersteer 1.5 × (slip − 3°) / wheelLock past 3° of slip
  (the trim at 0.85 g is gone, 2026-12-08). The tables are the server's
  (`game/cars/steeringTable.ts`, `brakeTable.ts`): found by driving the
  kart's own physics headless, once per kart class (cached like
  kartConstants) — steering: per speed (10 km/h → top, 5 km/h steps) the
  least steering within 98 % of the most steady lateral g (0.8 s runs,
  body slip < 10°), full lock where the tightest is past it; braking: per
  speed × |steering| the largest pedal (binary search, −0.02) that slows
  15 km/h from a lead-in without the rear locking or sliding > 10°.
  Reads `evt:player/state` (speed, lateralG, slipAngle). Handling from
  `res:player/join { handling }` (+ `steering`, `braking` tables). Sent
  (2 decimals) while values change.

## WebSocket Protocol

Server on `localhost:8080` (HTTP API on the same port). Hosted:
`wss://<domain>/ws` + `https://<domain>/api/…`, behind basic auth (Caddy);
agents send `Authorization: Basic …`. ONE subprotocol:
`formulai`. Full flow: `.personal/websocket.md`; for agent authors:
`docs/agent-protocol.md`.

**Message format:**
```typescript
{ ns: string, action: string, data?: any, v?: number }
```

- `req:` request, `res:` response, `evt:` event (unsolicited)
- Domains: `lobby` (list, create, delete, members), `agent` (join, rejoin, leave,
  controls, restart, pause, resume, nextStage; state, start, stage,
  restarted, completed), `player` (join, leave, controls, restart; state, completed),
  `view` (watch, stop; track, frame, times), `system` (welcome, error)

**GameState** (`evt:agent/state { tick, cars: [{ carId, ...GameState }] }`,
`evt:player/state { tick, car }`):
```typescript
{
  car: { name /* car class, e.g. "HyrkartCentralen" */, tick /* steps on the current stage, laps too; restart / new stage → 0 (first state 1) */,
         speed, maxSpeed /* km/h, same unit as speed */,
         x, y /* car CENTRE in world px (not Car.x/y) */,
         corners /* [{x, y}] ×4 world px: front-left, front-right, rear-right, rear-left */,
         angle, steering /* -1..1 steering wheel */, wheelAngle /* front wheels, ° */,
         heading /* -1|0|1 travel vs track */, facing /* nose within ±90° */,
         centerAngle /* nose vs centre line ÷ 180°, + = right, |·| < 0.5 ⇔ facing */,
         hasCollision /* crashed: frozen until restart */,
         yawRate, slipAngle, slipAngleFront, slipAngleRear /* axles' tyre slip ÷ 90° */,
         lateralG, lateralSpeed /* tyre slip, -1..1, + = right */,
         longitudinalG /* -1..1, + = speeding up, − = braking */,
         tyreLoad /* [FL, FR, RR, RL] load ÷ static; front: the inner wheel (steering side) gains with caster jacking */,
         tyreGrip /* [FL, FR, RR, RL] 0–1 grip budget in use (brake, gas, turning); rear L = R */,
         rays: [forward, forward-right, right, forward-left, left, back, back-right, back-left, fr10, fr25, fl10, fl25] /* from the body */ },
  track: { name /* track file name, e.g. "Torslanda" */, layout /* layout name, e.g. "Training 1" */, loop /* true = loop, false = one-way */, totalSectorLines, currentSectorLine /* + old totalCheckpoints, currentCheckpoint for now */,
           laps /* required this stage */, completedLaps /* done this stage */,
           completedMeters /* metres this stage from the spawn */, lapDistance /* 0–1 of this lap left, 4 decimals */, lapTime, lastLapTime, expectedLapTime },
  stage: { completed },
  session: { completed }
}
```

**HTTP API** (`server/src/httpApi.ts`, types in `protocol/http.ts`):
- Session API (open): `GET /api/sessions`, `GET/PUT/DELETE
  /api/sessions/:name` (any session), `GET /api/karts` (`karts` names +
  `kartSpecs` per class: brakeLock, steeringLockDeg, wheelLockDeg,
  maxBrakeDecelMps2 — `game/cars/kartSpecs.ts`, from the kart files +
  kartConstants, 6 decimals rounded down, built once on a stub track;
  the agents' source of truth, 2026-12-17)
- Ping (open): `GET /api/ping` → `{ ok: true }` at once (latency check;
  reuse the connection, a new one mostly measures the TLS handshake)
- Track API (`X-Editor-Password` = `EDITOR_PASSWORD`; wrong → 401, unset
  → 503): `GET /api/tracks`, `GET/PUT/DELETE
  /api/tracks/<drafts|published>/<file>.json`. Publish = live for new
  lobbies; a published track a session uses can't be deleted (409).
- Open: `GET /api/tracks/layouts` (names, loop, expected lap times)
- Background API: `GET /api/backgrounds` (list: file, size), `GET
  /api/backgrounds/:file` (the image) — open; `PUT` (image bytes ≤ 20 MB,
  must match its extension) / `DELETE` (409 while a published or draft
  track uses it) — editor password. A track's `editorBackground.src` = the
  file name (older paths are cut to their file name).

## Key Design Patterns

- **Server-authoritative:** the server owns the game and pushes state; the
  App renders, agents answer with controls
- **One contract, two copies:** protocol types in server + App
- **Registries:** TRACK_REGISTRY / SESSION_REGISTRY filled from disk;
  stores (`sessionStore`, `trackStore`) write and keep them live
- **Factory:** `Session.chooseCar()` for car instantiation
- **Observer:** GameEngine events (`stepped`, `lapCompleted`,
  `sessionCompleted`, …) → Lobby
- **Service layer (App):** `FormulaiClient` (WS), `serverApi` (HTTP),
  `tracks/store.ts` (Track API), `KeyboardControls`
