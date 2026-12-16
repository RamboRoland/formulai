import type { OutlineNode } from '~/tracks/types';
import { ringToCubics } from './outlineShape';

// A closed area that is CONNECTED to the track edge follows it (kerbs,
// extra asphalt areas; .claude/tasks/kerbs.md): a side whose two points
// both lie on the same edge ring (snapped onto it) runs along that edge —
// the shorter way — instead of its own curve, so the area meets the
// asphalt exactly, no gap or sliver. Every other side is the area's own
// curve, sampled ~2 px. Returns the area's closed polygon (world px).
// `edges` = the outline flattened (flattenOutline). `insetPx` > 0 moves the
// points on the edge that far INTO the track (drawing: a connected kerb
// covers the painted edge line, Robin 2026-12-11). Same file on the server.
// `attached` (kerbs, vector/kerbRings.ts): per node, the built ring of the
// kerb it is attached to (null = none); a side whose two nodes are attached
// to the same ring follows THAT ring between them (the shorter way), with
// its very points — two kerbs meet without a gap; those points are never
// inset. `sideStarts` (optional, filled): where each side starts in the
// returned polygon (side i = node i → node i + 1).

type Xy = { x: number; y: number };

const ON_EDGE_PX = 0.5;    // a point this close to an edge ring lies on it

export function followEdge(area: OutlineNode[], edges: Xy[][], insetPx = 0, attached: readonly (Xy[] | null)[] = [], sideStarts?: number[]): Xy[] {
    const ringOf = (p: Xy) => edges.findIndex(ring => distToRing(p, ring) <= ON_EDGE_PX);
    const on = area.map(n => ringOf(n.pos));
    const out: Xy[] = [];
    const onEdge = new Set<Xy>();    // the points that lie on the edge (inset when drawing)
    ringToCubics(area).forEach((c, i) => {
        const j = (i + 1) % area.length, r = on[i];
        sideStarts?.push(out.length);
        out.push(c[0]);
        const target = attached[i];
        if (target) {
            if (target === attached[j]) out.push(...alongRing(target, c[0], c[3]));
            else sampleCubic(c, out);
            return;
        }
        if (r >= 0) onEdge.add(c[0]);
        if (r >= 0 && r === on[j]) {
            const ring = edges[r], ia = nearestIndex(ring, c[0]), ib = nearestIndex(ring, c[3]);
            if (ia === ib) return;
            const forward: Xy[] = [], backward: Xy[] = [];
            for (let k = (ia + 1) % ring.length; k !== ib; k = (k + 1) % ring.length) forward.push(ring[k]);
            for (let k = (ia - 1 + ring.length) % ring.length; k !== ib; k = (k - 1 + ring.length) % ring.length) backward.push(ring[k]);
            const along = pathLength(forward) <= pathLength(backward) ? forward : backward;
            for (const p of along) onEdge.add(p);
            out.push(...along);
            return;
        }
        sampleCubic(c, out);
    });
    if (insetPx <= 0 || onEdge.size === 0) return out;
    return out.map(p => onEdge.has(p) ? intoTrack(p, edges, insetPx) : p);
}

// A side's own curve, ~2 px samples (its end point is the next side's start).
function sampleCubic(c: [Xy, Xy, Xy, Xy], out: Xy[]): void {
    const steps = Math.max(2, Math.ceil(Math.hypot(c[3].x - c[0].x, c[3].y - c[0].y) / 2));
    for (let k = 1; k < steps; k++) out.push(cubicAt(c, k / steps));
}

// The points of closed polyline `ring` strictly between a and b (both on
// it), the shorter way round: a on segment sa (ring[sa] → ring[sa + 1]),
// b on sb; forward = ring[sa + 1] … ring[sb], backward = ring[sa] …
// ring[sb + 1]. One segment → none (a straight piece of it).
function alongRing(ring: Xy[], a: Xy, b: Xy): Xy[] {
    const n = ring.length, sa = nearestSegment(ring, a), sb = nearestSegment(ring, b);
    if (sa === sb) return [];
    const forward: Xy[] = [], backward: Xy[] = [];
    for (let k = (sa + 1) % n; ; k = (k + 1) % n) { forward.push(ring[k]); if (k === sb) break; }
    for (let k = sa; ; k = (k - 1 + n) % n) { backward.push(ring[k]); if (k === (sb + 1) % n) break; }
    return pathLength([a, ...forward, b]) <= pathLength([a, ...backward, b]) ? forward : backward;
}

// The index of the segment (ring[i] → ring[i + 1]) nearest to p.
function nearestSegment(ring: Xy[], p: Xy): number {
    let best = 0, bestD = Infinity;
    for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length];
        const ex = b.x - a.x, ey = b.y - a.y, l2 = ex * ex + ey * ey;
        const t = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / l2));
        const d = Math.hypot(p.x - (a.x + ex * t), p.y - (a.y + ey * t));
        if (d < bestD) { bestD = d; best = i; }
    }
    return best;
}

// p (on an edge ring) moved `d` px into the track: along the ring's normal
// there, the way that is on the track (even-odd over all rings).
function intoTrack(p: Xy, edges: Xy[][], d: number): Xy {
    const ring = edges.find(r => distToRing(p, r) <= ON_EDGE_PX);
    if (!ring) return p;
    const k = nearestIndex(ring, p), a = ring[(k - 1 + ring.length) % ring.length], b = ring[(k + 1) % ring.length];
    const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
    const n = { x: -dy / l, y: dx / l };
    const sign = onTrack(edges, { x: p.x + n.x * 2, y: p.y + n.y * 2 }) ? 1 : -1;
    return { x: p.x + sign * n.x * d, y: p.y + sign * n.y * d };
}

function onTrack(rings: Xy[][], p: Xy): boolean {
    let inside = false;
    for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i], b = ring[j];
        if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
}

function cubicAt(c: [Xy, Xy, Xy, Xy], t: number): Xy {
    const u = 1 - t, a = u * u * u, b = 3 * u * u * t, d = 3 * u * t * t, e = t * t * t;
    return { x: a * c[0].x + b * c[1].x + d * c[2].x + e * c[3].x, y: a * c[0].y + b * c[1].y + d * c[2].y + e * c[3].y };
}

const pathLength = (pts: Xy[]) => pts.reduce((sum, p, i) => i === 0 ? 0 : sum + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y), 0);

function nearestIndex(ring: Xy[], p: Xy): number {
    let best = 0, bestD = Infinity;
    ring.forEach((q, i) => { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bestD) { bestD = d; best = i; } });
    return best;
}

function distToRing(p: Xy, ring: Xy[]): number {
    let best = Infinity;
    for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length];
        const ex = b.x - a.x, ey = b.y - a.y, l2 = ex * ex + ey * ey;
        const t = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / l2));
        best = Math.min(best, Math.hypot(p.x - (a.x + ex * t), p.y - (a.y + ey * t)));
    }
    return best;
}

// The edge between a and b (both on the same ring of `edges`), the shorter
// way, a and b included; null if they aren't on one ring.
export function edgeBetween(edges: Xy[][], a: Xy, b: Xy): Xy[] | null {
    const r = edges.findIndex(ring => distToRing(a, ring) <= ON_EDGE_PX && distToRing(b, ring) <= ON_EDGE_PX);
    if (r < 0) return null;
    const ring = edges[r], ia = nearestIndex(ring, a), ib = nearestIndex(ring, b);
    if (ia === ib) return null;
    const forward: Xy[] = [], backward: Xy[] = [];
    for (let k = (ia + 1) % ring.length; k !== ib; k = (k + 1) % ring.length) forward.push(ring[k]);
    for (let k = (ia - 1 + ring.length) % ring.length; k !== ib; k = (k - 1 + ring.length) % ring.length) backward.push(ring[k]);
    return [a, ...(pathLength(forward) <= pathLength(backward) ? forward : backward), b];
}
