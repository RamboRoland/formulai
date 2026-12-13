# Scale a whole track in the editor — plan FOR ROBIN'S REVIEW (2026-12-13)

Why: Robin's re-traced Torslanda measures 993.6 m on the GP route; the
venue says 1 010 m (goteborg.com, IAME) — ~1.6 % short (~0.95 s of lap).
Robin: "can we make a part in the editor where I can scale everything …
and still keep everything in the same place?" — set by a TARGET LAP
LENGTH; scale EVERYTHING (paths, outline, kerbs incl. band widths, areas,
tyre walls, sector lines) — and the background photo with it, so the
drawing stays exactly on the photo.

## The tool (App only, track editor; no server / game change)
- Where: the file-menu area / a "Scale track…" button (Track tab).
- Dialog: layout (loop layouts; default the active one) → its current
  route length (the same buildRoute as the Layout tab's "Length") →
  "Target length (m)" → factor = target / current, shown with the new
  length before Apply. Apply / Cancel.
- Apply: every coordinate p → pivot + factor × (p − pivot), pivot = the
  centre of the track's bounding box (any fixed point works; the camera
  re-fits):
  - paths: anchor pos + controlIn / controlOut (absolute), halfWidth ×
    factor
  - outline nodes: pos + in / out
  - kerbs: nodes (+ band: start, end, widthM, taperM × factor)
  - areas: nodes
  - every layout: sector lines' pos, main sector lines' pos, tyre-wall
    nodes
  - background: offset → pivot + factor × (offset − pivot), scale ×
    factor (rotation unchanged) — the photo stays under the drawing
- NOT scaled (real-world sizes): the start-grid settings (box size, gaps
  — metres), kerb profiles (height / angles), edge-line width.
- The outline stays "in date" (outlinePathsKey re-keyed to the scaled
  paths), so the editor doesn't ask to regenerate it.
- Nothing is saved until Robin saves / publishes as usual.

## Effects to know
- Publishing the scaled Torslanda makes its world record + expected lap
  times stale (as any geometry change): reset the WR file and re-run
  laptimes (with Robin) — and the physics branch's measurements are
  re-run on the new size.

## Proof
- Unit check (scratch script on a COPY of Torslanda, never Robin's file):
  scale ×1.0165 → GP route 1010.0 m; every point's distance from the pivot
  × factor; a scaled kerb / outline still lines up (kerb rings follow the
  edge: the same followEdge result scaled); scale by 1 / factor → back to
  the original (within rounding).
- Chrome (test servers): open a copy, scale, look on the photo
  (alignment), save to a TEST bucket only.

## Where
Branch `feat/editor-scale` from main (worktree
`~/Projects/formulai-editor-scale`, test servers 8081 / 5174 like the
others); App only → can be merged + deployed on its own, then Robin scales
the live Torslanda himself.

## Built (2026-12-13; Robin: build it, commit + merge to main)
- `app/src/tracks/vector/scaleTrack.ts` (layoutRouteLength, trackCentre,
  scaleTrack) + the panel in `views/TrackEditorView.ts`.
- Proof on a copy of Torslanda (in memory, never saved): GP 993.60 →
  1010.00 m (×1.01651); every point at factor × its distance from the
  pivot (worst 9e-13 px); a photo pixel and the drawn point on it stay
  together (3e-13 px); scaling back by 1 / factor → 993.60 m; kerb rings
  follow the edge (the one comparable ring 0.23 cm). Chrome (8081 / 5174,
  NOT saved): GP 993.6 → 1010.0 m, the drawing stays on the photo, kerbs on
  the edges, areas × factor².
