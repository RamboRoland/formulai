import { Vector } from '~/components/Vector';
import type { Kerb, OutlineNode } from '~/tracks/types';
import { followEdge } from './edgeFollow';

// Every kerb's polygon (.claude/tasks/kerb-attach.md step 2; the server and
// the App each have this file, identical but for the imports). A kerb node
// may be ATTACHED to another kerb's side (`node.on`: that kerb's id, its
// side — node side → side + 1 — and the share t of that side's length, as
// built): it sits exactly there, whatever the other kerb does, and a side
// whose two nodes are attached to the same kerb follows that kerb's
// polygon between them with the same points — two kerbs meet without a
// gap. A kerb is built after the kerbs it is attached to; links that would
// close a loop (A on B, B on A), to a missing kerb or to itself are
// ignored (the node keeps its stored place) — never a loop. Kerbs without
// links are built exactly as before (followEdge alone).

type Xy = { x: number; y: number };

export type BuiltKerbs = {
    // Each kerb's closed polygon (world px), in the kerbs' order.
    rings: Xy[][];
    // Each kerb's nodes with the attached ones moved onto their kerb (the
    // same node objects where nothing moved).
    nodes: OutlineNode[][];
    // Per kerb, per node: whether its link was used (false = none or ignored).
    attached: boolean[][];
    // Per kerb: where each side starts in its ring (followEdge's sideStarts).
    starts: number[][];
};

// `edges` = the outline flattened; `insetPx` as followEdge's.
export function buildKerbs(kerbs: readonly Kerb[], edges: Xy[][], insetPx: number): BuiltKerbs {
    const index = new Map<string, number>();
    kerbs.forEach((k, i) => { if (k.id !== undefined && !index.has(k.id)) index.set(k.id, i); });
    const targetOf = (n: OutlineNode, self: number): number | undefined => {
        const t = n.on ? index.get(n.on.kerb) : undefined;
        return t === self ? undefined : t;
    };
    const rings: Xy[][] = new Array(kerbs.length);
    const starts: number[][] = new Array(kerbs.length);
    const nodes: OutlineNode[][] = new Array(kerbs.length);
    const attached: boolean[][] = new Array(kerbs.length);
    const built: boolean[] = kerbs.map(() => false);

    const build = (i: number): void => {
        const targets: (Xy[] | null)[] = [];
        nodes[i] = kerbs[i].nodes.map(n => {
            const t = targetOf(n, i);
            const p = t !== undefined && built[t] ? pointOnSide(rings[t], starts[t], n.on!.side, n.on!.t) : null;
            targets.push(p ? rings[t!] : null);
            if (!p) return n;
            const dx = p.x - n.pos.x, dy = p.y - n.pos.y;
            const moved: OutlineNode = { ...n, pos: new Vector(p.x, p.y) };
            if (n.in) moved.in = new Vector(n.in.x + dx, n.in.y + dy);
            if (n.out) moved.out = new Vector(n.out.x + dx, n.out.y + dy);
            return moved;
        });
        attached[i] = targets.map(t => t !== null);
        starts[i] = [];
        rings[i] = targets.some(t => t !== null)
            ? followEdge(nodes[i], edges, insetPx, targets, starts[i])
            : followEdge(nodes[i], edges, insetPx, [], starts[i]);
        built[i] = true;
    };

    // Each pass builds the kerbs whose targets are all built; what is left
    // after no pass gets further is a loop — built in order, links to kerbs
    // not built yet ignored.
    for (let progress = true; progress;) {
        progress = false;
        kerbs.forEach((k, i) => {
            if (built[i] || !k.nodes.every(n => { const t = targetOf(n, i); return t === undefined || built[t]; })) return;
            build(i);
            progress = true;
        });
    }
    kerbs.forEach((_, i) => { if (!built[i]) build(i); });
    return { rings, nodes, attached, starts };
}

// The point at share t (0..1, of its length) along side `side` of a built
// polygon (`sideStarts` from followEdge); null if there is no such side.
export function pointOnSide(ring: Xy[], sideStarts: number[], side: number, t: number): Xy | null {
    if (!Number.isInteger(side) || side < 0 || side >= sideStarts.length || !(t >= 0 && t <= 1)) return null;
    const pts = sidePoints(ring, sideStarts, side);
    const lengths = [0];
    for (let k = 1; k < pts.length; k++) lengths.push(lengths[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y));
    const total = lengths[lengths.length - 1];
    if (!(total > 0)) return { x: pts[0].x, y: pts[0].y };
    const want = t * total;
    let k = 1;
    while (k < pts.length - 1 && lengths[k] < want) k++;
    const seg = lengths[k] - lengths[k - 1];
    const f = seg > 0 ? (want - lengths[k - 1]) / seg : 0;
    return { x: pts[k - 1].x + (pts[k].x - pts[k - 1].x) * f, y: pts[k - 1].y + (pts[k].y - pts[k - 1].y) * f };
}

// Where p lies on a built polygon: its side and share t (the nearest point
// of the polygon); the inverse of pointOnSide (the editor attaches with it).
export function sideAt(ring: Xy[], sideStarts: number[], p: Xy): { side: number; t: number; at: Xy; distance: number } | null {
    let best: { side: number; t: number; at: Xy; distance: number } | null = null;
    for (let side = 0; side < sideStarts.length; side++) {
        const pts = sidePoints(ring, sideStarts, side);
        let walked = 0, bestHere: { along: number; at: Xy; distance: number } | null = null;
        for (let k = 1; k < pts.length; k++) {
            const a = pts[k - 1], b = pts[k], ex = b.x - a.x, ey = b.y - a.y, l2 = ex * ex + ey * ey, len = Math.sqrt(l2);
            const f = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / l2));
            const at = { x: a.x + ex * f, y: a.y + ey * f }, d = Math.hypot(p.x - at.x, p.y - at.y);
            if (!bestHere || d < bestHere.distance) bestHere = { along: walked + len * f, at, distance: d };
            walked += len;
        }
        if (bestHere && (!best || bestHere.distance < best.distance)) {
            best = { side, t: walked > 0 ? Math.min(1, bestHere.along / walked) : 0, at: bestHere.at, distance: bestHere.distance };
        }
    }
    return best;
}

// Side `side`'s points: its start … the next side's start (wrapping).
function sidePoints(ring: Xy[], sideStarts: number[], side: number): Xy[] {
    const from = sideStarts[side], to = side + 1 < sideStarts.length ? sideStarts[side + 1] : ring.length;
    const pts = ring.slice(from, to);
    pts.push(ring[to % ring.length]);
    return pts;
}
