# Pause keeps the queued controls (input delay)

Request from the agent (formula-charles), 2026-12-04. With `inputDelay` D,
`req:agent/pause` drops the car's queued controls. After the resume the car
drives on its last control (or on whatever answer arrived during the pause)
until the first answer after the resume. In a turn: old steering for ~D ticks
+ one state interval.

## Robin's decisions (2026-12-04)

- Their request: pause KEEPS the queue; resume shifts every due by the ticks
  the car was paused → the car drives as if the pause never happened.
- Controls for a paused car in an answer to a state sent AFTER its pause
  (that state didn't include it) → ignored.
- A resume that CHANGES inputDelay → the resumed cars' kept queue is dropped
  (it was timed for the old D); the car holds its control until the first
  answer with the new D.

## Scope

Only real-time lobbies with D > 0 and timed answers (tick in `sentAt`).
Unchanged: D = 0 (no queue), fast lobbies, untimed answers (set at once, as
today), restart / nextStage (drop the queue), late counting.

## Server (`server/src/formulai/Lobby.ts`)

- [x] `Owner.pausedAt: Map<carId, lobby tick>` — set when a car pauses
      (`game.tick` then: the last step it drove), removed at resume.
- [x] `setPaused` pause: no `dropQueued`; record `pausedAt`.
- [x] `agentControls` (D > 0, timed): per car — paused and the state's lobby
      tick (`tickBase + tick`) > its `pausedAt` → ignored; paused otherwise →
      always queued with its normal due (never set at once; late still
      counted when due < now); not paused → as today.
- [x] `applyDueControls`: entries of paused cars stay in the queue.
- [x] `setPaused` resume, per resumed car: P = `game.tick − pausedAt`;
      inputDelay given AND different → drop its entries; else every entry
      `due += P`. Then apply what is due now (`applyDueControls`), so it
      drives from the next step.
- [x] Comments updated (setPaused, agentControls, applyDueControls).

Proof of the shift: unpaused, an entry due d drives lobby step d + 1 = the
car's (d + 1 − p)-th step after p. Paused p … R: it drives step d + P + 1 =
R + (d + 1 − p) = the same car step.

## Protocol + docs

- [x] `protocol/agent.ts` (both copies): pause / resume comments.
- [x] `docs/agent-protocol.md` §5 (what you see) + §7: "after a resume: the
      controls you queued before the pause, then your answers"; answers for
      a paused car to states after its pause are ignored; a changed D drops
      them.
- [x] `.personal/CLAUDE.md` (Game Loop input delay, Pause) +
      `.personal/websocket.md` (handler table).

## Tests (local server on 8081, local S3; nothing on prod)

Measured on `car.tick` (the car's own steps — a paused car doesn't count):
1. Reference, no pause: D = 6, standing car, gas answer to tick T → speed > 0
   from car step S.
2. Pause after the answer, before its due; wait ~1 s; resume → speed > 0 at
   the SAME car step S (shifted, not lost); nothing moves while paused.
3. Answer arriving during the pause (to a state before it) → applied after
   the resume at its shifted tick, not during the pause.
4. Answer for the paused car to a state after the pause → ignored.
5. Resume with a different inputDelay → kept entry dropped (no gas until a
   new answer); same inputDelay given → kept.
6. Restart / nextStage while paused → queue dropped (as today).
7. D = 0 and fast lobby: behaviour as main.
8. Server + App type-check.

## Results (2026-12-04, local, D = 6, stateMs 16, measured on car.tick)

| Test | Branch | main |
|---|---|---|
| 1 reference, no pause | PASS, moves 7 car steps after the answered state | PASS 7 |
| 2 pause after the answer, resume 1 s later | PASS 7, still while paused | FAIL never moves (dropped) |
| 3 answer arrives during the pause | PASS 7, still while paused | FAIL moves 1 step after resume (set on the paused car) |
| 4 answer to a state after the pause | PASS ignored | FAIL moves |
| 5a resume with a different D | PASS dropped | PASS (dropped) |
| 5b resume with the same D | PASS 7 | FAIL never moves |
| 6 restart while paused | PASS dropped | PASS |
| 7 D = 0 (reference, pause / resume) | PASS 1 / 1 | PASS 1 / 1 |
| 8 fast lobby, pause / resume in lockstep | PASS | PASS |

Server + App type-check pass. Test script: scratchpad `pauseQueueTest.js`
(not in the repo).

One deviation from the decision: a different inputDelay at a resume drops
the queue of ALL the owner's paused cars (also those still paused), not only
the resumed ones — theirs were timed for the old D too.
