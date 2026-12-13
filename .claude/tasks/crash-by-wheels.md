# Crash by wheels — plan FOR ROBIN'S REVIEW (2026-12-13)

Why: at Torslanda's hairpin 2 the kerb-line bot puts its inside wheels on
the apex kerb (0.88 m wide) and the kart's BODY corner swings out over the
grass → crash, because today any body corner off the surface = a crash
(GameEngine.checkCarCollision: the body rectangle's corners + sides). A
real kart's body (sidepods, bumpers) hangs over the grass freely — only
the TYRES touch the ground. Robin: "you will need that kerb to get good
time" → crash by wheels (2026-12-13).

## The rule (proposal)
- Grass: a crash when a WHEEL leaves the drivable surface (asphalt +
  kerbs): each of the four tyres' contact patch centre (Car.wheels():
  ± half the wheelbase, ± half the front / rear track) — plus the patch's
  sides between them (the segment FL→FR, FR→RR, RR→RL, RL→FL of the WHEEL
  rectangle crossing the edge, as the body sides are tested today, so a
  sharp inner corner between the wheels still counts).
- Tyre walls: still the BODY (a bumper hitting a barrier is a crash) —
  the body rectangle against the walls only.
- Decision D1: the wheel point = the tyre's CENTRE (proposal: a wheel
  half over the edge still runs) or its OUTER edge (stricter, ± half the
  tyre width).

## Rays (agents) — decision D2
- Today the ray origins are body points; with the body over the grass a
  body-corner ray would start off the surface → 0 without a crash (breaks
  "ray 0 ⇔ crashed"). Proposal: the same 12 rays, origins moved from the
  body rectangle to the WHEEL rectangle (corners = the wheels, edge
  middles = between them): always on the surface unless crashed; values
  grow by the overhang (~0.15 m sideways, ~0.2–0.4 m front / back).
  Agents' docs (docs/agent-protocol.md) updated; the App's debug rays
  (own copy: app/src/engine/rays.ts + carBody.ts) the same.

## Effect + proof
- Every track: karts may run ~0.15 m wider each side (the body overhang)
  → lap times a little faster everywhere, the agents' edge a little more
  forgiving. Measured: Torslanda (asphalt line + kerb line), Genk, all
  loop layouts' bot laps old vs new; braking suite (no collision there →
  identical); physics trace (no collision → identical).
- Then: Torslanda kerb line on the 1 010 m track (Kerb 10 in) vs the
  video; gripG check.
- Expected lap times / WRs: stale on all tracks after this (laptimes with
  Robin, as planned).

## Where
On feat/diagonal-jacking (with the kerb physics; ships together).

## Built (2026-12-13; Robin: D1 tyre OUTER edge, D2 keep body ray origins, build)
- GameEngine.checkCarCollision: the tyres' outer-side quad vs the
  drivable surface (corners + sides) + the body vs the tyre walls.
- Proof: every loop layout's bot lap (270cc @0.93 / 0.95 / 0.97, Genk +
  390cc) IDENTICAL old vs new (the asphalt line never brings the body
  near the edge); Vala GP / Jarfalla GP Short crash with both (known).
- Torslanda kerb line (1 010 m, gripG 1.55): still crashed at H2 — the
  inside FRONT tyre 6 cm past the kerb's outer side (its centre 2 cm) —
  bot precision; a line margin of 0.6 m (LINE_MARGIN, test override;
  default 0.5 unchanged) drives it: kerb line 59.53 / 59.15 / 59.05
  (@0.93 / 0.95 / 0.97), asphalt line 59.72 / 59.45 / 59.32; apexes (0.95)
  H1 14.7, T4 23.8, T7 34.0, H2 42.7, last 50.7 vs the video 15 / 24 / 35 /
  43 / 51. Kerbs ≈ −0.3 s / lap. Best clean 59.02 (margin 0.7 @0.97) vs the
  official 58.59.
- NB I first told Robin Kerb 10 (H2) was 0.36 m wide — WRONG (area ÷ its
  span along the hairpin's centreline); area ÷ half its perimeter = 0.88 m.
- Genk: NOT updated by Robin yet (no kerbs, trace / length unchecked) —
  don't fit gripG on it until then.
