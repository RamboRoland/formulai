# Kerbs drivable — plan FOR ROBIN'S REVIEW (2026-12-13)

Why: kerbs lie OUTSIDE the track outline, and a kart crashes (frozen)
as soon as any body corner leaves the outline. A wheel sits ~15 cm inside
the body corner, and a kerb starts rising 12 cm onto the asphalt, so a
wheel can never reach the raised part without crashing. Step 2 of
`kerbs-3d.md` (karts ride the kerbs in 3D: built, uncommitted) can't show.
The earlier kerbs plan already had it in the physics phase: "a kerb
counts as road (TrackGeometry: outline ∪ kerbs)".

Goal: the drivable surface = the asphalt (outline) ∪ every kerb's shape
(raised and flat). Grass beyond a kerb still = crash.

## Where the outline is used today (server)

| Use | Code | Proposal |
|---|---|---|
| Crash: a corner off the surface | `Track.isPointColliding` ← GameEngine | outline ∪ kerbs |
| Crash: a car side crossing the edge | `Track.segmentCrossesEdge` ← GameEngine:508 | outline ∪ kerbs |
| The 12 rays (agents' input) | `Track.castRay` ← GameEngine:287 | outline ∪ kerbs (D1) |
| Sector lines' ends | `sectorLineEnds` (castRay) | outline ∪ kerbs (a kart on a kerb still crosses them) |
| Random restart spawn | `Track.randomSpawn` (castRay, segmentCrossesEdge) | outline only (spawn on asphalt) |
| Track props placement | `trackProps.ts` | outline only (unchanged) |
| Racing-line bot / lap calc | scripts racingLine, minTimeLine (castRay) | outline ∪ kerbs, only with physics (D2) |
| Drawing (RenderTrack rings, paint, App) | renderTrack, App | unchanged |

## How (no new dependency)

A second `TrackGeometry` built from the kerb shapes (`Track.kerbRings()`,
the same rings the App draws), next to the outline's — the outline's
geometry is untouched, so a track WITHOUT kerbs behaves byte-identically.
- on the surface = outline.isOnTrack(p) || kerbs.isOnTrack(p) (each its
  own even-odd: a kerb overlapping the asphalt by 12 cm is fine)
- castRay: walk — inside the outline, cast to its edge; if the point just
  past it is on a kerb, carry on inside the kerbs to their edge; and so on
  (kerb ↔ asphalt), until a point off both: that distance. 0 off both.
- segmentCrossesEdge: the outline's / kerbs' crossings, a crossing counts
  only where the point just past it is off both.
- Tyre walls: still block (outline geometry's walls).

## Decisions (Robin)

- D1 rays: measure to the drivable edge (kerb's outer side) — keeps
  "ray 0 ⇔ crashed" true — or keep the asphalt edge (agents see the
  asphalt; a kart on a kerb would read 0 without having crashed).
  Proposal: drivable edge. Agents' observations change on tracks with
  kerbs (Torslanda now) → note in docs/agent-protocol.md.
- D2 when: kerbs drivable WITHOUT kerb physics = they drive like flat
  asphalt (full grip, no bump): free extra track width, lap times drop
  unrealistically. Proposal: build it now on feat/kerbs-3d (so step 2's
  ride shows and you can feel the lines), but do NOT deploy until the kerb
  physics (step 3: height → loads / grip) is in; bots / laptimes only
  after both.
- D3 flat kerbs: drivable too (painted run-off, at track level).
  Proposal: yes.

## Verification

- Tracks without kerbs (every Space track but Torslanda): physics trace
  byte-identical to main; bot laps identical.
- Torslanda: unit checks — points on each kerb = on the surface, grass
  past it = off; rays from the centreline across a kerb end at its outer
  side; a kart driven onto Kerb 1 doesn't crash, one past it does.
- Chrome (8081 / 5174): Player mode onto Kerb 1 and the hairpin kerb —
  step 2's ride pose visible (chase + low free camera). Robin drives.

## Built (2026-12-13; Robin: D1 drivable edge, D2 build now / deploy with physics, D3 flat too)

- `vector/drivable.ts` DrivableSurface (asphalt + kerbs geometry, shared
  walls); `TrackGeometry.segmentCrossingTs` (new); Track: `surface`,
  `castDrivableRay`, isPointColliding / segmentCrossesEdge / sector line
  ends on it; GameEngine rays → castDrivableRay. castRay unchanged.
- Proof: tsc; physics trace identical (stub track); a track without kerbs
  uses the outline geometry object itself (same code path). Torslanda:
  1221 / 1221 kerb points drivable, 2000 / 2000 grass points crash, rays
  reach the kerb's outer side (745 / 770 further than the asphalt; 766 /
  770 off just past the end, the rest unchecked — likely the 1000 px cap);
  old vs new rule agree on 18 700 poses off the kerbs. Robin drove on them.
- NOT to deploy before the kerb physics (step 3).
