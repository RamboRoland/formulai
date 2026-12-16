import { fromMetersToPixels } from '../../helper';
import { TyreWalls } from './tyreWalls';

type Xy = { x: number; y: number };

export type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

// Grid cell size (world px) for the edge index. ~2.7 m at 24 px/m; a cell
// holds a handful of outline edges on typical tracks.
const CELL = 64;
// Row band height for isOnTrack's crossing test (~4 px): thin, so a band
// holds little more than the edges that cross a given y.
const BAND = fromMetersToPixels(0.17);
// How far (px) a crossing computed in insideRings can fall outside its
// edge's x range by rounding: a few ulps of the coordinates (~1e-11 px at
// track sizes) — this is far above that, far below anything measurable.
const X_ROUNDING_PX = 1e-6;

// Runtime queries against a track's outline (as closed polyline rings, e.g.
// the stored bezier outline flattened at load): on-track test, ray
// distance to the edge, and segment-vs-edge crossing for car collision. All
// edges are bucketed into a uniform grid once, so each query only looks at
// edges near it.
// How the rings make the surface: 'evenOdd' = inside an odd number of rings
// (a track's outline: the outer ring minus the infield's); 'anyRing' =
// inside any ring, each ring on its own even-odd — separate areas that may
// overlap, e.g. the kerbs (overlapping kerbs stay kerb, not a hole).
export type RingFill = 'evenOdd' | 'anyRing';

export class TrackGeometry {
    public readonly rings: Xy[][];
    public readonly bounds: Bounds;

    // Edge i runs (ax[i], ay[i]) → (bx[i], by[i]).
    private ax: Float64Array;
    private ay: Float64Array;
    private bx: Float64Array;
    private by: Float64Array;
    // Edge i's ring (index in rings).
    private edgeRing: Int32Array;

    private originX = 0;
    private originY = 0;
    private cols = 0;
    private rows = 0;
    // Edge indices per grid cell (row-major).
    private cells: number[][] = [];
    // edgeHit's copy of `cells`, packed: cell c's edges are entries
    // cellStart[c] .. cellStart[c + 1] - 1, each with its ax, ay and
    // bx - ax, by - ay. An edge in several cells is in each (a ray may test
    // it twice: the same t, so the same nearest hit).
    private cellStart: Int32Array = new Int32Array(1);
    private cellAx: Float64Array = new Float64Array(0);
    private cellAy: Float64Array = new Float64Array(0);
    private cellEx: Float64Array = new Float64Array(0);
    private cellEy: Float64Array = new Float64Array(0);
    // insideRings' BAND-high row bands from originY, packed: band k's
    // edges are entries bandStart[k] .. bandStart[k + 1] - 1, sorted by
    // their right end (bandHiX) descending. Per entry: the edge's ay, by, ax, bx - ax,
    // by - ay (the same doubles insideRings computed from the edge), and its
    // x range grown by X_ROUNDING_PX (bandLoX, bandHiX).
    private bandStart: Int32Array = new Int32Array(1);
    private bandAy: Float64Array = new Float64Array(0);
    private bandBy: Float64Array = new Float64Array(0);
    private bandAx: Float64Array = new Float64Array(0);
    private bandDx: Float64Array = new Float64Array(0);
    private bandDy: Float64Array = new Float64Array(0);
    private bandLoX: Float64Array = new Float64Array(0);
    private bandHiX: Float64Array = new Float64Array(0);
    // 'anyRing' only: each band entry's ring, and per ring its parity in
    // the current insideRings call: odd = ringOdd[ring] === ringStamp (a new
    // stamp per call, so nothing needs clearing).
    private bandRing: Int32Array = new Int32Array(0);
    private ringOdd: Uint32Array = new Uint32Array(0);
    private ringStamp = 0;
    // Visit stamps so an edge spanning several cells is tested once per
    // segment query.
    private seen: Uint32Array;
    private stamp = 0;

    // Optional tyre walls (one layout's): off-track like outside the outline,
    // and rays / edge crossings stop at them. Empty = outline only.
    public constructor(rings: Xy[][], public readonly walls: TyreWalls = new TyreWalls([]), private readonly fill: RingFill = 'evenOdd') {
        this.rings = rings;
        this.ringOdd = new Uint32Array(fill === 'anyRing' ? rings.length : 0);

        let count = 0;
        for (const r of this.rings) count += r.length;
        this.ax = new Float64Array(count);
        this.ay = new Float64Array(count);
        this.bx = new Float64Array(count);
        this.by = new Float64Array(count);
        this.seen = new Uint32Array(count);
        this.edgeRing = new Int32Array(count);

        let k = 0;
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (let ringIndex = 0; ringIndex < this.rings.length; ringIndex++) {
            const ring = this.rings[ringIndex];
            for (let i = 0; i < ring.length; i++) {
                const a = ring[i];
                const b = ring[(i + 1) % ring.length];
                this.ax[k] = a.x; this.ay[k] = a.y; this.bx[k] = b.x; this.by[k] = b.y;
                this.edgeRing[k] = ringIndex;
                k++;
                minX = Math.min(minX, a.x); minY = Math.min(minY, a.y);
                maxX = Math.max(maxX, a.x); maxY = Math.max(maxY, a.y);
            }
        }
        this.bounds = count > 0 ? { minX, minY, maxX, maxY } : { minX: 0, minY: 0, maxX: 0, maxY: 0 };
        if (count > 0) this.buildGrid();
    }

    // True if (x, y) is on the track surface (inside an odd number of rings)
    // and not inside a tyre wall.
    public isOnTrack(x: number, y: number): boolean {
        return this.insideRings(x, y) && !this.walls.contains(x, y);
    }

    // True if (x, y) is inside the rings by the fill rule (the tyre walls
    // not checked — DrivableSurface checks the shared walls once).
    public insideRings(x: number, y: number): boolean {
        const band = Math.floor((y - this.originY) / BAND);
        if (band < 0 || band >= this.bandStart.length - 1) return false;
        if (this.fill === 'anyRing') return this.insideAnyRing(x, y, band);
        // Even-odd: flip for every edge that crosses the row y to the right
        // of x. Which edges are looked at doesn't change the result, only
        // each edge's own test: an edge whose x range ends left of x can't
        // cross right of it (the rest of the band ends further left still);
        // one that starts right of x does exactly when it spans y.
        let inside = false;
        const end = this.bandStart[band + 1];
        for (let k = this.bandStart[band]; k < end; k++) {
            if (this.bandHiX[k] <= x) break;
            const ay = this.bandAy[k], by = this.bandBy[k];
            if ((ay > y) === (by > y)) continue;
            if (this.bandLoX[k] > x) { inside = !inside; continue; }
            const ix = this.bandAx[k] + ((y - ay) / this.bandDy[k]) * this.bandDx[k];
            if (ix > x) inside = !inside;
        }
        return inside;
    }

    // insideRings for 'anyRing': the same crossing test per edge, the parity
    // kept per ring; inside = some ring's parity is odd.
    private insideAnyRing(x: number, y: number, band: number): boolean {
        const odd = this.ringOdd;
        if (++this.ringStamp === 0xffffffff) { odd.fill(0); this.ringStamp = 1; }
        const stamp = this.ringStamp;
        let oddRings = 0;
        const end = this.bandStart[band + 1];
        for (let k = this.bandStart[band]; k < end; k++) {
            if (this.bandHiX[k] <= x) break;
            const ay = this.bandAy[k], by = this.bandBy[k];
            if ((ay > y) === (by > y)) continue;
            const crosses = this.bandLoX[k] > x || this.bandAx[k] + ((y - ay) / this.bandDy[k]) * this.bandDx[k] > x;
            if (!crosses) continue;
            const ring = this.bandRing[k];
            if (odd[ring] === stamp) { odd[ring] = 0; oddRings--; }
            else { odd[ring] = stamp; oddRings++; }
        }
        return oddRings > 0;
    }

    // Distance from (x, y) along `angleDeg` to the first outline edge or tyre
    // wall, capped at `maxLength`. 0 if the start point is already off the
    // track (same as the old pixel ray starting on a wall).
    public castRay(x: number, y: number, angleDeg: number, maxLength: number): number {
        return this.castRayFrom(x, y, this.rayStart(x, y), angleDeg, maxLength);
    }

    // Where a ray from (x, y) starts: 1 on the track, 0 off it. Rays from
    // one point share it (castRayFrom).
    public rayStart(x: number, y: number): number {
        return this.isOnTrack(x, y) ? 1 : 0;
    }

    // castRay with the start point's rayStart already known.
    public castRayFrom(x: number, y: number, start: number, angleDeg: number, maxLength: number): number {
        if (start === 0) return 0;
        const rad = (angleDeg * Math.PI) / 180;
        const dx = Math.cos(rad);
        const dy = Math.sin(rad);
        return this.edgeHit(x, y, dx, dy, this.walls.rayHit(x, y, dx, dy, maxLength), maxLength);
    }

    // The ray's distance to the first outline edge, or `best` if that is
    // nearer (castRay: the tyre wall hit, capped at maxLength). No on-track
    // check (DrivableSurface does it once for both of its geometries).
    public edgeHit(x: number, y: number, dx: number, dy: number, best: number, maxLength: number): number {
        // Walk the grid cells the ray passes through (Amanatides & Woo) and
        // stop once the best hit lies within the cells walked so far.
        let cx = Math.floor((x - this.originX) / CELL);
        let cy = Math.floor((y - this.originY) / CELL);
        const stepX = dx > 0 ? 1 : -1;
        const stepY = dy > 0 ? 1 : -1;
        const tDeltaX = dx !== 0 ? CELL / Math.abs(dx) : Infinity;
        const tDeltaY = dy !== 0 ? CELL / Math.abs(dy) : Infinity;
        const nextX = this.originX + (cx + (dx > 0 ? 1 : 0)) * CELL;
        const nextY = this.originY + (cy + (dy > 0 ? 1 : 0)) * CELL;
        let tMaxX = dx !== 0 ? (nextX - x) / dx : Infinity;
        let tMaxY = dy !== 0 ? (nextY - y) / dy : Infinity;

        while (cx >= 0 && cx < this.cols && cy >= 0 && cy < this.rows) {
            const cell = cy * this.cols + cx, end = this.cellStart[cell + 1];
            for (let k = this.cellStart[cell]; k < end; k++) {
                best = nearerRayHit(x, y, dx, dy, this.cellAx[k], this.cellAy[k], this.cellEx[k], this.cellEy[k], best);
            }
            const tExit = Math.min(tMaxX, tMaxY);
            if (best <= tExit || tExit >= maxLength) break;
            if (tMaxX < tMaxY) { tMaxX += tDeltaX; cx += stepX; }
            else { tMaxY += tDeltaY; cy += stepY; }
        }
        return best;
    }

    // True if segment (x1, y1) → (x2, y2) crosses any outline edge or
    // touches a tyre wall.
    public segmentCrossesEdge(x1: number, y1: number, x2: number, y2: number): boolean {
        if (this.walls.segmentHits(x1, y1, x2, y2)) return true;
        const c0 = Math.max(0, Math.floor((Math.min(x1, x2) - this.originX) / CELL));
        const c1 = Math.min(this.cols - 1, Math.floor((Math.max(x1, x2) - this.originX) / CELL));
        const r0 = Math.max(0, Math.floor((Math.min(y1, y2) - this.originY) / CELL));
        const r1 = Math.min(this.rows - 1, Math.floor((Math.max(y1, y2) - this.originY) / CELL));
        const stamp = this.nextStamp();
        for (let r = r0; r <= r1; r++) {
            for (let c = c0; c <= c1; c++) {
                for (const e of this.cells[r * this.cols + c]) {
                    if (this.seen[e] === stamp) continue;
                    this.seen[e] = stamp;
                    if (segmentsCross(x1, y1, x2, y2, this.ax[e], this.ay[e], this.bx[e], this.by[e])) return true;
                }
            }
        }
        return false;
    }

    // Where segment (x1, y1) → (x2, y2) crosses outline edges: the segment
    // parameters t (0..1), unsorted. Walls not included (DrivableSurface).
    public segmentCrossingTs(x1: number, y1: number, x2: number, y2: number): number[] {
        const out: number[] = [];
        if (this.ax.length === 0) return out;
        const c0 = Math.max(0, Math.floor((Math.min(x1, x2) - this.originX) / CELL));
        const c1 = Math.min(this.cols - 1, Math.floor((Math.max(x1, x2) - this.originX) / CELL));
        const r0 = Math.max(0, Math.floor((Math.min(y1, y2) - this.originY) / CELL));
        const r1 = Math.min(this.rows - 1, Math.floor((Math.max(y1, y2) - this.originY) / CELL));
        const stamp = this.nextStamp();
        for (let r = r0; r <= r1; r++) {
            for (let c = c0; c <= c1; c++) {
                for (const e of this.cells[r * this.cols + c]) {
                    if (this.seen[e] === stamp) continue;
                    this.seen[e] = stamp;
                    const t = segmentCrossT(x1, y1, x2, y2, this.ax[e], this.ay[e], this.bx[e], this.by[e]);
                    if (t >= 0) out.push(t);
                }
            }
        }
        return out;
    }

    private buildGrid(): void {
        const b = this.bounds;
        this.originX = b.minX - CELL;
        this.originY = b.minY - CELL;
        this.cols = Math.ceil((b.maxX - this.originX) / CELL) + 1;
        this.rows = Math.ceil((b.maxY - this.originY) / CELL) + 1;
        this.cells = Array.from({ length: this.cols * this.rows }, () => []);
        const bands: number[][] = Array.from({ length: Math.ceil((b.maxY - this.originY) / BAND) + 1 }, () => []);

        for (let e = 0; e < this.ax.length; e++) {
            const c0 = Math.floor((Math.min(this.ax[e], this.bx[e]) - this.originX) / CELL);
            const c1 = Math.floor((Math.max(this.ax[e], this.bx[e]) - this.originX) / CELL);
            const r0 = Math.floor((Math.min(this.ay[e], this.by[e]) - this.originY) / CELL);
            const r1 = Math.floor((Math.max(this.ay[e], this.by[e]) - this.originY) / CELL);
            for (let r = r0; r <= r1; r++) {
                for (let c = c0; c <= c1; c++) this.cells[r * this.cols + c].push(e);
            }
            const b0 = Math.floor((Math.min(this.ay[e], this.by[e]) - this.originY) / BAND);
            const b1 = Math.floor((Math.max(this.ay[e], this.by[e]) - this.originY) / BAND);
            for (let k = b0; k <= b1; k++) bands[k].push(e);
        }
        this.buildCellCopy();
        this.buildBands(bands);
    }

    private buildCellCopy(): void {
        const total = this.cells.reduce((sum, cell) => sum + cell.length, 0);
        this.cellStart = new Int32Array(this.cells.length + 1);
        this.cellAx = new Float64Array(total);
        this.cellAy = new Float64Array(total);
        this.cellEx = new Float64Array(total);
        this.cellEy = new Float64Array(total);
        let k = 0;
        for (let c = 0; c < this.cells.length; c++) {
            this.cellStart[c] = k;
            for (const e of this.cells[c]) {
                this.cellAx[k] = this.ax[e];
                this.cellAy[k] = this.ay[e];
                this.cellEx[k] = this.bx[e] - this.ax[e];
                this.cellEy[k] = this.by[e] - this.ay[e];
                k++;
            }
        }
        this.cellStart[this.cells.length] = k;
    }

    private buildBands(bands: number[][]): void {
        const total = bands.reduce((sum, band) => sum + band.length, 0);
        this.bandStart = new Int32Array(bands.length + 1);
        this.bandAy = new Float64Array(total);
        this.bandBy = new Float64Array(total);
        this.bandAx = new Float64Array(total);
        this.bandDx = new Float64Array(total);
        this.bandDy = new Float64Array(total);
        this.bandLoX = new Float64Array(total);
        this.bandHiX = new Float64Array(total);
        if (this.fill === 'anyRing') this.bandRing = new Int32Array(total);
        const right = (e: number) => Math.max(this.ax[e], this.bx[e]);
        let k = 0;
        for (let i = 0; i < bands.length; i++) {
            this.bandStart[i] = k;
            for (const e of [...bands[i]].sort((a, c) => right(c) - right(a))) {
                this.bandAy[k] = this.ay[e];
                this.bandBy[k] = this.by[e];
                this.bandAx[k] = this.ax[e];
                this.bandDx[k] = this.bx[e] - this.ax[e];
                this.bandDy[k] = this.by[e] - this.ay[e];
                this.bandLoX[k] = Math.min(this.ax[e], this.bx[e]) - X_ROUNDING_PX;
                this.bandHiX[k] = right(e) + X_ROUNDING_PX;
                if (this.fill === 'anyRing') this.bandRing[k] = this.edgeRing[e];
                k++;
            }
        }
        this.bandStart[bands.length] = k;
    }

    private nextStamp(): number {
        this.stamp++;
        if (this.stamp === 0xffffffff) {
            this.seen.fill(0);
            this.stamp = 1;
        }
        return this.stamp;
    }
}

// Ray (ox, oy) + t·(dx, dy), t ≥ 0, against the segment from (ax, ay) by
// (ex, ey): its t if it hits nearer than `best`, else `best`. Where the hit
// can't be nearer, the test along the segment (u) isn't needed.
function nearerRayHit(ox: number, oy: number, dx: number, dy: number,
                      ax: number, ay: number, ex: number, ey: number, best: number): number {
    const denom = dx * ey - dy * ex;
    if (Math.abs(denom) < 1e-12) return best;
    const wx = ax - ox, wy = ay - oy;
    const t = (wx * ey - wy * ex) / denom;
    if (!(t >= 0 && t < best)) return best;
    const u = (wx * dy - wy * dx) / denom;
    return u < 0 || u > 1 ? best : t;
}

function segmentsCross(x1: number, y1: number, x2: number, y2: number,
                       x3: number, y3: number, x4: number, y4: number): boolean {
    const d1x = x2 - x1, d1y = y2 - y1;
    const d2x = x4 - x3, d2y = y4 - y3;
    const denom = d1x * d2y - d1y * d2x;
    if (Math.abs(denom) < 1e-12) return false;
    const wx = x3 - x1, wy = y3 - y1;
    const t = (wx * d2y - wy * d2x) / denom;
    const u = (wx * d1y - wy * d1x) / denom;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

// Where segment 1 crosses segment 2: the parameter t on segment 1, or -1.
function segmentCrossT(x1: number, y1: number, x2: number, y2: number,
                       x3: number, y3: number, x4: number, y4: number): number {
    const d1x = x2 - x1, d1y = y2 - y1;
    const d2x = x4 - x3, d2y = y4 - y3;
    const denom = d1x * d2y - d1y * d2x;
    if (Math.abs(denom) < 1e-12) return -1;
    const wx = x3 - x1, wy = y3 - y1;
    const t = (wx * d2y - wy * d2x) / denom;
    const u = (wx * d1y - wy * d1x) / denom;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : -1;
}
