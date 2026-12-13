import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { KerbProfileView } from '~/protocol';
import type { DrawTrack } from './DrawTrack';
import { BAND_M, KERB_RED, KERB_WHITE, RED_M, WHITE_M } from '~/tracks/vector/kerbs';
import { kerbHeightAt } from '~/tracks/vector/kerbProfile';
import { EDGE_PAINT_M } from '~/tracks/vector/grid';
import { fromMetersToPixels } from '~/helper';

// The kerbs on the 3D ground (.claude/tasks/kerbs.md, kerbs-3d.md): each
// kerb's area as a mesh whose red / white stripes are cut as GEOMETRY
// (vertex colours, like the track paint: sharp at any distance), the same
// stripes as the 2D painting (vector/kerbs.ts: 'across' blocks by the arc
// length along the track edge, 'along' bands by the distance from it). The
// area is cut into CELL_PX squares (the kerb's shape clipped to each), each
// piece split where a stripe ends. Its inner edge is the edge line's inner
// edge (Robin 2026-12-13: kerb and line line up; the 2D ring reaches 0.5 px
// further to hide the line's anti-aliasing). A flat kerb lies on the
// ground; a raised one rises by its profile (kerbHeightAt) from that inner
// edge, and a skirt closes its sides down to the ground.
const CELL_PX = fromMetersToPixels(0.1);   // mesh cells 10 cm (the profile's chamfer is 10 cm wide)
const REACH_PX = fromMetersToPixels(4);    // track edge looked for this far around a kerb (the 2D stripes reach ≤ 4 m)
const EDGE_PAINT_PX = fromMetersToPixels(EDGE_PAINT_M);
const RED_PX = fromMetersToPixels(RED_M), PERIOD_PX = fromMetersToPixels(RED_M + WHITE_M), BAND_PX = fromMetersToPixels(BAND_M);
const MIN_SKIRT_PX = 0.01;                 // no skirt where the kerb is (nearly) at ground level
// Raised kerb depth (Robin 2026-12-13: "a little depth colouring", "not a
// gradient"): hard toon tones — the steep rise at the asphalt (the profile's
// first part) × RISE_SHADE, the top full colour, the side wall × WALL_SHADE.
const RISE_SHADE = 0.55;
const WALL_SHADE = 0.45;

type Xy = { x: number; y: number };
// A track edge segment near a kerb: `s` = the arc length along its ring at
// `a` (the 2D stripes count from the ring's first point), unit tangent (tx,
// ty) and left normal (nx, ny), `asphalt` = the sign of the left offset on
// the asphalt side.
type EdgeSegment = {
    a: Xy; s: number; length: number; ringLength: number; tx: number; ty: number; nx: number; ny: number; asphalt: number;
    na: Xy; nb: Xy;   // the left normals at a and b, averaged with the neighbouring segments' (smooth round a corner)
};
type Style = 'across' | 'along';

export function kerbMeshes(track: DrawTrack, gradientMap: THREE.Texture): THREE.Mesh[] {
    const edges = edgeSegments(track.rings);
    const red = new THREE.Color(KERB_RED), white = new THREE.Color(KERB_WHITE);
    // A kerb away from the edge has no stripes: half red, as in 2D.
    const plain = white.clone().lerp(red, 0.5);
    return track.kerbs().filter(k => k.ring.length >= 3).map(({ ring, stripes, profile }) => {
        const geometry = kerbGeometry(ring, stripes, edges, track.rings, profile, { red, white, plain });
        const mesh = new THREE.Mesh(geometry, new THREE.MeshToonMaterial({
            vertexColors: true, gradientMap,
            // Over the asphalt AND its edge paint (the kerb replaces the line there).
            polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -8,
            // Raised: the skirt is seen from either side.
            side: profile ? THREE.DoubleSide : THREE.FrontSide,
        }));
        mesh.receiveShadow = true;
        mesh.castShadow = !!profile;
        return mesh;
    });
}

// Frees a kerb mesh's GPU data (geometry, material).
export function disposeKerbMesh(mesh: THREE.Mesh): void {
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
}

// Every track edge segment with its arc length, directions and asphalt side.
function edgeSegments(rings: Xy[][]): EdgeSegment[] {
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

function kerbGeometry(ring: Xy[], style: Style, allEdges: EdgeSegment[], rings: Xy[][], profile: KerbProfileView | null,
    colors: { red: THREE.Color; white: THREE.Color; plain: THREE.Color }): THREE.BufferGeometry {
    const { minX, minY, maxX, maxY } = bounds(ring);
    const near = allEdges.filter(e => {
        const bx = e.a.x + e.tx * e.length, by = e.a.y + e.ty * e.length;
        return !(Math.max(e.a.x, bx) < minX - REACH_PX || Math.min(e.a.x, bx) > maxX + REACH_PX
            || Math.max(e.a.y, by) < minY - REACH_PX || Math.min(e.a.y, by) > maxY + REACH_PX);
    });
    const nearest = (p: Xy): EdgeSegment | null => {
        let best: EdgeSegment | null = null, bestD = Infinity;
        for (const e of near) {
            const t = Math.max(0, Math.min(e.length, (p.x - e.a.x) * e.tx + (p.y - e.a.y) * e.ty));
            const d = Math.hypot(p.x - (e.a.x + e.tx * t), p.y - (e.a.y + e.ty * t));
            if (d < bestD) { bestD = d; best = e; }
        }
        return best;
    };
    // Signed distance from the edge (px): + off the asphalt, − on it.
    const edgeDistances = new Map<string, number>();
    const edgeDistance = (p: Xy): number => {
        const key = `${p.x.toFixed(3)},${p.y.toFixed(3)}`;
        let v = edgeDistances.get(key);
        if (v === undefined) { v = edgeDistanceAt(p); edgeDistances.set(key, v); }
        return v;
    };
    const edgeDistanceAt = (p: Xy): number => {
        const e = nearest(p);
        if (!e) return onTrack(p, rings) ? -1e6 : 1e6;   // no edge near: far on / off the asphalt (finite: interpolated)
        const t = Math.max(0, Math.min(e.length, (p.x - e.a.x) * e.tx + (p.y - e.a.y) * e.ty));
        const d = Math.hypot(p.x - (e.a.x + e.tx * t), p.y - (e.a.y + e.ty * t));
        const left = (p.x - e.a.x) * e.nx + (p.y - e.a.y) * e.ny;
        return left * e.asphalt > 0 ? -d : d;
    };
    // Where the profile's steep rise ends (edge distance, px; the rise starts
    // EDGE_PAINT_PX onto the asphalt): the crease between the rise and the top.
    const creasePx = profile ? fromMetersToPixels(profile.firstWidthM) - EDGE_PAINT_PX : 0;
    const heights = new Map<string, number>();
    const heightPx = (p: Xy): number => {
        if (!profile) return 0;
        const key = `${p.x.toFixed(3)},${p.y.toFixed(3)}`;
        let v = heights.get(key);
        if (v === undefined) {
            v = fromMetersToPixels(kerbHeightAt(edgeDistance(p) / fromMetersToPixels(1), profile));
            heights.set(key, v);
        }
        return v;
    };
    // The stripe value at p: 'across' = arc length along the edge (blocks),
    // 'along' = left offset from it (bands) — from the nearest point on the
    // edge, so equal at a shared corner; null = no edge near (no stripes).
    const stripeValues = new Map<string, number | null>();
    const stripeValue = (p: Xy): number | null => {
        const key = `${p.x.toFixed(3)},${p.y.toFixed(3)}`;
        if (stripeValues.has(key)) return stripeValues.get(key)!;
        const v = stripeValueAt(p);
        stripeValues.set(key, v);
        return v;
    };
    const stripeValueAt = (p: Xy): number | null => {
        const e = nearest(p);
        if (!e) return null;
        if (style === 'along') {
            // The signed distance (continuous round corners), + = left.
            const t = Math.max(0, Math.min(e.length, (p.x - e.a.x) * e.tx + (p.y - e.a.y) * e.ty));
            const d = Math.hypot(p.x - (e.a.x + e.tx * t), p.y - (e.a.y + e.ty * t));
            return (p.x - e.a.x) * e.nx + (p.y - e.a.y) * e.ny >= 0 ? d : -d;
        }
        return smoothArc(p, near) ?? e.s + Math.max(0, Math.min(e.length, (p.x - e.a.x) * e.tx + (p.y - e.a.y) * e.ty));
    };
    const isRed = (v: number) => style === 'along'
        ? Math.abs(Math.floor(v / BAND_PX)) % 2 === 1
        : v - Math.floor(v / PERIOD_PX) * PERIOD_PX < RED_PX;

    // The kerb's shape per cell: the whole square where the ring doesn't pass
    // through it (and it is inside), else the ring clipped to it.
    const x0 = Math.floor(minX / CELL_PX) * CELL_PX, y0 = Math.floor(minY / CELL_PX) * CELL_PX;
    const nx = Math.ceil((maxX - x0) / CELL_PX), ny = Math.ceil((maxY - y0) / CELL_PX);
    const cellKey = (cx: number, cy: number) => cy * (nx + 2) + cx;
    const crossed = new Set<number>();   // cells the ring passes through (+ their neighbours: safe at the corners)
    for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length];
        const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (CELL_PX / 4)));
        for (let k = 0; k <= steps; k++) {
            const cx = Math.floor((a.x + (b.x - a.x) * k / steps - x0) / CELL_PX);
            const cy = Math.floor((a.y + (b.y - a.y) * k / steps - y0) / CELL_PX);
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) crossed.add(cellKey(cx + dx, cy + dy));
        }
    }
    const top: number[] = [], topColors: number[] = [];
    // A convex piece in one colour (fan).
    const addConvex = (piece: Xy[], color: THREE.Color) => {
        for (let k = 1; k + 1 < piece.length; k++) {
            const a = piece[0], b = piece[k], c = piece[k + 1];
            const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
            if (Math.abs(cross) < 1e-9) continue;
            // Facing up (+Y): cross < 0 in world (x, y), since world y maps to three Z.
            const [q, r] = cross < 0 ? [b, c] : [c, b];
            for (const p of [a, q, r]) { top.push(p.x, heightPx(p), p.y); topColors.push(color.r, color.g, color.b); }
        }
    };
    // One triangle of the kerb: the values at its corners (edge distance,
    // stripe value) interpolated linearly inside it, so two triangles that
    // share a side cut it at the same points. Cut at the edge line's inner
    // edge (keep ≤ EDGE_PAINT_PX onto the asphalt), then at every stripe
    // boundary; each part one colour.
    const addTriangle = (t: [Xy, Xy, Xy]) => {
        const lerp = linearOn(t);
        const depth = lerp(t.map(p => -edgeDistance(p)) as [number, number, number]);
        let pieces = [clip(t, p => EDGE_PAINT_PX - depth(p))];
        if (pieces[0].length < 3) return;
        // A raised kerb: cut at the crease (rise | top) for the rise's darker tone.
        if (profile) pieces = pieces.flatMap(q => [clip(q, p => -depth(p) - creasePx), clip(q, p => creasePx + depth(p))]).filter(q => q.length >= 3);
        const tone = (q: Xy[]) => (profile && -depth(centroid(q)) < creasePx ? RISE_SHADE : 1);
        const raw = t.map(stripeValue);
        if (raw.some(v => v === null)) { for (const q of pieces) addConvex(q, colors.plain.clone().multiplyScalar(tone(q))); return; }
        const vs = raw as number[];
        // 'across' across the edge ring's start (arc length wraps to 0): unwrap.
        const ringLength = nearest(t[0])!.ringLength;
        if (style === 'across') {
            const top = Math.max(...vs);
            for (let k = 0; k < 3; k++) if (top - vs[k] > ringLength / 2) vs[k] += ringLength;
        }
        const value = lerp(vs as [number, number, number]);
        const lo = Math.min(...vs), hi = Math.max(...vs);
        const cuts: number[] = [];
        if (style === 'along') {
            for (let k = Math.ceil(lo / BAND_PX); k * BAND_PX < hi; k++) cuts.push(k * BAND_PX);
        } else {
            for (let k = Math.floor(lo / PERIOD_PX); k * PERIOD_PX < hi; k++) {
                for (const c of [k * PERIOD_PX, k * PERIOD_PX + RED_PX]) if (c > lo && c < hi) cuts.push(c);
            }
        }
        // A triangle spans a few stripes at most (10 cm cells); more = something
        // odd (two edges near) → one colour, no runaway cutting.
        if (cuts.length <= 8) {
            for (const c of cuts) pieces = pieces.flatMap(q => [clip(q, p => value(p) - c), clip(q, p => c - value(p))]).filter(q => q.length >= 3);
        }
        // Colour as the 2D painting: an unwrapped arc length counts from the ring's start again.
        const red = (v: number) => isRed(style === 'across' && v >= ringLength ? v - ringLength : v);
        for (const q of pieces) if (q.length >= 3) addConvex(q, (red(value(centroid(q))) ? colors.red : colors.white).clone().multiplyScalar(tone(q)));
    };
    const addPiece = (piece: Xy[]) => {
        if (piece.length < 3) return;
        for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(piece.map(p => new THREE.Vector2(p.x, p.y)), [])) {
            addTriangle([piece[i], piece[j], piece[k]]);
        }
    };
    for (let cy = 0; cy < ny; cy++) {
        for (let cx = 0; cx < nx; cx++) {
            const ax = x0 + cx * CELL_PX, ay = y0 + cy * CELL_PX;
            if (!crossed.has(cellKey(cx, cy))) {
                if (inside({ x: ax + CELL_PX / 2, y: ay + CELL_PX / 2 }, ring)) {
                    addPiece([{ x: ax, y: ay }, { x: ax + CELL_PX, y: ay }, { x: ax + CELL_PX, y: ay + CELL_PX }, { x: ax, y: ay + CELL_PX }]);
                }
                continue;
            }
            addPiece(clipToRect(ring, ax, ay, ax + CELL_PX, ay + CELL_PX));
        }
    }

    // A raised kerb's skirt (its side wall down to the ground, where it
    // stands above it): along the ring, cut like the top — at the edge
    // line's inner edge (so it ends where the top ends, no wedge onto the
    // asphalt) and at every stripe boundary (each block runs down the wall
    // in its colour). Resampled every cell between the cuts.
    const skirt: number[] = [], skirtColors: number[] = [];
    if (profile) {
        const lerpXy = (a: Xy, b: Xy, t: number): Xy => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        for (let i = 0; i < ring.length; i++) {
            let a = ring[i], b = ring[(i + 1) % ring.length];
            // Keep the part at most EDGE_PAINT_PX onto the asphalt.
            const da = -edgeDistance(a) - EDGE_PAINT_PX, db = -edgeDistance(b) - EDGE_PAINT_PX;
            if (da > 0 && db > 0) continue;
            if (da > 0) a = lerpXy(a, b, da / (da - db));
            else if (db > 0) b = lerpXy(a, b, da / (da - db));
            // Cut at the stripe boundaries (the value linear along the side).
            const ts = [0, 1];
            const va = stripeValue(a), vb = stripeValue(b);
            let wa = va ?? 0, wb = vb ?? 0;
            if (va !== null && vb !== null) {
                const ringLength = nearest(a)?.ringLength ?? Infinity;
                if (style === 'across' && Math.abs(wb - wa) > ringLength / 2) { if (wa < wb) wa += ringLength; else wb += ringLength; }
                const lo = Math.min(wa, wb), hi = Math.max(wa, wb);
                const boundaries: number[] = [];
                if (style === 'along') { for (let k = Math.ceil(lo / BAND_PX); k * BAND_PX < hi; k++) boundaries.push(k * BAND_PX); }
                else for (let k = Math.floor(lo / PERIOD_PX); k * PERIOD_PX < hi; k++) for (const c of [k * PERIOD_PX, k * PERIOD_PX + RED_PX]) if (c > lo && c < hi) boundaries.push(c);
                if (boundaries.length <= 8) for (const c of boundaries) ts.push((c - wa) / (wb - wa));
            }
            ts.sort((x, y) => x - y);
            for (let k = 0; k + 1 < ts.length; k++) {
                const p = lerpXy(a, b, ts[k]), q = lerpXy(a, b, ts[k + 1]);
                const tm = (ts[k] + ts[k + 1]) / 2;
                const ringLength = nearest(a)?.ringLength ?? Infinity;
                const vm = wa + (wb - wa) * tm;
                const color = va === null || vb === null ? colors.plain
                    : isRed(style === 'across' && vm >= ringLength ? vm - ringLength : vm) ? colors.red : colors.white;
                const steps = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / CELL_PX));
                for (let m = 0; m < steps; m++) {
                    const u = lerpXy(p, q, m / steps), w = lerpXy(p, q, (m + 1) / steps);
                    const hu = heightPx(u), hw = heightPx(w);
                    if (Math.max(hu, hw) < MIN_SKIRT_PX) continue;
                    skirt.push(u.x, hu, u.y, u.x, 0, u.y, w.x, 0, w.y, u.x, hu, u.y, w.x, 0, w.y, w.x, hw, w.y);
                    for (let n = 0; n < 6; n++) skirtColors.push(color.r * WALL_SHADE, color.g * WALL_SHADE, color.b * WALL_SHADE);
                }
            }
        }
    }

    // Smooth normals over the top (shared corners), flat on the skirt.
    const parts = [[top, topColors], [skirt, skirtColors]].filter(([p]) => p.length > 0).map(([p, c]) => {
        const g = weld(p);
        g.computeVertexNormals();
        const flat = g.toNonIndexed();
        flat.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
        return flat;
    });
    if (parts.length === 0) return new THREE.BufferGeometry();
    return parts.length === 1 ? parts[0] : mergeGeometries(parts)!;
}

// Triangles (x, y, z per corner) → an indexed geometry with equal corners
// shared, so computeVertexNormals smooths across them (corner order kept).
function weld(positions: number[]): THREE.BufferGeometry {
    const map = new Map<string, number>();
    const unique: number[] = [];
    const index: number[] = [];
    for (let i = 0; i < positions.length; i += 3) {
        const key = `${positions[i].toFixed(3)},${positions[i + 1].toFixed(3)},${positions[i + 2].toFixed(3)}`;
        let j = map.get(key);
        if (j === undefined) { j = unique.length / 3; map.set(key, j); unique.push(positions[i], positions[i + 1], positions[i + 2]); }
        index.push(j);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(unique, 3));
    g.setIndex(index);
    return g;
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
function onTrack(p: Xy, rings: Xy[][]): boolean {
    let count = 0;
    for (const r of rings) if (inside(p, r)) count++;
    return count % 2 === 1;
}

function inside(p: Xy, ring: Xy[]): boolean {
    let c = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i], b = ring[j];
        if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) c = !c;
    }
    return c;
}

// The arc length along the edge at p, projected along normals blended from
// segment end to segment end (na → nb): continuous round a corner, where a
// plain nearest-point projection holds one value over a whole wedge (the
// stripes would step). The nearest such foot point wins; null = none.
function smoothArc(p: Xy, segments: EdgeSegment[]): number | null {
    const cross = (ux: number, uy: number, vx: number, vy: number) => ux * vy - uy * vx;
    let best: number | null = null, bestD = Infinity;
    for (const e of segments) {
        const dx = e.tx * e.length, dy = e.ty * e.length;
        const wx = p.x - e.a.x, wy = p.y - e.a.y;
        const mx = e.nb.x - e.na.x, my = e.nb.y - e.na.y;
        // p − (a + t·d) parallel to na + t·m: A t² + B t + C = 0.
        const A = -cross(dx, dy, mx, my);
        const B = cross(wx, wy, mx, my) - cross(dx, dy, e.na.x, e.na.y);
        const C = cross(wx, wy, e.na.x, e.na.y);
        const roots: number[] = [];
        if (Math.abs(A) < 1e-12) { if (Math.abs(B) > 1e-12) roots.push(-C / B); }
        else {
            const disc = B * B - 4 * A * C;
            if (disc >= 0) { const q = Math.sqrt(disc); roots.push((-B + q) / (2 * A), (-B - q) / (2 * A)); }
        }
        for (const t of roots) {
            if (!(t >= -1e-9 && t <= 1 + 1e-9)) continue;
            const d = Math.hypot(wx - t * dx, wy - t * dy);
            if (d < bestD) { bestD = d; best = e.s + Math.min(1, Math.max(0, t)) * e.length; }
        }
    }
    return best;
}

// The linear function on triangle t that takes the values w at its corners.
function linearOn(t: [Xy, Xy, Xy]): (w: [number, number, number]) => (p: Xy) => number {
    const [a, b, c] = t;
    const det = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
    return w => p => {
        if (det === 0) return (w[0] + w[1] + w[2]) / 3;
        const l0 = ((b.y - c.y) * (p.x - c.x) + (c.x - b.x) * (p.y - c.y)) / det;
        const l1 = ((c.y - a.y) * (p.x - c.x) + (a.x - c.x) * (p.y - c.y)) / det;
        return l0 * w[0] + l1 * w[1] + (1 - l0 - l1) * w[2];
    };
}

function centroid(poly: Xy[]): Xy {
    let x = 0, y = 0;
    for (const p of poly) { x += p.x; y += p.y; }
    return { x: x / poly.length, y: y / poly.length };
}

function bounds(ring: Xy[]): { minX: number; minY: number; maxX: number; maxY: number } {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of ring) { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); }
    return { minX, minY, maxX, maxY };
}

// Sutherland–Hodgman against one half-plane: the part where f(p) ≥ 0 (f linear).
function clip(poly: Xy[], f: (p: Xy) => number): Xy[] {
    const out: Xy[] = [];
    for (let i = 0; i < poly.length; i++) {
        const cur = poly[i], prev = poly[(i + poly.length - 1) % poly.length];
        const fc = f(cur), fp = f(prev);
        if ((fc >= 0) !== (fp >= 0)) {
            const t = fp / (fp - fc);
            out.push({ x: prev.x + (cur.x - prev.x) * t, y: prev.y + (cur.y - prev.y) * t });
        }
        if (fc >= 0) out.push(cur);
    }
    return out;
}

// The polygon clipped to an axis-aligned rectangle.
function clipToRect(poly: Xy[], x0: number, y0: number, x1: number, y1: number): Xy[] {
    let out = clip(poly, p => p.x - x0);
    out = clip(out, p => x1 - p.x);
    out = clip(out, p => p.y - y0);
    return clip(out, p => y1 - p.y);
}
