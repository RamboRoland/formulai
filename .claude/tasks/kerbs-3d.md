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
