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
    const kerbPaths: ClipperLib.Paths = kerbRings
        .filter(r => r.length >= 3)
        .flatMap(r => ClipperLib.Clipper.SimplifyPolygon(toPath(r), ClipperLib.PolyFillType.pftEvenOdd));
    const paths = shareTJunctions([...asphaltRings.map(toPath), ...kerbPaths]);
    const asphalt = paths.slice(0, asphaltRings.length), kerbs = paths.slice(asphaltRings.length);
    const clipper = new ClipperLib.Clipper();
    clipper.AddPaths(asphalt, ClipperLib.PolyType.ptSubject, true);
    clipper.AddPaths(kerbs, ClipperLib.PolyType.ptClip, true);
    const solution: ClipperLib.Paths = [];
    clipper.Execute(ClipperLib.ClipType.ctUnion, solution, ClipperLib.PolyFillType.pftEvenOdd, ClipperLib.PolyFillType.pftNonZero);
    return solution.filter(r => r.length >= 3).map(r => r.map(q => ({ x: q.X / SCALE, y: q.Y / SCALE })));
}

// T-junctions (2026-12-16, Robin: random crashes between attached kerbs): a
// point of one shape that lies on another shape's edge — an attached kerb
// node on its kerb's side — is rounded to whole units above and lands up to
// ~0.7 units off that edge; the union then kept the needle between them as
// a hole (a few cm long, 1e-6 px wide) whose edges crashed any wheel
// crossing the seam there. Each such point (within TJUNCTION_UNITS of the
// edge, between its ends) is added to that edge too → both shapes share it
// exactly, no gap. Returns the paths with those points. Shapes that only meet at
// vertices, or not at all (every track without attached kerbs), get
// nothing added: their union is unchanged.
const TJUNCTION_UNITS = 2;
const TJUNCTION_CELL = 24 * SCALE;   // 1 m grid of the vertices

function shareTJunctions(paths: ClipperLib.Paths): ClipperLib.Paths {
    type Vertex = { path: number; X: number; Y: number };
    const cellKey = (cx: number, cy: number): string => `${cx},${cy}`;
    const grid = new Map<string, Vertex[]>();
    paths.forEach((path, p) => {
        for (const v of path) {
            const key = cellKey(Math.floor(v.X / TJUNCTION_CELL), Math.floor(v.Y / TJUNCTION_CELL));
            let cell = grid.get(key);
            if (!cell) grid.set(key, cell = []);
            cell.push({ path: p, X: v.X, Y: v.Y });
        }
    });
    // Only the original vertices (the grid above) are added, so the order
    // the paths are visited in doesn't matter.
    return paths.map((path, p) => {
        const out: ClipperLib.Path = [];
        path.forEach((a, i) => {
            out.push(a);
            const b = path[(i + 1) % path.length];
            const ex = b.X - a.X, ey = b.Y - a.Y, l2 = ex * ex + ey * ey;
            if (l2 === 0) return;
            const onEdge: { f: number; X: number; Y: number }[] = [];
            const pad = TJUNCTION_UNITS;
            const cx0 = Math.floor((Math.min(a.X, b.X) - pad) / TJUNCTION_CELL), cx1 = Math.floor((Math.max(a.X, b.X) + pad) / TJUNCTION_CELL);
            const cy0 = Math.floor((Math.min(a.Y, b.Y) - pad) / TJUNCTION_CELL), cy1 = Math.floor((Math.max(a.Y, b.Y) + pad) / TJUNCTION_CELL);
            for (let cx = cx0; cx <= cx1; cx++) for (let cy = cy0; cy <= cy1; cy++) {
                for (const v of grid.get(cellKey(cx, cy)) ?? []) {
                    if (v.path === p) continue;
                    if ((v.X === a.X && v.Y === a.Y) || (v.X === b.X && v.Y === b.Y)) continue;
                    const f = ((v.X - a.X) * ex + (v.Y - a.Y) * ey) / l2;
                    if (f <= 0 || f >= 1) continue;
                    if (Math.abs((v.X - a.X) * ey - (v.Y - a.Y) * ex) / Math.sqrt(l2) > TJUNCTION_UNITS) continue;
                    onEdge.push({ f, X: v.X, Y: v.Y });
                }
            }
            onEdge.sort((u, w) => u.f - w.f);
            for (const q of onEdge) {
                const last = out[out.length - 1];
                if (last.X !== q.X || last.Y !== q.Y) out.push({ X: q.X, Y: q.Y });
            }
        });
        return out;
    });
}
