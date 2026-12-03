# Lap records in the lobby viewer

Branch `feat/lap-records`, worktree `~/Projects/formulai-lap-records`.
Robin, 2026-12-03.

## Goal

The lobby viewer's top-right box (`FastestLaps`) shows, for the watched stage
and the followed car's kart class:

```
WR       0:42.318  agentX        ← best ever: track + layout + kart (S3)
Session  0:43.105  agentY        ← this lobby's best: stage + kart
▾ Live delta
  agentY   −0.212  ★             ← ★ = on pace to beat the WR
  agentZ   +0.840
```

## Decisions (Robin)

- WR: per track + layout + kart class, in S3, survives restarts.
- Laps counted the same everywhere: steps × 1/60 s (`GameEngine.ts:293`),
  never the wall clock. Fast lobbies neither set nor show a WR (for now):
  lockstep agents react every step with no lag.
- WR kept when a layout is republished; reset by hand.
- `npm run fetch` copies `records/` from the Space (local laps write only the
  local copy).
- Session record: one line per stage + kart, replaces the top 10.
- Live delta: each running car's current lap time − the session record lap's
  time at the same `lapDistance`; watched stage, followed kart; collapsible.
- WR indicator: session record + live delta < WR.
- Click a delta row → `req:view/watch { follow: { client: ownerId } }`
  (follow its client; no new follow mode).
- THE SERVER DECIDES EVERYTHING; the App only draws. The server picks the
  stage + kart (`Lobby.view()`), keeps the session best and the WR, works
  out each car's delta and the ★:
  - `evt:view/times { stage, kart, session: LapTimeEntry | null, wr:
    LapTimeEntry | null }` — only this viewer's stage + kart; re-sent when
    the stage, the kart or a record changes (`timesSent` =
    `stage:kart:version`). The App shows it while the frame's
    `followed.stage` / `kart` match. `wr` null until task 2 (and always in
    fast lobbies).
  - `evt:view/frame { …, deltas: [{ carId, ownerId, name, delta, wrPace }] }`
    (task 3) — live, the watched stage + kart, sorted by the server;
    delta in s, − = ahead.

## Tasks

- [x] 1. Session record line (replace the top 10)
- [x] 2. WR in S3 (`recordStore.ts`, `records/`, times event, fetch copies it)
- [ ] 3. Live delta + click to follow + WR indicator

Each task: its own step list checked by Robin first, tested, then the next.

## Task 1 — Session record line

Today: `Lobby.recordLap` keeps a top 10 (`TOP_LAPS`) per stage per kart,
each car once; `evt:view/times { stage, karts: Record<kart, LapTimeEntry[]> }`;
`FastestLaps` lists the followed kart's top 10.

Steps:
1. Server `Lobby.ts`: keep only the best lap per stage + kart (`fastest`:
   `Map<kart, LapTimeEntry>`; `recordLap` replaces it only when faster);
   remove `TOP_LAPS`.
2. Protocol (both copies, `protocol/view.ts`): `EvtViewTimes` →
   `{ stage, kart, session: LapTimeEntry | null, wr: LapTimeEntry | null }`.
   Server `sendTimesIfNew`: the viewer's stage + kart from `view()`, sent
   when `stage:kart:version` changes; `wr` null for now.
3. App `FastestLaps.ts`: draws what it gets — one line `Session  m:ss.mmm
   name` (highlighted when it's the followed car's; "No laps yet" when
   null); no kart choice. `ServerRacingView` passes it while the frame's
   `followed.stage` / `kart` match.
4. Docs: README `/lobbies` row, `.personal/CLAUDE.md` "Fastest laps".

Test: a local lobby, two keyboard / test agents on one stage — the line
shows the faster lap, switches kart with the followed car, "No laps yet"
on a fresh stage. `npm run typecheck` (both projects).

Done 2026-12-03. Re-sending: no version counter — `Viewer.timesSent` is the
JSON of what was sent, so a lap in another kart sends nothing. Tested: an
in-process Lobby with fake laps (first, slower, faster, 0, other kart while
watching, switching client: 8/8), live test agents (kart switches with the
followed client), and Robin in the App (lobby on 8081 / 5174, a scratchpad
driver = the laptimes bot over the protocol, paces 0.8 / 0.7: laps ~62 / 67 s
on Lycksele GP; 0.95 crashes at 294 m).

## Task 2 — WR in S3 (done 2026-12-03)

`recordStore.ts`: records/<track stem>.json = { layoutId: { kart:
WorldRecord { name, client, lapTime, at } } }; in memory, written per file
one after the other (no out-of-order writes); a failed write logged, kept
in memory. `Lobby.recordLap` offers every real-time lap; `wr` left out of
evt:view/times in a fast lobby (App hides the line), null = none yet.
Session best also shows car · client (`LapTimeEntry.client`, Robin).
fetch copies records/ (local replaced by the Space's). Tested in-process
(none, first, slower, faster, fast lobby untouched, read back in a new
process; the test file deleted after) + Robin live ("looks good").
