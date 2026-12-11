import { Vector } from '~/components/Vector';
import { KERB_DEFAULTS, type Kerb, type OutlineNode } from '~/tracks/types';
import { flattenOutline, ringToCubics } from '~/tracks/vector/outlineShape';
import { drawKerb, kerbShape } from '~/tracks/vector/kerbs';
import { fromPixelsToMeters } from '~/helper';
import type { EditorContext } from './EditorTab';

const NODE_DOT_RADIUS_CSS = 4;
const HANDLE_DOT_RADIUS_CSS = 4;
const NODE_HIT_RADIUS_CSS = 9;
const HANDLE_HIT_RADIUS_CSS = 9;
const CURVE_HIT_RADIUS_CSS = 7;
// A placed / dragged point this close to another kerb's point lands exactly
// on it (two kerbs that meet share their edge points).
const JOIN_RADIUS_CSS = 9;
const DRAG_THRESHOLD_CSS = 4;
// Two clicks this close (ms + CSS px) while drawing = double-click → finish.
const DOUBLE_CLICK_MS = 350;
const DOUBLE_CLICK_CSS = 6;
const CURVE_SAMPLES = 24;
const MIN_KERB_NODES = 3;
// Kerbs drawn see-through in the editor, so the trace background shows.
const EDITOR_KERB_ALPHA = 0.7;

type Xy = { x: number; y: number };
type Drag =
    | { type: 'node'; index: number }
    | { type: 'in' | 'out'; index: number }
    | { type: 'none' };

// What the editor needs from the Outline tab that hosts it.
export type KerbHost = {
    ctx(): EditorContext | null;
    zoom(): number;
    // Something changed that the tab's list / inspector / hint shows.
    changed(): void;
    // A kerb got selected → the host drops its outline node selection.
    selectedKerb(): void;
};

// The track's kerbs (per track, .claude/tasks/kerbs.md), edited on the
// Outline tab over the trace background.
//
// - "Add kerb": click the area's points around the kerb (grid snap like
//   anchors, Shift = free; near another kerb's point = exactly on it, so two
//   kerbs can meet). Enter, double-click or the button closes the area; Esc
//   too (a kerb needs ≥ 3 points, fewer = cancelled).
// - Select a kerb by clicking its edge or inside it (or its row in the
//   list); its points and the selected point's handles appear. Drag points
//   (handles follow) and handles (mirrored; Alt = independent, committed on
//   release). Click the selected kerb's edge to insert a point. Delete
//   removes the selected point (≥ 3 kept), or the whole kerb.
// - Inspector: flat / raised, stripes across / along the edge, the raised
//   profile (height, the two angles), curve handles, delete.
export class KerbEditor {
    public placing = false;
    public kerb: Kerb | null = null;      // selected kerb
    public node: number | null = null;    // selected point on it

    private drawing: Kerb | null = null;  // the kerb being drawn (in the list already)
    private hover: Xy | null = null;
    private lastClick = { time: 0, x: 0, y: 0 };

    private drag: Drag = { type: 'none' };
    private mouseDownClient = { x: 0, y: 0 };
    private hasDragged = false;
    private altDuringDrag = false;

    public constructor(private readonly host: KerbHost) {}

    public kerbs(): Kerb[] {
        const ctx = this.host.ctx();
        return ctx ? ctx.trackState.kerbs : [];
    }

    public setPlacing(on: boolean): void {
        if (!on && this.drawing) this.finishDrawing();
        this.placing = on;
        if (on) this.select(null);
        this.hover = null;
        this.host.changed();
    }

    public select(kerb: Kerb | null, node: number | null = null): void {
        this.kerb = kerb;
        this.node = kerb ? node : null;
        if (kerb) this.host.selectedKerb();
        this.host.changed();
    }

    // Tab unmounted / track replaced: drop anything in progress.
    public reset(): void {
        if (this.drawing) this.finishDrawing();
        this.placing = false;
        this.kerb = null;
        this.node = null;
        this.hover = null;
        this.drag = { type: 'none' };
    }

    // --- Render ---

    public render(ctx: CanvasRenderingContext2D, zoom: number): void {
        const editor = this.host.ctx();
        if (!editor) return;
        const edgeRings = editor.trackState.outline ? flattenOutline(editor.trackState.outline) : [];
        for (const kerb of this.kerbs()) {
            if (kerb === this.drawing || kerb.nodes.length < MIN_KERB_NODES) continue;
            const ring = flattenOutline([kerb.nodes])[0];
            drawKerb(ctx, kerbShape(kerb.nodes, ring, edgeRings, kerb.stripes ?? 'across'), EDITOR_KERB_ALPHA);
            // Its edge, thin: raised = solid, flat = dashed.
            ctx.save();
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
            ctx.lineWidth = 1 / zoom;
            if (kerb.flat) ctx.setLineDash([4 / zoom, 3 / zoom]);
            strokeRing(ctx, kerb.nodes, true);
            ctx.restore();
        }

        // The kerb being drawn: its points so far, on to the cursor.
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

        const sel = this.kerb;
        if (!sel) return;
        ctx.save();
        ctx.strokeStyle = '#ff8a1f';
        ctx.lineWidth = 2 / zoom;
        strokeRing(ctx, sel.nodes, true);
        const selNode = this.node !== null ? sel.nodes[this.node] : null;
        if (selNode) this.drawHandles(ctx, selNode, zoom);
        for (const n of sel.nodes) this.dot(ctx, n.pos, zoom, n === selNode ? '#ffcf33' : '#ff8a1f', n === selNode, !!n.asymmetric);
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
    // kerb's handles and points are grabbed here (the host tries the outline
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
        const sel = this.kerb;
        if (!sel) return false;
        const world = ctx.worldFromClient(e.clientX, e.clientY);
        const zoom = this.host.zoom();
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

    // After the outline missed: a click on a kerb's edge or inside it
    // selects it; on the selected kerb's edge it inserts a point there.
    public onMouseDownCurve(e: MouseEvent): boolean {
        const ctx = this.host.ctx();
        if (e.button !== 0 || !ctx || this.placing) return false;
        const world = ctx.worldFromClient(e.clientX, e.clientY);
        const hit = this.hitTestCurve(world, this.host.zoom());
        if (hit) {
            if (hit.kerb !== this.kerb) { this.select(hit.kerb); return true; }
            const index = this.insertNode(hit.kerb, hit.side, hit.t);
            this.select(hit.kerb, index);
            this.drag = { type: 'node', index };
            return true;
        }
        const inside = [...this.kerbs()].reverse().find(k => k.nodes.length >= MIN_KERB_NODES && insideRing(flattenOutline([k.nodes])[0], world));
        if (!inside) return false;
        this.select(inside);
        return true;
    }

    public onMouseMove(e: MouseEvent): boolean {
        const ctx = this.host.ctx();
        if (!ctx) return false;
        if (this.placing) {
            this.hover = this.place(ctx.worldFromClient(e.clientX, e.clientY), null);
            return false;
        }
        const sel = this.kerb;
        if (this.drag.type === 'none' || !sel) return false;
        if (!this.hasDragged) {
            if (Math.hypot(e.clientX - this.mouseDownClient.x, e.clientY - this.mouseDownClient.y) < DRAG_THRESHOLD_CSS) return true;
            this.hasDragged = true;
            if (this.drag.type === 'node') this.select(sel, this.drag.index);
        }
        if (e.altKey) this.altDuringDrag = true;
        const node = sel.nodes[this.drag.index];
        if (!node) return true;
        const world = ctx.worldFromClient(e.clientX, e.clientY);
        if (this.drag.type === 'node') {
            const s = this.place(world, sel);
            const dx = s.x - node.pos.x, dy = s.y - node.pos.y;
            node.pos = new Vector(s.x, s.y);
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
        if (!this.hasDragged && this.drag.type === 'node' && this.kerb) this.select(this.kerb, this.drag.index);
        if (this.hasDragged && this.altDuringDrag && this.drag.type !== 'node' && this.kerb) {
            const node = this.kerb.nodes[this.drag.index];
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
        if (!this.kerb) return false;
        if (e.key === 'Escape') {
            if (this.node !== null) this.select(this.kerb);
            else this.select(null);
            return true;
        }
        if (e.key === 'Delete' || e.key === 'Backspace') {
            e.preventDefault();
            if (this.node !== null && this.kerb.nodes.length > MIN_KERB_NODES) this.deleteNode();
            else if (this.node === null) this.deleteKerb();
            return true;
        }
        return false;
    }

    // --- Edits ---

    // Where a placed / dragged point lands: on another kerb's point if one is
    // within JOIN_RADIUS (kerbs that meet), else the grid snap.
    private place(world: Xy, except: Kerb | null): Vector {
        const zoom = this.host.zoom();
        let best: Xy | null = null, bestD = JOIN_RADIUS_CSS / zoom;
        for (const k of this.kerbs()) {
            if (k === except || k === this.drawing) continue;
            for (const n of k.nodes) {
                const d = dist(n.pos, world);
                if (d <= bestD) { bestD = d; best = n.pos; }
            }
        }
        if (best) return new Vector(best.x, best.y);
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
        const p = this.place(ctx.worldFromClient(e.clientX, e.clientY), null);
        if (!this.drawing) {
            this.drawing = { nodes: [] };
            this.kerbs().push(this.drawing);
        }
        this.drawing.nodes.push({ pos: p });
        this.host.changed();
    }

    // Keep the kerb being drawn if it has ≥ 3 points, else drop it.
    private finishDrawing(): void {
        const k = this.drawing;
        this.drawing = null;
        if (!k) return;
        if (k.nodes.length < MIN_KERB_NODES) {
            const kerbs = this.kerbs();
            const i = kerbs.indexOf(k);
            if (i >= 0) kerbs.splice(i, 1);
            return;
        }
        this.kerb = k;
        this.node = null;
        this.host.selectedKerb();
    }

    public deleteKerb(kerb: Kerb | null = this.kerb): void {
        if (!kerb) return;
        const kerbs = this.kerbs();
        const i = kerbs.indexOf(kerb);
        if (i >= 0) kerbs.splice(i, 1);
        if (kerb === this.kerb) this.select(null);
        else this.host.changed();
    }

    private deleteNode(): void {
        if (!this.kerb || this.node === null || this.kerb.nodes.length <= MIN_KERB_NODES) return;
        this.kerb.nodes.splice(this.node, 1);
        this.select(this.kerb);
    }

    // Curve handles on the selected point: along the line from its previous
    // to its next point (closed: they wrap), a third of the way to each.
    private addHandles(): void {
        const k = this.kerb;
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
        const n = this.kerb && this.node !== null ? this.kerb.nodes[this.node] : null;
        if (!n) return;
        n.in = undefined;
        n.out = undefined;
        n.asymmetric = undefined;
        this.host.changed();
    }

    // Split side `side` (point side → side+1, wrapping) at t (de Casteljau),
    // shape unchanged. Returns the new point's index.
    private insertNode(kerb: Kerb, side: number, t: number): number {
        const a = kerb.nodes[side], b = kerb.nodes[(side + 1) % kerb.nodes.length];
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
        kerb.nodes.splice(side + 1, 0, node);
        return side + 1;
    }

    // Closest point on any kerb's edge (closed) within the hit radius; the
    // selected kerb first, so its edge wins where kerbs meet.
    private hitTestCurve(world: Xy, zoom: number): { kerb: Kerb; side: number; t: number } | null {
        let best: { kerb: Kerb; side: number; t: number } | null = null;
        let bestD = CURVE_HIT_RADIUS_CSS / zoom;
        const order = this.kerb ? [this.kerb, ...this.kerbs().filter(k => k !== this.kerb)] : this.kerbs();
        for (const kerb of order) {
            if (kerb.nodes.length < MIN_KERB_NODES) continue;
            ringToCubics(kerb.nodes).forEach((c, s) => {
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
                // Strictly closer: the selected kerb (first) keeps ties.
                if (d < bestD && t > 1e-3 && t < 1 - 1e-3) { bestD = d; best = { kerb, side: s, t }; }
            });
        }
        return best;
    }

    // --- Panels ---

    // "Kerbs (n)" for the host's bottom-left list.
    public listSection(): HTMLElement {
        const kerbs = this.kerbs().filter(k => k !== this.drawing);
        const section = document.createElement('div');
        const header = document.createElement('div');
        header.textContent = `Kerbs (${kerbs.length})`;
        Object.assign(header.style, { padding: '8px 10px', fontWeight: 'bold' });
        section.appendChild(header);
        kerbs.forEach((k, i) => {
            const row = document.createElement('div');
            row.textContent = `Kerb ${i + 1} · ${k.flat ? 'flat' : 'raised'} · ${k.stripes === 'along' ? 'along' : 'across'} · ${areaM2(k).toFixed(1)} m²`;
            Object.assign(row.style, {
                padding: '6px 10px',
                cursor: 'pointer',
                backgroundColor: k === this.kerb ? 'rgba(255, 207, 51, 0.25)' : 'transparent',
            });
            row.addEventListener('click', () => this.select(k));
            section.appendChild(row);
        });
        return section;
    }

    // Inspector content for the selected kerb.
    public fillInspector(el: HTMLElement, button: (label: string, disabled: boolean, onClick: () => void) => HTMLButtonElement): void {
        const k = this.kerb;
        if (!k) return;
        const title = document.createElement('div');
        title.textContent = `Kerb ${this.kerbs().indexOf(k) + 1}`;
        Object.assign(title.style, { fontWeight: 'bold', fontSize: '13px', marginBottom: '2px' });
        el.appendChild(title);
        const info = document.createElement('div');
        info.textContent = `${areaM2(k).toFixed(1)} m² · ${k.nodes.length} points`;
        info.style.opacity = '0.7';
        el.appendChild(info);

        // Flat (painted at track level) or raised (the profile below).
        el.appendChild(checkbox('Flat (no rise)', !!k.flat, on => { if (on) k.flat = true; else delete k.flat; this.host.changed(); }));
        // Stripes across the edge (apex kerbs) or along it (wide run-off kerbs).
        el.appendChild(select('Stripes', [['across', 'Across the edge'], ['along', 'Along the edge']], k.stripes ?? 'across',
            v => { if (v === 'along') k.stripes = 'along'; else delete k.stripes; this.host.changed(); }));
        if (!k.flat) {
            const sub = document.createElement('div');
            sub.textContent = 'Profile (from where it leaves the asphalt):';
            Object.assign(sub.style, { opacity: '0.7', marginTop: '4px' });
            el.appendChild(sub);
            el.appendChild(numberInput('Height (cm)', (k.heightM ?? KERB_DEFAULTS.heightM) * 100, 0.5, v => { k.heightM = v / 100; this.host.changed(); }));
            el.appendChild(numberInput('First angle (°)', k.firstAngleDeg ?? KERB_DEFAULTS.firstAngleDeg, 1, v => { k.firstAngleDeg = Math.min(89, v); this.host.changed(); }));
            el.appendChild(numberInput('… over (cm)', (k.firstWidthM ?? KERB_DEFAULTS.firstWidthM) * 100, 1, v => { k.firstWidthM = v / 100; this.host.changed(); }));
            el.appendChild(numberInput('Then (°)', k.secondAngleDeg ?? KERB_DEFAULTS.secondAngleDeg, 1, v => { k.secondAngleDeg = Math.min(89, v); this.host.changed(); }));
        }

        const n = this.node !== null ? k.nodes[this.node] : null;
        if (n) {
            const curved = !!(n.in || n.out);
            el.appendChild(button(curved ? 'Remove curve handles' : 'Add curve handles', false,
                () => (curved ? this.removeHandles() : this.addHandles())));
            el.appendChild(button('Delete point', k.nodes.length <= MIN_KERB_NODES, () => this.deleteNode()));
        } else {
            const hint = document.createElement('div');
            hint.textContent = 'Click a point to edit it; click the edge to add one.';
            hint.style.opacity = '0.7';
            el.appendChild(hint);
        }
        const del = button('Delete kerb', false, () => this.deleteKerb());
        del.style.backgroundColor = '#8a2a2a';
        el.appendChild(del);
    }
}

// A labelled control row for the inspector.
function row(label: string, control: HTMLElement): HTMLElement {
    const r = document.createElement('label');
    Object.assign(r.style, { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' });
    const span = document.createElement('span');
    span.textContent = label;
    r.append(span, control);
    return r;
}

function checkbox(label: string, checked: boolean, onChange: (on: boolean) => void): HTMLElement {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = checked;
    input.addEventListener('change', () => onChange(input.checked));
    return row(label, input);
}

function select(label: string, options: [string, string][], value: string, onChange: (v: string) => void): HTMLElement {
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
function numberInput(label: string, value: number, step: number, onChange: (v: number) => void): HTMLElement {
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

// The kerb's area (m², shoelace over its flattened edge).
function areaM2(k: Kerb): number {
    if (k.nodes.length < MIN_KERB_NODES) return 0;
    const ring = flattenOutline([k.nodes])[0];
    let a = 0;
    for (let i = 0; i < ring.length; i++) {
        const p = ring[i], q = ring[(i + 1) % ring.length];
        a += p.x * q.y - q.x * p.y;
    }
    return fromPixelsToMeters(fromPixelsToMeters(Math.abs(a) / 2));
}

function strokeRing(ctx: CanvasRenderingContext2D, nodes: OutlineNode[], closed: boolean): void {
    const cubics = ringToCubics(nodes);
    if (cubics.length === 0) return;
    ctx.beginPath();
    ctx.moveTo(cubics[0][0].x, cubics[0][0].y);
    for (const c of closed ? cubics : cubics.slice(0, -1)) ctx.bezierCurveTo(c[1].x, c[1].y, c[2].x, c[2].y, c[3].x, c[3].y);
    if (closed) ctx.closePath();
    ctx.stroke();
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
