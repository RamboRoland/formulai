import { Vector } from '../components/Vector';
import { type TrackJSON, type Anchor, type SectorLine, type Layout, type MainSectorLine, type OutlineRing, type Kerb } from './types';
import { deserializeTrack } from './serialize';
import { flattenPaths, projectOntoPath, type FlatPath } from './vector/paths';
import { isLoopLayout } from './vector/layout';
import { buildRoute, pathLength, pointAtArc, type Route } from './vector/route';
import { carCorners } from '../engine/carBody';
import { drawGridLines, gridLines, gridSlots, EDGE_PAINT_M, GRID_PAINT_M, type GridSlot } from './vector/grid';
import { buildOutlineGeometry, flattenOutline, sectorLineEnds, outlinePath } from './vector/outlineShape';
import { buildKerbs } from './vector/kerbRings';
import { checkeredCells, drawCheckeredLine } from './vector/checkered';
import { drawTyreWalls, tyreCenters } from './vector/tyreWalls';
import type { Bounds, TrackGeometry } from './vector/geometry';
import { drivableGeometry } from './vector/drivable';
import { KerbGround } from './vector/kerbGround';
import { kerbProfiles } from './vector/kerbProfile';
import { fromMetersToPixels } from '../helper';

// A painted line for the 3D view (Track.paintStrips).
export type PaintStrip = { line: { x: number; y: number }[]; closed: boolean; a: number; b: number };
// A painted quad for the 3D view (Track.paintQuads): 4 corners + colour.
export type PaintQuad = { corners: { x: number; y: number }[]; color: string };

// Gap between the start line and the front of a spawning car (1 m).
const SPAWN_GAP_PX = fromMetersToPixels(1);
// randomSpawn: places tried before giving up (→ the grid box).
const RANDOM_SPAWN_TRIES = 20;
// randomSpawn: the direction of travel = the route point → this far on.
const DIRECTION_SPAN_PX = fromMetersToPixels(1);
// randomSpawn: how far to look for the road edge left / right of the centreline.
const ROAD_SEARCH_PX = fromMetersToPixels(50);
// Painted line width (world px): track edge + grid boxes, both inside.
const PAINT_PX = fromMetersToPixels(GRID_PAINT_M);
const EDGE_PAINT_PX = fromMetersToPixels(EDGE_PAINT_M);
// 3D edge line: how far it also reaches past the asphalt (5 cm).
const EDGE_OVERLAP_PX = fromMetersToPixels(0.05);
// Track look in the game.
export const TRACK_FILL = '#3c3c3c';
const TRACK_EDGE = '#d8d8d8';
// Finish strip squares: 0.5 m (two rows = a 1 m deep strip).
const FINISH_SQUARE_PX = fromMetersToPixels(0.5);
// Mini-sectors: each main sector cut into equal parts of about this long.
export const MINI_SECTOR_METERS = 50;
// A main sector line counts where the driving line passes within this of it
// (on its path, in its direction).
const MAIN_SECTOR_SNAP_PX = fromMetersToPixels(10);

// Box around the anchors (of all paths) ± their half-widths (fallback without an outline).
function anchorBounds(anchors: Anchor[]): Bounds {
    if (anchors.length === 0) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const a of anchors) {
        minX = Math.min(minX, a.pos.x - a.halfWidth);
        minY = Math.min(minY, a.pos.y - a.halfWidth);
        maxX = Math.max(maxX, a.pos.x + a.halfWidth);
        maxY = Math.max(maxY, a.pos.y + a.halfWidth);
    }
    return { minX, minY, maxX, maxY };
}

// ONE Track class. Loads a `TrackJSON` config (vectors are the source of
// truth for both visuals and bounding boxes). No subclasses, no PNG assets.
//
// Rendering, collision, rays, sector lines and bounds all come from
// the stored outline (Stage 2).
//
// A Track instance is ONE layout of a track file: shared geometry + the
// selected layout's sector lines, lap times and direction.
// Per track file (the parsed JSON object; a newly published file is a new
// object): what depends on the file alone, shared by every Track of it.
const KERB_RINGS = new WeakMap<TrackJSON, { x: number; y: number }[][]>();
const KERB_GROUND = new WeakMap<TrackJSON, KerbGround>();

export class Track {
    // --- Author-authored fields (from JSON) ---
    public readonly name: string;
    public readonly displayName: string;
    public readonly layoutId: string;
    public readonly layoutName: string;
    // "TrackName::layoutId" — the value used in dropdowns and sessions.
    public readonly ref: string;
    // Derived from the layout: start === finish → loop.
    public isLoop: boolean;
    public readonly expectedLapTimes: Record<string, number>;
    // Layout sector lines in lap order from the start (as exported).
    public readonly centerlineSectorLines: SectorLine[];
    // The track edge (bezier rings) — what the game draws, collides with
    // and casts rays against. null = the file has no outline (not raceable).
    public readonly outline: OutlineRing[] | null;
    // Kerbs (closed areas over the edge; types.Kerb). Drawn only: they are
    // NOT in `geometry`, so collision, rays and sector lines ignore them
    // (.claude/tasks/kerbs.md phase 1).
    public readonly kerbs: Kerb[];
    // Query geometry built from the outline at load (flattened to ≤ 0.1 px
    // lines + a spatial grid). null without an outline.
    public readonly geometry: TrackGeometry | null;
    // What a kart may drive on (.claude/tasks/kerbs-drivable.md): the outline
    // + the kerbs' shapes; without kerbs the outline geometry itself.
    // Crashes, the cars' rays and the sector lines use it; castRay (spawns,
    // bot scripts) and drawing keep the outline.
    private readonly surface: TrackGeometry | null;
    // The raised kerbs' surface (heights), built on first use.
    private kerbGround: KerbGround | null = null;

    // --- Derived at construction ---
    // World-space box around the track surface (outline; without one, every
    // path's anchors ± their half-widths). Vector tracks can have negative coords.
    public readonly bounds: Bounds;
    // Size of `bounds` (kept for consumers that only need a size).
    public readonly trackWidth: number;
    public readonly trackHeight: number;
    // Start line center — the layout's START sector line, projected onto its
    // path's centerline; angle = direction of travel there (path tangent × its `dir`).
    // Cars spawn behind it: see spawn().
    public readonly startPosition: Vector;
    public readonly startAngle: number;
    // Start grid boxes behind the start line, pole first (vector/grid.ts,
    // the same call as the editor). Empty without a start sector line →
    // spawn() falls back to the middle of the road.
    public readonly grid: GridSlot[];
    // The boxes' painted lines (draw()).
    private readonly gridPaint: { x: number; y: number }[][];
    // The start sector line's path and where the start line sits on it
    // (behindStart). null without a start sector line.
    private readonly startOnPath: { path: FlatPath; s: number; dir: 1 | -1 } | null;
    // leadIn cache, by car length, then box (number keys: no key string
    // built per call — Map's SameValueZero tells the same lengths apart as
    // their strings did).
    private readonly leadIns = new Map<number, Map<number, number>>();
    // Sector lines in lap order (start first, finish last on one-way):
    // straight across the track at each sector line, edge to edge of the
    // outline (same code as the editor's Layout tab).
    public readonly sectorLines: { start: Vector; end: Vector }[];

    // The 3 main sectors: where S1 and S2 end, as shares of the lap along
    // the driving line (0 = the start line, 1 = back on it / the finish),
    // from the layout's 2 main sector lines; without them (or one not on the
    // driving line) thirds by distance. S3 ends at 1.
    public readonly mainSectorEnds: [number, number];
    // Mini-sectors in lap order: each main sector cut into equal parts of
    // about MINI_SECTOR_METERS (at least 1) — the share of the lap each
    // ends at and the main sector (0–2) it is in.
    public readonly miniSectors: { end: number; main: 0 | 1 | 2 }[];
    // Indices into `sectorLines` (-1 if missing). Same on a loop layout.
    public readonly startIndex: number;
    public readonly finishIndex: number;
    // Centreline driving line through the sector lines, one leg per sector line
    // gap (leg i = sector line i → i + 1; a loop's last leg goes back to the
    // start). Used for completedMeters. null if it can't be built.
    public readonly route: Route | null;
    // Per leg: distance (px) along the leg at each of its points, and the
    // distance of the route before the leg starts. Empty without a route.
    public readonly routeArcs: number[][];
    public readonly routeLegStarts: number[];

    // Surface path, built on first draw (Path2D only exists in the browser).
    private surfacePath: Path2D | null = null;

    // The track file this was built from (the per-file caches' key).
    private readonly source: TrackJSON;

    // `layoutId` omitted or unknown → the file's first layout.
    constructor(json: TrackJSON, layoutId?: string) {
        this.source = json;
        const data = deserializeTrack(json);
        const layout: Layout = data.layouts.find(l => l.id === layoutId) ?? data.layouts[0];

        this.name = data.name;
        this.displayName = data.displayName;
        this.layoutId = layout.id;
        this.layoutName = layout.name;
        this.ref = `${data.name}::${layout.id}`;
        this.isLoop = isLoopLayout(layout);
        this.expectedLapTimes = layout.expectedLapTimes;
        this.centerlineSectorLines = layout.sectorLines;

        this.outline = data.outline && data.outline.length > 0 ? data.outline : null;
        this.kerbs = data.kerbs ?? [];
        // This layout's tyre walls collide, block rays and cut sector lines.
        this.geometry = this.outline ? buildOutlineGeometry(this.outline, layout.walls ?? []) : null;
        this.surface = this.geometry && this.kerbs.length > 0 ? drivableGeometry(this.geometry, () => this.kerbRings(), json) : this.geometry;
        if (!this.outline) {
            console.error(`Track "${data.name}" has no outline — generate it in the editor (Outline tab). It can't be raced.`);
        }

        this.bounds = this.geometry ? this.geometry.bounds : anchorBounds(data.paths.flatMap(p => p.anchors));
        this.trackWidth = Math.ceil(this.bounds.maxX - this.bounds.minX);
        this.trackHeight = Math.ceil(this.bounds.maxY - this.bounds.minY);

        // Each sector line projects onto ITS path (flattened once).
        const flatPaths = new Map(flattenPaths(data.paths).map(p => [p.id, p]));
        const project = (cp: SectorLine) => {
            const path = flatPaths.get(cp.path);
            return path ? projectOntoPath(path, cp.pos.x, cp.pos.y) : null;
        };

        // Start line from the start sector line + direction of travel there.
        const start = layout.sectorLines.find(c => c.isStart);
        const proj = start ? project(start) : null;
        if (start && proj) {
            const d = start.dir;
            this.startPosition = new Vector(proj.pos.x, proj.pos.y);
            this.startAngle = (Math.atan2(proj.tangent.y * d, proj.tangent.x * d) * 180) / Math.PI;
            this.startOnPath = { path: flatPaths.get(start.path)!, s: proj.arcLength, dir: d };
        } else {
            this.startPosition = new Vector(0, 0);
            this.startAngle = 0;
            this.startOnPath = null;
        }
        this.grid = gridSlots(flatPaths, layout, data.grid);
        this.gridPaint = gridLines(flatPaths, layout, data.grid);

        const lines = layout.sectorLines.flatMap(cp => {
            const p = project(cp);
            if (!p) return [];
            const { a, b } = sectorLineEnds(this.surface, p);
            return [{ line: { start: new Vector(a.x, a.y), end: new Vector(b.x, b.y) }, cp }];
        });
        this.sectorLines = lines.map(l => l.line);
        this.startIndex = lines.findIndex(l => l.cp.isStart);
        this.finishIndex = lines.findIndex(l => l.cp.isFinish);

        // Same sector line list as `sectorLines`, so leg i starts at sector line i.
        const route = buildRoute(flatPaths, lines.map(l => l.cp), this.isLoop);
        if ('error' in route) {
            console.error(`Track "${data.name}" / "${layout.name}": no route for completedMeters (${route.error}).`);
            this.route = null;
        } else {
            this.route = route;
        }
        this.routeArcs = (this.route?.legs ?? []).map(leg => {
            const arcs = [0];
            for (let i = 1; i < leg.points.length; i++) {
                const a = leg.points[i - 1], b = leg.points[i];
                arcs.push(arcs[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
            }
            return arcs;
        });
        let before = 0;
        this.routeLegStarts = (this.route?.legs ?? []).map(leg => {
            const s = before;
            before += leg.length;
            return s;
        });
        this.mainSectorEnds = this.findMainSectorEnds(layout.mainSectorLines ?? []);
        this.miniSectors = this.cutMiniSectors();
    }

    // Where the 2 main sector lines meet the driving line (sorted); thirds
    // when there aren't 2 or one isn't on it.
    private findMainSectorEnds(lines: MainSectorLine[]): [number, number] {
        const shares = lines.map(m => this.routeShare(m)).filter((s): s is number => s !== null).sort((a, b) => a - b);
        if (lines.length !== 2 || shares.length !== 2 || shares[0] === shares[1]) {
            if (lines.length > 0) console.error(`Track "${this.name}" / "${this.layoutName}": main sector lines not 2 on the driving line — thirds used.`);
            return [1 / 3, 2 / 3];
        }
        return [shares[0], shares[1]];
    }

    // The share of the lap at the driving line's point nearest to `m`, among
    // the points on its path in its direction (within MAIN_SECTOR_SNAP_PX).
    private routeShare(m: MainSectorLine): number | null {
        if (!this.route || this.route.length <= 0) return null;
        let best = MAIN_SECTOR_SNAP_PX, at = -1;
        for (const [l, leg] of this.route.legs.entries()) {
            for (const [i, p] of leg.points.entries()) {
                if (p.path !== m.path || p.dir !== m.dir) continue;
                const d = Math.hypot(p.x - m.pos.x, p.y - m.pos.y);
                if (d < best) { best = d; at = this.routeLegStarts[l] + this.routeArcs[l][i]; }
            }
        }
        return at < 0 ? null : at / this.route.length;
    }

    private cutMiniSectors(): { end: number; main: 0 | 1 | 2 }[] {
        const lapMeters = (this.route?.length ?? 0) / fromMetersToPixels(1);
        const bounds = [0, ...this.mainSectorEnds, 1];
        const minis: { end: number; main: 0 | 1 | 2 }[] = [];
        for (const main of [0, 1, 2] as const) {
            const from = bounds[main], to = bounds[main + 1];
            const parts = Math.max(1, Math.round((to - from) * lapMeters / MINI_SECTOR_METERS));
            for (let k = 1; k <= parts; k++) minis.push({ end: from + (to - from) * k / parts, main });
        }
        return minis;
    }

    // The main sector (1–3) at a share of the lap done (0 = the start line).
    public mainSectorAt(share: number): 1 | 2 | 3 {
        return share < this.mainSectorEnds[0] ? 1 : share < this.mainSectorEnds[1] ? 2 : 3;
    }

    // Where a car of `carLengthPx` starts in grid box `slot` (0 = pole;
    // more cars than boxes → round again from pole): its front at the front
    // of the box, facing the direction of travel there. No grid → centered
    // across the track, its front SPAWN_GAP_PX behind the start line.
    // Returns the car's CENTER and heading (degrees).
    public spawn(carLengthPx: number, slot = 0): { x: number; y: number; angle: number } {
        const box = this.gridBox(slot);
        const angle = box ? box.angle : this.startAngle;
        const rad = (angle * Math.PI) / 180;
        const from = box ?? this.startPosition;
        const back = box ? carLengthPx / 2 : this.leadIn(carLengthPx);
        return {
            x: from.x - Math.cos(rad) * back,
            y: from.y - Math.sin(rad) * back,
            angle,
        };
    }

    // A random place for a car (req:agent/restart startPosition 'random'):
    // a point picked evenly along the route's centreline, then evenly
    // across the road there (the free road to the left / right of it, to
    // the edge or a tyre wall, less half the car's width), facing the
    // direction of travel (the centreline point → 1 m further on), the
    // car's CENTER on it. A place where the car would collide (a corner off
    // the track or in a tyre wall, a side across the edge — in a curve the
    // car's length can reach out) is tried again. Also returns the route
    // leg, the distance along it (the centreline's) and the sample point at
    // or before it (Player: where updateDirection starts). Null on a
    // one-way layout (the start line is behind every point: it could never
    // finish), without a route, or when no try fits → the grid box.
    public randomSpawn(car: { widthPx: number; lengthPx: number }): { x: number; y: number; angle: number; leg: number; arc: number; sample: number } | null {
        if (!this.isLoop || !this.route || this.route.length <= 0) return null;
        const legs = this.route.legs;
        for (let attempt = 0; attempt < RANDOM_SPAWN_TRIES; attempt++) {
            const s = Math.random() * this.route.length;
            let leg = legs.length - 1;
            while (leg > 0 && this.routeLegStarts[leg] > s) leg--;
            const points = legs[leg].points, arcs = this.routeArcs[leg];
            if (points.length < 2) continue;
            const legEnd = arcs[arcs.length - 1];
            const arc = Math.min(legEnd, s - this.routeLegStarts[leg]);
            const s0 = Math.max(0, Math.min(arc, legEnd - DIRECTION_SPAN_PX));
            const p = pointAtArc(points, arcs, s0, 0);
            const q = pointAtArc(points, arcs, Math.min(legEnd, s0 + DIRECTION_SPAN_PX), 0);
            const middle = pointAtArc(points, arcs, arc, 0);
            const angle = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
            // Sideways: + = the car's right (angle + 90°).
            const left = this.castRay(middle.x, middle.y, angle - 90, ROAD_SEARCH_PX) - car.widthPx / 2;
            const right = this.castRay(middle.x, middle.y, angle + 90, ROAD_SEARCH_PX) - car.widthPx / 2;
            const offset = left + right > 0 ? -left + Math.random() * (left + right) : 0;
            const rad = (angle * Math.PI) / 180;
            const at = { x: middle.x - Math.sin(rad) * offset, y: middle.y + Math.cos(rad) * offset };
            const corners = carCorners({ x: at.x - car.widthPx / 2, y: at.y - car.lengthPx / 2, widthPx: car.widthPx, lengthPx: car.lengthPx, angle });
            const collides = corners.some(c => this.isPointColliding(c.x, c.y))
                || corners.some((a, i) => {
                    const b = corners[(i + 1) % corners.length];
                    return this.segmentCrossesEdge(a.x, a.y, b.x, b.y);
                });
            if (collides) continue;
            let sample = 0;
            while (sample < arcs.length - 2 && arcs[sample + 1] <= arc) sample++;
            return { x: at.x, y: at.y, angle, leg, arc, sample };
        }
        return null;
    }

    // Distance (px) along the road from the CENTER of a car spawned in box
    // `slot` to the start line. completedMeters counts this stretch first
    // (lap 1 only). Measured with behindStart from the spawn itself (the
    // same measure as the counting, so a fresh spawn is exactly 0 — in a
    // curve the columns sit a bit off `back + half length`). Cached.
    public leadIn(carLengthPx: number, slot = 0): number {
        const box = this.grid.length > 0 ? slot % this.grid.length : 0;
        let byBox = this.leadIns.get(carLengthPx);
        if (!byBox) this.leadIns.set(carLengthPx, byBox = new Map());
        let d = byBox.get(box);
        if (d === undefined) {
            const s = this.spawn(carLengthPx, slot);
            d = this.behindStart(s.x, s.y) ?? (this.gridBox(slot)?.back ?? SPAWN_GAP_PX) + carLengthPx / 2;
            byBox.set(box, d);
        }
        return d;
    }

    // The same paint as draw() (edge line inside every outline ring, grid
    // box lines), as strips for the 3D view: a polyline and the band across
    // it the paint covers, `a`..`b` px along its left normal (−dy, dx).
    // The painted start-grid box lines (what draw() paints) — read-only, for
    // the render track the server sends to viewers.
    public gridLines(): { x: number; y: number }[][] {
        return this.gridPaint;
    }

    public paintStrips(): PaintStrip[] {
        const strips: PaintStrip[] = this.gridPaint.map(line => ({ line, closed: false, a: -PAINT_PX / 2, b: PAINT_PX / 2 }));
        for (const ring of this.geometry?.rings ?? []) {
            if (ring.length < 2) continue;
            // Which side of the ring is asphalt: just left of its first segment?
            const [p, q] = ring;
            const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
            const nx = -(q.y - p.y) / len, ny = (q.x - p.x) / len;
            const left = this.geometry!.isOnTrack((p.x + q.x) / 2 + nx * 2, (p.y + q.y) / 2 + ny * 2);
            // The paint inside, plus EDGE_OVERLAP_PX onto the grass over the
            // texture's soft asphalt edge.
            strips.push({ line: ring, closed: true, a: left ? -EDGE_OVERLAP_PX : -EDGE_PAINT_PX, b: left ? EDGE_PAINT_PX : EDGE_OVERLAP_PX });
        }
        return strips;
    }

    // The start / finish squares as quads for the 3D view, the same ones
    // draw() paints (on a loop start = finish → one strip).
    public paintQuads(): PaintQuad[] {
        const lines = [this.sectorLines[this.startIndex], this.sectorLines[this.finishIndex]]
            .filter((cp, i, all) => cp && all.indexOf(cp) === i);
        return lines.flatMap(cp => checkeredCells(cp.start, cp.end, FINISH_SQUARE_PX)
            .map(cell => ({ corners: cell.corners, color: cell.black ? '#000000' : '#ffffff' })));
    }

    // Centre of every tyre in this layout's tyre walls (as draw() places
    // them), for the 3D tyres.
    // Each kerb's shape (closed polyline, world px) for the App's 2D / 3D
    // drawing: a connected kerb follows the track edge between its points on
    // it — reaching in over the painted edge line, which it covers (Robin
    // 2026-12-11) — a free-standing one keeps its own curve (vector/edgeFollow).
    // Built once per track file (the kerbs depend on nothing else; every
    // lobby's Track of the file shares them — read only).
    public kerbRings(): { x: number; y: number }[][] {
        if (this.kerbs.length === 0) return [];
        let rings = KERB_RINGS.get(this.source);
        if (!rings) {
            const edges = this.outline ? flattenOutline(this.outline) : [];
            rings = buildKerbs(this.kerbs, edges, EDGE_PAINT_PX + 0.5).rings;
            KERB_RINGS.set(this.source, rings);
        }
        return rings;
    }

    public tyres(): { x: number; y: number }[] {
        return (this.geometry?.walls.lines ?? []).flatMap(line => tyreCenters(line));
    }

    // How far (px) (x, y) is behind the start line, along the start
    // sector line's path (the road the grid is on): > 0 behind, < 0 past it.
    // null without a start sector line.
    public behindStart(x: number, y: number): number | null {
        const sp = this.startOnPath;
        const proj = sp ? projectOntoPath(sp.path, x, y) : null;
        if (!sp || !proj) return null;
        let d = (sp.s - proj.arcLength) * sp.dir;
        if (sp.path.closed) {
            // A loop: the nearer way round.
            const L = pathLength(sp.path);
            d = ((d % L) + L) % L;
            if (d > L / 2) d -= L;
        }
        return d;
    }

    private gridBox(slot: number): GridSlot | null {
        return this.grid.length > 0 ? this.grid[slot % this.grid.length] : null;
    }

    // Distance (px) from (x, y) along `angleDeg` to the track edge, capped at
    // `maxLength`; 0 if (x, y) is off the track. Without an outline there
    // are no edges, so it returns `maxLength`.
    public castRay(x: number, y: number, angleDeg: number, maxLength: number): number {
        return this.geometry ? this.geometry.castRay(x, y, angleDeg, maxLength) : maxLength;
    }

    // Height (m) of the ground at (x, y) world px: a raised kerb's surface
    // there (its profile, from its inner edge over the edge line), else 0 —
    // the same surface the App draws and rides (engine/kerbGround.ts).
    public kerbHeightAt(x: number, y: number): number {
        if (this.kerbs.length === 0 || !this.geometry) return 0;
        this.kerbGround ??= this.buildKerbGround(this.geometry.rings);
        return this.kerbGround.heightAt(x, y) / fromMetersToPixels(1);
    }

    // The kerbs' height lookup: once per track file (outline + kerbs only).
    private buildKerbGround(outlineRings: { x: number; y: number }[][]): KerbGround {
        let ground = KERB_GROUND.get(this.source);
        if (!ground) {
            const profiles = kerbProfiles(this.kerbs);
            ground = new KerbGround(outlineRings, this.kerbRings().map((ring, i) => ({ ring, profile: profiles[i] })));
            KERB_GROUND.set(this.source, ground);
        }
        return ground;
    }

    // The same on the drivable surface (asphalt + kerbs): the cars' rays.
    public castDrivableRay(x: number, y: number, angleDeg: number, maxLength: number): number {
        return this.surface ? this.surface.castRay(x, y, angleDeg, maxLength) : maxLength;
    }

    // castDrivableRay in two parts, for rays that share a start point (a
    // car's rays, RAY_ORIGINS): what the point is on, once …
    public drivableRayStart(x: number, y: number): number {
        return this.surface ? this.surface.rayStart(x, y) : 0;
    }

    // … then each ray from it.
    public castDrivableRayFrom(x: number, y: number, start: number, angleDeg: number, maxLength: number): number {
        return this.surface ? this.surface.castRayFrom(x, y, start, angleDeg, maxLength) : maxLength;
    }

    // True if the segment (x1, y1) → (x2, y2) leaves the drivable surface
    // (asphalt + kerbs) — e.g. a sharp inner corner poking into the side of a
    // car. No outline → false.
    public segmentCrossesEdge(x1: number, y1: number, x2: number, y2: number): boolean {
        return this.surface ? this.surface.segmentCrossesEdge(x1, y1, x2, y2) : false;
    }

    public getExpectedLapTimeFor(carName: string): number {
        return this.expectedLapTimes[carName] ?? 0;
    }

    // True if (x, y) is off the drivable surface (outside the outline and
    // every kerb). Without an outline nothing collides (the track isn't
    // raceable anyway).
    public isPointColliding(x: number, y: number): boolean {
        return this.surface ? !this.surface.isOnTrack(x, y) : false;
    }

    // Draw the track in the ctx's current WORLD transform. `zoom` = screen px
    // per world px (keeps edge/line widths constant on screen).
    //   - surface from the outline + its edge line, painted on the asphalt
    //     (PAINT_PX inside every edge)
    //   - this layout's tyre walls as rows of tyres
    //   - the start grid boxes, painted white
    //   - every sector line as a faint white line
    //   - start and finish both as two-row checkered strips (on a loop they
    //     are the same line → one strip)
    //   - debug: sector line numbers
    public draw(ctx: CanvasRenderingContext2D, zoom: number, showDebug: boolean = false): void {
        if (this.outline) {
            this.surfacePath ??= outlinePath(this.outline);
            ctx.save();
            ctx.fillStyle = TRACK_FILL;
            ctx.fill(this.surfacePath, 'evenodd');
            // Twice as wide, clipped to the asphalt → only the inner half shows.
            ctx.clip(this.surfacePath, 'evenodd');
            ctx.strokeStyle = TRACK_EDGE;
            ctx.lineWidth = EDGE_PAINT_PX * 2;
            ctx.stroke(this.surfacePath);
            ctx.restore();
        }
        if (this.geometry) drawTyreWalls(ctx, this.geometry.walls.lines, zoom);
        drawGridLines(ctx, this.gridPaint, PAINT_PX);

        ctx.save();
        ctx.lineCap = 'butt';
        this.sectorLines.forEach((cp, i) => {
            if (i === this.startIndex || i === this.finishIndex) return;
            strokeLine(ctx, cp, 'rgba(255, 255, 255, 0.3)', 2 / zoom);
        });
        const start = this.sectorLines[this.startIndex];
        if (start && this.startIndex !== this.finishIndex) drawCheckeredLine(ctx, start.start, start.end, FINISH_SQUARE_PX);
        const finish = this.sectorLines[this.finishIndex];
        if (finish) drawCheckeredLine(ctx, finish.start, finish.end, FINISH_SQUARE_PX);

        if (showDebug) {
            this.sectorLines.forEach((cp, i) => {
                // Number just past the `start` end, constant size on screen.
                const dx = cp.start.x - cp.end.x, dy = cp.start.y - cp.end.y;
                const l = Math.hypot(dx, dy) || 1;
                const off = 12 / zoom;
                ctx.save();
                ctx.translate(cp.start.x + (dx / l) * off, cp.start.y + (dy / l) * off);
                ctx.scale(1 / zoom, 1 / zoom);
                ctx.font = 'bold 12px Arial';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillStyle = '#3ddc84';
                ctx.fillText(String(i + 1), 0, 0);
                ctx.restore();
            });
        }
        ctx.restore();
    }
}

function strokeLine(ctx: CanvasRenderingContext2D, l: { start: Vector; end: Vector }, color: string, width: number): void {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(l.start.x, l.start.y);
    ctx.lineTo(l.end.x, l.end.y);
    ctx.stroke();
}
