import { kerbHeightAt, type KerbProfile } from './kerbProfile';
import { fromMetersToPixels } from '../../helper';

// The kerbs' surface for the physics (.claude/tasks/kerbs-physics.md phase
// B): the height of the raised kerbs at any point — a port of the App's
// engine/kerbGround.ts (the 3D kerb mesh and the kart's ride pose), same
// arithmetic, so server and App agree to the last bit: kerbHeightAt of the
// signed distance from the track edge, inside a kerb's shape; 0 elsewhere.

export type Xy = { x: number; y: number };
// A track edge segment: `s` = the arc length along its ring at `a` (the 2D
// stripes count from the ring's first point), unit tangent (tx, ty) and left
// normal (nx, ny), `asphalt` = the sign of the left offset on the asphalt side.
export type EdgeSegment = {
    a: Xy; s: number; length: number; ringLength: number; tx: number; ty: number; nx: number; ny: number; asphalt: number;
    na: Xy; nb: Xy;   // the left normals at a and b, averaged with the neighbouring segments' (smooth round a corner)
};

export const EDGE_REACH_PX = fromMetersToPixels(4);   // track edge looked for this far around a kerb (the 2D stripes reach ≤ 4 m)

// Every track edge segment with its arc length, directions and asphalt side.
export function edgeSegments(rings: Xy[][]): EdgeSegment[] {
    const out: EdgeSegment[] = [];
    for (const r of rings) {
        const side = asphaltSide(r, rings);
        let ringLength = 0;
        for (let i = 0; i < r.length; i++) ringLength += Math.hypot(r[(i + 1) % r.length].x - r[i].x, r[(i + 1) % r.length].y - r[i].y);
        // Each segment's left normal, then the normal at each point (the mean of its two segments').
        const n = r.map((a, i) => {
            const b = r[(i + 1) % r.length];
            const length = Math.hypot(b.x - a.x, b.y - a.y);
            return length > 0 ? { x: -(b.y - a.y) / length, y: (b.x - a.x) / length } : null;
        });
        const prevNormal = (i: number) => { for (let k = 1; k <= r.length; k++) { const v = n[(i - k + r.length) % r.length]; if (v) return v; } return null; };
        const pointNormal = (i: number): Xy => {
            const own = n[i % r.length] ?? prevNormal(i % r.length) ?? { x: 0, y: 0 };
            const before = prevNormal(i % r.length) ?? own;
            const x = own.x + before.x, y = own.y + before.y, len = Math.hypot(x, y);
            return len > 1e-9 ? { x: x / len, y: y / len } : own;
        };
        let s = 0;
        for (let i = 0; i < r.length; i++) {
            const a = r[i], b = r[(i + 1) % r.length];
            const length = Math.hypot(b.x - a.x, b.y - a.y);
            if (length > 0) {
                const tx = (b.x - a.x) / length, ty = (b.y - a.y) / length;
                out.push({ a, s, length, ringLength, tx, ty, nx: -ty, ny: tx, asphalt: side, na: pointNormal(i), nb: pointNormal(i + 1) });
            }
            s += length;
        }
    }
    return out;
}

// The segments within EDGE_REACH_PX of a shape's bounding box.
export function edgesNear(ring: Xy[], all: EdgeSegment[]): EdgeSegment[] {
    const { minX, minY, maxX, maxY } = bounds(ring);
    return all.filter(e => {
        const bx = e.a.x + e.tx * e.length, by = e.a.y + e.ty * e.length;
        return !(Math.max(e.a.x, bx) < minX - EDGE_REACH_PX || Math.min(e.a.x, bx) > maxX + EDGE_REACH_PX
            || Math.max(e.a.y, by) < minY - EDGE_REACH_PX || Math.min(e.a.y, by) > maxY + EDGE_REACH_PX);
    });
}

// The segment nearest to p (null = none).
export function nearestEdge(p: Xy, segments: EdgeSegment[]): EdgeSegment | null {
    let best: EdgeSegment | null = null, bestD = Infinity;
    for (const e of segments) {
        const t = Math.max(0, Math.min(e.length, (p.x - e.a.x) * e.tx + (p.y - e.a.y) * e.ty));
        const d = Math.hypot(p.x - (e.a.x + e.tx * t), p.y - (e.a.y + e.ty * t));
        if (d < bestD) { bestD = d; best = e; }
    }
    return best;
}

// Signed distance from the track edge (px): + off the asphalt, − on it. No
// edge near: far on / off the asphalt (finite, so it can be interpolated).
export function signedEdgeDistance(p: Xy, segments: EdgeSegment[], rings: Xy[][]): number {
    const e = nearestEdge(p, segments);
    if (!e) return onTrack(p, rings) ? -1e6 : 1e6;
    const t = Math.max(0, Math.min(e.length, (p.x - e.a.x) * e.tx + (p.y - e.a.y) * e.ty));
    const d = Math.hypot(p.x - (e.a.x + e.tx * t), p.y - (e.a.y + e.ty * t));
    const left = (p.x - e.a.x) * e.nx + (p.y - e.a.y) * e.ny;
    return left * e.asphalt > 0 ? -d : d;
}

// Which side of ring r's segments (sign of the left offset) the asphalt is
// on: tested once, just off its longest segment's middle.
function asphaltSide(r: Xy[], rings: Xy[][]): number {
    let k = 0, longest = -1;
    for (let i = 0; i < r.length; i++) {
        const a = r[i], b = r[(i + 1) % r.length];
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len > longest) { longest = len; k = i; }
    }
    if (!(longest > 0)) return 1;
    const a = r[k], b = r[(k + 1) % r.length];
    const probe = { x: (a.x + b.x) / 2 - (b.y - a.y) / longest, y: (a.y + b.y) / 2 + (b.x - a.x) / longest };
    return onTrack(probe, rings) ? 1 : -1;
}

// Even-odd: inside the track's outline rings = on the asphalt.
export function onTrack(p: Xy, rings: Xy[][]): boolean {
    let count = 0;
    for (const r of rings) if (inside(p, r)) count++;
    return count % 2 === 1;
}

export function inside(p: Xy, ring: Xy[]): boolean {
    let c = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i], b = ring[j];
        if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) c = !c;
    }
    return c;
}

export function bounds(ring: Xy[]): { minX: number; minY: number; maxX: number; maxY: number } {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of ring) { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); }
    return { minX, minY, maxX, maxY };
}

type GroundKerb = { ring: Xy[]; box: ReturnType<typeof bounds>; near: EdgeSegment[]; profile: KerbProfile };

// The raised kerbs' surface, built once per track: `rings` = the outline
// flattened (Track.geometry.rings — what RenderTrack sends the App),
// `kerbs` = each kerb's shape (Track.kerbRings) + its resolved profile
// (null = flat: no height).
// The lookup grid's cell (world px): each cell lists the raised kerbs whose
// bounding box reaches into it.
const CELL_PX = fromMetersToPixels(4);

export class KerbGround {
    private readonly kerbs: GroundKerb[];
    private readonly rings: Xy[][];
    // A grid over the kerbs' bounding boxes (built once): a point only
    // checks the kerbs listed in its cell, in their order — the others'
    // boxes don't hold it (floor is monotone: a box's cells cover every
    // point in it), so the height is the same. Outside the grid: no kerb.
    private readonly originX: number;
    private readonly originY: number;
    private readonly columns: number;
    private readonly rows: number;
    private readonly cells: GroundKerb[][];

    constructor(rings: Xy[][], kerbs: { ring: Xy[]; profile: KerbProfile | null }[]) {
        this.rings = rings;
        const all = edgeSegments(rings);
        this.kerbs = kerbs
            .filter(k => k.profile && k.ring.length >= 3)
            .map(k => ({ ring: k.ring, box: bounds(k.ring), near: edgesNear(k.ring, all), profile: k.profile! }));
        this.originX = Math.min(...this.kerbs.map(k => k.box.minX));
        this.originY = Math.min(...this.kerbs.map(k => k.box.minY));
        this.columns = this.kerbs.length ? Math.floor((Math.max(...this.kerbs.map(k => k.box.maxX)) - this.originX) / CELL_PX) + 1 : 0;
        this.rows = this.kerbs.length ? Math.floor((Math.max(...this.kerbs.map(k => k.box.maxY)) - this.originY) / CELL_PX) + 1 : 0;
        this.cells = Array.from({ length: this.columns * this.rows }, () => []);
        for (const k of this.kerbs) {
            for (let row = this.row(k.box.minY); row <= this.row(k.box.maxY); row++)
                for (let column = this.column(k.box.minX); column <= this.column(k.box.maxX); column++)
                    this.cells[row * this.columns + column].push(k);
        }
    }

    private column(x: number): number { return Math.floor((x - this.originX) / CELL_PX); }
    private row(y: number): number { return Math.floor((y - this.originY) / CELL_PX); }

    // Ground height (world px) at (x, y): the highest raised kerb there, else 0.
    public heightAt(x: number, y: number): number {
        let h = 0;
        const column = this.column(x), row = this.row(y);
        if (!(column >= 0 && column < this.columns && row >= 0 && row < this.rows)) return h;
        for (const k of this.cells[row * this.columns + column]) {
            if (x < k.box.minX || x > k.box.maxX || y < k.box.minY || y > k.box.maxY) continue;
            const p = { x, y };
            if (!inside(p, k.ring)) continue;
            const d = signedEdgeDistance(p, k.near, this.rings) / fromMetersToPixels(1);
            h = Math.max(h, fromMetersToPixels(kerbHeightAt(d, k.profile)));
        }
        return h;
    }
}
