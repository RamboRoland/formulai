import * as ClipperLib from 'clipper-lib';
import { TrackGeometry } from './geometry';

type Xy = { x: number; y: number };

// The surface a kart may drive on (.claude/tasks/kerbs-drivable.md): the
// asphalt (the outline's rings, even-odd: the outer ring minus the infield)
// plus every kerb's shape, raised and flat (Robin 2026-12-13); the grass
// beyond a kerb is still off. Built at load as ONE polygon (2026-12-16,
// Robin: fewer surfaces = faster): asphalt ∪ kerbs with Clipper — each kerb
// first made simple by its own even-odd (as a kerb alone always was), then
// all unioned non-zero, so overlapping kerbs stay kerb. One geometry → one
// inside test, a ray needs no hops between asphalt and kerbs, every edge is
// a real edge (grass or a wall beyond). Shares the layout's tyre walls.
// Clipper works in integers: coordinates × SCALE (1e-6 px); the union's
// edges are the input's to that, new corners where a kerb crosses the track
// edge. Kerb heights, stripes and drawing keep each kerb's own shape.
const SCALE = 1e6;

// The union depends on the track file alone (outline + kerbs; the tyre
// walls are per layout, kept apart in the geometry): built once per file
// (`source` = the parsed track file — a newly published file is a new
// object), every lobby's Track of it reuses the rings.
const UNIONS = new WeakMap<object, Xy[][]>();

// `kerbRings` is only called when the union isn't built yet.
export function drivableGeometry(asphalt: TrackGeometry, kerbRings: () => Xy[][], source: object): TrackGeometry {
    let rings = UNIONS.get(source);
    if (!rings) {
        rings = unionRings(asphalt.rings, kerbRings());
        UNIONS.set(source, rings);
    }
    return new TrackGeometry(rings, asphalt.walls);
}

function unionRings(asphaltRings: Xy[][], kerbRings: Xy[][]): Xy[][] {
    const toPath = (ring: Xy[]): ClipperLib.Path => ring.map(p => ({ X: Math.round(p.x * SCALE), Y: Math.round(p.y * SCALE) }));
    const kerbs: ClipperLib.Paths = kerbRings
        .filter(r => r.length >= 3)
        .flatMap(r => ClipperLib.Clipper.SimplifyPolygon(toPath(r), ClipperLib.PolyFillType.pftEvenOdd));
    const clipper = new ClipperLib.Clipper();
    clipper.AddPaths(asphaltRings.map(toPath), ClipperLib.PolyType.ptSubject, true);
    clipper.AddPaths(kerbs, ClipperLib.PolyType.ptClip, true);
    const solution: ClipperLib.Paths = [];
    clipper.Execute(ClipperLib.ClipType.ctUnion, solution, ClipperLib.PolyFillType.pftEvenOdd, ClipperLib.PolyFillType.pftNonZero);
    return solution.filter(r => r.length >= 3).map(r => r.map(q => ({ x: q.X / SCALE, y: q.Y / SCALE })));
}
