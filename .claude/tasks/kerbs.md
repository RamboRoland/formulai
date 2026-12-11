# Kerbs (plan, 2026-12-11 — for Robin's review, not started)

## Goal
Robin draws the REAL kerbs in the LIVE track editor first ("we have to be
able to push kerbs before everything else — build it in live"); the
physics that drives on them comes later, on the physics branch
(`feat/diagonal-jacking`), after `npm run fetch` brings the drawn kerbs
home. Why: Torslanda's remaining lap gap (~0.5 s vs the filmed lap) is
believed to be the kerbs at hairpin 2, T4 and the last corner (Robin uses
them; kart-parts.md "Hairpin 2 kerb test").

## Decisions (Robin, 2026-12-11)
- Kerbs are PER TRACK (physical, like the outline; every layout drives
  over the same kerbs).
- A kerb is a CLOSED AREA: Robin places every point — where it starts and
  ends along the track, and how far it reaches out and in. It overlaps the
  track edge ("connected to the track"). The taper at the ends = drawing
  them pointy.
- Edited in the OUTLINE tab, with the trace background visible (the
  editor draws the background under every tab already).
- Branch `feat/kerbs` from main (the unpushed main commits — the 390cc
  etc. — go live with it).

## Phase 1 — format, editor, drawing (this branch; deployable)
Game behaviour UNCHANGED: kerbs are stored, edited, sent and drawn; the
outline stays the crash edge, collision / rays / bots / lap times don't
see them (Track keeps them out of `TrackGeometry`).

1. Format (both copies: `server/src/game/tracks/types.ts`,
   `app/src/tracks/types.ts`; docs `.personal/vector-tracks.md`, new
   section "Kerbs"):
   `vector.kerbs?: Kerb[]` next to `outline`;
   `Kerb = { nodes: OutlineNode[] /* closed, ≥ 3 */; heightM?; profile? }`
   — the profile (for phase 2, stored now so Robin can set it while he
   draws): the height and the two angles (Robin: "a shallow one where it
   touches the track, then a higher one") — `heightM` (default 0.05),
   `firstAngleDeg` (8) over `firstWidthM` (0.2), `secondAngleDeg` (25).
   Defaults are estimates; omitted = default.
2. Serialize + validate (both copies of `serialize.ts` — today unknown
   keys are silently DROPPED, so without this a save deletes kerbs):
   write (drop unfinished < 3 nodes, round), read (array, each ≥ 3 nodes
   via readNode, numbers > 0 or throw). NB the server doesn't validate on
   save; a bad kerb throws when the Track is built → the whole track
   unraceable → strict validation + a check script over every track.
3. Editor, Outline tab (`OutlineTab.ts` hosts a new `KerbEditor`, cloned
   from `TyreWallEditor.ts` — closed areas instead of open chains):
   - "Add kerb": click points (grid snap, Shift = free); Enter /
     double-click / Esc closes the area (< 3 points = cancelled).
   - Select (click the area / its row), drag points + handles (mirrored,
     Alt = independent), click the curve to insert a point, Delete = the
     point (≥ 3 kept) or the whole kerb.
   - Bottom-left list "Kerbs" (one row each, length), inspector: height,
     the two angles + the first part's width, Add / Remove curve handles,
     Delete point, Delete kerb.
   - Drawn red / white striped, semi-transparent so the background shows
     through while placing; the outline's own editing keeps working
     (kerb hits first only in kerb mode / when a kerb is selected).
   - EditorTab state + `TrackEditorView` getState / replaceTrack carry
     kerbs (the unsaved-changes check then sees them automatically).
4. Server: `Track` keeps `kerbs` (NOT in buildOutlineGeometry);
   `renderTrack.ts` sends them (protocol `RenderTrack.kerbs`, both copies
   of `protocol/view.ts`; flattened rings for drawing).
5. App drawing: 2D `DrawTrack.ts` (red / white band between the edge
   paint and the tyre walls); 3D `Scene3D.buildTrack` — flat red / white
   paint on the ground in phase 1 (a raised kerb mesh can come with
   phase 2).
6. Verify: a script round-trips every Space track (fetch copy) through
   serialize / deserialize (identical without kerbs); physics trace +
   laptimes dry run byte-identical / unchanged (kerbs ignored by the
   game); editor checked in Chrome (draw, edit, save, reload, publish to
   a LOCAL copy — never Robin's real track); viewer shows them 2D + 3D.
7. Docs: `.personal/CLAUDE.md` (track editor / rendering), README
   (editor), vector-tracks.md.
8. Robin merges + deploys; draws the kerbs live; `npm run fetch`.

## Phase 2 — kerb physics (later, on the physics branch, after the real kerbs exist)
- A kerb counts as road (TrackGeometry: outline ∪ kerbs); a wheel on it
  stands higher by the profile (depth from the asphalt edge → two angles,
  up to heightM) → the frame twists → diagonal load (scratch model:
  candidates/eng4 `physics/kerb.ts`); per-wheel rear grip (eng4 / eng5).
- The bot's line may use the kerbs; recheck grip 1.55 at Torslanda +
  Genk; then `npm run laptimes -- --yes` with Robin.

## Open (Robin)
- Default kerb numbers (5 cm, 8° over 0.2 m then 25°) OK as estimates?
- Stripe look: red / white (karting standard), or other colours per kerb?

## Phase 1 — built (2026-12-11, uncommitted, for Robin's review)
- Robin's additions while building: a FLAT toggle per kerb ("a toggle on flat or not"); stripes ACROSS or ALONG the edge (his Genk photo of a wide run-off kerb); two kerbs can be JOINED (a point near another kerb's point lands on it); the trace background now shows on the Outline tab too (it was Track-tab only).
- Verified: every Space-copy track saves identically to main (8/8); a kerb round-trips; bad kerbs rejected; unfinished dropped. Editor in Chrome (test server 8081 + App 5174, a SEPARATE local bucket `formulai-kerbtest`, throwaway editor password): draw, close (button / Enter), join, flat + along, save, publish. Game view: 2D + 3D (chase) drawn, across + along. Game unchanged: 270cc bot lap with 3 kerbs = without (66.300000 / 60.233333), physics trace byte-identical to main.

## Track areas (2026-12-11, Robin: "add a more custom section … an extra curve beside the main line"; "Extra asphalt area"; "Merge into outline"; "require it to be directly connected"; "don't show the kerb colours on the Outline tab")
- Built: `vector.areas` (TrackArea, both copies), Track tab "Add area" (generic `AreaEditor` now shared with kerbs: `kerbKind` / `trackAreaKind`), "Add to outline" (`vector/outlineMerge.ts`: union + refit only the changed stretch; refuses separate pieces; a side between two on-edge points follows the edge), Generate / the guide include connected areas. Kerbs on the Outline tab = edge lines only (solid raised, dashed flat). Points snap onto outline nodes too.
- Verified: Torslanda (scratch copy) H2 apex area → 234 / 239 nodes kept; area far away refused; area inside the track refused; editor test bucket: an area in the infield refused, one snapped onto the inner edge merged (236 / 239 kept, 2 rings).
