# Kerb physics (step 3) — plan FOR ROBIN'S REVIEW (2026-12-13)

Goal: a kart on a kerb behaves like a real one — Robin: it should "turn
more" / react on the kerbs (today a kerb drives like flat asphalt). Built
on the physics branch `feat/diagonal-jacking` (worktree
`~/Projects/formulai-step-out`, Robin 2026-12-13), on top of its
step-out / brakes / engine work, as its RESUME HERE notes plan
(`.claude/tasks/kart-parts.md`). Phased; each phase proven old vs new and
OK'd by Robin before the next (no commit before every agreed test passes).

## Phase A — merge (no new behaviour)
- In formulai-step-out: commit its pending notes (kart-parts.md; the
  scratch folder stays untracked — the repo is public), merge main
  (4d524d7 edge line, 6ae3a68 area snap), then feat/kerbs-3d (3D kerbs,
  ride, drivable kerbs). Conflicts expected only in docs.
- Proof: tsc both; physics trace = the branch's before the merge; braking
  suite 86 / 5 / 28 unchanged; Genk 390cc 69.97 unchanged (no kerbs).
  Torslanda 270cc lap re-measured: collision now allows the kerbs, so the
  bot (its line still on the asphalt) may survive where it crashed — any
  change is reported, not hidden.

## Phase B — wheel heights on the server (no behaviour change yet)
- `Track.kerbHeightAt(x, y)` (server): the same surface as the App's
  KerbGround (inside a raised kerb's shape: `kerbHeightAt` of the signed
  edge distance, profile defaults filled in; flat kerbs 0). The server's
  edge helpers = a port of the App's (two copies, like grid.ts).
- Proof: server vs App heights at 1000 random points on Torslanda's kerbs
  identical (same doubles); nothing reads it yet → suites / trace unchanged.

## Phase C — frame warp → diagonal load (port scratch `physics-kerb.ts`)
- New `physics/kerb.ts` (pure): the four wheel heights → warp =
  (zFL − zFR)/t_f − (zRL − zRR)/t_r → through the tyres (150 / 200 kN/m)
  and the frame (120 N·m/°) in series → a twisting moment → diagonal load
  change (raising a front wheel loads it and the opposite rear, unloads
  the other two). Values: kart-parts-frontend-research.md (Mikler tyres;
  a racing frame) — estimates; per kart in its values if they differ.
- Hooks (scratch `perwheel-and-kerb-Car.ts.diff`, the two kerbDiagonal
  lines): front load → the front axle's jacking term; rear → the inner
  rear lift (`innerRearLift(…, extraRear)`, scratch kerb-loads.ts.diff).
- Proof: no kerb → trace / suites identical; on Torslanda: kerb contacts
  per lap, the inner-rear lift and the yaw response at Kerb 1 / H2 / T4 /
  last corner before vs after; Robin drives and judges the feel.

## Phase D — per-wheel rear grip (scratch PERWHEEL block)
- Each rear wheel its own load (half × rearLift / (2 − rearLift)), own
  peak, own TMeasy; spool + outer push unchanged. In the scratch it gave
  the rotation pulse on a kerb, but WITHOUT kerbs it changed the hairpin
  (rows 38°, lap +0.25 s) → its own phase: braking + step-out suites old vs
  new, Torslanda / Genk laps; Robin decides with the numbers.

## Phase E — the bot and lap times
- The racing-line generator may use the kerbs (castRay on the drivable
  surface; Robin uses the H2, T4 and last-corner kerbs); re-check gripG
  1.55 against Torslanda (filmed ~59.5, official 58.59) and Genk; braking +
  step-out suites; then `npm run laptimes -- --yes` WITH Robin. Then
  deploy (kerbs drivable + physics together, Robin's D2).

## Open (Robin)
- Q1 kerb surface grip: painted concrete vs asphalt — same as asphalt
  (estimate) for now?
- Q2 Phase D in this round, or after C is judged?

## Phase A — done (2026-12-13, merge 028e2d5)
- Merged main (88dc7fc) + feat/kerbs-3d (028e2d5), no conflicts.
- tsc both clean; physics trace byte-identical; braking suite 86 / 5 / 28,
  0 alarms (= before); Genk 390cc @0.98 69.97 (= before).
- Torslanda 270cc (Robin's current track, 14 kerbs): @0.90 / 0.93 / 0.95
  = 59.60 / 58.82 / 58.45 before AND after; @0.96 / 0.97 / 0.98 crashed
  before, now 58.32 / 58.22 / 58.18 (the bot brushes a kerb = drivable).
  NB the track itself got faster than the 2026-12-11 60.00 @0.98 (outline
  edits): re-check gripG in phase E.

## Q1 research (kerb grip, 2026-12-13, kart-driver agent)
- No measured kart / racing tyre data on kerbs. Road-marking pendulum
  tests (Nassiri et al., WSU/PacTrans, dry): paint ≈ asphalt (0.88–1.19 ×);
  wet paint 0.72 ×. Tuned sim values: Assetto Corsa kerb 0.92 (example
  surfaces.ini), 0.85 / 0.99 (unverified); Pirelli, coated surface ~ −15 %.
- Proposal 0.90 × asphalt (range 0.80–1.00), LOW confidence — mostly
  stands in for bumps / dirt. Robin decides.

## Phase B — done (2026-12-13)
- `server/src/game/tracks/vector/kerbGround.ts` (a port of the App's
  engine/kerbGround.ts) + `Track.kerbHeightAt(x, y)` (m; built on first
  use from geometry.rings + kerbRings + resolved profiles).
- Proof: 1000 / 1000 points server = App exactly (same doubles; 166 on a
  raised kerb); tsc; physics trace byte-identical (nothing reads it yet).
- Robin Q1: kerb grip 1.0 (= asphalt) for now — effects first, revisit
  after driving phase C.

## Phase C — built + proven (2026-12-13)
- `physics/kerb.ts` (kerbWarpLoads, kerbDiagonal), `Car.kerbDiagonalAt`
  (four wheel heights each tick; a track without kerbHeightAt → flat),
  hooks: front jacking split + kerb.innerFront (now capped ±half the
  axle), innerRearLift(…, extraRear = kerb.innerRear). Output fields
  kerbInnerFront / kerbInnerRear.
- Proof: physics trace — every value line byte-identical (only the
  key-list headers gain the two field names); braking suite 86 / 5 / 28,
  0 alarms; Genk 69.97; Torslanda @0.90–0.98 all identical to phase A —
  the bot's wheels are NEVER on a raised kerb (0 kerb ticks): its line is
  built from the asphalt edges only.
- Robin drove it: "really hard to feel" → measure against the video's apex
  times: line option "kerbs as road" (scripts) + variants A (asphalt line)
  / B (kerb line, no warp) / C (kerb line + warp).
- Kerb grip documented (Robin: "should be well documented"):
  .personal/vector-tracks.md "Kerb grip vs asphalt"; code: 1.0.

## Measurement vs the video (2026-12-13; scripts/racingLine.ts LINE_KERBS=1 = the line may use the kerbs)
Torslanda 270cc lap 2, apex times (s from the line) — video: H1 15, T4 24,
T7 35, H2 43, C9/C10 51/52, lap 58.59 official / ~59.5 filmed.

| Variant | pace | lap | H1 | T4 | T7 | H2 | last | kerb s/lap | max N (inner F + / inner R −) |
|---|---|---|---|---|---|---|---|---|---|
| A asphalt line | 0.93 | 58.82 | 14.2 | 23.0 | 33.8 | 42.2 | 50.7 | 0 | – |
| A | 0.95 | 58.45 | 14.2 | 22.8 | 33.7 | 41.7 | 50.3 | 0 | – |
| A | 0.97 | 58.22 | 14.2 | 23.0 | 33.7 | 41.8 | 50.5 | 0 | – |
| B kerb line, no warp | 0.93 | 58.58 | 14.1 | 22.9 | 33.7 | 41.9 | 49.9 | 2.4 | 375 / 335 |
| B | 0.95 | 58.12 | 14.1 | 22.8 | 33.4 | 41.7 | 49.5 | 2.2 | 361 / 323 |
| B | 0.97 | 57.85 | 13.9 | 22.5 | 33.6 | 41.5 | 49.2 | 2.0 | 328 / 293 |
| C kerb line + warp | 0.93 | 58.58 | 14.2 | 22.9 | 33.6 | 41.9 | 49.9 | 2.4 | 375 / 335 |
| C | 0.95 | 58.13 | 14.0 | 22.8 | 33.4 | 41.7 | 49.5 | 2.2 | 360 / 322 |
| C | 0.97 | 57.87 | 14.4 | 22.6 | 33.7 | 41.4 | 49.1 | 2.0 | 326 / 291 |

- A → B (kerbs as width): −0.25 to −0.37 s / lap, mostly the last corner
  (apex 835 → 822 m, −0.8 s there).
- B → C (frame warp): ±0.02 s, same apexes. The loads are real but with
  AXLE-level rear grip a light inner rear only feeds rearLift / spool —
  no rotation. Per-wheel rear grip (phase D) is what can turn it into
  rotation (the scratch saw the pulse only with it).
- vs the video the bot is ~0.9 s ahead at H1 and ~1.3–1.5 s from T4 on,
  already before the first kerb: the track got faster (Robin's outline
  edits since 2026-12-11) and gripG 1.55 was fitted on the old, narrower
  track without kerbs (to make up kerb time). Re-fit gripG in phase E,
  after the physics (D) is decided.

## Phase D — per-wheel rear grip, built + measured (2026-12-13; Robin: keep, then re-fit gripG)
- Car.slide: each rear wheel its own load (inner = half × rearLift
  clamped 0..2, outer = the rest), own peak (load sensitivity), own
  TMeasy force (tmeasy returns ONE reused tuple — read each wheel's
  numbers at once; a first port read them late = bug, caught before any
  run). Spool + outer push unchanged.
- Off the kerbs (everything changes where the inner rear is light):
  physics trace 40 025 value lines differ; braking suite 86/5/28 → 84/9/26,
  0 alarms — 270cc + 390cc P5 (lift-off tap) FAIL → ≈, Centralen TB 1 s
  ≈ → PASS; Racingkart looser (TB 0.5 / 1 s, S1 PASS → ≈, COAST ≈ → FAIL
  worst 36°, P5 FAIL → PASS), 270cc BRK-SWEEP PASS → ≈ (8° / 12°).
  Genk 390cc @0.98 69.97 → 70.60. Torslanda A @0.93 / 0.95 58.82 / 58.45 →
  59.02 / 58.75, @0.97 now crashes.
- Kerbs (LINE_KERBS=1): B_D (no warp) @0.93 / 0.95 58.73 / 58.33; C_D
  (warp) 58.75 / 58.42 — the twist now ACTS: H1 apex 259 → 266 m, 14.0 →
  14.6 s (video 15), T4 22.7 → 23.3 (video 24); T7 34.0, H2 41.7, last
  49.7 (video 35 / 43 / 51). Both @0.97 crash.
- Next: re-fit gripG (270cc to the video apexes with the kerb line +
  warp; 390cc to Genk); the Racingkart's looseness after (waits for Genk).

## gripG re-fit (2026-12-13; Robin: keep 1.55)
Grid (per-wheel rear + kerb warp; Torslanda with LINE_KERBS=1), best clean
lap over pace 0.93–0.98:

| gripG | Torslanda 270cc | Genk 390cc (amateur best 69.98–70.35, video PB 71.18) |
|---|---|---|
| 1.50 | 58.93 | 71.40 |
| 1.55 | **58.42** (0.95) | 70.60 |
| 1.60 | 57.90 (0.98) | 70.02 |
| 1.65 | 57.62 | 69.53 |

- Torslanda's apex times barely move with grip (±0.3 s 1.50 → 1.65); the
  bot is ~0.5 s ahead of the video at H1, ~1.3 s from T7 on.
- Why Torslanda got ~1.9 s faster than the 2026-12-11 fits: Robin
  RE-TRACED the whole track on a new aerial photo
  (backgrounds/Torslanda_utomhus.png): path-1 26 → 46 points, GP route
  1035.3 → 993.6 m, ~2 km of edge moved > 0.3 m (up to 7 m). Same physics,
  asphalt line: old track 60.67, new 58.75 (@0.95).
- Decision (Robin): the new trace is the real track; gripG stays 1.55 —
  Torslanda 58.42 vs the official 58.59 (target: a little quicker, toward
  the venue best 58.0). Genk (70.60 @1.55) re-checked once its kerbs are
  drawn (Torslanda's kerbs were worth 0.25–0.37 s).

## Left (phase E)
- Genk kerbs (Robin draws) → re-check Genk at 1.55.
- Should laptimes (expectedLapTimes) use the kerb line (LINE_KERBS) by
  default? Then `npm run laptimes -- --yes` with Robin; deploy (drivable
  kerbs + kerb physics together).
- Racingkart looser with per-wheel rear (COAST FAIL) — waits for its Genk data.

## gripG 1.60 (2026-12-13, Robin) — Torslanda at 1 010 m
- Re-traced Torslanda scaled by Robin (locally, editor "Scale track") to
  the venue's 1 010 m. Crash by wheels (crash-by-wheels.md). Kerb line,
  LINE_MARGIN 0.6 / 0.7: gripG 1.55 → 59.05 / 59.02; **1.60 → 58.63 /
  58.65** (clean at 0.98 too); 1.65 → 58.20 / 58.38; official 58.59.
  Apexes at 1.60 within ~0.6 s of the video (H1 14.6–14.8 / 15, T4 23.6 /
  24, T7 33.9–34.6 / 35, H2 42.4 / 43, last 50.4–50.7 / 51).
- 270cc + 390cc 1.60 (shared). Genk NOT re-checked (Robin hasn't updated
  it: no kerbs, trace / length unchecked).
- Braking suite 89 / 5 / 25, 0 alarms (this morning 86 / 5 / 28): lift-off
  tap P5 / P6 / P7 270cc FAIL → PASS, P6 / P7 390cc FAIL → PASS (P7: slip
  15°, caught 0.32 s) — the step-out goal; HAIRPIN 270cc / 390cc ≈ → FAIL
  (worst 14.4° at 35 km/h, full 50° steering, no brake) — an old "rental ≤
  7°" criterion Robin retired (1A, 2026-12-10: rentals MAY step out from
  too much steering on hairpin exits, catchable) — to rewrite; 390cc P5
  ≈ → FAIL (+0.8° vs the expected step-out); Racingkart looser (COAST FAIL,
  waits for its Genk data); 270cc BRK-SWEEP PASS → ≈.

## Genk at its real size (2026-12-13; Robin scaled it LIVE with "Scale track")
- Genk GP 1 315.31 → 1 360.00 m (+3.4 %), no kerbs yet. Torslanda live =
  1 010.00 m (start line ~0.6 m back vs Robin's local copy). Local S3
  re-fetched from the Space afterwards (both = live).
- 390cc best clean lap (pace 0.93 / 0.95 / 0.97 / 0.98):
  gripG 1.60 → 72.27 / 71.63 / 71.27 / **71.18**; 1.65 → … 70.70 / 70.73;
  1.70 → … 70.10 / 70.15. Real (kart-390cc.md): fast amateurs 69.98–71.54,
  Robin's video lap 71.18.
- So gripG 1.60 fits BOTH at their real sizes: Torslanda 58.63 (kerbs) vs
  58.59; Genk 71.18 (no kerbs) vs the video 71.18 / amateurs 69.98–71.54.
  The old "Torslanda wants more grip than Genk" came from both traces
  being too short (−1.6 % / −3.4 %).
- Left: Genk kerbs (Robin) → re-check; then laptimes (kerb line? margin
  0.6?) with Robin; deploy kerbs + physics together.

## Genk with kerbs (2026-12-13; Robin remade Genk LIVE, fetched)
- GP 1 360.20 m, 30 kerbs (after Robin's last save: 31 → 30, old kerb 11
  removed, old kerb 10 reshaped). Every kerb touches the edge (≤ 1.4 cm)
  except 3 BACKFILL pieces (design only, ~1 m off the asphalt behind a
  kerb, not drivable): now kerbs 2 / 17 / 29, each the same height as the
  kerb beside it (flat 1 / flat 16 / raised 28 at 7 cm — Robin set 17 flat
  to match). Robin also made kerbs flat (were raised): old 1, 3–8, 13, 17, 19.
- 390cc, gripG 1.60, lap 2 (pace 0.95 / 0.98):
  asphalt line 72.02 / 71.67 (was 71.18 @0.98 before the remake: the new
  outline is ~0.5 s slower, where not checked); kerb line (LINE_KERBS=1
  LINE_MARGIN=0.6) **70.68 / 70.33** (70.80 / 70.45 before the flat kerbs
  + the last save; flat vs raised moved < 0.03 s). Real: video 71.18, fast
  amateurs 69.98–71.54 → gripG 1.60 still fits.
- Apexes, kerb line @0.95 (first version of the track) vs the video:
  6.86 → 7.28 (+0.42), 11.38 → 11.73 (+0.35), 22.74 → 23.34 (+0.60),
  33.14 → 33.39 (+0.25), 44.26 → 43.71 (−0.55), 53.02 → 52.15 (−0.87),
  63.86 → 63.34 (−0.52), lap 71.18 → 70.80; apex 12 (56.50) isn't a bot
  speed minimum < 75 km/h. Behind until apex 6, ahead from apex 10 (the
  kerbs). The ~0.4 s before apex 1 is the same loss as 2026-12-09.
- Measured with fit.ts / an apex variant of it (scratch); tracks dumped
  from the local S3 into a JSON array first.

## RESUME HERE (2026-12-13 end; Robin: "we hold until I'm done with Genk, note down everything")

**Genk with kerbs: DONE** (section above). Original note kept below:
he is REMAKING Genk with kerbs, keeping it 1 360 m.
When he says done: ask published or local → `npm run fetch` (only once he
has published) or read his local bucket → check GP = 1 360 m and that the
kerbs connect to the edge → run the 390cc at gripG 1.60, asphalt line and
kerb line (LINE_KERBS=1 LINE_MARGIN=0.6), apex times vs his Genk video
(kart-390cc.md: 6.86 / 11.38 / 22.74 / 33.14 / 44.26 / 53.02 / 56.50 /
63.86 / 71.18; fast amateurs 69.98–71.54).

**Branches / worktrees (all commits as Robin, no co-author lines):**
- main = origin/main (8854a8d, "Scale track" editor tool, DEPLOYED).
- feat/kerbs-3d (~/Projects/formulai-kerbs-3d): 3D kerbs d01e866, ride
  ae43741, drivable kerbs 8b53f04 + docs. NOT merged; merged INTO this
  branch. Ship together with the physics (Robin's D2).
- feat/diagonal-jacking (THIS worktree ~/Projects/formulai-step-out): merge
  028e2d5, kerb heights 42723d7, frame twist 00958dd, LINE_KERBS option
  91d5042, per-wheel rear 5b39350, crash by wheels ee6bee8, gripG 1.60
  71ff86c, notes. NOT merged / pushed.
- feat/editor-scale (~/Projects/formulai-editor-scale): merged + deployed.
- Test servers 8081 / 5174: stopped (Robin, end of 2026-12-13). Start
  them from the worktree under test when needed (never 5173 / 8080).

**Tracks (live Space = local S3, fetched 2026-12-13):** Torslanda GP
1 010.00 m (re-traced + scaled by Robin), Genk GP 1 360.00 m (scaled, no
kerbs yet — being remade). Torslanda's WR (66.117, 2026-12-10, old track)
is still in records/torslanda.json — Robin decides on a reset.

**Numbers at real size, gripG 1.60 (this branch):** Torslanda 270cc kerb
line (margin 0.6) 58.63 s vs official 58.59, apexes within ~0.6 s of the
video; asphalt line ~59.3. Genk 390cc (no kerbs) 71.18 = the video lap.
Braking suite 89 / 5 / 25, 0 alarms.

**Measurement scripts** (untracked, the repo is public):
`.claude/tasks/kart-parts-scratch/scripts/kerbs/` — run from
`server/` with `node -r ts-node/register <script> <tracks.json>`
(a JSON ARRAY of track files: dump them from S3 first):
- apexRun.ts — lap + apexes + kerb contacts (env VARIANT, LINE_KERBS,
  NO_WARP=1 = twist off, LINE_MARGIN) — Torslanda.
- fit.ts — gripG grid (env GRIPG, WHICH=T|G, LINE_KERBS, LINE_MARGIN).
- laps.ts — every loop layout's bot lap (env ONLY=<track>).
- where.ts — where the bot crashes (hooks GameEngine.checkCarCollision).
- tyres.ts — how far each tyre is past the edge at a pose.
- lap.ts / lapT.ts / lapK.ts — older quick lap checks.
Scripts' imports use absolute worktree paths in places: check the top.

**Open decisions / next steps (in order):**
1. Genk with kerbs — DONE 2026-12-13 (kerb line 70.33–70.68 at 1.60).
2. Rewrite the braking suite's HAIRPIN test ("rental ≤ 7°" → catchable,
   Robin's 1A 2026-12-10); 390cc P5 ≈ → FAIL to look at.
3. laptimes: use the kerb line by default? margin 0.6 (bot needs it for
   Torslanda's H2 kerb)? → then `npm run laptimes -- --yes` WITH Robin.
4. Deploy: merge feat/diagonal-jacking (incl. kerbs) → main, with Robin.
   Agents' docs already describe drivable kerbs + crash by tyres.
5. Later: kerb grip factor (research says 0.90, low confidence; now 1.0),
   rubber + tyre marks on kerbs (kerbs-3d.md step 2b), Racingkart looser
   with per-wheel rear (waits for its Genk data), Robin's earlier note of
   the Player kart driving off by itself in my Chrome tests (unexplained).
