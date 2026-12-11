import { KERB_DEFAULTS, type Kerb } from '~/tracks/types';
import { checkbox, numberInput, select, strokeRing, type AreaKind } from './AreaEditor';

// Kerbs on the Outline tab (.claude/tasks/kerbs.md): drawn as their edge
// only — solid = raised, dashed = flat — so the trace background stays
// clear (Robin: the red / white is distracting here; the game paints it).
export const kerbKind: AreaKind<Kerb> = {
    noun: 'Kerb',
    items: state => state.kerbs,
    create: () => ({ nodes: [] }),
    draw(ctx, kerb, zoom) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = 1.5 / zoom;
        if (kerb.flat) ctx.setLineDash([5 / zoom, 4 / zoom]);
        strokeRing(ctx, kerb.nodes, true);
        ctx.restore();
    },
    rowLabel: (kerb, m2) => `${kerb.flat ? 'flat' : 'raised'} · ${kerb.stripes === 'along' ? 'along' : 'across'} · ${m2.toFixed(1)} m²`,
    fillInspector(el, k, changed) {
        // Flat (painted at track level) or raised (the profile below).
        el.appendChild(checkbox('Flat (no rise)', !!k.flat, on => { if (on) k.flat = true; else delete k.flat; changed(); }));
        // Stripes across the edge (apex kerbs) or along it (wide run-off kerbs).
        el.appendChild(select('Stripes', [['across', 'Across the edge'], ['along', 'Along the edge']], k.stripes ?? 'across',
            v => { if (v === 'along') k.stripes = 'along'; else delete k.stripes; changed(); }));
        if (k.flat) return;
        const sub = document.createElement('div');
        sub.textContent = 'Profile (from where it leaves the asphalt):';
        Object.assign(sub.style, { opacity: '0.7', marginTop: '4px' });
        el.appendChild(sub);
        el.appendChild(numberInput('Height (cm)', (k.heightM ?? KERB_DEFAULTS.heightM) * 100, 0.5, v => { k.heightM = v / 100; changed(); }));
        el.appendChild(numberInput('First angle (°)', k.firstAngleDeg ?? KERB_DEFAULTS.firstAngleDeg, 1, v => { k.firstAngleDeg = Math.min(89, v); changed(); }));
        el.appendChild(numberInput('… over (cm)', (k.firstWidthM ?? KERB_DEFAULTS.firstWidthM) * 100, 1, v => { k.firstWidthM = v / 100; changed(); }));
        el.appendChild(numberInput('Then (°)', k.secondAngleDeg ?? KERB_DEFAULTS.secondAngleDeg, 1, v => { k.secondAngleDeg = Math.min(89, v); changed(); }));
    },
};
