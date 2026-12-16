import { Vector } from '~/components/Vector';
import type { Kerb, KerbLink } from '~/tracks/types';
import { flattenOutline } from '~/tracks/vector/outlineShape';
import { buildKerbs, sideAt, type BuiltKerbs } from '~/tracks/vector/kerbRings';
import { fromMetersToPixels } from '~/helper';
import { EDGE_PAINT_M } from '~/tracks/vector/grid';
import type { VectorTrackState } from './EditorTab';

type Xy = { x: number; y: number };

// Attaching a kerb point to another kerb's side in the editor
// (.claude/tasks/kerb-attach.md step 2). The game builds the same shapes
// (vector/kerbRings.ts, the server's Track.kerbRings, same inset).
const INSET_PX = fromMetersToPixels(EDGE_PAINT_M) + 0.5;

// The kerbs as built (attached points on their kerb). refreshKerbs checks
// for a change (once per editor frame, and before each attach step) and
// moves the attached points onto their kerbs; builtKerbs reuses that.
// `edge` = the same build without the inset (the editor's white line: where
// a connected kerb meets the track edge).
let cache: { kerbs: Kerb[]; key: string; built: BuiltKerbs; edge: BuiltKerbs } | null = null;
export function refreshKerbs(state: VectorTrackState): BuiltKerbs {
    for (let pass = 0; pass < 2; pass++) {
        const key = JSON.stringify([state.kerbs, state.outline ?? null]);
        if (cache?.kerbs !== state.kerbs || cache.key !== key) {
            const edges = state.outline ? flattenOutline(state.outline) : [];
            cache = { kerbs: state.kerbs, key, built: buildKerbs(state.kerbs, edges, INSET_PX), edge: buildKerbs(state.kerbs, edges, 0) };
        }
        if (!syncAttached(state, cache.built)) break;   // moved → the key changed: once more
    }
    return cache!.built;
}
function builtKerbs(state: VectorTrackState): BuiltKerbs {
    return cache?.kerbs === state.kerbs ? cache.built : refreshKerbs(state);
}

// A kerb's shape as built (its attached sides follow their kerb): as the
// game has it (inset over the edge line) or at the track edge.
export function kerbShape(state: VectorTrackState, kerb: Kerb, inset: boolean): Xy[] {
    const i = state.kerbs.indexOf(kerb);
    if (i < 0) return [];
    builtKerbs(state);
    return (inset ? cache!.built : cache!.edge).rings[i];
}

// The nearest point of another kerb's side within `reach` (world px), for
// a point of `self` (null = a kerb being drawn that isn't in the list yet):
// never `self`, nor a kerb attached to it (directly or through others) — an
// attachment never makes a loop. The target gets an id if it has none.
export function nearestKerbSide(state: VectorTrackState, self: Kerb | null, p: Xy, reach: number): { pos: Vector; link: KerbLink; distance: number } | null {
    const kerbs = state.kerbs, built = refreshKerbs(state);
    const excluded = self ? attachedTo(kerbs, self) : new Set<Kerb>();
    let best: { index: number; side: number; t: number; at: Xy; distance: number } | null = null;
    kerbs.forEach((k, index) => {
        if (k === self || excluded.has(k) || k.nodes.length < 3) return;
        const s = sideAt(built.rings[index], built.starts[index], p);
        if (s && s.distance <= reach && (!best || s.distance < best.distance)) best = { index, ...s };
    });
    if (!best) return null;
    const b: { index: number; side: number; t: number; at: Xy; distance: number } = best;
    const target = kerbs[b.index];
    target.id ??= newKerbId(kerbs);
    return { pos: new Vector(b.at.x, b.at.y), link: { kerb: target.id, side: b.side, t: b.t }, distance: b.distance };
}

// Moves every attached point onto its kerb (the stored positions follow
// what the game builds); true if anything moved.
function syncAttached(state: VectorTrackState, built: BuiltKerbs): boolean {
    let moved = false;
    state.kerbs.forEach((k, i) => k.nodes.forEach((n, j) => {
        if (!built.attached[i][j]) return;
        const r = built.nodes[i][j];
        if (r.pos.x === n.pos.x && r.pos.y === n.pos.y) return;
        n.pos = new Vector(r.pos.x, r.pos.y);
        n.in = r.in ? new Vector(r.in.x, r.in.y) : undefined;
        n.out = r.out ? new Vector(r.out.x, r.out.y) : undefined;
        moved = true;
    }));
    return moved;
}

// `kerb` got points added / removed (or was rebuilt along the edge): its
// side numbers changed, so every point attached to it is placed again on
// its new shape, where it is now.
export function relinkTo(state: VectorTrackState, kerb: Kerb): void {
    if (kerb.id === undefined) return;
    const i = state.kerbs.indexOf(kerb);
    if (i < 0) return;
    const built = refreshKerbs(state);
    for (const k of state.kerbs) for (const n of k.nodes) {
        if (n.on?.kerb !== kerb.id) continue;
        const s = sideAt(built.rings[i], built.starts[i], n.pos);
        if (s) n.on = { kerb: kerb.id, side: s.side, t: s.t };
    }
}

// `kerb` was deleted: the points attached to it stay where they are, free.
export function detachFrom(state: VectorTrackState, kerb: Kerb): void {
    if (kerb.id === undefined) return;
    for (const k of state.kerbs) for (const n of k.nodes) if (n.on?.kerb === kerb.id) delete n.on;
}

// The kerbs attached to `kerb`, directly or through others.
function attachedTo(kerbs: Kerb[], kerb: Kerb): Set<Kerb> {
    const out = new Set<Kerb>();
    const todo = [kerb];
    while (todo.length > 0) {
        const id = todo.pop()!.id;
        if (id === undefined) continue;
        for (const k of kerbs) {
            if (out.has(k) || k === kerb || !k.nodes.some(n => n.on?.kerb === id)) continue;
            out.add(k);
            todo.push(k);
        }
    }
    return out;
}

function newKerbId(kerbs: Kerb[]): string {
    const used = new Set(kerbs.map(k => k.id));
    for (;;) {
        const id = `k${Math.random().toString(36).slice(2, 8)}`;
        if (!used.has(id)) return id;
    }
}
