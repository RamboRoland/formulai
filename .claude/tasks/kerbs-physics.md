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
