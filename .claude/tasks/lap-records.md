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
- [x] 3. Live delta + click to follow + WR indicator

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

## Task 3 — Live delta + click to follow + WR indicator

Decisions (Robin): ONE delta per car, against the session best; no
session lap → against the WR; neither → "–". Splits (lap time at 1 000
points along the lap) for BOTH: the session best's in memory, the WR's in
S3 with the record (`splits`, never sent to the App; a WR without splits →
no fallback, no WR pace). On WR pace = ahead of the WR's own splits at
that point → the row turns PURPLE (no ★). Cars without a delta (before the
line, crashed, paused, finished, no reference) are listed with "–".

Steps:
1. Server: per car, the lap time at every 0.1 % of the lap (1 000 points,
   from `Player.lapDistance`), a fresh list on each new lap / restart /
   stage. A lap that becomes the session best → its splits = the
   reference for that stage + kart (memory only, gone with the lobby). A
   lap that becomes the WR → its splits stored with it (recordStore).
2. Delta = the car's lap time now − the reference (session best, else WR)
   at the same place (interpolated); − = ahead. `wrPace` = its lap time −
   the WR's splits there < 0 (no WR splits / fast lobby → false).
3. `evt:view/frame` + `deltas: [{ carId, ownerId, name, client, delta:
   number | null, wrPace }]` — watched stage + followed kart, sorted by
   the server (ahead first, "–" last); not to Player mode's own viewer.
   Both protocol copies.
4. App `FastestLaps`: collapsible "▾ Live delta" under WR / Session; rows
   "Fast 1 · Fast  −0.212" (green ahead / red behind / PURPLE on WR pace, followed car
   highlighted, "–" grey); open / closed remembered in the browser.
5. Click a row → follow its client through `LobbyViewerView.follow()`
   (the Follow dropdown shows it too).

Test: in-process (same pace as the reference → delta ≈ 0, slower → grows),
then live: Fast 1 (0.8) vs Fast 2 (0.7), clicks.

Done 2026-12-03. Changed while building (Robin): a click follows the EXACT
car (new `follow: { car }`, not its client — his first ask; my question
had offered "its client" as an option, wrongly); WR pace = underlined row
(purple → white background → "too strong"; no 0.1 s margin); behind =
white, ahead = green. Tested: in-process with the laptimes driver (run 1:
lap 1 "–", flying lap −2.1 vs the standing one, 0.7 pace grows +; run 2,
no session lap: deltas against the WR splits, purple/wrPace independent of
the reference), follow car over WS (50/50 frames on Fast 2), Robin live
("looks good"). Scratchpad tools: goodDriver.ts (the laptimes bot over
the protocol, safe paces 0.7–0.85 on Lycksele; 0.95 crashes at 294 m).

## Fix 2026-12-03 — live delta −57 in production (paused cars)

Robin saw −57 on the hosted server. Cause: a paused car's lap clock stands
still; the splits are stored rounded to ms (30.067) and the unrounded clock
(30.0666…) read as "went back" = a restart → a fresh list mid-lap, every
point so far = the current time. Finished, that lap could become the session
best or the WR (with its broken splits, in S3) → huge negative deltas for
everyone early in a lap. Fix (`lapSplits.ts`): restarts read on the
unrounded clock (`Lap.clock`); a list must start at the line (first point
≤ START_POINTS = 5, `fromLine`) — else no delta and never a reference.
Tested: pause test (broken before, sane after), 6 loop layouts with a random
restart + 3 laps (no jumps), the delta test unchanged. WRs in the Space
reset (Robin).

## Fix 2026-12-03 — WR pace on a car behind the session best

Robin saw rows white (behind the session best) AND underlined (WR pace).
Cause: the two were measured against different laps, split by split — the
colour against the session best's splits, the underline against the WR's.
The WR is only the fastest lap at the line; mid-lap the session best can be
ahead of it, so a car between them was "behind the session best but ahead of
the WR". Robin: if the math allows WR pace without session best pace,
something is wrong. Fix (`Lobby.deltas`): wrPace = the projected lap
(reference lap's time + delta) < the WR; one reference, WR ≤ session best →
WR pace ⇒ delta < 0. With the WR as the reference: wrPace = delta < 0.
Tested in-process (scratchpad wrPace.ts): Robin's case, projected beats WR,
ahead of the session best only, no session best, session best without
splits, no WR, fast lobby, 20 000 random laps — new: all pass, 0 underlined
without green; main: 3 fail, 1 765 of 20 000 white + underlined.
