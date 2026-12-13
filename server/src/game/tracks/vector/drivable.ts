import { TrackGeometry } from './geometry';

type Xy = { x: number; y: number };

// Past an edge by this much (px) to see what lies beyond it.
const PROBE_PX = 0.01;
// A ray crosses asphalt ↔ kerb at most this many times.
const MAX_HOPS = 16;

// The surface a kart may drive on (.claude/tasks/kerbs-drivable.md): the
// asphalt (the outline's geometry, with the layout's tyre walls) plus every
// kerb's shape, raised and flat (Robin 2026-12-13); the grass beyond a kerb
// is still off. Two geometries, each its own even-odd (a kerb overlapping
// the asphalt by the edge line is fine); the outline's is untouched, so a
// track without kerbs behaves exactly as before (Track uses the outline
// geometry itself then). The kerbs' geometry shares the tyre walls.
export class DrivableSurface {
    public constructor(private readonly asphalt: TrackGeometry, private readonly kerbs: TrackGeometry) {}

    // On the asphalt or a kerb (and not in a tyre wall).
    public isOnTrack(x: number, y: number): boolean {
        return this.asphalt.isOnTrack(x, y) || this.kerbs.isOnTrack(x, y);
    }

    // Distance along `angleDeg` to where the drivable surface ends (an edge
    // with grass beyond, or a tyre wall), capped at `maxLength`; 0 if (x, y)
    // is off it. Hops asphalt → kerb → asphalt … at their overlaps.
    public castRay(x: number, y: number, angleDeg: number, maxLength: number): number {
        if (!this.isOnTrack(x, y)) return 0;
        const rad = (angleDeg * Math.PI) / 180;
        const dx = Math.cos(rad), dy = Math.sin(rad);
        let t = 0;
        for (let hop = 0; hop < MAX_HOPS; hop++) {
            const px = x + dx * t, py = y + dy * t;
            const left = maxLength - t;
            // In both (the overlap): the one that reaches further.
            const d = Math.max(this.asphalt.castRay(px, py, angleDeg, left), this.kerbs.castRay(px, py, angleDeg, left));
            t += d;
            if (t >= maxLength) return maxLength;
            if (!this.isOnTrack(x + dx * (t + PROBE_PX), y + dy * (t + PROBE_PX))) return t;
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
        return new DrivableSurface(asphalt, new TrackGeometry(kerbRings, asphalt.walls));
    }
}
