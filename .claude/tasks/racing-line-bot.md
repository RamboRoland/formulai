# Racing-line lap-time bot (idea)

Status: PHASE 3 DRY RUN DONE 2026-12-09 (results at the end; --yes at deploy). STARTED 2026-12-08 (Robin: "2" = build it now, phases with his OK), worktree
~/Projects/formulai-outer-drive (feat/outer-drive). Noted 2026-11-10.

## Why
`npm run laptimes` (server/scripts/laptimes.ts) drives the CENTRELINE route (pure pursuit on
`track.route`), with corner speeds from the centreline radius. A driver uses the track's width
(outside → apex → outside), so the bot brakes where a real driver stays flat → expected lap times
are conservative (and × 1.3 on top).

Found on Torslanda GP turn 1 (.claude/tasks/analog-pedals.md, "Side finding — CLOSED"): 88°,
8–9.5 m wide, centreline R ≈ 22 m. Flying lap, Hyrkart270cc arrives ~71 km/h: flat out on the
centreline runs off at the grip limit; on a racing line R ≈ 43 m → needs ~0.92 g of 1.15 → flat
out holds (as in real life).

## What it would take (rough)
- A racing line per layout from the outline (inside / outside edges, tyre walls), e.g. a
  minimum-curvature line within the width minus the kart width and a margin.
- Speed plan from that line's curvature (grip limit), braking as today (below the rear lock,
  friction ellipse), pure pursuit on the line instead of the route.
- Proof: per layout old vs new lap times; every run clean; check against known real laps where we
  have them.
- Then `npm run laptimes -- --yes` (Robin's OK) + README table; maybe lower the 1.3 margin.

## Why now (2026-12-08)
Torslanda GP: Robin laps the real 270cc in 59 s (others 58, SM ~56). A lap calculation on the
centreline gives ~70 s; with the largest radius per corner inside the 8 m edges ~60 s at 1.25 g
(T1 51.7 m vs 22.8 m on the centreline). A quick stitched line + bot drove 70.4 s (line 1,063 m,
kinky, 0.8 m extra margin, bot ploughing in hairpins) — not good enough to judge the physics.

## Plan (phases; Robin's OK before each next one)
1. Racing line (`server/scripts/racingLine.ts`, scripts only, no game code): a closed
   minimum-curvature line inside the edges (outline + tyre walls via track.castRay) minus half
   the kart width and a margin. Method: 4th-difference smoothing (Σ|Δ²P|² ≈ Σκ²) on the line's
   OWN points, re-sampled evenly every outer pass (the earlier offset-from-centreline version
   bunched points on the inside of hairpins → hugged the apex, R 3 m), then pushed back inside
   the edges along the line's own normal. Proof: length (< centreline), per-corner tightest R
   vs the largest-R search (T1 ~52 m, hairpins ~11–12 m), an SVG of the line on the outline.
2. Driving bot on that line: feed-forward steering from the line's curvature + pure pursuit on
   the line, a speed plan from curvature (grip share), the kart's measured full-gas acceleration
   and the best brake (brakeTable). Proof: Torslanda GP clean laps, line error, lap time vs the
   lap calculation (~60 s @ 1.25 g).
3. laptimes.ts on the racing line for every layout (dry run old vs new, all clean); Robin's OK
   before `--yes`; docs.

## Phase 1 result (2026-12-08) — racing line, scripts/racingLine.ts
- Stage 1: 4th-difference smoothing on the line's own points, coarse → fine (8/4/2/1 m;
  plain 1 m passes barely moved: T1 stayed 22 m), pushed inside the edges (castRay along the
  line's normal), even re-sampling every 10 passes.
- Stage 2 (a kart track is hairpins: the slowest point decides): coordinate descent across the
  line minimising Σ curvature^10 nearby (≈ the sharpest point), inside the edges, 4 → 2 m.
- Torslanda GP, clearance 0.975 m (half 1.35 m width + 0.3): 1,016 m (centreline 1,035), ~1.3 s.
  Tightest R per hairpin 9.6 / 17.6 / 14.0 / 8.8 / 16.5 m (largest-R search 12.0 / 21.4 /
  18.2 / 10.9 / 21.4: 80–90 %); T1 > 30 m. SVG checked: outside → apex → outside.
- Lap calculation on it, 270cc @ 1.23 g: 59.9–61.3 s (Robin 59 s).
- Fixes in phase 2: the 2nd stage pushes points back inside (it only accepted moves that stayed
  inside; a 2 → 1 m re-sample had cut the 741 m apex to 0.51 m clearance) and ends at 1 m
  (no re-sampling after). True clearance (rays every 5°) now ≥ the asked 0.975 m everywhere.

## Phase 2 result (2026-12-08) — scripts/lineBot.ts (driveLine)
- Steering: feed-forward atan(wheelbase × signed curvature 0.15 s ahead) + Stanley at the
  front axle (heading error + atan(1.5 × off / (v + 2))). Speed: plan from curvature
  (setting × √(gripG g R), chord 6 m), measured full-gas accel + best straight braking
  (brakeTable); full gas below the plan, best brake (speed + steering) above it.
- Line clearance for the bot: half the width + 0.5 m (it strays up to ~0.3 m).
- Torslanda GP, 270cc (gas push, gripG 1.25), 3 laps from pole:
  0.85: 74.43 / 67.88 / 67.87 s (off ≤ 0.53 m) · 0.9: 72.93 / 66.02 / 66.02 (0.46) ·
  0.95: 71.63 / 64.53 / 64.50 (0.33) · 1.0: 71.63 / 64.33 / 64.38 (1.18) ·
  1.05: 74.28 / 66.97 / 66.82 (2.99, sliding) · 1.1: crash.
- Best flying lap 64.3 s vs the lap calculation on this line ~60–61 s vs Robin 59 s.

## Grip decision (2026-12-08)
- Venue timing (MegaTiming, ggc-outdoor): best per kart 58.0–60.7 s, fastest 10 % 60–62 s,
  median 64–65 s; karts stock 9 hk Honda (gokart.se), Caroli Hammerhead 150 kg. 56 s unconfirmed.
- Robin: gripG 1.55 ("but we must be missing something"). 270cc now: steady 1.33 / 1.47 /
  1.33 g at 30 / 50 / 70 km/h (spins at 70 with steering ≥ 0.2 — gas push + grip); line bot
  60.6 s flying (setting 0.95); lap calculation ~57.8 s @ 1.45 g; T1 flat.
- Open: what else is missing — sensitivity (each kart value ±10 %) with the line bot: CdA,
  Crr, efficiency, mass, front scrub, braking, edges/kerbs (line builder breaks below
  ~0.7 m clearance — fix if kerbs matter).

## Papers check + phase "split rear grip" (2026-12-08) — REVERTED
- Kart papers (Lot & Dal Bianco 2016 the only dataset; notes in the session scratchpad papers/):
  axle yaw moments match ours exactly; differences: (1) rear side grip while braking/driving
  too small (Lot's MF combined slip keeps ~87 % lateral at κ 0.1, μx 0.9 vs μy 1.5); (2) inner
  rear lift too slow (liftSeconds 0.15 vs ~0.04–0.08 s from Lot's stiffnesses); (3) 270cc at
  gripG 1.55 spins with steering held (spool gone at full lift → rear-limited; real karts push);
  (4) gas push too strong near the limit; (5) front falls off too fast past the peak.
- Tried: `longitudinalGripG` (rear Dx ≠ Dy in TMeasy; unset = byte-identical physics trace),
  270cc 1.15 along / 1.55 across → brake stabs spin MORE (0.1 s full brake 15° → 45°). TMeasy's
  combined rule spends the whole budget at the along-peak slip; lowering Dx only gets there
  sooner. Reverted from the snapshot (src identical to before).
- Next candidates: the rear's combined-slip rule (MF-style weighting, Lot Fig. 4 rBy1 12 /
  rCy1 0.6) and the high-grip balance (#3).

## Result 2026-12-09 — the grip conflict solved, phase 3 dry run

Robin: "make this accurate now". Steps (each with his OK):
- Lap calc with the corner-exit cost (front scrub drag ≈ the 9 hp engine's pull at ~40 km/h,
  1.25 g): the drag-free calc was 2–3 s optimistic; the line bot is within 0.1–0.5 s of the
  calc with the drag (`scripts/minTimeLine.ts`).
- Real data: Robin's video splits (2022, 59 s) matched the ideal calc to the second up to
  hairpin 2; the venue's line drawing has 6 braking zones = ours; kerbs ~1.0–1.2 m (−0.35 s
  calc, not in game); braking: no rental data, racing-kart logs (0.8–0.9 g) consistent with
  our rear-only formula at their grip → braking kept.
- Fleet: Sodi SR5 + 9 hp Honda since ~2023 (gokart.se/information); SR5 GX270 gearing
  2:1 + 27/51 → 80 km/h ≈ 5500 rpm (de-governed) → gearRatio 3.778 (−0.8 s). No CVT.
- The conflict: at gripG 1.45 the kart spun (inner rear fully lifted → no spool → rear lets
  go) because our front tyre held 96 % grip at 13° slip. The fastest-lap data's front shape
  (MF 5.2 C 2.13, E 0.8; peak ~4.9°, 83 % at 13°) makes an overdriven kart PUSH →
  `tyre.frontKartTyre`, `slip.frontTyreData` (270cc only; Centralen / Racingkart wait for
  Genk — on them it cut the Centralen's steady max to 0.87 g by spool understeer).
- 270cc: gripG **1.45**, driver 75 kg, efficiency 0.92. Braking suite vs main: 0 worse
  (PASS 64 → 68), 0 g-alarms (270cc limits 0.9 / 1.65 g). Line bot Torslanda GP **59.8–60.0 s**
  (setting 0.95), apexes 13.9 / 23.0 / 34.1 / 42.8 s vs the video's 14 / 23 / 35 / 43 s.
  Robin on keyboard: 61 s, "felt good, and tolerant like a rental kart is".
- Bot (fixed code): turn-rate steering (0.1 s), Stanley 3, front kept within its tyre's peak
  slip, speed plan with the exit drag (EXIT_SLIP_DEG 3.2) and braking in the grip circle.
- Racing line: kept on the layout's own road (in-order match to the centreline: Jarfalla GP
  Short escaped through an open junction); a diagonal clearance check was tried and reverted
  (no help at Vala, Torslanda 0.25 s slower).
- Phase 3 dry run (`npm run laptimes`): loops on the line bot, no clean run → the centreline bot
  (†: Helsingborg Vala GP), one-way layouts skipped (Robin: they'll be removed); 21 values
  change in 7 files, e.g. Torslanda GP 105.4 / 115.4 / 85.1 → 90.6 / 85.6 / 69.7. Jarfalla GP
  Short: no clean run with either bot (kept) — the junction passage is narrower than the line's
  margin; look at it in the editor. NOT written: `--yes` at deploy with Robin's OK, and the
  world records cleared then (Robin: "too large a change").
- Removed trials: REAR_COMBINED / RCX1 (MF combined-slip weighting; off in every test today —
  an idea for later), GRIP_270, OUTER_DRIVE (the gas push is fixed code).
- Baseline for Genk (Sodi RT8, GX390, 90 km/h): `.claude/tasks/torslanda-270cc-reference.md`.
