# Checkpoints → sectors + F1 sector colours in Live delta

Robin 2026-12-04: "it should work the same as checkpoints, it's just easier
to talk about sectors" + "take inspo from F1 in live delta display".

## Decisions (Robin)

- Rename EVERYTHING: code, protocol, GameState, track JSON key, editor,
  docs. Behaviour unchanged. Robin re-saves every track in the editor after
  the change (I never write his track files).
- Sector colours for the FOLLOWED car only (the ▶ row in Live delta).
- Colours as F1, plus the WR: purple = fastest that sector this session
  (same stage + kart, any car), green = the car's own best this session,
  yellow = slower than its own best; a 4th look when it beats the WR's
  sector (WR sector times stored in S3, new WRs only).

## Words

A sector LINE (was a checkpoint) is a line across the road; a SECTOR is the
stretch between two lines. Line 0 = start / finish. Sector k (1-based) =
line k−1 → line k; a loop's last sector = last line → line 0.
- Loop, N lines → N sectors per lap. One-way, N lines → N − 1 sectors.
- `currentCheckpoint` (next line to cross; 0 = before the start) has the
  same NUMBER as the sector the car is in → `currentSector`.

## GameState (Robin 2026-12-04)

1. Both names for a while: `currentSector` / `totalSectors` AND the old
   `currentCheckpoint` / `totalCheckpoints` (unchanged values), until Robin
   says the agent has switched → a small cleanup removes the old ones.
2. `totalSectors` = the true count: loop N, one-way N − 1
   (`totalCheckpoints` keeps sending N while it exists).

## Phase 1 — rename (no behaviour change)

- [x] Server: Player (passedSectors, currentSector), GameEngine
      (checkSectorPass, legs), Track / layout / route / grid / outlineShape,
      types, serialize, renderTrack, RenderSnapshot, Lobby, gameState,
      LobbyGame, scripts (lapBot, laptimes, brakingSuite, …).
- [x] Track JSON: layouts' `sectors` (was `checkpoints`). The server and
      the editor READ both (`sectors` first); the editor SAVES `sectors`
      only. The old key stays readable until every Space file is re-saved
      (then a later cleanup removes it — not in this task).
- [x] Protocol (both copies): GameState track.currentSector /
      totalSectors, RenderTrack `sectors`, HUD fields.
- [x] App: editor tab "Sectors" (CheckpointsTab → SectorsTab), labels,
      DrawTrack, StatsBox ("Sector 3 / 41"), editor geometry copy.
- [x] Docs: agent-protocol.md, README, .personal/CLAUDE.md, websocket.md,
      vector-tracks.md.
- Proof: physics-trace + lap bot on main vs branch byte-identical (cmp);
  every Space track (local copy) loads to the same Track (route length,
  lines) under both keys; an editor load → save → load round trip on a
  COPY gives the same layout with the new key; GameState values equal
  under the new names; server + App type-check.

## Redesign (Robin 2026-12-04, after phase 1)

"3 main sectors and then add mini sectors between them automatically";
"I will place the main sectors". Decisions: the many lines stay "sector
lines" (route + lap check); Robin places 2 main sector lines per layout in
the editor (end of S1, end of S2; not placed → thirds by distance);
mini-sectors automatic, ~50 m each; GameState `sector` 1–3 +
`currentSectorLine` / `totalSectorLines` (= the old checkpoint values,
replacing phase 1's currentSector / totalSectors) + the old names for now.
Timing from the existing splits (1/1000 of the lap), so the WR's sector
times come from its stored splits — nothing new in S3.

## Phase 2 — sector times (server)

- [x] Player: the lap time at each line crossed this lap → sector times
      (sector k = time at line k − time at line k−1; sector 1 from the
      start line = 0). Fresh per lap / restart / stage, like the splits.
- [x] Lobby: per stage + kart: the session's best time per sector (purple,
      which car) and per car its own best per sector (green). WR: its
      sector times kept in S3 with the WR (`sectors: number[]`, like
      `splits`; written on a new WR; a WR without them → no WR colour).
- [x] Colour of a finished sector: `wr` (beats the WR's sector) > `purple`
      (session best, incl. itself) > `green` (own best) > `yellow`. Fixed
      when the sector ends (as F1: the colour you got then).
- [x] Protocol: `evt:view/frame.sectors` for the followed car (null when
      none / Player mode / not timed): `{ total, colours: (colour | null)[]
      /* this lap, null = not yet */, last: { sector, time, gap, colour } |
      null }`; gap = its time − the session best's for that sector (s).
- [x] Fast lobbies: colours yes, WR none (as the WR today).
- Proof: a scripted driver (laptimes bot over the protocol, Lycksele) —
  sector times sum to the lap time (± 1 ms rounding); colours match a
  hand check from the logged times; the WR file on the LOCAL S3 gets
  `sectors`; restart / pause mid-lap.

## Phase 3 — App (FastestLaps)

- [ ] Under the followed (▶) row: a mini-sector strip (one block per
      sector, filled in its colour as passed, dim = not yet) + the last
      sector: "S10  4.812  −0.031" in its colour. F1 colours: purple
      #a855f7, green #22c55e, yellow #facc15; WR = purple underlined (as
      WR pace today) — final look checked with Robin in Chrome.
- [ ] Draws only what the server sent.
- Proof: Chrome against the local branch server (crops to Robin).

## After merge (Robin)

- Re-save every track in the editor (→ `sectors` key).
- Tell the agent: GameState field names (per decision 1).

## Results

### Phase 1 (2026-12-04)

Names: `SectorLine` (was Checkpoint), `sectorLines` (code, RenderTrack,
track JSON key), `currentSector`, `totalSectors`, `Track.sectorCount`,
`passedSectorLines`, editor `SectorsTab` (tab still labelled "Layout"), HUD
"Sector: 3/41". Prose: "sector line(s)".

Proof (every Space track, read only; nothing written):
- Drive: the laptimes bot's driver, HyrkartCentralen, 2-lap stage, all 17
  layouts (up to 9000 ticks each): main vs branch — 73 170 tick GameStates
  and every RenderTrack + route length IDENTICAL (old field names); the new
  fields checked every tick: totalSectors = loop N / one-way N − 1,
  currentSector = min(currentCheckpoint, totalSectors) — 0 errors.
- Branch, old key vs new key: identical except RenderTrack `key` (a hash
  of the file's text — viewers rebuild the track once after a re-save).
- Editor round trip (load → save, published + drafts, 7 files): branch =
  main with `checkpoints` → `sectorLines`; no file still saves
  `checkpoints`; load → save → load → save stable.
- Server + App type-check.

### Phase 2 (2026-12-04)

Done: `mainSectorLines` (types, both serializers, validated), Track
`mainSectorEnds` / `miniSectors` / `mainSectorAt`, Player `mainSector`,
GameState `sector` + `totalSectorLines` / `currentSectorLine` (+ old
names), HUD `sector`, `formulai/sectorTimes.ts` (SectorTimer), Lobby
wiring (after each sample + at the finish, before a new WR), frame
`sectors` (SectorView), docs.

Tests (scratchpad `sectorsPhase2.js`; Space tracks read only, lines
injected in memory; an in-process FAST lobby → no WR, no S3 write):
21/21 —
- no lines → thirds; Lycksele 700 m → 15 minis (5/5/5); lines at 30 % /
  70 % (given in reverse) → 0.3001 / 0.7005; a line against the direction
  of travel → thirds.
- 2 bot cars × 3 clean laps: S1 + S2 + S3 = the lap time (± 2 ms) every
  lap; every timed main sector = the time from the car's splits, in
  order; colours of all 102 sectors (84 minis) = the F1 rules recomputed
  independently in the order they ended (45 purple, 38 green, 19 yellow).
- After the finish the view shows the last lap's S1–S3 (lap before);
  at a new lap the lap before stays until replaced.
- GameState `sector` 0 → 1 → 2 → 3 each lap, 3 at the end, changing
  where lapDistance passes the ends; sector line fields = old names.
- Frames carry `sectors` for the followed car; HUD sector.
- Unit (SectorTimer, Torslanda Training 7 one-way): S1 mid-lap only; WR
  slower there → `wr`; S3 ends at the finish; another car's first →
  green; same car slower → yellow.
Note: the bot's laps vary a little between runs (in-process lockstep
timing); every run passes.

### Phase 3 (2026-12-04)

Editor: "Add main sector (n/2)" tool (placing only on the driving line,
its direction), purple dashed lines labelled S1 | S2 / S2 | S3, select /
drag / Delete, inspector ("Ends S1 · at 210 m"), list section "Main
sectors" (S1–S3 lengths, or thirds), Duplicate / Reverse. Viewer:
FastestLaps S1–S3 boxes + mini strip under the followed row.

Live check (local only: branch server 8081 + App 5174 + local S3; a
COPY "Lycksele Sector Test" with lines at 30 / 70 %, old `checkpoints`
key; a protocol bot, 2 cars, REAL-TIME lobby): HUD "Sector: 2/3"; S1
purple on lap 1, the strip filling; lap 3 slower → S1–S3 yellow,
dimmed as "lap before" while lap 4's minis fill; the WR (lap 2) set in
local records with splits → `wr`-underlined minis seen live (7 samples
in 60 s); S1 16.950 = the WR lap's S1 16.950 → purple (not strictly
faster), checked against the stored WR splits. Not checked by me: the
editor in Chrome (needs the editor password) — Robin.

Robin's follow-ups (live): the Live delta rows as an F1 TV timing tower
(chosen over a live-timing table / small touches; `LapDelta.color` from
the server = the car's colour); each sector's minis under its own box,
the box's width; the WR mark (white bar) on boxes as on minis; the WR /
session rows F1 style (white labels, dark text — Robin: "not purple"; WR with a dark bar; both rows alike — Robin: "keep both lines as WR line"). The tower scrolls (Robin, 35
cars): a box of max 420 px kept in place (rows replaced, not the box) —
checked live with 35 bot cars: scrolled to 250 px, still 250 px after
3 s (~30 redraws). Then (Robin: "scroll has to follow car you have choosen to follow"): every redraw keeps the followed row + sectors in view, scrolling as little as needed; Robin: "if i scroll hold the scroll for 10 sec" → a hand scroll (wheel, touch, scrollbar) pauses it 10 s from the last one; a row click follows at once.

## Record rows' sectors (2026-12-04, branch feat/record-sectors)

Robin: "When i press on WR and session i want to see the sectors on
toggle"; "on Session show sectors and mini sectors towards WR and WR only
sectors"; then "too large" → "don't show the delta in session sector" and
"no need to write S1, S2, S3 in sector label" (all sector boxes: time
only). Done: `evt:view/times` + `wrSectors` (the WR lap's S1–S3 from its
splits; not in fast lobbies) + `sessionSectors` (RecordSectors: the
session best's S1–S3 + minis, colour against the WR: wr / purple /
yellow, null without a WR); FastestLaps: WR / SESSION rows ▸/▾ toggle,
each on its own, remembered in localStorage. Checked live (local copy,
WR from an earlier lobby): SESSION 1:02.133 vs WR 0:59.950 → S1–S3
yellow, minis yellow / purple / one faster (white bar); the panel keeps
its width.

## This lap only (2026-12-04, branch feat/sectors-this-lap)

Robin: F1 doesn't show anything in sectors not run yet (MultiViewer's
docs: "The sector times of the driver this lap"; nothing found that
shows the previous lap or a session best there). The followed car's
S1–S3 + minis = this lap only ("–" / grey not run yet); the lap just
completed stays until the new lap's first mini-sector (else S3 would
end and vanish in one step). `SectorTime.current` removed. Tests
(sectorsPhase2.js, updated): 22/22 — before S1 ends all three null; at
each of the 3 line crossings the completed lap's S1–S3 + minis shown;
after the finish the last lap stays.
