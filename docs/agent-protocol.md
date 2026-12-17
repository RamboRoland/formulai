# Agent protocol (`formulai`)

How an AI agent talks to the Formulai game server over WebSocket: what
changed from the old protocol, every message an agent sends and gets, and
the rules around them. The message types are defined in
`server/src/protocol/` (the App has an identical copy in `app/src/protocol/`);
this file describes the agent's side of them.

---

## 1. What changed (old → new)

The car data (`GameState`) is **exactly the same**, field for field. The
flow around it changed: the game runs on the server, an agent joins a lobby
and the server pushes the state of its cars every `stateMs` (chosen in the
join, default 150 ms).

| | Old | New |
|---|---|---|
| Connect | subprotocol `control` | subprotocol **`formulai`** (anything else is refused) |
| Getting into a race | none — the App hosted the race; the agent sent controls | **join a lobby** with your cars (`req:agent/join`); create one with `req:lobby/create` or join an existing one |
| State | the agent **asked** (`req:game/state` / `req:game/requestPlayerState`) and got one answer | the server **pushes** `evt:agent/state` every `stateMs` you chose in the join (default 150 ms; fast training: every tick) — no request. The race doesn't wait for you (except in fast training) |
| Shape of the state | one `GameState` (multiplayer: wrapped in `{ gameState }`) | `{ tick, cars: [{ carId, …GameState }] }` — a list, also for one car |
| Controls | `req:control/send` `{ forward, backward, steering, brake, restart }` | `req:agent/controls` `{ tick, cars: [{ carId, forward, backward, steering, brake }] }` — per car, **no `restart`**; pedals are **0..1** (`true` / `false` still work as 1 / 0) |
| Restart | `restart: true` in the controls (reset every car in the stage) | `req:agent/restart { cars: [{ carId, startPosition?, startSpeed? }] }` — **only your own listed cars**, each in its grid box (standing) or at a random place at a start speed (§6) |
| Next stage | `req:control/nextStage { completed }` | `req:agent/nextStage { completed }` (same data) |
| Start stage | `req:control/startStage` | gone — a stage starts by itself |
| Several cars | one car per connection | one agent can drive **several cars** (each has a `carId`) |
| Session done | `session.completed` in GameState | still there, plus `evt:agent/completed` |

### Update an agent in 4 steps
1. Connect with the subprotocol `formulai`.
2. At start: create or find a lobby and `req:agent/join` it with your car(s)
   (and `stateMs`, how often you want the state; optionally `inputDelay`,
   a fixed delay for your controls — §5 "Input delay"); remember each
   car's `carId`.
3. Turn the loop around: instead of requesting state, wait for
   `evt:agent/state` and answer every one with `req:agent/controls` (copy
   its `tick`; one entry per `carId`).
4. Restart = `req:agent/restart { cars: [{ carId }] }` (no `restart` flag in
   the controls any more); next stage = `req:agent/nextStage { completed }`.

Reading the car data (rays, speed, sector lines (were checkpoints), metres …) doesn't change.

---

## 2. Connecting

- Address: `ws://<host>:<PORT>` — default `ws://localhost:8080`
  (`server/.env` → `PORT`). The hosted server: `wss://<domain>/ws`, behind
  basic auth — send the login as an `Authorization` header (example below).
- Subprotocol: **`formulai`**.
- Every message is JSON:
  `{ "ns": "<direction>:<domain>", "action": "<name>", "data": { … } }`
  - `req` = a request, `res` = its answer, `evt` = an event (unasked, e.g.
    every tick). An agent uses the domains `lobby`, `agent` and `system`.
  - `data` is left out when a message has no payload.
- On connect the server sends `evt:system/welcome` `{ clientId }`.

```python
ws = await websockets.connect("ws://localhost:8080", subprotocols=["formulai"])
welcome = json.loads(await ws.recv())   # evt:system/welcome {clientId}
```

The hosted server (basic auth):

```python
import base64
auth = base64.b64encode(b"<user>:<password>").decode()
ws = await websockets.connect(
    "wss://<domain>/ws",
    subprotocols=["formulai"],
    additional_headers={"Authorization": f"Basic {auth}"},  # websockets < 14: extra_headers=
)
```

Node (`ws`): `new WebSocket('wss://<domain>/ws', 'formulai', { headers: {
Authorization: 'Basic ' + Buffer.from('<user>:<password>').toString('base64') } })`.
The HTTP API there: `https://<domain>/api/…` with the same header.

Latency: `GET /api/ping` → `{ ok: true }`, answered at once. Reuse the
connection (e.g. `requests.Session`) — a new one mostly measures the TLS
handshake:

```bash
curl -s -u <user>:<password> -o /dev/null -w "%{time_total}\n" \
  https://<domain>/api/ping https://<domain>/api/ping https://<domain>/api/ping
```

---

## 3. Lobbies

| Send | Answer |
|---|---|
| `req:lobby/list` | `res:lobby/list` `{ lobbies: [LobbySummary] }` |
| `req:lobby/create` `{ session: "<name>" }` — or a whole session `{ session: { name, displayName?, cars, mode?, stages: [{ track, layout?, laps }] } }` (`mode`: `"training"` default, or `"race"` — see 7). Add `fast: true` for a fast training lobby (see 5) | `res:lobby/create` `{ lobbyId }` — or `res:lobby/createError` `{ reason }` |
| `req:lobby/delete` `{ lobbyId }` — anyone, only an empty lobby (no agent / player in it; viewers don't count). Its tokens stop working | `res:lobby/delete` `{ lobbyId }` — or `res:lobby/deleteError` `{ reason }` |

`LobbySummary`:
```
{ id, session: { name, displayName, cars /* kart classes you may join with */ },
  mode /* "training" | "race" */, autoAdvance, fast /* fast training */, stages /* count */,
  stageList: [{ index, track, layout, loop, laps }],
  members: [{ carId, name, kart, kind: "agent" | "player", ownerId, client /* the client's name */, stage /* index the car is on now */ }] }
```

- Sessions: `GET http://<host>:<PORT>/api/sessions` → `{ sessions: [{ name,
  displayName, cars, mode?, stages }] }` — every session on the
  server (e.g. TrainingOne, TrainingEndless, and the ones saved in the
  App's session editor). Kart classes: `GET /api/karts` (HyrkartCentralen,
  Hyrkart270cc, Hyrkart390cc, Racingkart125cc — `Hyrkart240cc` was renamed `Hyrkart270cc`,
  its engine is a 270 cc Honda GX270; the old name is refused); tracks +
  layouts (names, loop / one-way, expected lap times): `GET /api/tracks/layouts`.
- Kart values: `GET /api/karts` → `{ karts: string[], kartSpecs: [{ name,
  brakeLock, steeringLockDeg, wheelLockDeg, maxBrakeDecelMps2 }] }` —
  worked out by the server from its own kart physics, so they always match
  the karts you drive (read them at start; don't copy them into your
  code). Numbers have 6 decimals, rounded DOWN (a limit is never
  overstated):

  | Field | Unit | Meaning |
  |---|---|---|
  | `name` | string | kart class (as in `karts`) |
  | `brakeLock` | 0..1 pedal | the lowest `brake` at which the rear locks in a straight line on asphalt, gas up, over the kart's speeds (5 km/h steps to top speed). Stay below it to brake without locking |
  | `steeringLockDeg` | ° | how far the steering wheel turns at `steering` ±1 (per side) |
  | `wheelLockDeg` | ° | how far the front wheels turn at `steering` ±1 (per side; the angle for turn-radius maths) |
  | `maxBrakeDecelMps2` | m/s² | the hardest straight-line braking on asphalt with the rear tyres at their peak (not locked), the lowest over the speeds (at low speed; air drag adds 5–18 % at top speed). An outcome of the physics, quasi-static: the real stop also needs time for the load to shift and the axle to respond |

  An entry looks like (example — the numbers change when the physics
  does; always read them from the server):
  `{ "name": "Hyrkart270cc", "brakeLock": 0.491991, "steeringLockDeg": 90,
  "wheelLockDeg": 32, "maxBrakeDecelMps2": 6.964232 }`
- A whole session in `req:lobby/create` doesn't have to be saved; it's
  checked like a saved one (known karts, at least one stage, laps ≥ 1, every
  track and layout exists).
- Or create the lobby in the App (`/lobby/create`) and give the agent its id.
- Everyone in a lobby gets `evt:lobby/members` `{ lobbyId, members }` when
  someone joins or leaves.

---

## 4. Joining with cars

```json
{ "ns": "req:agent", "action": "join",
  "data": { "lobbyId": "ABC123", "name": "PPO-run-7",
            "cars": [ { "name": "Bot 1", "kart": "HyrkartCentralen" },
                      { "name": "Bot 2", "kart": "HyrkartCentralen" } ],
            "stateMs": 150, "inputDelay": 6 } }
```
- `name` (optional): your client's name, shown to viewers (the App's
  "Follow" list) — up to 40 characters; not set or empty → `agent <the
  first 6 characters of your agentId>`. Each car still has its own `name`.
- `stateMs` (optional): get the state every this many ms of real time — a
  whole number 16–1000, default 150 (≈ every 9th tick); 16 ≈ every tick.
  Pick what your agent can keep up with. Ignored in fast training (every
  tick there). Change it later with a rejoin (§9) or when you resume your
  paused cars (§7).
- `repeat` (optional, training lobbies): `true` = endless — `nextStage`
  always goes to the next stage in order, after the last one back to
  stage 1 (completed or skipped doesn't matter), and you never get
  `evt:agent/completed`; `false` or not set = once through. A race lobby
  is always once through (one shared progress); a rejoin keeps what the
  join chose.
- `inputDelay` (optional): your controls for the state at tick T drive
  from tick T + `inputDelay` — whole ticks 0–60, 0 / not set = off (they
  drive from the tick after they arrive, as before). See "Input delay"
  in §5. Ignored in fast training. Change it with a rejoin (§9) or a
  resume (§7).
- Answer: `res:agent/join` `{ agentId, token, cars: [{ carId, name, kart }],
  stateMs, repeat, inputDelay }` (`stateMs`: the one you get; `null` in fast
  training; `repeat`: the one used; `inputDelay`: the one used, 0 = off,
  always 0 in fast training) — or `res:agent/joinError` `{ reason }`
  (unknown lobby, a kart not in the session, no cars, a bad `name`,
  `stateMs`, `repeat` or `inputDelay`, already joined).
- Then `evt:agent/start` `{ stage: { index, track, layout, loop, laps } }`.
- `token`: keep it — it brings you back as the same agent after a
  disconnect (see "Disconnects and rejoining" below).
- One connection is one agent; leave before joining another lobby.

Rules:
- The race starts when the first driver joins.
- Joining a running race is fine: your cars start the current stage in free
  grid boxes; nobody else is touched.
- When the last driver leaves, the lobby pauses. The next join: in a race
  session the race starts over at stage 1; in a training session each
  client continues at its own stage (a new client starts at stage 1).

---

## 5. Racing: state in, controls out

The race runs at 60 ticks per second (1/60 s of game time each). Every
`stateMs` (your join's) the server sends the state of **your own** cars:
```
evt:agent/state  { tick, cars: [ { carId, ...GameState } ], timing: { rttMs, late } }
```
(`timing`: see "Input delay" below; not in fast training.)
Answer with controls for them:
```
req:agent/controls  { tick, cars: [ { carId, forward, backward, steering, brake } ] }
```
- `steering`: -1 (full left) .. 1 (full right) of the car's steering lock
  (anything else → 0). The wanted position: the wheel
  turns towards it at most 360°/s (0 → full lock in 0.25 s on the rental
  karts, 0.17 s on Racingkart125cc — like a driver's hands); GameState
  `car.steering` is where it is now.
- `forward` (gas), `backward` (reverse) and `brake` are pedals, 0 (off)
  .. 1 (fully pressed); numbers are clamped, `true` / `false` count as
  1 / 0, anything else as 0. The gas pulls with the engine's force (part
  gas → the kart settles at a lower speed); off the gas, rolling
  resistance, air drag and engine braking / regen slow it. Gas wins over
  reverse. Racingkart125cc: gas and brake act together. The rental karts
  (HyrkartCentralen, Hyrkart270cc, Hyrkart390cc) have Sodi's anti
  gas/brake system: any `brake` above 0 cuts the gas (and reverse) —
  the engine gets nothing until you release the brake. `backward` does nothing while the
  kart rolls forward (none of the real karts reverses while rolling): it
  only backs the kart up once it stands still.
- **Karts are brake-sensitive.** All three brake on the rear axle only.
  Each tyre has one grip budget that braking, gas and turning share — no
  priority: braking hard leaves less for turning, and the other way round.
  Past the budget the rear wheels lock. The lock isn't instant (the rear
  axle has to stop turning): at full brake it comes after ≈ 0.03–0.05 s.
  `brake` is the driver's foot: 1 = a full-strength push, the same foot
  in every kart, through each kart's own brake (pedal lever, hydraulics,
  pads) — so the pedal where the rear locks differs per kart. In a
  straight line the rear locks from `kartSpecs[].brakeLock` (`GET
  /api/karts`; the lowest over the kart's speeds — e.g. ≈ 0.49 on
  Hyrkart270cc; HyrkartCentralen's regen uses rear grip too).
  The pads bite a little harder as the kart slows: brake hard at speed
  and ease off as it slows down (e.g. 270cc: ≈ 0.52 locks at 60–80 km/h,
  ≈ 0.49 near standstill). The petrol rental karts (Hyrkart270cc, Hyrkart390cc) have a
  centrifugal clutch: brake below ~26 km/h (270cc) and the engine drops
  to idle; back on the gas it bogs for a moment while it revs up and the
  clutch grabs — keep the speed (and revs) up. Full brake (`1` / `true`) locks every kart. A locked kart
  stops worse and steers badly: below ~30 km/h a lock with a little
  steering stays roughly straight, from ~50 km/h almost any steering
  brings it round. Brake hard in a straight line and release the brake as
  you turn in (trail braking): too much brake with steering lets the rear
  slide — caught early, it comes back (release the brake fully,
  countersteer, a little gas), but it costs speed. A hairpin is
  front-limited: steer less rather than more. Gas while the rear slides
  doesn't push. GameState `tyreGrip[2]` / `[3]` (the rear tyres, always
  the same) show how much of the rear tyres' grip budget is in use
  (braking, gas and turning together).
- A car keeps your last controls until you send new ones; car ids that
  aren't yours are ignored.
- `tick` is YOUR tick, not the lobby's: 0 at the first tick after your
  join / rejoin and after every `req:agent/restart` (any of your cars —
  the state with tick 0 is the one `evt:agent/restarted` follows), +1 per
  tick. Other agents count their own.
- `car.tick` (in each car's GameState) is that CAR's tick on its current
  stage: +1 per tick, keeps counting across laps (and while crashed; not
  while paused, §7), back
  to 0 only when that car is restarted or moves to a new stage. The first
  state after a restart / new stage shows 1; a completed stage keeps its
  finish value.
- `tick` in the controls is the tick you answer (copy it from the state).
  Controls apply from the next tick — or, with an input delay, from tick +
  `inputDelay` (below).
- The states come on a fixed schedule, `stateMs` apart on average (the
  server's own work doesn't make it drift): with 150 ms the `tick`s are 8
  or 9 apart. The race doesn't wait for you; `tick` says where it is.
- You get the states whether you answer or not; answer whenever you like
  (normally once per state).
- **Read them as they come.** If your connection falls more than 1 MB
  behind (your program is busy and stops reading), the server skips
  states until you catch up — the next one is always the latest, so
  you lose nothing but stale ones (check `tick`). More than 16 MB behind,
  it closes the connection: your cars leave, rejoin with your token.
  Fast training never skips (it waits for you anyway). A restart (`evt:agent/restarted`) or a new
  stage (`evt:agent/stage`) shows in the next state on the schedule.
- A paused car (§7) is left out of `cars` until you resume it; all your
  cars paused → `cars: []` (fast training: still answer every tick).

```python
while True:
    m = json.loads(await ws.recv())
    if m["ns"] == "evt:agent" and m["action"] == "state":
        tick, cars = m["data"]["tick"], m["data"]["cars"]
        await ws.send(json.dumps({"ns": "req:agent", "action": "controls", "data": {"tick": tick,
            "cars": [{"carId": c["carId"], "forward": 1.0, "backward": 0.0,
                      "steering": 0.0, "brake": 0.0} for c in cars]}}))
```

### Input delay
**Why.** Without it, your controls drive from the tick after they ARRIVE.
The network's jitter then changes how long each action lasts — an answer
that takes 30 ms drives longer than one that takes 90 ms — and nothing in
the state tells you. With `inputDelay: D` the controls answering the
state at tick T drive from tick T + D, whenever they arrive in between:
```
inputDelay 6, stateMs 100 (a state every 6 ticks):
state tick 0  → answer in 40 ms → drives from tick 6   (exactly)
state tick 6  → answer in 65 ms → drives from tick 12  (exactly)
state tick 12 → answer in 30 ms → drives from tick 18  (exactly)
```
Every action lasts the same game time (here exactly 6 ticks), whatever the
latency does. The cost: a fixed reaction time of D ticks (D × 16.7 ms).

**Turn it on** (whole ticks 0–60; 0 / not set = off, the old behaviour):
```json
{ "ns": "req:agent", "action": "join",
  "data": { "lobbyId": "ABC123", "cars": [ { "name": "Bot 1", "kart": "HyrkartCentralen" } ],
            "stateMs": 100, "inputDelay": 6 } }
```
- `res:agent/join` answers with the `inputDelay` used (0 = off; always 0
  in fast training, where it's ignored — lockstep is exact already).
- Change it with `req:agent/rejoin { token, inputDelay }` or
  `req:agent/resume { carIds, inputDelay }` (§7 — e.g. pause, measure
  your latency, resume with a new value). Not set in a rejoin → the one
  you had. A bad value: join / rejoin → `res:agent/joinError`, resume →
  `evt:system/error` (and nothing resumes): `"inputDelay" must be a whole
  number of ticks, 0–60 (0 = off).`
- One value per agent: it applies to all your cars.

**Choosing D.** D must cover your whole round trip: the state's way to
you + your own work + the controls' way back. In ticks: D ≥ round trip
ms ÷ 16.7, plus a margin for spikes. Example: 27 ms ping + 19 ms of work
= 46 ms ≈ 3 ticks → D = 6 (100 ms) leaves a good margin. D = one
`stateMs` (in ticks) is a natural choice: each answer then takes over
exactly as the next state goes out. **Keep D fixed while you learn** — a
changing D is a changing world for the network; use your ping only to
check D is still large enough.

**What you see.**
- With D = 6, gas answered at state tick T shows first in the state of
  tick T + 7 (the controls drive the step from T + 6 to T + 7). Your agent
  always sees the car one delay behind what it decided last.
- Until your first answer takes over, during the first D ticks:
  - after a **restart**: the `controls` you sent in the restart (§6) —
    not sent → your last controls from before it (idle controls sent
    just before the restart don't help: they'd be queued and the restart
    drops them);
  - after a **next stage**: idle (no gas, brake or steering);
  - after a **resume**: the controls you queued before the pause, at the
    same steps of the car's own as without the pause (§7), then your
    answers — no gap. Changed `inputDelay` in the resume → those are
    dropped: the controls the car had when paused;
  - after a **join or rejoin**: none (standing).
- Each state carries `timing` (not in fast training):
  ```
  timing: { rttMs: number | null, late: number }
  ```
  - `rttMs`: the round trip of your last answered state, measured by the
    server (state sent → your controls with that `tick` in), in ms with
    one decimal. It includes your own processing time. `null` before your
    first answer. Measured with or without an input delay.
  - `late`: how many answers came after their tick + D, since your join or
    rejoin (a resume doesn't reset it). Only counted with an input delay.
    Rising → D is too small for your connection.

**Rules.**
- Send the `tick` of the state you answer (copy it). Several answers for
  the same tick → the last one received wins.
- An answer that comes after its tick + D drives from the next tick — it
  is never dropped (stale controls would be worse) — and counts as late.
- A `tick` the server didn't send you since your last restart (or one
  older than 5 s) drives at once, untimed: an answer to a state from
  before a restart can't be placed after it.
- Restart drops the listed cars' controls that are still waiting for
  their tick; next stage drops them for all your cars that move on (they
  were meant for what came before). The next state after it starts the
  delay again.
- Pause keeps them (§7): they wait, and the resume moves each on by the
  ticks the car was paused. An answer that arrives while a car is paused
  is kept the same way if it answers a state from before its pause;
  controls for a paused car in an answer to a later state are ignored
  (the car wasn't in it).

```python
# Joined with "inputDelay": 6 (fixed). Log the server's timing next to your own.
while True:
    m = json.loads(await ws.recv())
    if m["ns"] == "evt:agent" and m["action"] == "state":
        tick, cars, timing = m["data"]["tick"], m["data"]["cars"], m["data"].get("timing")
        if timing: log(tick, timing["rttMs"], timing["late"])   # e.g. a CSV
        await ws.send(json.dumps({"ns": "req:agent", "action": "controls", "data": {"tick": tick,
            "cars": [{"carId": c["carId"], **decide(c)} for c in cars]}}))
```

### Fast training (lockstep)
A lobby created with `fast: true` (or "Fast training" in the App's
`/lobby/create`) doesn't follow the clock: after each tick the server waits
until **every agent** in the lobby has sent `req:agent/controls` with that
`tick`, then runs the next tick at once — as fast as the agents answer (no
cap; one quick agent with a car: ~100× real time). A server can turn fast
lobbies off (`FAST_LOBBIES=false`, e.g. a public one): `fast: true` then
gets `res:lobby/createError` — run fast training against a local server
(each tick waits a network round trip, so it's only fast next to the server).
- Same messages, same GameState, same physics (1/60 s per tick) — only
  faster. Every tick is sent; none is skipped.
- Answer **every** state, with its `tick`. Controls with another tick still
  apply, but don't count as the answer.
- The slowest agent sets the pace.
- No answer for 5 s → you're dropped: `evt:system/error` `{ reason }`, the
  connection is closed (code 4000) and your cars leave. Rejoin with your
  token (see 8).
- Agents only: the App's keyboard player can't join. Viewers (the App's
  `/lobbies`) can watch; they get at most 10 frames per second.

### GameState (per car)
```
{
    car: {
        name: string;     // car class, e.g. "HyrkartCentralen"
        tick: number;     // this car's ticks on the current stage (laps too); 0 on restart / new stage
        speed: number;
        maxSpeed: number; // km/h, same unit as speed
        x: number;        // car centre, world px (24 px = 1 m)
        y: number;        // car centre, world px
        corners: { x: number; y: number }[]; // 4 corners, world px, clockwise on screen:
                                             // front-left, front-right, rear-right, rear-left
        angle: number;
        steering: number;    // -1..1 (4 decimals): steering wheel now, + = right, relative to the car's steering lock
        wheelAngle: number;  // front wheels now, degrees (2 decimals), + = right
        heading: -1 | 0 | 1; // direction of travel vs the track: 1 correct way, -1 wrong way,
                             // 0 standing still / crashed (hasCollision)
        facing: boolean;     // the nose points the correct way (within ±90° of the track)
        centerAngle: number; // nose vs the centre line's direction at the car's nearest point ÷ 180°
                             // (4 decimals): 0 = parallel, + = nose right of the track,
                             // ±1 = facing backwards (|centerAngle| < 0.5 ⇔ facing = true)
        hasCollision: boolean; // true = crashed: the car stops and stays where it crashed until you restart it (§6) — it can't steer or reverse out. Crashed = a TYRE's outer edge off the track (asphalt + kerbs; the body may hang over the grass) or the body touching a tyre wall
        // Tyre slip, normalised (4 decimals): signed ones -1..1, + = right. All 0 while reversing.
        yawRate: number;      // turn rate ÷ the most the grip allows at this speed (gripG × 9.81 / speed):
                              // 1 = rotating as fast as the tyres can carry; less than the steering asks = understeer
        slipAngle: number;    // nose vs direction of travel ÷ 90°: 0 = clean, 1 = fully sideways
                              // (at the centre of gravity: in a slow corner it can have the other
                              // sign than the axles — the centre moves inside the nose, the rear follows)
        slipAngleFront: number; // front tyres' slip angle ÷ 90°: the front axle's direction of travel
                                // vs where the front wheels point (steering included)
        slipAngleRear: number;  // rear tyres' slip angle ÷ 90° (vs the nose). Most grip at a few
                                // degrees (~0.07–0.09), past it the tyre slides: front larger than
                                // rear = understeer, rear larger = oversteer
        lateralG: number;     // sideways acceleration (accelerometer) ÷ the car's grip: 1 = at the grip limit
        longitudinalG: number; // acceleration along the nose (accelerometer) ÷ the car's grip: + speeding up, − braking
        lateralSpeed: number; // sideways speed ÷ maxSpeed
        tyreLoad: number[];   // 4 tyres, same order as corners (front-left, front-right, rear-right,
                              // rear-left): vertical load ÷ that tyre's load standing still (4 decimals):
                              // 1 = as standing still, > 1 loaded, < 1 unloaded, 0 = lifted.
                              // Load moves with ACCELERATION, not speed (≈ 0.08 s behind it):
                              //   braking → front > 1, rear < 1 (e.g. 1.25 / 0.82)
                              //   gas     → front < 1, rear > 1 (e.g. 0.82 / 1.13)
                              //   turning → the inner rear < 1 (lifting), the outer rear > 1;
                              //   steering → the front wheel on the steering side > 1, the other < 1
                              //             (caster jacking; grows with the steering angle; no
                              //             roll transfer at the front)
                              // All four are exactly 1 when standing still, at a steady speed in a
                              // straight line, while reversing (reverse has no weight transfer — even
                              // braking backwards shows 1), crashed (hasCollision) and after a restart.
                              // The rear's inner / outer split turns the kart (the spool, the outer
                              // wheel's braking); each rear tyre's grip still uses half the axle's load
        tyreGrip: number[];   // 4 tyres, same order: share of that tyre's grip budget in use, 0–1
                              // (4 decimals): braking, gas and turning together; 1 = at the limit
                              // (front high, rear lower = understeer). Front: each wheel its own (the
                              // inner one steers more, usually uses more); rear: one axle, both the
                              // same. All 0 while reversing. Replaces gripFront / gripRear (removed
                              // 2026-11-20): rear = tyreGrip[2]; the old gripFront was the axle's
                              // forces summed as vectors — close to, but lower than, the mean of the
                              // two front values in tight turns
        rays: number[];   // 12 distances from the car's body to the track edge or a tyre wall, px
                          // (max 1000; 0 = the start point is off track — a body point over the grass
                          // reads 0 although the kart hasn't crashed: crashes are by the tyres). The track = asphalt AND
                          // kerbs: kerbs are drivable, a ray ends at a kerb's outer side (grass
                          // beyond = crash). Index = direction, degrees
                          // from the nose, + = right: 0 forward 0, 1 forward-right 45, 2 right 90,
                          // 3 forward-left -45, 4 left -90, 5 back 180, 6 back-right 135,
                          // 7 back-left -135, 8 forward-right 10, 9 forward-right 25,
                          // 10 forward-left -10, 11 forward-left -25. Start points: 0 and 8–11
                          // at the front edge middle (one fan ahead), the other 45° / 135° rays
                          // at a corner, 2 / 4 / 5 at an edge middle. 8–11 added 2026-12-08
                          // (was 8 rays; 0–7 unchanged)
    };
    track: {
        name: string;     // track file, e.g. "Torslanda"
        layout: string;   // layout in that track, e.g. "Training 1"
        loop: boolean;    // true = loop, false = one-way (see "Tracks and layouts")
        sector: number;            // the main sector the car is in: 1, 2 or 3 (S1 / S2 / S3, set per layout; without them the
                                   // lap in thirds by distance); 0 before the start line; 3 once the stage is completed
        totalSectorLines: number;  // the sector lines (route + lap check, many per layout; were called checkpoints)
        currentSectorLine: number; // the next sector line to cross; 0 = before the start line; loop: back to 1 each new lap;
                                   // stage completed: stays at totalSectorLines
        totalCheckpoints: number;  // OLD name of totalSectorLines (same value), removed once you've switched
        currentCheckpoint: number; // OLD name of currentSectorLine (same value)
        laps: number;          // laps the current stage requires (fixed for the stage)
        completedLaps: number; // laps done in the current stage; stage done when >= laps
        completedMeters: number; // metres this stage from the spawn (lead-in from the car's start grid box to the start line
                                 // along the road, then the centreline; car centre);
                                 // every tick, only goes up, can't pass the next sector line until crossed;
                                 // lead-in + full distance when completed; 0 on restart / new stage;
                                 // after a random restart (§6) the lead-in is the road from where it starts on to the start line
        lapDistance: number;   // 0–1 (4 decimals), share of the current lap left: 1 until past the start line, then only goes down;
                               // a new lap starts at 1; 0 when completed; 1 on restart / new stage
        lapTime: number;
        lastLapTime: number;
        expectedLapTime: number; // seconds: a good, reachable time for this layout and car class (see "Tracks and layouts"); 0 = not set
    };
    stage: {
        completed: boolean; // this player's run (completedLaps >= laps); the car is then removed from the track until restart / nextStage
    };
    session: {
        completed: boolean; // every stage left with nextStage { completed: true }; always false when you joined with repeat: true
    };
}
```

### Sectors

Two things on a track are called sectors now:

- **Sector lines**: the lines across the road that were called
  **checkpoints** before (same lines, same behaviour). They steer the
  route and check the lap: a lap only counts when every line is crossed
  in order. A layout has many of them (Torslanda GP 41).
  `currentSectorLine` is the next one to cross, and `totalSectorLines` is
  how many there are.
- **Main sectors S1 / S2 / S3**: the lap split in 3, as in F1. The track
  author places the 2 lines that end S1 and S2. Layouts without them are
  split in thirds by distance. `sector` is the one the car is in now:
  `1`, `2` or `3`, `0` before the start line, and `3` once the stage is
  completed. It changes the moment the car passes an end, so you can use
  it, for example, for a reward or a log per sector.

Viewers also see each car's sector times, F1-style. Each main sector is
cut into mini-sectors of about 50 m, and each sector is coloured:
**purple** = fastest this session, **green** = the car's own best,
**yellow** = slower than its own best, and a **white bar** = faster than
the world record lap there. That's for viewers only; GameState carries
just `sector`.

**Switching over.** `currentCheckpoint` and `totalCheckpoints` are still
sent, with the **same values** as `currentSectorLine` and
`totalSectorLines`. They will be **removed** later. Read the new names
now: replace `currentCheckpoint` with `currentSectorLine` and
`totalCheckpoints` with `totalSectorLines`.

---

## 6. Restart your cars

```
req:agent/restart  { cars: [{ carId: "<carId>", startPosition?: "grid" | "random", startSpeed?: 0..1,
                             controls?: { forward, backward, steering, brake } }, …] }
```
- Restarts **only the listed cars that are yours**: laps, sector lines, lap
  times, metres → 0. Other ids are ignored; nobody else is touched; a car
  listed twice → the last entry.
- `startPosition` (per car):
  - `"grid"` (or not sent, or anything else): back in its grid box.
  - `"random"`: anywhere on the road — a random point along the lap and
    a random place across the road's width (the whole car on the asphalt,
    never in a tyre wall), pointed in the direction of travel. **Loop
    layouts only**; on a one-way layout the car goes to its grid box
    (the start line would be behind it: it could never finish).
    Sector lines, laps and the lap clock count from when the car crosses
    the start line (until then they stay at 0 and `lapDistance` stays 1).
    `completedMeters` counts as always: from 0 where the car starts,
    along the road (on to the start line = its lead-in, then the lap)
    — no jump at the line. `heading`,
    `facing` and `centerAngle` are right from the first state.
- `startSpeed` (per car): 0..1 of the car's `maxSpeed` (clamped; not a
  number → 0, the default). A car at a random place starts rolling
  straight along its nose at that speed. **In the grid box it always
  starts at 0** — `"grid"`, or `"random"` on a one-way layout.
- `controls` (per car, optional; the same fields and rules as in
  `req:agent/controls`): what the car drives with from the restart on —
  set at once, also with an input delay (§5), until your first answer
  after the restart takes over. E.g. `{ "forward": 0, "backward": 0,
  "steering": 0, "brake": 0 }` for a clean start, or gas for a rolling
  one. Not sent → your last controls still apply until you send new ones
  (without an input delay: send the ones you want right after the
  restart; with one, they'd only drive D ticks later — send `controls`
  here instead).
- **Changed (breaking):** `{ carIds: [...] }` is no longer accepted —
  send `{ cars: [{ carId }] }` for the old behaviour.
- After one tick: `evt:agent/restarted` `{ carIds }` — the cars restarted.
- A crashed car (`hasCollision: true`) stays where it crashed — stopped,
  no steering, no reversing out — until you restart it: restart is the
  only way out of a crash.

---

## 7. Pause and resume your cars

```
req:agent/pause   { carIds: ["<carId>", …] }
req:agent/resume  { carIds: ["<carId>", …], stateMs?: 16–1000, inputDelay?: 0–60 }
```
- Pauses / resumes **only the listed cars that are yours** (other ids are
  ignored); list several to pause or resume them together. No answer.
- A paused car is frozen in place: no physics, no lap or stage clock, no
  `car.tick`, controls ignored. Every value is kept (speed, slide, wheel
  spin), so on resume it carries on exactly where it was. The other cars
  race on. Viewers see it grey.
- While paused it is **left out** of `evt:agent/state`.
- After a resume: one tick later you get `evt:agent/state` at once (not
  waiting for `stateMs`); the schedule carries on from there.
- `stateMs` on resume (optional, as in the join): your new interval from
  then on, e.g. after measuring your latency while paused. Kept for a
  rejoin without `stateMs`. Used only when a listed car was paused. A bad
  value → `evt:system/error` and nothing resumes. Pause ignores it.
- `inputDelay` on resume (optional, as in the join): the same way —
  your new input delay, kept for a rejoin, only when a listed car was
  paused, a bad one → error and nothing resumes.
- Input delay (§5): pausing keeps the cars' controls still waiting for
  their tick. The resume moves each on by the ticks the car was paused, so
  it drives them at the same `car.tick` as without the pause — the first
  one the tick after the resume, then your answers to the states after it.
  Answers arriving while paused: to a state from before the pause → kept
  the same way; to a state after the pause → that car's controls are
  ignored. Late ones still count as `late`. A resume with a **different**
  `inputDelay` drops the waiting controls of all your paused cars instead
  (they were timed for the old one): the car drives what it had when
  paused until your first answer with the new delay.
- Restart / next stage put a paused car back in its grid box, but it
  stays paused until you resume it.
- A rejoin (after leaving or a lost connection) brings your cars back
  unpaused.
- Fast training: the lobby still waits for your controls every tick, also
  when all your cars are paused (`cars: []`).

---

## 8. Next stage

```
req:agent/nextStage  { completed: true | false }   // true = done, false = skipped (required)
```
- **Training** session (the default): moves **all your own cars** together
  to your next stage; other clients stay where they are. Only you get
  `evt:agent/stage` `{ stage }`. Each client has its own progress (stage,
  completed / skipped stages, session completed).
- **Race** session: one shared stage — moves EVERY car in the lobby, and
  every agent gets `evt:agent/stage` `{ stage }`.
- A finished car is removed from the track until then (or a restart).
- Controls: without an input delay your cars keep your last controls on
  the new stage (send new ones right away). With an input delay (§5) the
  cars that move on start **idle** (no gas, brake or steering) until your
  first answer after it takes over, D ticks later.
- The session is completed (for you in training, for everyone in a race)
  when every stage was left with `completed: true` → `evt:agent/completed`.
- Skipped stages come round again: after the last stage it goes back to the
  first skipped stage; completed stages are never redone.
- Joined a training lobby with `repeat: true`: the session is never
  completed for you, and `nextStage` always goes to the next stage in
  order — after the last one, stage 1 again (completed or skipped doesn't
  matter). Every stage starts fresh.

---

## 9. Leaving, disconnects, errors

- `req:agent/leave` — or close the connection; your cars leave the race.
- A request the server can't handle → `evt:system/error`
  `{ reason, ns, action }`.

### Disconnects and rejoining
- When your connection drops, your cars **leave the race at once** (nothing
  is held for you).
- Connect again and send `req:agent/rejoin` `{ token, stateMs?, inputDelay? }` (the
  token from your `res:agent/join`; `stateMs` and `inputDelay` as in the join — not set →
  the one you had, the latest from a join, rejoin or resume): you are back as **the same agent (same client name)
  with the same `carId`s** — the answer is a normal `res:agent/join` + `evt:agent/start`.
  Your cars start the current stage in free grid boxes, like any join;
  nobody else is touched. Training: you continue at your own stage. Race:
  the lobby's stage — if you were the last driver, the lobby paused and
  the rejoin starts the race over at stage 1, as any join would.
- If your old connection is somehow still open, the new one takes the agent
  over; the old one gets nothing more.
- `res:agent/joinError` `{ reason }`: unknown or expired token (the lobby was
  deleted), or this connection already is an agent.

### Lobbies are deleted when nobody uses them
- A lobby with no drivers and no viewers for 10 minutes is deleted (server
  setting `EMPTY_LOBBY_SECONDS`). Its tokens stop working.
- A single-player lobby (`autoAdvance`, the App's own) is deleted as soon
  as its player is gone.

---

## 10. Message list (agent)

| Direction | Message | Data |
|---|---|---|
| ← | `evt:system/welcome` | `{ clientId }` |
| ← | `evt:system/error` | `{ reason, ns?, action? }` |
| → | `req:lobby/list` | — |
| ← | `res:lobby/list` | `{ lobbies }` |
| → | `req:lobby/create` | `{ session, fast? }` |
| ← | `res:lobby/create` / `createError` | `{ lobbyId }` / `{ reason }` |
| → | `req:lobby/delete` | `{ lobbyId }` |
| ← | `res:lobby/delete` / `deleteError` | `{ lobbyId }` / `{ reason }` |
| ← | `evt:lobby/members` | `{ lobbyId, members }` |
| → | `req:agent/join` | `{ lobbyId, name?, cars: [{ name, kart }], stateMs?, repeat?, inputDelay? }` |
| ← | `res:agent/join` / `joinError` | `{ agentId, token, cars, stateMs, repeat, inputDelay }` / `{ reason }` |
| ← | `evt:agent/start` | `{ stage }` |
| ← | `evt:agent/state` | `{ tick, cars: [{ carId, …GameState }], timing?: { rttMs, late } }` |
| → | `req:agent/controls` | `{ tick, cars: [{ carId, forward, backward, steering, brake }] }` |
| → | `req:agent/restart` | `{ cars: [{ carId, startPosition?, startSpeed? }] }` |
| ← | `evt:agent/restarted` | `{ carIds }` |
| → | `req:agent/pause` | `{ carIds }` (left out of the state until resumed) |
| → | `req:agent/resume` | `{ carIds, stateMs?, inputDelay? }` → `evt:agent/state` after the next tick (then every stateMs) |
| → | `req:agent/nextStage` | `{ completed }` |
| ← | `evt:agent/stage` | `{ stage }` |
| ← | `evt:agent/completed` | — |
| → | `req:agent/leave` | — |
| → | `req:agent/rejoin` | `{ token, stateMs?, inputDelay? }` → `res:agent/join` + `evt:agent/start` (or `joinError`) |

---

## 11. Test agent

`server/scripts/testAgent.ts` drives on the rays using only this protocol:
```
cd server
npm run test-agent -- --create TrainingEndless --cars 2
npm run test-agent -- --lobby ABC123 --name Bot --kart HyrkartCentralen --seconds 60
npm run test-agent -- --create TrainingEndless --state-ms 50
npm run test-agent -- --create TrainingEndless --cars 3 --client PPO-run-7
```
