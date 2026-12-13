import { fromMetersToPixels } from '~/helper';

// Drawing kerbs (.claude/tasks/kerbs.md), shared by the game view
// (DrawTrack) and the track editor (KerbEditor). A kerb is a closed area;
// its red / white paint follows the track edge that passes through it, so
// it bends round a hairpin: 'across' = red RED_M / white WHITE_M blocks along
// the edge, square to it (apex kerbs); 'along' = bands BAND_M wide parallel to the
// edge (wide run-off kerbs, Robin's Genk photo). A kerb that doesn't touch
// the edge is plain red / white.

type Xy = { x: number; y: number };

// Exported for the 3D kerbs (engine/kerbMeshes.ts), which cut the same stripes as geometry.
export const RED_M = 0.2;           // 'across': a red block along the edge ...
export const WHITE_M = 0.3;         // ... then a wider white one (Robin: tighter stripes, white wider than red)
export const BAND_M = 0.5;          // 'along': one red or white band across the kerb
const SAMPLE_M = 0.1;               // edge sampling for the stripe shapes
export const KERB_RED = '#d62828';
export const KERB_WHITE = '#f2f2f2';

// One kerb ready to draw: its area and its red stripes (world px).
export type KerbShape = { area: Path2D; stripes: Path2D | null };

// The kerb's area + its red stripes from the track edge (the outline
// flattened: `edgeRings`, world px). `ring` = the kerb's shape (server:
// Track.kerbRings — following the edge where it is connected).
export function kerbShape(ring: Xy[], edgeRings: Xy[][], style: 'across' | 'along' = 'across'): KerbShape {
    // The area = its shape: a connected kerb follows the edge (edgeFollow).
    const area = new Path2D();
    ring.forEach((p, i) => (i === 0 ? area.moveTo(p.x, p.y) : area.lineTo(p.x, p.y)));
    area.closePath();
    if (ring.length < 3) return { area, stripes: null };
    // How far the stripes reach from the edge: past the kerb's farthest point.
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of ring) { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); }
    const reach = Math.min(fromMetersToPixels(4), Math.max(maxX - minX, maxY - minY)) + fromMetersToPixels(0.2);
    const near = (p: Xy) => p.x > minX - reach && p.x < maxX + reach && p.y > minY - reach && p.y < maxY + reach;
    const stripes = new Path2D();
    let any = false;
    const redPx = fromMetersToPixels(RED_M), periodPx = fromMetersToPixels(RED_M + WHITE_M), bandPx = fromMetersToPixels(BAND_M), samplePx = fromMetersToPixels(SAMPLE_M);
    const isRed = (s: number) => s - Math.floor(s / periodPx) * periodPx < redPx - 1e-6;
    // A strip of the edge's samples offset from `from` to `to` px along the normal.
    const strip = (run: { p: Xy; nx: number; ny: number }[], from: number, to: number) => {
        if (run.length < 2) return;
        stripes.moveTo(run[0].p.x + run[0].nx * from, run[0].p.y + run[0].ny * from);
        for (const q of run) stripes.lineTo(q.p.x + q.nx * from, q.p.y + q.ny * from);
        for (let k = run.length - 1; k >= 0; k--) stripes.lineTo(run[k].p.x + run[k].nx * to, run[k].p.y + run[k].ny * to);
        stripes.closePath();
        any = true;
    };
    for (const edge of edgeRings) {
        // Samples along the closed edge: point, unit normal, arc length.
        const samples: { p: Xy; nx: number; ny: number; s: number }[] = [];
        let s = 0;
        for (let i = 0; i < edge.length; i++) {
            const a = edge[i], b = edge[(i + 1) % edge.length];
            const len = Math.hypot(b.x - a.x, b.y - a.y);
            if (len === 0) continue;
            const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
            if (near(a) || near(b)) {
                // Every samplePx, plus exactly at each block boundary (where
                // a red block starts and ends), so the blocks are exact.
                const ds: number[] = [];
                for (let d = 0; d < len; d += samplePx) ds.push(d);
                for (let k = Math.floor(s / periodPx); k * periodPx < s + len; k++) {
                    for (const b of [k * periodPx, k * periodPx + redPx]) if (b >= s && b < s + len) ds.push(b - s);
                }
                ds.sort((x, y) => x - y);
                for (const d of ds) samples.push({ p: { x: a.x + (b.x - a.x) * d / len, y: a.y + (b.y - a.y) * d / len }, nx, ny, s: s + d });
            }
            s += len;
        }
        if (style === 'along') {
            // Unbroken runs of samples; in each, every odd band on both sides.
            const runs: (typeof samples)[] = [];
            for (const q of samples) {
                const run = runs[runs.length - 1];
                if (run && q.s - run[run.length - 1].s <= samplePx * 1.5) run.push(q); else runs.push([q]);
            }
            const bands = Math.ceil(reach / bandPx);
            for (const run of runs) for (let k = -bands; k < bands; k++) if (Math.abs(k) % 2 === 1) strip(run, k * bandPx, (k + 1) * bandPx);
        } else {
            // Each red block = an unbroken run of red samples, ±reach; it runs
            // on to the boundary sample that ends it.
            let block: typeof samples = [];
            for (const q of samples) {
                const gap = block.length > 0 && q.s - block[block.length - 1].s > samplePx * 1.5;
                if (isRed(q.s) && !gap) { block.push(q); continue; }
                if (block.length > 0 && !gap) block.push(q);
                strip(block, reach, -reach);
                block = isRed(q.s) ? [q] : [];
            }
            strip(block, reach, -reach);
        }
    }
    return { area, stripes: any ? stripes : null };
}

// Paints one kerb: white, red stripes clipped to its area (no edge → half
// red). `alpha` < 1 lets the editor's trace background show through.
export function drawKerb(ctx: CanvasRenderingContext2D, kerb: KerbShape, alpha = 1): void {
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.fillStyle = KERB_WHITE;
    ctx.fill(kerb.area, 'nonzero');
    ctx.clip(kerb.area, 'nonzero');
    ctx.fillStyle = KERB_RED;
    if (kerb.stripes) ctx.fill(kerb.stripes, 'nonzero');
    else { ctx.globalAlpha *= 0.5; ctx.fill(kerb.area, 'nonzero'); }
    ctx.restore();
}
