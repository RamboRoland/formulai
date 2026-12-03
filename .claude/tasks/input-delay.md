# Input delay — controls at a fixed tick (plan, 2026-12-03)

## Why

Real-time lobbies apply an agent's controls the step after they ARRIVE
(`FormulaiServer` `req:agent/controls` → `Lobby.setControls` →
`LobbyGame.controls`, read by `GameEngine.tickPlayer` each step). The
network's jitter becomes jitter in how long each action lasts, and the
agent can't see it. With an input delay D, controls answering the state at
tick T drive from tick T + D, whatever the latency, as long as they arrive
in time. Every action then lasts exactly the same game time (stateMs 100 =
6 ticks, D = 6 → every action exactly 6 ticks).

Decided with Robin (2026-12-03):
- Unit: TICKS (`inputDelay`, whole steps of 1/60 s), not ms.
- Not sent = OFF = today's behaviour (controls on arrival). Existing
  agents are untouched.
- The agent chooses D (join / rejoin / resume). The server does NOT adapt
  it: D must not move under a learning agent. The agent's client keeps it
  fixed per test.
- The server measures the round trip itself (from `tick`) and reports it,
  with the late count, in `evt:agent/state`, for the agent to log.

## Protocol (both copies, `protocol/agent.ts`)

- `req:agent/join { …, inputDelay? }`, `req:agent/rejoin { token,
  stateMs?, inputDelay? }`, `req:agent/resume { carIds, stateMs?,
  inputDelay? }`.
  - Valid: a whole number 1–60 (1 s); `0` or `null` = off. Bad → join /
    rejoin: `joinError`; resume: `evt:system/error`, nothing resumes (as
    stateMs).
  - Rejoin without it → the old one (kept in the token's `AgentRecord`,
    like stateMs). Resume: set only when a car resumed, kept in the record.
- `res:agent/join { …, inputDelay }` = the one used (0 = off).
- `evt:agent/state { tick, cars, timing }` — `timing: { rttMs, late }`:
  - `rttMs`: the last answered state's round trip (state sent → its
    controls in), ms, 1 decimal; null before the first answer.
  - `late`: answers that came after their tick (T + D had already
    started) since this join / rejoin. Only counted while D > 0.
  - Sent in every state, also with D off (rttMs still useful).
  - Not in fast lobbies (lockstep: no network jitter in game time).

## Exact timing

The state for agent tick T goes out after the step that made lobby tick
L = tickBase + T. Today its controls are set when they arrive and drive
the next step.

With D: the controls are queued for lobby tick L + D. In the `stepped`
handler, once the lobby tick reaches L + D, they are set → they drive the
step from L + D to L + D + 1. D = 0 would be exactly today's behaviour if
the answer came in at once; that's why off = 0.

- Arrives after L + D has passed → set at once (drives the next step, as
  today) and `late++`. Never dropped: stale controls would be worse.
- Several queued for one car → each is set at its own tick, in order.
  Same tick twice → the last one received.
- Fast lobbies: ignored (lockstep is already exact). `inputDelay` accepted
  but has no effect there; `res:agent/join` says 0.
- Players (Player mode): untouched.

## Server changes

1. `Owner` (`Lobby.ts`): `inputDelay` (ticks, 0 = off); `queue` (lobby
   tick → [carId, controls]); `sentAt` (agent tick → `performance.now()`
   of the states sent since the last tick-base change, the last ~2 s);
   `rttMs`, `late`.
2. `Lobby.setControls(ownerId, carId, controls, tick)`: D = 0 or fast →
   as today. Else lobby tick = tick + tickBase + D; already passed → set
   now, late++; else queue it.
3. `Lobby.answered` (also real time now): rttMs from `sentAt[tick]`.
   Unknown tick (never sent, or from before a restart) → no rtt.
4. `stepped` handler: after `resetTicks()`, before `pushState()` — set
   every queued entry whose tick ≤ the lobby tick, drop them.
5. `pushState()`: record `sentAt`, add `timing`.
6. `FormulaiServer`: validate + pass `inputDelay` in join / rejoin /
   resume; `AgentRecord.inputDelay`; `res:agent/join.inputDelay`.

### Dropping queued controls (details 1–6 from the discussion)

1. Ticks: the agent's `tick` is its own (`Owner.tickBase`); the queue is
   keyed by LOBBY tick (tick + tickBase + D, at arrival — the base only
   changes at a step).
2. Restart (`Lobby.restart`): drop the restarted cars' queued controls,
   clear `sentAt` (the base changes at the next step). Known limit: an
   answer to a pre-restart state still in flight is read with the NEW base
   (it carries an old tick) — the same mix-up exists today for fast mode.
   Guard: a tick not in `sentAt` (cleared at the restart) → applied at
   once, not queued, not timed. Robin to judge if that is enough.
3. nextStage (doesn't change the tick base): drop the moved cars' queue —
   controls meant for the old stage.
4. Pause: drop the paused cars' queue. Resume: the first new state starts
   it again.
5. Rejoin / leave: the new Owner starts with an empty queue, `late` 0.
6. Late answers: applied on arrival + counted (above). Fast lobbies and
   players: untouched (above).

## Tests (local, worktree `~/Projects/formulai-input-delay`, server on 8081)

A scratchpad driver over the protocol (as for resume stateMs):
1. Off: no `inputDelay` → controls on arrival, exactly as main (compare a
   scripted run on main vs branch: same tick the car reacts at). `timing`
   present, `late` 0.
2. D = 6, stateMs 100: a gas step answered for tick T → the car's speed
   starts rising exactly at tick T + 6 + 1 (state field `car.tick`), for
   answers sent at once AND after 50 ms artificial delay.
3. Late: answer after 200 ms with D = 6 → applied on arrival, `late` +1.
4. rttMs ≈ the artificial delay (± a few ms).
5. Restart / nextStage / pause drop the queue: a queued gas command
   doesn't reach the restarted / paused car.
6. Bad values (0.5, -1, 61, "6") → joinError / system error; resume with
   a bad one resumes nothing.
7. Rejoin keeps D; rejoin with a new D uses it; resume with D sets it.
8. Fast lobby: unchanged (a lockstep run identical to main).
9. `npx tsc --noEmit` server + app.

## Docs

`docs/agent-protocol.md` (join / rejoin / resume fields, a section "Input
delay" with the timing picture, `timing` in the state), both protocol
copies, `.personal/websocket.md` (join row, resume row, the tick diagram
note), `.personal/CLAUDE.md` (Game Loop: controls), README if it lists
join fields.

## Order

1. Robin reads this plan. ← now
2. Worktree + code, tests 1–9, Robin verifies.
3. Commit (as Robin), merge, push → deploy.
4. The agent's side (its own todo.md): `inputDelay: 6` + `stateMs: 100`
   fixed, warn when ping + margin > D, log `timing` (control_timing.csv);
   a fresh Test 70.

## Results (2026-12-03, branch feat/input-delay)

Built as planned. Local tests (scratchpad-style driver over the protocol,
branch on 8081, main on 8082, TrainingLong, HyrkartCentralen, stateMs 16 so
every tick is seen; "reaction" = ticks from the answered state until speed
> 0):

| Test | Result |
|---|---|
| 1 off: res inputDelay 0, timing `{ rttMs: null, late: 0 }` | PASS |
| 1 off vs main: immediate answer | branch 1,1,1,1,1 · main 2,1,1,1,1 (today's jitter) |
| 1 off vs main: 50 ms answer | branch 4×5 · main 4×5 |
| 2 D = 6: immediate / 50 ms | exactly 7 every time (5 + 5) |
| 3 late (200 ms, D = 6) | applied at once (13 ticks), late 1 |
| 4 rttMs | 51.3 (50 ms), 201.1 (200 ms) |
| 5 restart / pause / nextStage drop queued gas (D = 30) | no movement 1.2 s, all three |
| 6 bad 0.5, -1, 61, "6" → joinError; resume 99 → error, car stays paused | PASS |
| 7 rejoin keeps 6; rejoin 10 → 11 ticks; resume 4 → 5 ticks; rejoin keeps 4 | PASS |
| 8 fast: res 0, gas at 5 → moving at 6 (main: 6), no timing | PASS |
| 9 tsc server + app | PASS |

### Follow-up: start controls (2026-12-03)

The agent found it: with a delay, idle controls sent before a restart are
queued and then dropped by the restart → the new run drove the crash
controls for D ticks. Robin chose:
- `req:agent/restart` cars carry `controls?` (as in req:agent/controls),
  set at once, with or without a delay; not set → the last ones (as today).
- nextStage with a delay → the moved cars start idle; without: as today.

| Test (D = 6 and D = 0) | Result |
|---|---|
| restart with idle controls while on the gas → stands 1 s | PASS both |
| restart without controls → keeps the gas (as today) | PASS both |
| restart with gas from standing → moving from the first state | PASS both (tick 0–1) |
| nextStage on the gas: D = 6 idle, D = 0 keeps the gas (as today) | PASS both |
| full suite again | ALL PASSED |
