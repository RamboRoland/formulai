import { Vector } from '~/components/Vector';
import type { KerbLink, OutlineNode } from '~/tracks/types';
import { flattenOutline, ringToCubics } from '~/tracks/vector/outlineShape';
import { followEdge } from '~/tracks/vector/edgeFollow';
import { fromPixelsToMeters } from '~/helper';
import type { EditorContext, VectorTrackState } from './EditorTab';

const NODE_DOT_RADIUS_CSS = 4;
const HANDLE_DOT_RADIUS_CSS = 4;
const NODE_HIT_RADIUS_CSS = 9;
const HANDLE_HIT_RADIUS_CSS = 9;
const CURVE_HIT_RADIUS_CSS = 7;
// A placed / dragged point this close to another area's point (or an
// outline node) lands exactly on it (areas that meet share their points).
const JOIN_RADIUS_CSS = 9;
// Alt held: a point lands on the track edge (the outline curve) within this reach.
const EDGE_SNAP_RADIUS_CSS = 40;
const DRAG_THRESHOLD_CSS = 4;
// Two clicks this close (ms + CSS px) while drawing = double-click → finish.
const DOUBLE_CLICK_MS = 350;
const DOUBLE_CLICK_CSS = 6;
const CURVE_SAMPLES = 24;
const MIN_NODES = 3;
// The bottom-left list: rows shown before it scrolls, one row's height (12 px padding + line).
const LIST_ROWS = 10;
const LIST_ROW_PX = 27;

type Xy = { x: number; y: number };
type Drag =
    | { type: 'node'; index: number }
    | { type: 'handle'; index: number }
    | { type: 'in' | 'out'; index: number }
    | { type: 'none' };

type Item = { nodes: OutlineNode[] };

// What the editor needs from the tab that hosts it.
export type AreaHost = {
    ctx(): EditorContext | null;
    zoom(): number;
    // Something changed that the tab's list / inspector / hint shows.
    changed(): void;
    // An area got selected → the host drops its own selection.
    selectedArea(): void;
};

// What kind of closed area this editor edits (kerbs on the Outline tab,
// extra asphalt areas on the Track tab): where they live, how the
// unselected ones look, the list row and the inspector's own controls.
export type AreaKind<T extends Item> = {
    noun: string;                                         // "Kerb", "Area"
    items(state: VectorTrackState): T[];
    create(): T;
    draw(ctx: CanvasRenderingContext2D, item: T, zoom: number, state: VectorTrackState): void;
    rowLabel(item: T, areaM2: number): string;
    fillInspector(el: HTMLElement, item: T, changed: () => void, button: Button, state: VectorTrackState): void;
    // A shape built from settings (a kerb along the edge): its own handles
    // (dragged along the track edge) instead of free points; null = a free
    // area (its points are edited).
    handles?(item: T, state: VectorTrackState): { pos: Xy; move(p: Vector): void }[] | null;
    // The edge Alt snaps to, as closed rings of points. Not set = the stored
    // outline (kerbs). Set = only this edge: the stored outline and its
    // nodes are left out (Track tab areas snap to the road edge shown there).
    edge?(state: VectorTrackState): Xy[][];
    // Kerbs: points attached to another item's side (Alt), kept on it
    // (.claude/tasks/kerb-attach.md). Not set = no attaching (track areas).
    attach?: {
        refresh(state: VectorTrackState): void;                     // once per frame: attached points onto their items
        shape(state: VectorTrackState, item: T): Xy[];              // the shape as built
        nearest(state: VectorTrackState, self: T | null, p: Xy, reach: number): { pos: Vector; link: KerbLink; distance: number } | null;
        structureChanged(state: VectorTrackState, item: T): void;   // points added / removed
        removed(state: VectorTrackState, item: T): void;            // deleted
    };
};

export type Button = (label: string, disabled: boolean, onClick: () => void) => HTMLButtonElement;

// Closed bezier areas (kerbs, extra asphalt — .claude/tasks/kerbs.md),
// drawn over the trace background.
//
// - "Add …": click the area's points (grid snap like anchors, Shift = free;
//   near another area's point or an outline node = exactly on it, so areas
//   meet / sit on the edge; Alt held = onto the nearest point of the track
//   edge itself, unless such a point is that close — Robin 2026-12-11;
//   kinds with `attach` (kerbs): Alt = the nearer of the track edge and
//   another kerb's side, ATTACHED there — it stays on that side when the
//   other kerb changes; dragging it without Alt lets it go).
//   Enter, double-click or the button closes the area; Esc too (≥ 3
//   points, fewer = cancelled).
// - Select one by clicking its edge or inside it (or its row in the list);
//   its points and the selected point's handles appear. Drag points
//   (handles follow) and handles (mirrored; Alt = independent, committed on
//   release). Click the selected area's edge to insert a point. Delete
//   removes the selected point (≥ 3 kept), or the whole area.
// - Inspector: the kind's own controls, curve handles, delete.
export class AreaEditor<T extends Item> {
    public placing = false;
    public area: T | null = null;         // the selected area
    public node: number | null = null;    // selected point on it

    private drawing: T | null = null;     // the area being drawn (in the list already)
    private hover: Xy | null = null;
    private lastClick = { time: 0, x: 0, y: 0 };

    private drag: Drag = { type: 'none' };
    private mouseDownClient = { x: 0, y: 0 };
    private hasDragged = false;
    private listScrollTop = 0;            // the list's scroll, kept across rebuilds
    private altDuringDrag = false;
    private placedLink: KerbLink | null = null;   // set by place(): attached there (null = free)

    public constructor(private readonly host: AreaHost, private readonly kind: AreaKind<T>) {}

    public items(): T[] {
        const ctx = this.host.ctx();
        return ctx ? this.kind.items(ctx.trackState) : [];
    }

    public setPlacing(on: boolean): void {
        if (!on && this.drawing) this.finishDrawing();
        this.placing = on;
        if (on) this.select(null);
        this.hover = null;
        this.host.changed();
    }

    public select(item: T | null, node: number | null = null): void {
        this.area = item;
        this.node = item ? node : null;
        if (item) this.host.selectedArea();
        this.host.changed();
    }

    // Tab unmounted / track replaced: drop anything in progress.
    public reset(): void {
        if (this.drawing) this.finishDrawing();
        this.placing = false;
        this.area = null;
        this.node = null;
        this.hover = null;
        this.drag = { type: 'none' };
    }

    // --- Render ---

    public render(ctx: CanvasRenderingContext2D, zoom: number): void {
        if (!this.host.ctx()) return;
        this.kind.attach?.refresh(this.host.ctx()!.trackState);
        for (const item of this.items()) {
            if (item === this.drawing || item.nodes.length < MIN_NODES) continue;
            this.kind.draw(ctx, item, zoom, this.host.ctx()!.trackState);
        }

        // The item being drawn: its points so far, on to the cursor.
        if (this.placing) {
            const pts: Xy[] = [...(this.drawing?.nodes.map(n => n.pos) ?? []), ...(this.hover ? [this.hover] : [])];
            ctx.save();
            ctx.strokeStyle = '#ff8a1f';
            ctx.fillStyle = 'rgba(214, 40, 40, 0.25)';
            ctx.lineWidth = 2 / zoom;
            if (pts.length >= 2) {
                ctx.beginPath();
                pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
                if (pts.length >= 3) { ctx.closePath(); ctx.fill(); }
                ctx.stroke();
            }
            for (const p of pts) this.dot(ctx, p, zoom, '#ff8a1f', false, false);
            ctx.restore();
        }

        const sel = this.area;
        if (!sel) return;
        ctx.save();
        ctx.strokeStyle = '#ff8a1f';
        ctx.lineWidth = 2 / zoom;
        if (this.kind.attach) ringPath(ctx, this.kind.attach.shape(this.host.ctx()!.trackState, sel));   // as built (attached sides follow their kerb)
        else shapePath(ctx, sel.nodes, this.host.ctx()!.trackState);   // the shape it gets (connected sides follow the edge)
        ctx.stroke();
        const fixed = this.kind.handles?.(sel, this.host.ctx()!.trackState);
        if (fixed) {
            for (const h of fixed) this.dot(ctx, h.pos, zoom, '#ffcf33', true, true);
            ctx.restore();
            return;
        }
        const selNode = this.node !== null ? sel.nodes[this.node] : null;
        if (selNode) this.drawHandles(ctx, selNode, zoom);
        // Attached points green (they sit on another kerb's side).
        for (const n of sel.nodes) this.dot(ctx, n.pos, zoom, n === selNode ? '#ffcf33' : n.on ? '#4ade80' : '#ff8a1f', n === selNode, !!n.asymmetric);
        ctx.restore();
    }

    private dot(ctx: CanvasRenderingContext2D, p: Xy, zoom: number, color: string, big: boolean, square: boolean): void {
        const r = (NODE_DOT_RADIUS_CSS / zoom) * (big ? 1.4 : 1);
        ctx.fillStyle = color;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
        ctx.lineWidth = 1 / zoom;
        ctx.beginPath();
        if (square) ctx.rect(p.x - r, p.y - r, r * 2, r * 2);
        else ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
    }

    private drawHandles(ctx: CanvasRenderingContext2D, n: OutlineNode, zoom: number): void {
        const r = HANDLE_DOT_RADIUS_CSS / zoom;
        for (const h of [n.in, n.out]) {
            if (!h) continue;
            ctx.strokeStyle = 'rgba(255, 207, 51, 0.7)';
            ctx.lineWidth = 1 / zoom;
            ctx.beginPath();
            ctx.moveTo(n.pos.x, n.pos.y);
            ctx.lineTo(h.x, h.y);
            ctx.stroke();
            ctx.fillStyle = '#ffcf33';
            ctx.strokeStyle = '#000';
            ctx.beginPath();
            ctx.arc(h.x, h.y, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
        }
    }

    // --- Mouse / keys ---

    // While drawing: every click adds a point. Otherwise only the SELECTED
    // item's handles and points are grabbed here (the host tries the outline
    // next, then `onMouseDownCurve`).
    public onMouseDown(e: MouseEvent): boolean {
        const ctx = this.host.ctx();
        if (e.button !== 0 || !ctx) return false;
        if (this.placing) {
            this.addPoint(e);
            return true;
        }
        this.mouseDownClient = { x: e.clientX, y: e.clientY };
        this.hasDragged = false;
        this.altDuringDrag = false;
        const sel = this.area;
        if (!sel) return false;
        const world = ctx.worldFromClient(e.clientX, e.clientY);
        const zoom = this.host.zoom();
        const fixed = this.kind.handles?.(sel, ctx.trackState);
        if (fixed) {
            const i = fixed.findIndex(h => dist(h.pos, world) <= NODE_HIT_RADIUS_CSS / zoom);
            if (i < 0) return false;
            this.drag = { type: 'handle', index: i };
            return true;
        }
        let best: Drag = { type: 'none' };
        let bestD = Infinity;
        const selNode = this.node !== null ? sel.nodes[this.node] : null;
        if (selNode && this.node !== null) {
            for (const key of ['out', 'in'] as const) {
                const h = selNode[key];
                const d = h ? dist(h, world) : Infinity;
                if (d <= HANDLE_HIT_RADIUS_CSS / zoom && d < bestD) { bestD = d; best = { type: key, index: this.node }; }
            }
        }
        sel.nodes.forEach((n, i) => {
            const d = dist(n.pos, world);
            if (d <= NODE_HIT_RADIUS_CSS / zoom && d < bestD) { bestD = d; best = { type: 'node', index: i }; }
        });
        if (best.type === 'none') return false;
        this.drag = best;
        return true;
    }

    // After the outline missed: a click on a item's edge or inside it
    // selects it; on the selected item's edge it inserts a point there.
    public onMouseDownCurve(e: MouseEvent): boolean {
        const ctx = this.host.ctx();
        if (e.button !== 0 || !ctx || this.placing) return false;
        const world = ctx.worldFromClient(e.clientX, e.clientY);
        const hit = this.hitTestCurve(world, this.host.zoom());
        if (hit) {
            if (hit.item !== this.area) { this.select(hit.item); return true; }
            if (this.kind.handles?.(hit.item, ctx.trackState)) return true;   // a fixed shape: no points to insert
            const index = this.insertNode(hit.item, hit.side, hit.t);
            this.select(hit.item, index);
            this.drag = { type: 'node', index };
            return true;
        }
        const inside = [...this.items()].reverse().find(k => k.nodes.length >= MIN_NODES && insideRing(flattenOutline([k.nodes])[0], world));
        if (!inside) return false;
        this.select(inside);
        return true;
    }

    public onMouseMove(e: MouseEvent): boolean {
        const ctx = this.host.ctx();
        if (!ctx) return false;
        if (this.placing) {
            this.hover = this.place(ctx.worldFromClient(e.clientX, e.clientY), null, e.altKey);
            return false;
        }
        const sel = this.area;
        if (this.drag.type === 'none' || !sel) return false;
        if (!this.hasDragged) {
            if (Math.hypot(e.clientX - this.mouseDownClient.x, e.clientY - this.mouseDownClient.y) < DRAG_THRESHOLD_CSS) return true;
            this.hasDragged = true;
            if (this.drag.type === 'node') this.select(sel, this.drag.index);
        }
        if (e.altKey) this.altDuringDrag = true;
        if (this.drag.type === 'handle') {
            // along the track edge (a node there first)
            const p = this.snapOnEdge(ctx.worldFromClient(e.clientX, e.clientY));
            if (p) this.kind.handles?.(sel, ctx.trackState)?.[this.drag.index]?.move(p);
            return true;
        }
        const node = sel.nodes[this.drag.index];
        if (!node) return true;
        const world = ctx.worldFromClient(e.clientX, e.clientY);
        if (this.drag.type === 'node') {
            const s = this.place(world, sel, e.altKey);
            const dx = s.x - node.pos.x, dy = s.y - node.pos.y;
            node.pos = new Vector(s.x, s.y);
            // Alt onto another kerb's side = attached there; else free.
            if (this.placedLink) node.on = this.placedLink;
            else delete node.on;
            if (node.in) node.in = new Vector(node.in.x + dx, node.in.y + dy);
            if (node.out) node.out = new Vector(node.out.x + dx, node.out.y + dy);
            return true;
        }
        // Handle drag: the other handle mirrors (keeping its own length)
        // unless the point is asymmetric — Alt flips that for this drag.
        const key = this.drag.type;
        const other = key === 'out' ? 'in' : 'out';
        node[key] = new Vector(world.x, world.y);
        if (!!node.asymmetric === !!e.altKey) {
            const dx = world.x - node.pos.x, dy = world.y - node.pos.y;
            const len = Math.hypot(dx, dy);
            const o = node[other];
            if (len > 1e-9 && o) {
                const oLen = dist(o, node.pos);
                node[other] = new Vector(node.pos.x - (dx / len) * oLen, node.pos.y - (dy / len) * oLen);
            }
        }
        return true;
    }

    public onMouseUp(_e: MouseEvent): boolean {
        if (this.placing) return true;
        if (this.drag.type === 'none') return false;
        if (!this.hasDragged && this.drag.type === 'node' && this.area) this.select(this.area, this.drag.index);
        if (this.hasDragged && this.altDuringDrag && this.drag.type !== 'node' && this.area) {
            const node = this.area.nodes[this.drag.index];
            if (node) node.asymmetric = !node.asymmetric;
        }
        this.drag = { type: 'none' };
        this.hasDragged = false;
        this.altDuringDrag = false;
        this.host.changed();
        return true;
    }

    public onKeyDown(e: KeyboardEvent): boolean {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return false;
        if (this.placing && (e.key === 'Enter' || e.key === 'Escape')) {
            this.setPlacing(false);
            return true;
        }
        if (!this.area) return false;
        if (e.key === 'Escape') {
            if (this.node !== null) this.select(this.area);
            else this.select(null);
            return true;
        }
        if (e.key === 'Delete' || e.key === 'Backspace') {
            e.preventDefault();
            const ctx = this.host.ctx();
            if (ctx && this.kind.handles?.(this.area, ctx.trackState)) this.deleteArea();
            else if (this.node !== null && this.area.nodes.length > MIN_NODES) this.deleteNode();
            else if (this.node === null) this.deleteArea();
            return true;
        }
        return false;
    }

    // --- Edits ---

    // Where a placed / dragged point lands: on another area's point or an
    // outline node if one is within JOIN_RADIUS (areas that meet, an area on
    // the edge), else the grid snap.
    // A point ON the track: an outline node / area point that close, else
    // the nearest point of the edge within reach; null if neither.
    public snapOnEdge(world: Xy): Vector | null {
        const p = this.place(world, null, true);
        const rings = this.edgeRings();
        return rings && nearestOnRings(rings, p, 0.5) ? p : null;
    }

    // The kind's own edge, else the stored outline's (null = none).
    private edgeRings(): Xy[][] | null {
        const state = this.host.ctx()?.trackState;
        if (!state) return null;
        if (this.kind.edge) return this.kind.edge(state);
        return state.outline ? flattenOutline(state.outline) : null;
    }

    private place(world: Xy, except: T | null, onEdge = false): Vector {
        const zoom = this.host.zoom();
        this.placedLink = null;
        // Alt with attaching kinds: the nearer of the track edge and another
        // item's side (attached there).
        const attach = this.kind.attach;
        if (onEdge && attach) {
            const state = this.host.ctx()!.trackState, reach = EDGE_SNAP_RADIUS_CSS / zoom;
            const rings = this.edgeRings();
            const edge = rings ? nearestOnRings(rings, world, reach) : null;
            const side = attach.nearest(state, except ?? this.drawing, world, reach);
            if (side && (!edge || side.distance < dist(edge, world))) {
                this.placedLink = side.link;
                return side.pos;
            }
            if (edge) return new Vector(edge.x, edge.y);
        }
        // The stored outline's nodes only when the kind snaps to that outline.
        const outline = this.kind.edge ? null : this.host.ctx()?.trackState.outline;
        // A nearby point first (another area's point, an outline node) —
        // with or without Alt — then, with Alt, the track edge itself.
        let best: Xy | null = null, bestD = JOIN_RADIUS_CSS / zoom;
        const targets = [
            ...this.items().filter(k => k !== except && k !== this.drawing).flatMap(k => k.nodes),
            ...(outline ?? []).flat(),
        ];
        for (const n of targets) {
            const d = dist(n.pos, world);
            if (d <= bestD) { bestD = d; best = n.pos; }
        }
        if (best) return new Vector(best.x, best.y);
        const rings = onEdge ? this.edgeRings() : null;
        if (rings) {
            const p = nearestOnRings(rings, world, EDGE_SNAP_RADIUS_CSS / zoom);
            if (p) return new Vector(p.x, p.y);
        }
        const s = this.host.ctx()!.snapPoint(world.x, world.y);
        return new Vector(s.x, s.y);
    }

    private addPoint(e: MouseEvent): void {
        const ctx = this.host.ctx()!;
        const now = performance.now();
        const isDouble = now - this.lastClick.time < DOUBLE_CLICK_MS
            && Math.hypot(e.clientX - this.lastClick.x, e.clientY - this.lastClick.y) < DOUBLE_CLICK_CSS;
        this.lastClick = { time: now, x: e.clientX, y: e.clientY };
        if (isDouble) {
            this.setPlacing(false);   // the first click already added the point
            return;
        }
        const p = this.place(ctx.worldFromClient(e.clientX, e.clientY), null, e.altKey);
        const link = this.placedLink;
        if (!this.drawing) {
            this.drawing = this.kind.create();
            this.items().push(this.drawing);
        }
        this.drawing.nodes.push(link ? { pos: p, on: link } : { pos: p });
        this.host.changed();
    }

    // Keep the item being drawn if it has ≥ 3 points, else drop it.
    private finishDrawing(): void {
        const k = this.drawing;
        this.drawing = null;
        if (!k) return;
        if (k.nodes.length < MIN_NODES) {
            const list = this.items();
            const i = list.indexOf(k);
            if (i >= 0) list.splice(i, 1);
            return;
        }
        this.area = k;
        this.node = null;
        this.host.selectedArea();
    }

    public deleteArea(item: T | null = this.area): void {
        if (!item) return;
        const list = this.items();
        const i = list.indexOf(item);
        if (i >= 0) list.splice(i, 1);
        const ctx = this.host.ctx();
        if (ctx) this.kind.attach?.removed(ctx.trackState, item);
        if (item === this.area) this.select(null);
        else this.host.changed();
    }

    private deleteNode(): void {
        if (!this.area || this.node === null || this.area.nodes.length <= MIN_NODES) return;
        this.area.nodes.splice(this.node, 1);
        const ctx = this.host.ctx();
        if (ctx) this.kind.attach?.structureChanged(ctx.trackState, this.area);
        this.select(this.area);
    }

    // Curve handles on the selected point: along the line from its previous
    // to its next point (closed: they wrap), a third of the way to each.
    private addHandles(): void {
        const k = this.area;
        if (!k || this.node === null) return;
        const len = k.nodes.length, i = this.node, n = k.nodes[i];
        const prev = k.nodes[(i - 1 + len) % len], next = k.nodes[(i + 1) % len];
        const dx = next.pos.x - prev.pos.x, dy = next.pos.y - prev.pos.y;
        const l = Math.hypot(dx, dy);
        if (l < 1e-9) return;
        const ux = dx / l, uy = dy / l;
        const li = dist(prev.pos, n.pos) / 3, lo = dist(next.pos, n.pos) / 3;
        n.in = new Vector(n.pos.x - ux * li, n.pos.y - uy * li);
        n.out = new Vector(n.pos.x + ux * lo, n.pos.y + uy * lo);
        this.host.changed();
    }

    private removeHandles(): void {
        const n = this.area && this.node !== null ? this.area.nodes[this.node] : null;
        if (!n) return;
        n.in = undefined;
        n.out = undefined;
        n.asymmetric = undefined;
        this.host.changed();
    }

    // Split side `side` (point side → side+1, wrapping) at t (de Casteljau),
    // shape unchanged. Returns the new point's index.
    private insertNode(item: T, side: number, t: number): number {
        const a = item.nodes[side], b = item.nodes[(side + 1) % item.nodes.length];
        const lerp = (p: Xy, q: Xy, u: number) => new Vector(p.x + (q.x - p.x) * u, p.y + (q.y - p.y) * u);
        let node: OutlineNode;
        if (!a.out && !b.in) {
            node = { pos: lerp(a.pos, b.pos, t) };
        } else {
            const p1 = a.out ?? a.pos, p2 = b.in ?? b.pos;
            const q0 = lerp(a.pos, p1, t), q1 = lerp(p1, p2, t), q2 = lerp(p2, b.pos, t);
            const r0 = lerp(q0, q1, t), r1 = lerp(q1, q2, t);
            a.out = q0;
            b.in = q2;
            node = { pos: lerp(r0, r1, t), in: r0, out: r1 };
        }
        item.nodes.splice(side + 1, 0, node);
        const ctx = this.host.ctx();
        if (ctx) this.kind.attach?.structureChanged(ctx.trackState, item);
        return side + 1;
    }

    // Closest point on any item's edge (closed) within the hit radius; the
    // selected item first, so its edge wins where areas meet.
    private hitTestCurve(world: Xy, zoom: number): { item: T; side: number; t: number } | null {
        let best: { item: T; side: number; t: number } | null = null;
        let bestD = CURVE_HIT_RADIUS_CSS / zoom;
        const order = this.area ? [this.area, ...this.items().filter(k => k !== this.area)] : this.items();
        for (const item of order) {
            if (item.nodes.length < MIN_NODES) continue;
            ringToCubics(item.nodes).forEach((c, s) => {
                let bt = 0, bd = Infinity;
                for (let k = 0; k <= CURVE_SAMPLES; k++) {
                    const d = dist(bezierAt(c, k / CURVE_SAMPLES), world);
                    if (d < bd) { bd = d; bt = k / CURVE_SAMPLES; }
                }
                let lo = Math.max(0, bt - 1 / CURVE_SAMPLES), hi = Math.min(1, bt + 1 / CURVE_SAMPLES);
                for (let k = 0; k < 20; k++) {
                    const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3;
                    if (dist(bezierAt(c, m1), world) < dist(bezierAt(c, m2), world)) hi = m2; else lo = m1;
                }
                const t = (lo + hi) / 2;
                const d = dist(bezierAt(c, t), world);
                // Strictly closer: the selected item (first) keeps ties.
                if (d < bestD && t > 1e-3 && t < 1 - 1e-3) { bestD = d; best = { item, side: s, t }; }
            });
        }
        return best;
    }

    // --- Panels ---

    // "<Noun>s (n)" for the host's bottom-left list. The rows scroll, at most
    // LIST_ROWS shown (a long list covered the tool buttons above it); the
    // scroll position survives the rebuild on every change.
    public listSection(): HTMLElement {
        const items = this.items().filter(k => k !== this.drawing);
        const section = document.createElement('div');
        const header = document.createElement('div');
        header.textContent = `${this.kind.noun}s (${items.length})`;
        Object.assign(header.style, { padding: '8px 10px', fontWeight: 'bold' });
        section.appendChild(header);
        const rows = document.createElement('div');
        Object.assign(rows.style, { maxHeight: `${LIST_ROWS * LIST_ROW_PX}px`, overflowY: 'auto' });
        items.forEach((k, i) => {
            const row = document.createElement('div');
            row.textContent = `${this.kind.noun} ${i + 1} · ${this.kind.rowLabel(k, areaM2(k))}`;
            Object.assign(row.style, {
                padding: '6px 10px',
                lineHeight: `${LIST_ROW_PX - 12}px`,
                whiteSpace: 'nowrap',
                cursor: 'pointer',
                backgroundColor: k === this.area ? 'rgba(255, 207, 51, 0.25)' : 'transparent',
            });
            row.addEventListener('click', () => this.select(k));
            rows.appendChild(row);
        });
        section.appendChild(rows);
        rows.addEventListener('scroll', () => { this.listScrollTop = rows.scrollTop; });
        // the host attaches the section right after this returns → restore then
        queueMicrotask(() => { rows.scrollTop = this.listScrollTop; });
        return section;
    }

    // Inspector content for the selected area.
    public fillInspector(el: HTMLElement, button: Button): void {
        const k = this.area, ctx = this.host.ctx();
        if (!k || !ctx) return;
        const title = document.createElement('div');
        title.textContent = `${this.kind.noun} ${this.items().indexOf(k) + 1}`;
        Object.assign(title.style, { fontWeight: 'bold', fontSize: '13px', marginBottom: '2px' });
        el.appendChild(title);
        const info = document.createElement('div');
        info.textContent = `${areaM2(k).toFixed(1)} m² · ${k.nodes.length} points`;
        info.style.opacity = '0.7';
        el.appendChild(info);
        this.kind.fillInspector(el, k, () => this.host.changed(), button, ctx.trackState);

        const n = this.node !== null && !this.kind.handles?.(k, ctx.trackState) ? k.nodes[this.node] : null;
        if (this.kind.handles?.(k, ctx.trackState)) {
            // a fixed shape: its own controls above, no point editing
        } else if (n) {
            const curved = !!(n.in || n.out);
            el.appendChild(button(curved ? 'Remove curve handles' : 'Add curve handles', false,
                () => (curved ? this.removeHandles() : this.addHandles())));
            el.appendChild(button('Delete point', k.nodes.length <= MIN_NODES, () => this.deleteNode()));
        } else {
            const hint = document.createElement('div');
            hint.textContent = 'Click a point to edit it; click the edge to add one.';
            hint.style.opacity = '0.7';
            el.appendChild(hint);
        }
        const del = button(`Delete ${this.kind.noun.toLowerCase()}`, false, () => this.deleteArea());
        del.style.backgroundColor = '#8a2a2a';
        el.appendChild(del);
    }
}

// A labelled control row for the inspector.
export function row(label: string, control: HTMLElement): HTMLElement {
    const r = document.createElement('label');
    Object.assign(r.style, { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' });
    const span = document.createElement('span');
    span.textContent = label;
    r.append(span, control);
    return r;
}

export function checkbox(label: string, checked: boolean, onChange: (on: boolean) => void): HTMLElement {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = checked;
    input.addEventListener('change', () => onChange(input.checked));
    return row(label, input);
}

export function select(label: string, options: [string, string][], value: string, onChange: (v: string) => void): HTMLElement {
    const sel = document.createElement('select');
    for (const [v, text] of options) {
        const o = document.createElement('option');
        o.value = v;
        o.textContent = text;
        o.selected = v === value;
        sel.appendChild(o);
    }
    sel.addEventListener('change', () => onChange(sel.value));
    return row(label, sel);
}

// A number > 0 (anything else is ignored), applied on change.
export function numberInput(label: string, value: number, step: number, onChange: (v: number) => void): HTMLElement {
    const input = document.createElement('input');
    input.type = 'number';
    input.step = String(step);
    input.min = String(step);
    input.value = String(Math.round(value * 100) / 100);
    input.style.width = '64px';
    input.addEventListener('change', () => {
        const v = Number(input.value);
        if (Number.isFinite(v) && v > 0) onChange(v);
    });
    return row(label, input);
}

// The item's area (m², shoelace over its flattened edge).
function areaM2(k: Item): number {
    if (k.nodes.length < MIN_NODES) return 0;
    const ring = flattenOutline([k.nodes])[0];
    let a = 0;
    for (let i = 0; i < ring.length; i++) {
        const p = ring[i], q = ring[(i + 1) % ring.length];
        a += p.x * q.y - q.x * p.y;
    }
    return fromPixelsToMeters(fromPixelsToMeters(Math.abs(a) / 2));
}

// The path of an area as it ends up: connected sides follow the track
// edge (edgeFollow), the rest is its own curve. Caller strokes / fills.
export function shapePath(ctx: CanvasRenderingContext2D, nodes: OutlineNode[], state: VectorTrackState, insetPx = 0): void {
    const ring = followEdge(nodes, state.outline ? flattenOutline(state.outline) : [], insetPx);
    ctx.beginPath();
    ring.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
}

// A built polygon's path (closed). Caller strokes / fills.
export function ringPath(ctx: CanvasRenderingContext2D, ring: Xy[]): void {
    ctx.beginPath();
    ring.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
}

export function strokeRing(ctx: CanvasRenderingContext2D, nodes: OutlineNode[], closed: boolean): void {
    const cubics = ringToCubics(nodes);
    if (cubics.length === 0) return;
    ctx.beginPath();
    ctx.moveTo(cubics[0][0].x, cubics[0][0].y);
    for (const c of closed ? cubics : cubics.slice(0, -1)) ctx.bezierCurveTo(c[1].x, c[1].y, c[2].x, c[2].y, c[3].x, c[3].y);
    if (closed) ctx.closePath();
    ctx.stroke();
}

// The nearest point on any of the closed polylines within `reach`, or null.
function nearestOnRings(rings: Xy[][], p: Xy, reach: number): Xy | null {
    let best: Xy | null = null, bestD = reach;
    for (const ring of rings) {
        for (let i = 0; i < ring.length; i++) {
            const a = ring[i], b = ring[(i + 1) % ring.length];
            const ex = b.x - a.x, ey = b.y - a.y, l2 = ex * ex + ey * ey;
            const t = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / l2));
            const q = { x: a.x + ex * t, y: a.y + ey * t };
            const d = Math.hypot(p.x - q.x, p.y - q.y);
            if (d < bestD) { bestD = d; best = q; }
        }
    }
    return best;
}

// Point in polygon (even-odd).
function insideRing(ring: Xy[], p: Xy): boolean {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i], b = ring[j];
        if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
}

function dist(a: Xy, b: Xy): number {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

function bezierAt(c: [Xy, Xy, Xy, Xy], t: number): Xy {
    const u = 1 - t;
    const a = u * u * u, b = 3 * u * u * t, d = 3 * u * t * t, e = t * t * t;
    return {
        x: a * c[0].x + b * c[1].x + d * c[2].x + e * c[3].x,
        y: a * c[0].y + b * c[1].y + d * c[2].y + e * c[3].y,
    };
}
