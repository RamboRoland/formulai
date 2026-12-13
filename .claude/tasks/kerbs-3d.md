# Kerbs in 3D (step 1 of 3)

Robin 2026-12-13: "make the 3D visuals [of the kerbs]? and make the karts
ride them?" Order agreed: 1 = 3D kerbs (look only) → 2 = karts ride them
visually → 3 = kerb physics. Each step: plan → Robin reviews → build.
This file = step 1 only.

## Done before (design check 2026-12-13)

- Torslanda (Space, published): 14 kerbs, 10 raised + 4 flat, all
  "across", all free shapes, none with its own profile (all on
  KERB_DEFAULTS). Raised = inside of the corner, flat = exit (outside).
  Kerb 3 (raised, outside of the right hairpin) is correct (Robin).
- Rendered OK in the editor, 2D isometric and 3D chase (flat paint).

## Profile source (research 2026-12-13)

- SBF (Sweden): no kerb profile rule found (KA-T 2024, SM 2024, CK 2026).
- CIK-FIA Circuit Regulations 2025 §14.6: only paint (two colours, red /
  white recommended) + repair; no height / angle.
- The only numbers: MSA (South Africa) National Karting Regulations 2020
  Art. 4 g): "at the point that they meet the track surface, should have
  a vertical rise of not more than 40mm above the circuit surface and
  shall have a slope to their outer edge not exceeding 5%."
- Robin: use the rule shape. A steep short rise at the asphalt, then a
  shallow top — the reverse of the current defaults (shallow, then steep).
- CORRECTION to what I said earlier: the four profile fields CAN describe
  it (steep `firstAngleDeg` over a short `firstWidthM`, then a shallow
  `secondAngleDeg` up to `heightM`); no model change needed, only the
  defaults and the comment. Only a top that FALLS toward the outer edge
  can't be described.

## Open questions (Robin)

- Q1: does the 5 % top RISE toward the outer edge (the kerb gets higher
  the further out) or is it flat / falling? The rule text doesn't say.
  Proposal: rising (a falling top doesn't fit the fields).
- Q2: the cap `heightM` — with a rising top a 1 m kerb would reach
  4 + 4.5 = 8.5 cm. Proposal: heightM 0.07 (estimate), so wide kerbs go
  flat on top past ~0.7 m.

## Changes (proposal)

1. KERB_DEFAULTS (both copies, `tracks/types.ts`): firstAngleDeg 22,
   firstWidthM 0.10 (→ 4.0 cm, the rule's rise; a short chamfer instead
   of a sheer step — estimate), secondAngleDeg 2.9 (5 %), heightM per Q2.
   Comment updated (source above). Tracks without their own values (all
   of Torslanda) take the new defaults; nothing in the files changes.
2. `vector/kerbProfile.ts` (both copies, like grid.ts): `kerbHeightAt(
   distanceM, profile)` = height above the asphalt at that distance from
   the track edge (0 at the edge; flat kerb → 0). Pure; step 3's physics
   uses the server copy, the App uses its copy now.
3. Protocol (both copies, `view.ts`): `RenderTrack.kerbs[].profile`
   = the resolved four numbers, null for a flat kerb.
   `renderTrack.ts` fills it (defaults applied on the server, the App
   never needs KERB_DEFAULTS to draw).
4. `engine/kerbMeshes.ts`: a raised kerb's mesh = the ring triangulated as
   now, then the triangles split until every side ≤ 10 cm; each vertex
   lifted to kerbHeightAt(its distance to the nearest track edge). The
   sides of the ring that leave the edge (where the kerb stands above the
   grass) get a vertical skirt down to the ground. Same red / white
   texture (top view). castShadow on. Flat kerbs: unchanged (flat mesh).
   Estimate: Torslanda ~200 m² of kerbs → ~40 k triangles total.
5. Not touched: physics, collision, rays, bots, lap times (the server
   only sends a new field); 2D isometric view (flat painting); editor
   (its inspector just shows the new defaults); tyre marks / rubber.
   Until step 2 the kart's wheels sink into a raised kerb (≤ 7 cm).

## Verification

- tsc server + App; server physics trace byte-identical to main (no
  physics change); 270cc bot lap on Torslanda identical.
- Chrome (test servers 8081 / 5174, never Robin's ports): chase,
  cockpit, orbit at Kerb 1 (apex), Kerb 3 (outside), a flat kerb, a
  hairpin; before / after crops. FPS before / after on Torslanda.
- Robin judges the look.

## Where

Worktree `~/Projects/formulai-kerbs-3d`, branch `feat/kerbs-3d` from
main. Commit only after Robin's OK; no merge / push without him.

## Result (2026-12-13, built; Robin: "thats good")

Changes vs the plan above, all from Robin's review in Chrome:
- Q1 rising, Q2 7 cm. The rise starts at the kerb's INNER edge (over the
  12 cm edge line it covers), not at the asphalt edge
  (`kerbHeightAt(edgeDistanceM)`: signed, − on the asphalt).
- Stripes as GEOMETRY, not a texture (sharp at any distance): each 10 cm
  cell's triangles cut where the stripe value crosses a block / band edge;
  the value per corner (equal at shared corners → no saw-teeth); the arc
  length projected along normals blended between the edge's corners
  (`smoothArc`: no steps round a hairpin); unwrapped at the edge ring's
  start (else thousands of cuts froze the page); ≤ 8 cuts per triangle.
- The kerb's inner edge cut at the edge line's inner edge (the 2 cm step
  from the 2D ring's +0.5 px gone); the side wall cut the same way (no
  grey wedge past the tip) and split at the stripes.
- Depth colouring: hard toon tones, no gradient (Robin): the steep rise
  × RISE_SHADE 0.55 (cut at the crease), top × 1, side wall × WALL_SHADE
  0.45.
- Proof: tsc both; physics trace byte-identical to main; headless build
  on Torslanda 14 kerbs, 102 k triangles, 0.88 s; Chrome (8081 / 5174).

## Next

- Step 2: karts ride the kerbs visually (wheel heights → body tilt / lift,
  App or server-sent). Plan first.
- Step 2b (Robin 2026-12-13): rubber + tyre marks on kerbs — the kerb
  material reads the rubber line's laid texture (world position), tyre
  marks follow the kerb height. After step 2 (the wheels must ride up).
- Step 3: kerb physics (server `kerbHeightAt`; parked work on
  feat/diagonal-jacking, `.claude/tasks/kart-parts.md`).

## Step 2 plan — karts ride the kerbs (visual only) — FOR ROBIN'S REVIEW

Goal: in 3D the kart (body AND wheels) sits on a kerb when a wheel is on
one: lifted and tilted to the ground under its four wheels. Display only:
the server / physics are untouched (until step 3 the physics still drives
as if the kerb were flat; this only shows where the kerb is).

1. `engine/kerbGround.ts` (new, App): built once per track from the
   RenderTrack kerbs — `heightAt(x, y)` (world px) = the kerb surface there
   (inside a raised kerb: kerbHeightAt of its signed edge distance; else
   0). The helpers it needs (nearest edge segment, asphalt side, inside)
   move out of kerbMeshes.ts into it and kerbMeshes uses them — a pure
   move, proven: the kerb meshes byte-identical before / after (hash of
   positions + colours).
2. `Scene3D` per car per frame: the four wheel contact points from the
   frame's `wheels` (front / rear track, wheelbase) + position + angle →
   four heights. Pose (a rigid kart on uneven ground: plane fit):
   lift = mean of the four, pitch = atan((front − rear) / wheelbase),
   roll = atan((left − right) / mean track). Applied to the whole kart
   (pivot: Euler order YXZ — heading, then pitch, roll), on top of the
   existing g-tilt of the body (unchanged). Crashed / wrecked karts: not.
3. Cost: 4 lookups per kart per frame, each a bounding-box test over the
   track's kerbs + one point-in-ring + nearest edge over that kerb's own
   edge segments (precomputed): negligible.
4. Not touched: server, protocol, physics, tyre marks / rubber (step 2b),
   the 2D views.

Verification
- tsc; kerb meshes identical after the helper move (hash).
- Headless: heightAt vs the mesh surface at 1000 random points inside
  kerbs → ≤ 2 mm apart (the mesh is linear over 10 cm cells).
- Chrome (8081 / 5174): Player mode driven onto Kerb 1 and the hairpin
  kerb (scripted keys) — crops from chase + low free camera: wheels on the
  kerb, body tilted, no wheel sunk in or floating. Robin drives and judges.

Open question
- Q3: plane fit (all four wheels share one plane; on a 7 cm kerb the kart
  tilts ~3–4°) vs per-wheel (each wheel sits exactly on its ground, the
  body follows the mean — looks like suspension, which a kart doesn't
  have; a real kart's rigid frame lifts a wheel instead). Proposal: plane
  fit now; step 3's physics (frame warp) can replace it with real values.

## Step 2 — built (2026-12-13, Robin: plan OK, plane fit)

- `engine/kerbGround.ts`: KerbGround.heightAt + the edge helpers moved out
  of kerbMeshes.ts (pure move: kerb meshes hash fdab81df… before = after).
  heightAt vs the mesh surface: mean 0.05 mm, worst 1.3 mm (1000 points).
- `Scene3D.kerbRide`: four wheel heights (`wheelsOf` + `carPoint`) → plane
  fit → whole kart lift / pitch / roll (YXZ), crashed → flat.
- Found while testing: karts could never reach a kerb (corner off the
  outline = crash) → `kerbs-drivable.md`, built the same day.
- Robin drove onto the kerbs (test servers): drivable OK; the lean is
  subtle (≤ ~4°); a temporary ×5 showed it moves (removed). "More turn"
  on a kerb = physics → step 3.
