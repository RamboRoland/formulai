// The racing line of a loop layout (plan .claude/tasks/racing-line-bot.md):
// a closed minimum-curvature line inside the track's edges (outline + tyre
// walls + kerbs, Track.castDrivableRay; LINE_KERBS=0: no kerbs) minus `clearanceMeters` (half the kart's width + a
// margin). Scripts only (the lap bot), not game code.
//
// Method: the line starts on the centreline route, every STEP_METERS. Each
// pass moves every point towards where its neighbours' 4th-difference
// smoothing puts it (minimises Σ|Δ²P|², ≈ Σ curvature² on even spacing),
// pushes it back inside the edges along the line's own normal, then
// re-samples the line evenly. Working on the line's own points (not offsets
// from the centreline, whose normals bunch on the inside of a hairpin and made
// the line hug the apex) and keeping the spacing even keeps the result a true
// minimum-curvature line: outside → apex → outside.
import type { Track } from '../src/game/tracks/Track';

import { hintExtra, lineHints } from './lineHints';

export type Point = { x: number; y: number };

const PX = 24;                 // px per metre (game/helper PIXELS_PER_METER)
const STEP_METERS = 1;
const RAY_MAX_METERS = 40;
const RELAX = 0.5;             // share of the move towards the smoothed point per pass
const LEVELS_METERS = [8, 4, 2, 1]; // point spacing, coarse → fine
const PASSES_PER_LEVEL = 1000;
const MINIMAX_LEVELS_METERS = [4, 2, 1];  // point spacing of the second stage (ends at the output spacing: no corner cut between points)
const MINIMAX_POWER = Number(process.env.MINIMAX_POWER ?? 10);
const MINIMAX_SWEEPS = Number(process.env.MINIMAX_SWEEPS ?? 400);
// The edges are the DRIVABLE surface's (asphalt + kerbs,
// Track.castDrivableRay) — the line may put the inside wheels on the kerbs,
// as drivers do (.claude/tasks/kerbs-physics.md: gripG 1.60 fitted on this
// line against the videos; Robin 2026-12-14: laptimes use it). A track
// without kerbs: the same as the asphalt. LINE_KERBS=0: the asphalt's only
// (Track.castRay; a comparison override).
const LINE_KERBS = process.env.LINE_KERBS !== '0';
const edgeRay = (track: Track, x: number, y: number, deg: number, max: number): number =>
    LINE_KERBS ? track.castDrivableRay(x, y, deg, max) : track.castRay(x, y, deg, max);

// The centreline route of a loop as one closed polyline (px), duplicates out.
function centreline(track: Track): Point[] {
    const points: Point[] = [];
    for (const leg of track.route?.legs ?? []) for (const p of leg.points) {
        const last = points[points.length - 1];
        if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 0.5) points.push({ x: p.x, y: p.y });
    }
    if (points.length > 2 && Math.hypot(points[0].x - points[points.length - 1].x, points[0].y - points[points.length - 1].y) < 0.5) points.pop();
    return points;
}

// A closed polyline re-sampled to `count` evenly spaced points.
function resample(points: Point[], count: number): Point[] {
    const n = points.length, arcs = [0];
    for (let i = 1; i <= n; i++) arcs.push(arcs[i - 1] + Math.hypot(points[i % n].x - points[i - 1].x, points[i % n].y - points[i - 1].y));
    const total = arcs[n], out: Point[] = [];
    let k = 0;
    for (let j = 0; j < count; j++) {
        const s = total * j / count;
        while (k < n - 1 && arcs[k + 1] < s) k++;
        const a = points[k], b = points[(k + 1) % n], t = (s - arcs[k]) / Math.max(1e-9, arcs[k + 1] - arcs[k]);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
    return out;
}

export function closedLength(points: Point[]): number {
    let total = 0;
    for (let i = 0; i < points.length; i++) { const a = points[i], b = points[(i + 1) % points.length]; total += Math.hypot(b.x - a.x, b.y - a.y); }
    return total;
}

// The racing line (px, closed, ~STEP_METERS apart); null for a layout
// without a loop route.
export function racingLine(track: Track, clearanceMeters: number, passes = PASSES_PER_LEVEL): Point[] | null {
    if (!track.isLoop) return null;
    const centre = centreline(track);
    if (centre.length < 10) return null;
    const centreEven = resample(centre, Math.round(closedLength(centre) / PX / STEP_METERS));
    let line: Point[] = centre;
    // coarse → fine: on coarse spacing a corner settles in few passes
    for (const spacing of LEVELS_METERS) {
        const count = Math.max(12, Math.round(closedLength(line) / PX / spacing));
        line = smooth(track, resample(line, count), centreEven, clearanceMeters, passes);
    }
    // then the sharpest points opened up (a kart track's hairpins decide the
    // lap: the slowest point counts most)
    for (const spacing of MINIMAX_LEVELS_METERS) {
        line = openSharpest(track, resample(line, Math.max(12, Math.round(closedLength(line) / PX / spacing))), centreEven, clearanceMeters, MINIMAX_SWEEPS);
    }
    return line;  // the last level is STEP_METERS apart: no re-sampling to cut a corner
}

// Curvature (1/px) through the points before and after.
function curvatureAt(line: Point[], i: number): number {
    const n = line.length, a = line[(i - 1 + n) % n], b = line[i], c = line[(i + 1) % n];
    const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    const den = Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(c.x - b.x, c.y - b.y) * Math.hypot(a.x - c.x, a.y - c.y);
    return den < 1e-12 ? 0 : 2 * Math.abs(cross) / den;
}

// Is p at least `clear` px from both edges across `heading`?
function inside(track: Track, p: Point, heading: number, clear: number): boolean {
    const deg = heading * 180 / Math.PI, rayMax = RAY_MAX_METERS * PX;
    const hints = lineHints(track);
    return edgeRay(track, p.x, p.y, deg + 90, rayMax) >= clear + hintExtra(hints, p, 'right', PX)
        && edgeRay(track, p.x, p.y, deg - 90, rayMax) >= clear + hintExtra(hints, p, 'left', PX);
}

// The layout's own road around the centreline (2026-12-09): per centreline
// point its normal and the free width to each side (castRay). A line point
// must stay across the road from its NEAREST centreline point (searched in a
// window around where it should be), else it is pulled back — the line can't
// escape through a junction into a road the layout doesn't use (Jarfalla GP
// Short's diagonal: no tyre wall there).
type Road = { normals: Point[]; right: number[]; left: number[] };
const roads = new WeakMap<Point[], Road>();
function roadOf(track: Track, centre: Point[]): Road {
    let road = roads.get(centre);
    if (road) return road;
    const n = centre.length, rayMax = RAY_MAX_METERS * PX, normals: Point[] = [], right: number[] = [], left: number[] = [];
    for (let i = 0; i < n; i++) {
        const b = centre[(i - 2 + n) % n], e = centre[(i + 2) % n], h = Math.atan2(e.y - b.y, e.x - b.x), deg = h * 180 / Math.PI;
        normals.push({ x: -Math.sin(h), y: Math.cos(h) });
        right.push(edgeRay(track, centre[i].x, centre[i].y, deg + 90, rayMax));
        left.push(edgeRay(track, centre[i].x, centre[i].y, deg - 90, rayMax));
    }
    road = { normals, right, left };
    roads.set(centre, road);
    return road;
}
const ROAD_BACK = 3, ROAD_AHEAD = 12; // centreline points (m) searched behind / ahead of the previous line point's match

// Coordinate descent across the line: each point tries a step to either side
// (along the line's normal) and keeps it when Σ curvature^MINIMAX_POWER over its
// neighbourhood falls and it stays inside the edges; the step halves when a
// sweep finds nothing.
function openSharpest(track: Track, line: Point[], centreEven: Point[], clearanceMeters: number, sweeps: number): Point[] {
    const n = line.length, clear = clearanceMeters * PX;
    pushInside(track, line, centreEven, clear);
    const local = (i: number) => { let e = 0; for (let k = -2; k <= 2; k++) e += Math.pow(curvatureAt(line, (i + k + n) % n) * PX, MINIMAX_POWER); return e; };
    let step = 0.5 * PX;
    for (let sweep = 0; sweep < sweeps && step > 0.01 * PX; sweep++) {
        let moved = 0;
        for (let i = 0; i < n; i++) {
            const b = line[(i - 1 + n) % n], e = line[(i + 1) % n];
            const heading = Math.atan2(e.y - b.y, e.x - b.x), right = { x: -Math.sin(heading), y: Math.cos(heading) };
            const before = local(i), p = line[i];
            for (const sign of [1, -1]) {
                const q = { x: p.x + right.x * step * sign, y: p.y + right.y * step * sign };
                if (!inside(track, q, heading, clear)) continue;
                line[i] = q;
                if (local(i) < before) { moved++; break; }
                line[i] = p;
            }
        }
        if (moved === 0) step /= 2;
    }
    pushInside(track, line, centreEven, clear);
    return line;
}

// Passes of smoothing + edge pushing on one level (spacing fixed by the count).
function smooth(track: Track, line: Point[], centreEven: Point[], clearanceMeters: number, passes: number): Point[] {
    const count = line.length;
    const clear = clearanceMeters * PX, rayMax = RAY_MAX_METERS * PX;
    for (let pass = 0; pass < passes; pass++) {
        const n = line.length;
        // smoothing (Gauss–Seidel)
        for (let i = 0; i < n; i++) {
            const a = line[(i - 2 + n) % n], b = line[(i - 1 + n) % n], e = line[(i + 1) % n], f = line[(i + 2) % n];
            const tx = (-a.x + 4 * b.x + 4 * e.x - f.x) / 6, ty = (-a.y + 4 * b.y + 4 * e.y - f.y) / 6;
            line[i] = { x: line[i].x + RELAX * (tx - line[i].x), y: line[i].y + RELAX * (ty - line[i].y) };
        }
        pushInside(track, line, centreEven, clear);
        if (pass % 10 === 9) line = resample(line, count);
    }
    return line;
}

// Radius (m) at each point of a closed line, through the points `chord`
// steps before and after (∞ on a straight).
export function radii(line: Point[], chord = 3): number[] {
    const n = line.length;
    return line.map((_, i) => {
        const a = line[(i - chord + n) % n], b = line[i], c = line[(i + chord) % n];
        const cross = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
        if (cross < 1e-9) return Infinity;
        return Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(c.x - b.x, c.y - b.y) * Math.hypot(a.x - c.x, a.y - c.y) / (2 * cross) / PX;
    });
}

// Every point at least `clear` px from both edges, pushed along the line's own
// normal (+ = right of travel, angle + 90); a point off the track goes back
// towards the centreline point it came from.
function pushInside(track: Track, line: Point[], centreEven: Point[], clear: number): void {
    const n = line.length, rayMax = RAY_MAX_METERS * PX, m = centreEven.length, road = roadOf(track, centreEven), hints = lineHints(track);
    // the centreline point each line point belongs to, matched IN ORDER (the
    // first one globally, then onwards from the previous match): in a hairpin
    // the other side's centreline is nearer than the window a guess needs
    let at = 0;
    { let bd = Infinity; for (let j = 0; j < m; j++) { const d = Math.hypot(centreEven[j].x - line[0].x, centreEven[j].y - line[0].y); if (d < bd) { bd = d; at = j; } } }
    for (let i = 0; i < n; i++) {
        // on the layout's own road: across from its centreline point
        { const p = line[i]; let best = at, bd = Infinity;
          for (let k = -ROAD_BACK; k <= ROAD_AHEAD; k++) { const j = ((at + k) % m + m) % m, d = Math.hypot(centreEven[j].x - p.x, centreEven[j].y - p.y); if (d < bd) { bd = d; best = j; } }
          at = best;
          const c = centreEven[best], nn = road.normals[best], across = (p.x - c.x) * nn.x + (p.y - c.y) * nn.y;
          const allowed = Math.max(-road.left[best], Math.min(road.right[best], across));
          if (bd > Math.max(road.left[best], road.right[best]) + PX || allowed !== across) line[i] = { x: c.x + nn.x * allowed, y: c.y + nn.y * allowed }; }
        const b = line[(i - 1 + n) % n], e = line[(i + 1) % n];
        const heading = Math.atan2(e.y - b.y, e.x - b.x), deg = heading * 180 / Math.PI;
        const right = { x: -Math.sin(heading), y: Math.cos(heading) }; // + = right of travel (angle + 90)
        const p = line[i];
        const toRight = edgeRay(track, p.x, p.y, deg + 90, rayMax), toLeft = edgeRay(track, p.x, p.y, deg - 90, rayMax);
        if (toRight <= 0 && toLeft <= 0) {
            // off the track: back towards the centreline point it came from
            let best = 0, bd = Infinity;
            for (let k = 0; k < centreEven.length; k++) { const d = Math.hypot(centreEven[k].x - p.x, centreEven[k].y - p.y); if (d < bd) { bd = d; best = k; } }
            line[i] = { x: p.x + 0.5 * (centreEven[best].x - p.x), y: p.y + 0.5 * (centreEven[best].y - p.y) };
            continue;
        }
        let shift = 0;
        const clearRight = clear + hintExtra(hints, p, 'right', PX), clearLeft = clear + hintExtra(hints, p, 'left', PX); // + the layout's line hints
        if (toRight < clearRight) shift -= clearRight - toRight;   // too near the right edge → move left
        if (toLeft < clearLeft) shift += clearLeft - toLeft;       // too near the left edge → move right
        if (shift !== 0) line[i] = { x: p.x + right.x * shift, y: p.y + right.y * shift };
    }
}
