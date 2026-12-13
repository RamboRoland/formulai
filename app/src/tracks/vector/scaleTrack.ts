import { Vector } from '~/components/Vector';
import type { Kerb, Layout, OutlineNode, OutlineRing, TrackArea, TrackPath } from '../types';
import { flattenPaths } from './paths';
import { buildRoute } from './route';

// Scale a whole track (.claude/tasks/editor-scale.md; Robin 2026-12-13: "a
// part in the editor where I can scale everything … and still keep
// everything in the same place", "the best is if it also scales the
// background"): every drawn point p → pivot + factor × (p − pivot), every
// drawn width × factor — paths (anchors, bezier handles, half-widths), the
// outline, kerbs (incl. a band's start / end / width / taper), areas, and
// per layout the sector lines, main sector lines and tyre walls — and the
// background photo with them (offset the same way, its scale × factor), so
// the drawing stays exactly on the photo; only the world's size changes.
// NOT scaled: real-world sizes in metres (start-grid settings, kerb
// profiles), metadata (names, expected lap times).

type Xy = { x: number; y: number };

export type ScalableTrack = {
    paths: TrackPath[];
    outline: OutlineRing[] | null;
    kerbs: Kerb[];
    areas: TrackArea[];
    layouts: Layout[];
};

export type ScalableBackground = { scale: number; offsetX: number; offsetY: number };

// A layout's lap length (world px) along its centreline route through its
// sector lines (the Layout tab's "Length"); null = no route.
export function layoutRouteLength(paths: TrackPath[], layout: Layout): number | null {
    const cps = layout.sectorLines;
    if (cps.length < 2) return null;
    const loop = cps.some(c => c.isStart && c.isFinish);
    const fi = cps.findIndex(c => c.isFinish);
    const raced = loop || fi < 0 ? [...cps] : cps.slice(0, fi + 1);
    const route = buildRoute(new Map(flattenPaths(paths).map(p => [p.id, p])), raced, loop);
    return 'error' in route || route.length <= 0 ? null : route.length;
}

// The centre of the paths' anchors' bounding box (the pivot: any fixed
// point works — it only decides which way the track grows on screen).
export function trackCentre(paths: TrackPath[]): Xy {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of paths) for (const a of p.anchors) {
        minX = Math.min(minX, a.pos.x); minY = Math.min(minY, a.pos.y);
        maxX = Math.max(maxX, a.pos.x); maxY = Math.max(maxY, a.pos.y);
    }
    return Number.isFinite(minX) ? { x: (minX + maxX) / 2, y: (minY + maxY) / 2 } : { x: 0, y: 0 };
}

// Scales the track IN PLACE (the editor mutates its state in place) and
// returns the background's new placement (null in → null out).
export function scaleTrack<B extends ScalableBackground>(track: ScalableTrack, background: B | null, factor: number, pivot: Xy): B | null {
    const at = (p: Xy): Vector => new Vector(pivot.x + factor * (p.x - pivot.x), pivot.y + factor * (p.y - pivot.y));
    const opt = (p: Xy | undefined): Vector | undefined => (p ? at(p) : undefined);
    const node = (n: OutlineNode): OutlineNode => {
        const out: OutlineNode = { ...n, pos: at(n.pos) };
        if (n.in) out.in = at(n.in);
        if (n.out) out.out = at(n.out);
        return out;
    };

    for (const path of track.paths) {
        path.anchors = path.anchors.map(a => {
            const out = { ...a, pos: at(a.pos), halfWidth: a.halfWidth * factor };
            if (a.controlIn) out.controlIn = opt(a.controlIn);
            if (a.controlOut) out.controlOut = opt(a.controlOut);
            return out;
        });
    }
    if (track.outline) track.outline = track.outline.map(ring => ring.map(node));
    track.kerbs = track.kerbs.map(k => {
        const out: Kerb = { ...k, nodes: k.nodes.map(node) };
        if (k.band) out.band = { ...k.band, start: at(k.band.start), end: at(k.band.end), widthM: k.band.widthM * factor, taperM: k.band.taperM * factor };
        return out;
    });
    track.areas = track.areas.map(a => ({ ...a, nodes: a.nodes.map(node) }));
    for (const layout of track.layouts) {
        layout.sectorLines = layout.sectorLines.map(c => ({ ...c, pos: at(c.pos) }));
        if (layout.mainSectorLines) layout.mainSectorLines = layout.mainSectorLines.map(c => ({ ...c, pos: at(c.pos) }));
        if (layout.walls) layout.walls = layout.walls.map(w => ({ ...w, nodes: w.nodes.map(node) }));
    }
    if (!background) return null;
    const offset = at({ x: background.offsetX, y: background.offsetY });
    return { ...background, offsetX: offset.x, offsetY: offset.y, scale: background.scale * factor };
}
