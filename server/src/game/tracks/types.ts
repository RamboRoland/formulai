import { Vector } from '../components/Vector';

// Single anchor on a track's centerline. The curve segment TO the next anchor
// uses `controlOut`; the curve FROM the previous anchor uses `controlIn`.
// Omit controls for linear segments.
//
// `halfWidth` is the track's half-width at THIS anchor in world pixels.
// Interpolated between neighbors so segments can taper.
export type Anchor = {
    pos: Vector;
    controlIn?: Vector;
    controlOut?: Vector;
    halfWidth: number;
    // If true, dragging one bezier handle does NOT mirror the other (the two
    // move independently). Default is symmetric (undefined / false) so simple
    // smooth curves stay smooth. Users can flip this per-anchor via an
    // inspector toggle; holding Alt during a drag temporarily inverts the
    // current mode (symmetric → asymmetric for that drag, and vice versa).
    asymmetric?: boolean;
};

// A sector line sits anywhere along a path's centerline — not necessarily at
// an anchor. Edge points (start/end of the sector line) are DERIVED at
// runtime by projecting ±halfWidth perpendicular to the tangent.
export type SectorLine = {
    pos: Vector;
    // Id of the path it sits on (no ambiguity at junctions).
    path: string;
    // Direction of travel here: 1 = the path's anchor order, -1 = against it.
    dir: 1 | -1;
    // Exactly one sector line per track is the start and exactly one is the
    // finish; the same sector line may be both (= loop track). Stored as flags
    // so they stay attached to their sector line when the list is re-sorted.
    isStart?: boolean;
    isFinish?: boolean;
};

// One sector line setup on a track. A track (shared geometry) has one or more
// layouts. Loop vs one-way is derived per layout (start === finish → loop).
// One of the lines that end a layout's main sectors (placed in the editor's
// Layout tab): on a path, with the direction of travel there. Timing reads
// where it meets the driving line (Track.mainSectorEnds).
export type MainSectorLine = {
    pos: Vector;
    path: string;
    dir: 1 | -1;
};

export type Layout = {
    id: string;                                // stable key, e.g. "layout-1"
    name: string;                              // shown in dropdowns
    // Array order IS the lap order: start first; on a one-way layout the
    // finish is last. Direction lives on each sector line (`dir`).
    sectorLines: SectorLine[];
    expectedLapTimes: Record<string, number>;  // per car class, per layout
    // Tyre walls that close the roads this layout doesn't use (shared
    // geometry stays open for the other layouts). Omitted = none.
    walls?: TyreWall[];
    // Start grid behind the start line (vector/grid.ts): number of boxes
    // (min 2) and the side of pole, seen in the direction of travel.
    // Omitted = 2 / 'left'.
    gridSlots?: number;
    gridPole?: 'left' | 'right';
    // The lap's 3 main sectors (S1 / S2 / S3): the lines that end S1 and S2
    // (any order; the driving line decides). Omitted / fewer than 2 = the
    // lap split in thirds by distance.
    mainSectorLines?: MainSectorLine[];
};

// One node on the track outline. Same idea as an anchor: the curve TO the
// next node uses `out`, the curve FROM the previous node uses `in`; omit a
// handle for a straight side. `asymmetric` = handles move independently
// (corners); default mirrored, like anchors.
export type OutlineNode = {
    pos: Vector;
    in?: Vector;
    out?: Vector;
    asymmetric?: boolean;
    on?: KerbLink;     // kerb nodes only: attached to another kerb's side
};

// A kerb node attached to another kerb (.claude/tasks/kerb-attach.md): it
// sits on kerb `kerb` (its id)'s side `side` (that kerb's node side → side
// + 1) at share `t` (0..1) of that side's length as built
// (vector/kerbRings.ts) — it follows that kerb when it changes.
export type KerbLink = { kerb: string; side: number; t: number };

// A row of tyres (0.6 m each) along an OPEN bezier chain of bend points —
// same node shape as the outline. Collides as a smooth band; drawn as tyres.
export type TyreWall = {
    nodes: OutlineNode[];   // ≥ 2; first → last, no closing segment
};

// A kerb (.claude/tasks/kerbs.md): a CLOSED area of bezier nodes — the
// outline's node shape — drawn over the track edge, per track (every
// layout drives over the same kerbs). Robin places every point: where it
// starts and ends along the track, how far out and in it reaches; pointy
// ends = a taper. For now it is only drawn: the outline stays the crash
// edge. The profile (3D now, the physics later): across the kerb, from
// its inner edge (over the edge line it covers), it rises at `firstAngleDeg` for
// `firstWidthM`, then at `secondAngleDeg`, up to `heightM`, level beyond
// (`vector/kerbProfile.ts`). Omitted = KERB_DEFAULTS. A flat kerb (Robin:
// "a toggle on flat or not") is painted at track level: no rise, its
// profile ignored.
export type Kerb = {
    id?: string;               // stable id (other kerbs attach to it by this); unique per track
    nodes: OutlineNode[];      // ≥ 3; closed (the last connects back to the first)
    flat?: boolean;            // true = no rise (painted at track level); omitted = raised
    inheritHeight?: boolean;   // true = level at the top of the raised kerb(s) it is attached to (kerbProfiles)
    band?: KerbBand;           // a kerb ALONG the edge (its points are rebuilt from this + the edge); omitted = free (hand-placed points)
    stripes?: 'along';         // the paint: 'along' = red / white bands parallel to the edge (wide run-off kerbs); omitted = blocks across the edge (apex kerbs)
    heightM?: number;          // its top above the asphalt (m)
    firstAngleDeg?: number;    // the shallow part where it meets the asphalt (°)
    firstWidthM?: number;      // ... this wide (m)
    secondAngleDeg?: number;   // then the steeper part, up to heightM (°)
};

// An extra asphalt area (.claude/tasks/kerbs.md "Track areas"): a CLOSED
// bezier area drawn on the Track tab beside the main line, for a shape the
// paths can't make (a widening, a bulge, a run-off). It only shapes the
// OUTLINE — merged into it ("Add to outline") and included by Generate —
// and must touch the track (an area that would be a separate piece is
// refused). The game reads the outline, never the areas.
export type TrackArea = {
    nodes: OutlineNode[];      // ≥ 3; closed
};

// A kerb along the edge (Robin: "the outer side isn't parallel"; settings
// per kerb): from `start` to `end` (both ON the track edge) its track side
// follows the edge and its outer side runs parallel to it, `widthM` out on
// `side` (+1 / −1 = the edge's normal), tapering over `taperM` to the two
// points. The editor rebuilds the kerb's nodes from this (and from the
// edge when the outline changes); the game reads the nodes.
export type KerbBand = {
    start: Vector;
    end: Vector;
    widthM: number;
    taperM: number;
    side: 1 | -1;
};

// A kerb's profile when not set (.claude/tasks/kerbs-3d.md). SBF and
// CIK-FIA set no kerb profile; the only numbers found: MSA (South Africa)
// National Karting Regulations 2020 Art. 4 g) — "a vertical rise of not
// more than 40mm" where the kerb meets the track, then "a slope to their
// outer edge not exceeding 5%". Here: the 4 cm reached over a 10 cm
// chamfer (22°, estimate), then 5 % (2.9°) rising outward (Robin
// 2026-12-13), level from 7 cm (estimate, Robin).
export const KERB_DEFAULTS = { heightM: 0.07, firstAngleDeg: 22, firstWidthM: 0.10, secondAngleDeg: 2.9 } as const;

// A closed ring of outline nodes (last connects back to first). A loop
// track has an outer ring plus one inner (infield) ring; on-track = inside
// an odd number of rings, so ring direction doesn't matter.
export type OutlineRing = OutlineNode[];

// One centerline of a track: the main loop (closed) or a connector road
// (open; its end anchors sit on another path so the roads join). All paths
// together are the track's shared geometry.
export type TrackPath = {
    id: string;          // stable key, e.g. "path-1"
    anchors: Anchor[];
    closed: boolean;     // true = last anchor connects back to the first
};

// The track's main path: the first closed path, else the first path. Older
// files' sector lines (no `path`) load onto it.
export const mainPath = (paths: TrackPath[]): TrackPath | undefined =>
    paths.find(p => p.closed) ?? paths[0];

let layoutSeq = 0;
// New empty layout with a unique id. `name` defaults to "Layout N".
export const createLayout = (name?: string): Layout => {
    layoutSeq++;
    return {
        id: `layout-${Date.now().toString(36)}-${layoutSeq}`,
        name: name ?? `Layout ${layoutSeq}`,
        sectorLines: [],
        expectedLapTimes: {},
    };
};

// The one-and-only on-disk track format. Vectors are the source of truth
// for both visuals and bounding boxes. No PNG assets referenced.
//
// Loaded via Vite glob at build time (see `./registry.ts`) and consumed
// by the single `Track` class (`./Track.ts`).
export type TrackJSON = {
    name: string;            // class-like id, e.g. "GoKartTrackSix"
    displayName: string;     // dropdown label, e.g. "GoKart Track 6"
    vector: {
        // Shared geometry for every layout (≥ 1 path). Older files have
        // `anchors` (one closed loop) instead; they load as one path.
        paths: TrackPath[];
        // Track edge as bezier rings — what the game draws, collides with
        // and casts rays against. Generated from the paths on demand in
        // the editor (Outline tab), then fine-tunable by hand. Shared by
        // every layout. Missing = not generated yet (not raceable).
        outline?: OutlineRing[];
        // Kerbs: closed areas over the track edge, shared by every layout
        // (see Kerb). Omitted = none.
        kerbs?: Kerb[];
        // Extra asphalt areas (see TrackArea): shape the outline only.
        // Omitted = none.
        areas?: TrackArea[];
    };
    // ≥ 1. Each layout is one sector line setup (start/finish, lap times,
    // direction). Loop vs one-way is derived per layout, never stored.
    // Older files have sector lines without `path`/`dir` and a layout-level
    // `reversed`; they load in memory as main-path sector lines (serialize.ts).
    layouts: Layout[];
    // Start grid spacing + box size, shared by every layout (the layout has
    // the number of boxes and the pole side). Omitted = go-kart defaults.
    grid?: GridSettings;
    // Editor-only metadata. Runtime ignores this field entirely.
    editorBackground?: {
        src: string;         // the background's file name (server backgrounds/)
        scale: number;       // world-px per image-px
        offsetX: number;
        offsetY: number;
        rotation: number;    // degrees
        opacity: number;     // 0..1
        locked: boolean;
    };
};

// A track's start grid, in metres (vector/grid.ts). Each value omitted =
// its GRID_DEFAULTS value.
export type GridSettings = {
    gapM?: number;        // start line → front of box 1, along the road
    rowM?: number;        // box to box, alternating sides (same column = 2 × rowM)
    columnM?: number;     // between the centres of the two columns
    boxLengthM?: number;
    boxWidthM?: number;
    // false = side by side: two boxes per row, rows 2 × rowM apart.
    staggered?: boolean;
};

// Convenience: a reusable guard for anchor-with-bezier.
export const hasBezier = (a: Anchor): boolean =>
    a.controlIn !== undefined || a.controlOut !== undefined;

// Factory helper for constructing a Vector from a plain [x, y] tuple.
// Useful when parsing JSON that stores points as arrays.
export const vectorFromTuple = (t: [number, number]): Vector => new Vector(t[0], t[1]);
