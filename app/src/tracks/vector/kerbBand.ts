import { Vector } from '~/components/Vector';
import type { OutlineNode } from '~/tracks/types';
import { edgeBetween } from './edgeFollow';
import { fitOpenRun } from './fitCurves';

// "Kerb along edge" (Outline tab, .claude/tasks/kerbs.md; Robin: "the outer
// side isn't parallel"): a kerb between two points ON the track edge whose
// outer side runs parallel to the edge, `widthPx` away from it on the side
// `side` (null = the one `onTrack(p)` says is NOT track), tapering over `taperPx` to the two points.
// The track side is the straight side start → end (both on the edge: it
// follows the edge, edgeFollow); the outer side is fitted bezier nodes. The
// editor rebuilds them from the kerb's `band` settings (kerbKind). null if
// start / end aren't on one edge ring or are too close.

type Xy = { x: number; y: number };

const FIT_TOLERANCE = 0.5;   // px
const STEP = 4;              // px between offset samples

export function kerbAlongEdge(edges: Xy[][], start: Xy, end: Xy, widthPx: number, taperPx: number, side: 1 | -1 | null, onTrack: (p: Xy) => boolean): { nodes: OutlineNode[]; side: 1 | -1 } | null {
    const path = edgeBetween(edges, start, end);
    if (!path) return null;
    // Arc length along the edge path.
    const s: number[] = [0];
    for (let i = 1; i < path.length; i++) s.push(s[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
    const length = s[s.length - 1];
    if (length < 2 * STEP) return null;
    const taper = Math.min(taperPx, length / 3);
    // Unit normal at a point of the path (from its neighbours).
    const normal = (i: number) => {
        const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
        const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
        return { x: -dy / l, y: dx / l };
    };
    // Which way: given, else off the track (tested at the middle).
    if (side === null) {
        const mid = Math.floor(path.length / 2), nm = normal(mid);
        side = onTrack({ x: path[mid].x + nm.x * widthPx * 0.5, y: path[mid].y + nm.y * widthPx * 0.5 }) ? -1 : 1;
    }
    // The outer side: the edge offset by the width, from s = taper to length − taper.
    const outer: Xy[] = [];
    for (let i = 0; i < path.length; i++) {
        if (s[i] < taper || s[i] > length - taper) continue;
        const n = normal(i);
        const p = { x: path[i].x + side * n.x * widthPx, y: path[i].y + side * n.y * widthPx };
        if (outer.length === 0 || Math.hypot(p.x - outer[outer.length - 1].x, p.y - outer[outer.length - 1].y) >= STEP) outer.push(p);
    }
    if (outer.length < 2) return null;
    // Fitted from the end side back to the start (the ring: start → end → outer → start).
    outer.reverse();
    const dir = (a: Xy, b: Xy) => ({ x: b.x - a.x, y: b.y - a.y });
    const curves = fitOpenRun(outer, FIT_TOLERANCE, dir(outer[0], outer[Math.min(2, outer.length - 1)]), dir(outer[outer.length - 1], outer[Math.max(outer.length - 3, 0)]));
    if (curves.length === 0) return null;
    const v = (p: Xy) => new Vector(p.x, p.y);
    const nodes: OutlineNode[] = [{ pos: v(start) }, { pos: v(end) }];
    curves.forEach((c, k) => nodes.push({ pos: v(c[0]), ...(k > 0 ? { in: v(curves[k - 1][2]) } : {}), out: v(c[1]) }));
    const last = curves[curves.length - 1];
    nodes.push({ pos: v(last[3]), in: v(last[2]) });
    return { nodes, side };
}
