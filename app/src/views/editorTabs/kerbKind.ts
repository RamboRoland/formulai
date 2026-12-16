import { Vector } from '~/components/Vector';
import { KERB_DEFAULTS, type Kerb, type OutlineRing } from '~/tracks/types';
import { flattenOutline } from '~/tracks/vector/outlineShape';
import { kerbAlongEdge } from '~/tracks/vector/kerbBand';
import { fromMetersToPixels } from '~/helper';
import { checkbox, numberInput, ringPath, select, type AreaKind } from './AreaEditor';
import { detachFrom, kerbShape, nearestKerbSide, refreshKerbs, relinkTo } from './kerbAttach';
import type { VectorTrackState } from './EditorTab';

type Xy = { x: number; y: number };

// A new kerb along the edge (Outline tab, "Kerb along edge").
export const BAND_DEFAULTS = { widthM: 1, taperM: 1 };

// Rebuilds a band kerb's nodes from its settings and the current edge
// (kerbBand). false = start / end not on one edge ring any more (kept as it was).
export function rebuildBand(kerb: Kerb, state: VectorTrackState): boolean {
    const band = kerb.band;
    if (!band || !state.outline) return false;
    const edges = flattenOutline(state.outline);
    const r = kerbAlongEdge(edges, band.start, band.end, fromMetersToPixels(band.widthM), fromMetersToPixels(band.taperM), band.side, p => onTrack(edges, p));
    if (!r) return false;
    kerb.nodes = r.nodes;
    band.side = r.side;
    builtFor.set(kerb, outlineKey(state.outline));
    relinkTo(state, kerb);   // its points are new: the points attached to it find their place again
    return true;
}

// A new kerb along the edge from start to end (both on the edge), off the
// track, with the default width and taper; null if they aren't on one edge.
export function newBandKerb(start: Vector, end: Vector, state: VectorTrackState): Kerb | null {
    if (!state.outline) return null;
    const edges = flattenOutline(state.outline);
    const { widthM, taperM } = BAND_DEFAULTS;
    const r = kerbAlongEdge(edges, start, end, fromMetersToPixels(widthM), fromMetersToPixels(taperM), null, p => onTrack(edges, p));
    if (!r) return null;
    const kerb: Kerb = { nodes: r.nodes, band: { start, end, widthM, taperM, side: r.side } };
    builtFor.set(kerb, outlineKey(state.outline));
    return kerb;
}

// The outline each band kerb was last built from (rebuilt when it changes).
const builtFor = new WeakMap<Kerb, string>();
const outlineKey = (outline: OutlineRing[]) => outline.map(r => r.map(n => `${n.pos.x},${n.pos.y},${n.in?.x},${n.in?.y},${n.out?.x},${n.out?.y}`).join(';')).join('|');

// Is p on the track edge (an outline node, or within 0.5 px of the edge)?
function onEdge(rings: Xy[][], p: Xy): boolean {
    for (const ring of rings) for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length], ex = b.x - a.x, ey = b.y - a.y, l2 = ex * ex + ey * ey;
        const t = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / l2));
        if (Math.hypot(p.x - (a.x + ex * t), p.y - (a.y + ey * t)) <= 0.5) return true;
    }
    return false;
}

// Inside the track (even-odd over the edge rings).
function onTrack(rings: Xy[][], p: Xy): boolean {
    let inside = false;
    for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i], b = ring[j];
        if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
}

// Kerbs on the Outline tab (.claude/tasks/kerbs.md): drawn as their edge
// only (the shape they get: a connected kerb follows the track edge) —
// solid = raised, dashed = flat — so the trace background stays
// clear (Robin: the red / white is distracting here; the game paints it).
export const kerbKind: AreaKind<Kerb> = {
    noun: 'Kerb',
    items: state => state.kerbs,
    create: () => ({ nodes: [] }),
    draw(ctx, kerb, zoom, state) {
        // a band kerb follows the outline when it was edited
        if (kerb.band && state.outline && builtFor.get(kerb) !== outlineKey(state.outline)) rebuildBand(kerb, state);
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = 1.5 / zoom;
        if (kerb.flat) ctx.setLineDash([5 / zoom, 4 / zoom]);
        ringPath(ctx, kerbShape(state, kerb, false));   // a connected kerb runs along the edge, an attached side along its kerb
        ctx.stroke();
        // Connected: how far the game draws it — in over the painted edge
        // line (Track.kerbRings' inset), dashed yellow.
        const rings = state.outline ? flattenOutline(state.outline) : [];
        if (kerb.nodes.some(n => onEdge(rings, n.pos))) {
            ctx.strokeStyle = 'rgba(255, 207, 51, 0.9)';
            ctx.lineWidth = 1 / zoom;
            ctx.setLineDash([3 / zoom, 3 / zoom]);
            ringPath(ctx, kerbShape(state, kerb, true));
            ctx.stroke();
        }
        ctx.restore();
    },
    rowLabel: (kerb, m2) => `${kerb.band ? 'along edge · ' : ''}${kerb.flat ? 'flat' : 'raised'} · ${kerb.stripes === 'along' ? 'along' : 'across'} · ${m2.toFixed(1)} m²`,
    attach: {
        refresh: state => { refreshKerbs(state); },
        shape: (state, kerb) => kerbShape(state, kerb, true),
        nearest: (state, self, p, reach) => nearestKerbSide(state, self, p, reach),
        structureChanged: (state, kerb) => relinkTo(state, kerb),
        removed: (state, kerb) => detachFrom(state, kerb),
    },
    handles(kerb, state) {
        const band = kerb.band;
        if (!band) return null;
        return [
            { pos: band.start, move: (p: Vector) => { band.start = p; rebuildBand(kerb, state); } },
            { pos: band.end, move: (p: Vector) => { band.end = p; rebuildBand(kerb, state); } },
        ];
    },
    fillInspector(el, k, changed, button, state) {
        if (k.band) {
            const band = k.band;
            const sub = document.createElement('div');
            sub.textContent = 'Along the edge (drag its two ends along the edge):';
            sub.style.opacity = '0.7';
            el.appendChild(sub);
            el.appendChild(numberInput('Width (m)', band.widthM, 0.1, v => { band.widthM = v; rebuildBand(k, state); changed(); }));
            el.appendChild(numberInput('Taper (m)', band.taperM, 0.1, v => { band.taperM = v; rebuildBand(k, state); changed(); }));
            el.appendChild(button('Other side', false, () => { band.side = band.side === 1 ? -1 : 1; rebuildBand(k, state); changed(); }));
            el.appendChild(button('Convert to free kerb', false, () => { delete k.band; changed(); }));
        }
        // Flat (painted at track level) or raised (the profile below).
        el.appendChild(checkbox('Flat (no rise)', !!k.flat, on => { if (on) k.flat = true; else delete k.flat; changed(); }));
        // Attached to a raised kerb: level at its top (kerbProfiles).
        if (k.nodes.some(n => n.on)) {
            el.appendChild(checkbox('Inherit height (level at the top of the kerb it is attached to)', !!k.inheritHeight,
                on => { if (on) k.inheritHeight = true; else delete k.inheritHeight; changed(); }));
        }
        // Stripes across the edge (apex kerbs) or along it (wide run-off kerbs).
        el.appendChild(select('Stripes', [['across', 'Across the edge'], ['along', 'Along the edge']], k.stripes ?? 'across',
            v => { if (v === 'along') k.stripes = 'along'; else delete k.stripes; changed(); }));
        if (k.flat || (k.inheritHeight && k.nodes.some(n => n.on))) return;   // no rise / the height comes from its kerb
        const sub = document.createElement('div');
        sub.textContent = 'Profile (from the kerb inner edge, over the edge line):';
        Object.assign(sub.style, { opacity: '0.7', marginTop: '4px' });
        el.appendChild(sub);
        el.appendChild(numberInput('Height (cm)', (k.heightM ?? KERB_DEFAULTS.heightM) * 100, 0.5, v => { k.heightM = v / 100; changed(); }));
        el.appendChild(numberInput('First angle (°)', k.firstAngleDeg ?? KERB_DEFAULTS.firstAngleDeg, 1, v => { k.firstAngleDeg = Math.min(89, v); changed(); }));
        el.appendChild(numberInput('… over (cm)', (k.firstWidthM ?? KERB_DEFAULTS.firstWidthM) * 100, 1, v => { k.firstWidthM = v / 100; changed(); }));
        el.appendChild(numberInput('Then (°)', k.secondAngleDeg ?? KERB_DEFAULTS.secondAngleDeg, 1, v => { k.secondAngleDeg = Math.min(89, v); changed(); }));
    },
};
