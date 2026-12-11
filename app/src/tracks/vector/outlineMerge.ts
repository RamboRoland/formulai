import * as ClipperLib from 'clipper-lib';
import { Vector } from '~/components/Vector';
import type { OutlineNode, OutlineRing } from '~/tracks/types';
import { flattenOutline, ringToCubics } from './outlineShape';
import { bezier, fitClosedRing, fitOpenRun, type Cubic, type Pt } from './fitCurves';

// Merging an extra asphalt AREA into a hand-tuned outline (Track tab, "Add
// to outline"; .claude/tasks/kerbs.md "Track areas"). The outline and the
// area are joined into one surface (Clipper union, even-odd outline rings ∪
// the area); every side of the old outline that still lies on the new edge
// is KEPT exactly (its nodes, handles, corners — the hand edits); only the
// stretch between the last kept node and the next one is refitted. An
// area that doesn't touch the track (the union gets an extra piece) is
// refused: extra track must connect to the track.

const SCALE = 100;                 // Clipper integers: px × 100
const ON_EDGE_PX = 0.5;            // a side sample this close to the new edge = unchanged
const SIDE_SAMPLES = 12;
const FIT_TOLERANCE = 0.25;        // as the generated outline (outline.ts)
const SMOOTH_COS = Math.cos(2 * Math.PI / 180);

export type MergeResult = { outline: OutlineRing[] } | { error: string };

export function mergeAreaIntoOutline(outline: OutlineRing[], area: OutlineNode[]): MergeResult {
    if (area.length < 3) return { error: 'The area needs at least 3 points.' };
    const before = flattenOutline(outline);
    const union = unionWith(before, alongEdge(area, before));
    if (union.length > before.length) return { error: 'The area must touch the track — it would be a separate piece.' };
    if (sameSurface(before, union)) return { error: 'The area is already inside the track — nothing to add.' };

    const result: OutlineRing[] = [];
    for (const edge of union) {
        // The old rings whose sides lie on this new edge.
        const matches = outline
            .map(ring => ({ ring, kept: ringToCubics(ring).map(c => onEdge(c, edge)) }))
            .filter(m => m.kept.some(k => k));
        if (matches.length === 1 && matches[0].kept.every(k => k)) { result.push(matches[0].ring); continue; }
        if (matches.length === 1) { result.push(refitChanged(matches[0].ring, matches[0].kept, edge)); continue; }
        // A new ring, or one joined from several old rings: fit it whole.
        result.push(cubicsToRing(fitClosedRing(edge, FIT_TOLERANCE)));
    }
    return { outline: result };
}

// An area drawn ON the edge (points snapped onto it) is connected there:
// a side of the area whose two points both lie on the same edge ring
// follows that edge (the shorter way) instead of its own curve — so area
// and track share that stretch of edge and join without a sliver. Every
// other side is the area's own curve, sampled. Returns the area's polygon.
export function alongEdge(area: OutlineNode[], edges: Pt[][]): Pt[] {
    const ringOf = (p: Pt) => edges.findIndex(ring => distToRing(p, ring) <= ON_EDGE_PX);
    const on = area.map(n => ringOf(n.pos));
    const out: Pt[] = [];
    ringToCubics(area).forEach((c, i) => {
        const j = (i + 1) % area.length, r = on[i];
        out.push(c[0]);
        if (r >= 0 && r === on[j]) {
            const ring = edges[r], ia = nearestIndex(ring, c[0]), ib = nearestIndex(ring, c[3]);
            if (ia === ib) return;
            const forward: Pt[] = [], backward: Pt[] = [];
            for (let k = (ia + 1) % ring.length; k !== ib; k = (k + 1) % ring.length) forward.push(ring[k]);
            for (let k = (ia - 1 + ring.length) % ring.length; k !== ib; k = (k - 1 + ring.length) % ring.length) backward.push(ring[k]);
            out.push(...(pathLength(forward) <= pathLength(backward) ? forward : backward));
            return;
        }
        // the side's own curve: ~2 px steps
        const steps = Math.max(2, Math.ceil(Math.hypot(c[3].x - c[0].x, c[3].y - c[0].y) / 2));
        for (let k = 1; k < steps; k++) out.push(bezier(c, k / steps));
    });
    return out;
}

const pathLength = (pts: Pt[]) => pts.reduce((sum, p, i) => i === 0 ? 0 : sum + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y), 0);

// Union of the outline (even-odd rings: outer + infield) with one area, as
// closed polylines (px).
function unionWith(rings: Pt[][], area: Pt[]): Pt[][] {
    const clipper = new ClipperLib.Clipper();
    clipper.AddPaths(rings.map(toPath), ClipperLib.PolyType.ptSubject, true);
    clipper.AddPath(toPath(area), ClipperLib.PolyType.ptClip, true);
    const solution: ClipperLib.Paths = [];
    clipper.Execute(ClipperLib.ClipType.ctUnion, solution, ClipperLib.PolyFillType.pftEvenOdd, ClipperLib.PolyFillType.pftNonZero);
    return solution
        .filter(r => r.length >= 3 && Math.abs(ClipperLib.Clipper.Area(r)) / (SCALE * SCALE) >= 1)
        .map(r => r.map(q => ({ x: q.X / SCALE, y: q.Y / SCALE })));
}

// Same ring count and every old ring point on a new edge → nothing changed.
function sameSurface(before: Pt[][], after: Pt[][]): boolean {
    if (before.length !== after.length) return false;
    return before.every(ring => ring.every((p, i) => i % 8 !== 0 || after.some(e => distToRing(p, e) <= ON_EDGE_PX)));
}

// Does this side of an old ring still lie on the new edge?
function onEdge(c: Cubic, edge: Pt[]): boolean {
    for (let k = 0; k <= SIDE_SAMPLES; k++) if (distToRing(bezier(c, k / SIDE_SAMPLES), edge) > ON_EDGE_PX) return false;
    return true;
}

// The ring with its unchanged sides kept and each run of changed sides
// (node a → node b) replaced by curves fitted to the new edge between a
// and b: a and b stay (their handles on the kept side too), the nodes
// between them go, the fitted curves' inner nodes come in their place.
function refitChanged(ring: OutlineRing, kept: boolean[], edge: Pt[]): OutlineRing {
    const n = ring.length;
    const outHandle = new Map<number, Vector>(), inHandle = new Map<number, Vector>();
    const inserted = new Map<number, OutlineNode[]>();   // after node a: the fitted inner nodes
    const dropped = new Set<number>();
    const first = kept.findIndex(k => k);                // walk from a kept side: every run has both ends
    for (let i = 0; i < n;) {
        const side = (first + i) % n;
        if (kept[side]) { i++; continue; }
        let len = 0;
        while (len < n && !kept[(side + len) % n]) len++;
        const a = side, b = (side + len) % n;
        for (let k = 1; k < len; k++) dropped.add((side + k) % n);
        const path = edgeBetween(edge, ring[a].pos, ring[b].pos, ring, kept);
        const curves = path.length >= 2
            ? fitOpenRun(path, FIT_TOLERANCE, direction(path[0], path[Math.min(2, path.length - 1)]), direction(path[path.length - 1], path[Math.max(path.length - 3, 0)]))
            : [];
        if (curves.length > 0) {
            outHandle.set(a, vec(curves[0][1]));
            inHandle.set(b, vec(curves[curves.length - 1][2]));
            inserted.set(a, curves.slice(1).map((c, k) => {
                const node: OutlineNode = { pos: vec(c[0]), in: vec(curves[k][2]), out: vec(c[1]) };
                if (!smooth(node.in, node.pos, node.out)) node.asymmetric = true;
                return node;
            }));
        }
        i += len;
    }
    const out: OutlineNode[] = [];
    for (let k = 0; k < n; k++) {
        if (dropped.has(k)) continue;
        const node = cloneNode(ring[k]);
        const o = outHandle.get(k), iH = inHandle.get(k);
        if (o) node.out = o;
        if (iH) node.in = iH;
        if (o || iH) { if (smooth(node.in, node.pos, node.out)) delete node.asymmetric; else node.asymmetric = true; }
        out.push(node, ...(inserted.get(k) ?? []));
    }
    return out;
}

// The new edge's polyline from a to b, going the way that doesn't pass the
// ring's kept sides (those still lie on the edge, the other way round).
function edgeBetween(edge: Pt[], a: Pt, b: Pt, ring: OutlineRing, kept: boolean[]): Pt[] {
    const ia = nearestIndex(edge, a), ib = nearestIndex(edge, b);
    const forward: Pt[] = [], backward: Pt[] = [];
    for (let k = ia; ; k = (k + 1) % edge.length) { forward.push(edge[k]); if (k === ib) break; }
    for (let k = ia; ; k = (k - 1 + edge.length) % edge.length) { backward.push(edge[k]); if (k === ib) break; }
    // Midpoints of the kept sides: the right way passes none of them.
    const keptMids = ringToCubics(ring).filter((_, s) => kept[s]).map(c => bezier(c, 0.5));
    const touches = (path: Pt[]) => keptMids.filter(m => distToPolyline(m, path) <= ON_EDGE_PX).length;
    const path = touches(forward) <= touches(backward) ? forward : backward;
    return [a, ...path.slice(1, -1), b];
}

function cubicsToRing(cubics: Cubic[]): OutlineRing {
    const n = cubics.length;
    return cubics.map((c, k) => {
        const prev = cubics[(k - 1 + n) % n];
        const node: OutlineNode = { pos: vec(c[0]), in: vec(prev[2]), out: vec(c[1]) };
        if (!smooth(node.in, node.pos, node.out)) node.asymmetric = true;
        return node;
    });
}

function cloneNode(n: OutlineNode): OutlineNode {
    const c: OutlineNode = { pos: new Vector(n.pos.x, n.pos.y) };
    if (n.in) c.in = new Vector(n.in.x, n.in.y);
    if (n.out) c.out = new Vector(n.out.x, n.out.y);
    if (n.asymmetric) c.asymmetric = true;
    return c;
}

function smooth(inH: Pt | undefined, pos: Pt, outH: Pt | undefined): boolean {
    if (!inH || !outH) return true;
    const ax = pos.x - inH.x, ay = pos.y - inH.y, bx = outH.x - pos.x, by = outH.y - pos.y;
    const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    if (la < 1e-9 || lb < 1e-9) return true;
    return (ax * bx + ay * by) / (la * lb) >= SMOOTH_COS;
}

const vec = (p: Pt) => new Vector(p.x, p.y);
const direction = (from: Pt, to: Pt): Pt => ({ x: to.x - from.x, y: to.y - from.y });
const toPath = (ring: Pt[]): ClipperLib.Path => ring.map(p => ({ X: Math.round(p.x * SCALE), Y: Math.round(p.y * SCALE) }));

function nearestIndex(ring: Pt[], p: Pt): number {
    let best = 0, bestD = Infinity;
    ring.forEach((q, i) => { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bestD) { bestD = d; best = i; } });
    return best;
}

function distToRing(p: Pt, ring: Pt[]): number {
    let best = Infinity;
    for (let i = 0; i < ring.length; i++) best = Math.min(best, distToSegment(p, ring[i], ring[(i + 1) % ring.length]));
    return best;
}

function distToPolyline(p: Pt, line: Pt[]): number {
    let best = Infinity;
    for (let i = 0; i + 1 < line.length; i++) best = Math.min(best, distToSegment(p, line[i], line[i + 1]));
    return best;
}

function distToSegment(p: Pt, a: Pt, b: Pt): number {
    const ex = b.x - a.x, ey = b.y - a.y, l2 = ex * ex + ey * ey;
    const t = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / l2));
    return Math.hypot(p.x - (a.x + ex * t), p.y - (a.y + ey * t));
}
