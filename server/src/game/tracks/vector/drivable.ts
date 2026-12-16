import { TrackGeometry } from './geometry';

type Xy = { x: number; y: number };

// Past an edge by this much (px) to see what lies beyond it.
const PROBE_PX = 0.01;
// A ray crosses asphalt ↔ kerb at most this many times.
const MAX_HOPS = 16;
// rayStart's bits.
const ON_ASPHALT = 1;
const ON_KERB = 2;

// The surface a kart may drive on (.claude/tasks/kerbs-drivable.md): the
// asphalt (the outline's geometry, with the layout's tyre walls) plus every
// kerb's shape, raised and flat (Robin 2026-12-13); the grass beyond a kerb
// is still off. Two geometries: the asphalt even-odd, the kerbs 'anyRing'
// (inside any kerb; a kerb overlapping the asphalt by the edge line, or
// another kerb, is fine); the outline's is untouched, so a
// track without kerbs behaves exactly as before (Track uses the outline
// geometry itself then). The kerbs' geometry shares the tyre walls.
export class DrivableSurface {
    public constructor(private readonly asphalt: TrackGeometry, private readonly kerbs: TrackGeometry) {}

    // On the asphalt or a kerb (and not in a tyre wall).
    public isOnTrack(x: number, y: number): boolean {
        // The two geometries share the tyre walls: checked once.
        return (this.asphalt.insideRings(x, y) || this.kerbs.insideRings(x, y)) && !this.asphalt.walls.contains(x, y);
    }

    // Distance along `angleDeg` to where the drivable surface ends (an edge
    // with grass beyond, or a tyre wall), capped at `maxLength`; 0 if (x, y)
    // is off it. Hops asphalt → kerb → asphalt … at their overlaps.
    public castRay(x: number, y: number, angleDeg: number, maxLength: number): number {
        return this.castRayFrom(x, y, this.rayStart(x, y), angleDeg, maxLength);
    }

    // What (x, y) is on: ON_ASPHALT | ON_KERB (both in their overlap), 0
    // off the drivable surface or in a tyre wall (the two geometries share
    // the walls: checked once). Rays from one point share it (castRayFrom).
    public rayStart(x: number, y: number): number {
        if (this.asphalt.walls.contains(x, y)) return 0;
        return (this.asphalt.insideRings(x, y) ? ON_ASPHALT : 0) | (this.kerbs.insideRings(x, y) ? ON_KERB : 0);
    }

    // castRay with the start point's rayStart already known.
    // Each hop = what asphalt.castRay and kerbs.castRay would give (each 0
    // off its own geometry), with the shared walls' rayHit done once per
    // hop, and the probe past an edge (= the next hop's start point, the
    // same doubles) not checked again.
    public castRayFrom(x: number, y: number, start: number, angleDeg: number, maxLength: number): number {
        if (start === 0) return 0;
        const walls = this.asphalt.walls;
        const rad = (angleDeg * Math.PI) / 180;
        const dx = Math.cos(rad), dy = Math.sin(rad);
        let t = 0;
        for (let hop = 0; hop < MAX_HOPS; hop++) {
            const px = x + dx * t, py = y + dy * t;
            const left = maxLength - t;
            const wallHit = walls.rayHit(px, py, dx, dy, left);
            // In both (the overlap): the one that reaches further.
            const d = Math.max(start & ON_ASPHALT ? this.asphalt.edgeHit(px, py, dx, dy, wallHit, left) : 0,
                start & ON_KERB ? this.kerbs.edgeHit(px, py, dx, dy, wallHit, left) : 0);
            t += d;
            if (t >= maxLength) return maxLength;
            start = this.rayStart(x + dx * (t + PROBE_PX), y + dy * (t + PROBE_PX));
            if (start === 0) return t;
            t += PROBE_PX;
        }
        return t;
    }

    // True if segment (x1, y1) → (x2, y2) leaves the drivable surface between
    // its ends (an edge with grass beyond — e.g. a sharp corner poking into a
    // car's side) or touches a tyre wall.
    public segmentCrossesEdge(x1: number, y1: number, x2: number, y2: number): boolean {
        if (this.asphalt.walls.segmentHits(x1, y1, x2, y2)) return true;
        const ts = [...this.asphalt.segmentCrossingTs(x1, y1, x2, y2), ...this.kerbs.segmentCrossingTs(x1, y1, x2, y2)];
        if (ts.length === 0) return false;
        ts.push(0, 1);
        ts.sort((a, b) => a - b);
        for (let i = 0; i + 1 < ts.length; i++) {
            if (ts[i + 1] - ts[i] < 1e-9) continue;
            const m = (ts[i] + ts[i + 1]) / 2;
            if (!this.isOnTrack(x1 + (x2 - x1) * m, y1 + (y2 - y1) * m)) return true;
        }
        return false;
    }

    public static build(asphalt: TrackGeometry, kerbRings: Xy[][]): DrivableSurface {
        // Each kerb its own area: where two overlap it is still kerb (one
        // even-odd over all kerbs made the overlap a hole = grass, 2026-12-16).
        return new DrivableSurface(asphalt, new TrackGeometry(kerbRings, asphalt.walls, 'anyRing'));
    }
}
