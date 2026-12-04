import { Vector } from '~/components/Vector';
import { activeLayout, hasGeometry, type EditorTab, type OverlaySlots, type EditorContext } from './EditorTab';
import { createLayout } from '~/tracks/types';
import { TrackBandRenderer } from './TrackBandRenderer';
import { TyreWallEditor } from './TyreWallEditor';
import { flattenPaths, projectOntoNearestPath, projectOntoPath, type FlatPath } from '~/tracks/vector/paths';
import type { CenterlineProjection } from '~/tracks/vector/project';
import type { SectorLine, MainSectorLine, OutlineRing } from '~/tracks/types';
import { normalizeStartFinish, unusedSet } from '~/tracks/vector/layout';
import { buildOutlineGeometry, sectorLineEnds, outlinePath } from '~/tracks/vector/outlineShape';
import { TRACK_SURFACE_ALPHA } from './TrackBandRenderer';
import { drawCheckeredLine } from '~/tracks/vector/checkered';
import type { TrackGeometry } from '~/tracks/vector/geometry';
import { buildRoute, pointsAlong, type Route, type RoutePoint } from '~/tracks/vector/route';
import { fromMetersToPixels, fromPixelsToMeters } from '~/helper';
import { drawGridLabels, drawGridLines, gridLines, gridSlots, GRID_DEFAULTS, GRID_MIN_SLOTS } from '~/tracks/vector/grid';
import type { GridSettings } from '~/tracks/types';

// Clicks within this many CSS px outside the band edge still count as "on track".
const ON_TRACK_TOLERANCE_CSS = 6;
// Clicks within this many CSS px of a sector line select it.
const HIT_TOLERANCE_CSS = 8;
// Main sector lines: counted where the driving line passes within this
// (on their path, in their direction) — the same as the game (Track).
const MAIN_SECTOR_SNAP_PX = fromMetersToPixels(10);
const MAIN_SECTOR_COLOR = '#c77dff';

// Sector line placement + rendering on the shared in-memory track. A
// sector line stores a world position, the path it sits on and its direction
// of travel (`dir`); every render re-projects it onto ITS path's centerline,
// so it follows the track when anchors are edited.
//
// - "Add sector line" (left tool column) toggles placing mode. While placing,
//   a ghost sector line follows the cursor along the NEAREST path; click on
//   the track to drop one. It is inserted right after the selected
//   sector line (none selected: at the end of the lap — on a one-way layout
//   just before the finish) and becomes the selection, so consecutive clicks
//   chain in order. Mode stays on; click the button again or Esc to stop.
// - Direction of a new sector line: the previous sector line's `dir` on the
//   same path; on another path, whichever way along it points away from the
//   previous sector line. Flip any sector line with F (or the inspector).
// - Order is EXPLICIT: the list order is the lap order (#1 = start). ▲▼ in
//   the list move a sector line; the start always stays first ("Set as
//   Start" rotates the list to it, which keeps a loop's order).
// - Start/finish: exactly one sector line is the start and exactly one is the
//   finish (flags on the sector line; may be the same one = loop track). The
//   first sector line placed becomes both.
// - One-way layout (start ≠ finish): sector lines after the finish in the
//   list are "unused" — kept, drawn dimmed, dropped on export.
// - Rendering: line across the full track width with its number and a
//   direction arrow. Start/finish = checkered.
// - Layouts: the tab edits the ACTIVE layout (picker in the top strip).
//   The anchors are never modified, so other layouts are unaffected.
//   "Duplicate" copies the active layout (lap times included); "Reverse"
//   drives a loop layout the other way in place (lap times reset to 0).
//
// - Select by clicking a sector line; drag moves it along its own path;
//   Delete/Backspace removes it; Esc deselects. Inspector: Set as Start,
//   Set as Finish, Flip direction, Delete.
//
// - List (bottom-left): numbered in lap order with Start/Finish/unused tags
//   and ▲▼; click a row to select; header collapses it. Below it the
//   layout's tyre walls, then the start grid: this layout's number of
//   positions + pole side, and the track's spacing + box size (all layouts).
//   The boxes are drawn behind the start line (vector/grid.ts, same as the
//   game), numbered from pole.
//
// - Main sectors (S1 / S2 / S3): "Add main sector" places up to 2 lines
//   (the ends of S1 and S2) on the driving line; their direction is the
//   driving line's there. Drawn purple, labelled by where the lap passes
//   them; select / drag along their path / Delete like a sector line. Not
//   2 placed → the game splits the lap in thirds.
// - Tyre walls (shown as the "Layout" tab): "Add Tyre Wall" + editing live
//   in TyreWallEditor. Only the ACTIVE layout's walls are drawn; sector line
//   lines stop at them like in the game. A sector line and a wall are never
//   selected at the same time.
export class SectorsTab implements EditorTab {
    private editorCtx: EditorContext | null = null;
    private canvas: HTMLCanvasElement | null = null;
    private band = new TrackBandRenderer();

    private placing = false;
    // Where a click would place a sector line (nearest path), or null.
    private hover: { path: string; proj: CenterlineProjection } | null = null;

    private addBtn: HTMLButtonElement | null = null;
    private mainBtn: HTMLButtonElement | null = null;
    // Placing main sector lines; where a click would put one (null = not
    // on the driving line there).
    private placingMain = false;
    private mainHover: { path: string; proj: CenterlineProjection; dir: 1 | -1 | null } | null = null;
    private selectedMain: MainSectorLine | null = null;
    private wallBtn: HTMLButtonElement | null = null;
    private walls = new TyreWallEditor({
        ctx: () => this.editorCtx,
        zoom: () => this.currentZoom(),
        changed: () => { this.renderInspector(); this.updateHint(); },
        selectedWall: () => { this.selected = null; this.dragging = false; },
    });
    private hintEl: HTMLDivElement | null = null;
    private layoutBarEl: HTMLDivElement | null = null;
    private renaming = false;
    // Target gap (m) for "Space"; kept across layout-bar re-renders.
    private spacingM = 25;
    private inspectorEl: HTMLDivElement | null = null;
    private listEl: HTMLDivElement | null = null;
    private listCollapsed = false;
    private gridCollapsed = false;

    // Selection is an object reference (not an index): ▲▼, Set as Start and
    // inserts move sector lines around the list.
    private selected: SectorLine | null = null;
    private dragging = false;

    // Cached outline geometry (see outlineGeometry()) and surface path,
    // each rebuilt only when the outline object changes.
    private geometry: TrackGeometry | null = null;
    private geometryFor: OutlineRing[] | null = null;
    private geometryWallsKey = '';
    private surfacePath: Path2D | null = null;
    private surfaceFor: OutlineRing[] | null = null;

    public mount(canvas: HTMLCanvasElement, overlays: OverlaySlots, ctx: EditorContext): void {
        this.editorCtx = ctx;
        this.canvas = canvas;

        this.addBtn = document.createElement('button');
        Object.assign(this.addBtn.style, {
            padding: '8px 12px',
            color: '#fff',
            border: '1px solid #555',
            borderRadius: '4px',
            cursor: 'pointer',
            fontSize: '12px',
            fontFamily: 'inherit',
            pointerEvents: 'auto',
        });
        this.addBtn.addEventListener('click', () => this.setPlacing(!this.placing));
        overlays.leftTools.appendChild(this.addBtn);

        this.mainBtn = document.createElement('button');
        this.mainBtn.style.cssText = this.addBtn.style.cssText;  // same look
        this.mainBtn.addEventListener('click', () => this.setPlacingMain(!this.placingMain));
        overlays.leftTools.appendChild(this.mainBtn);

        this.wallBtn = document.createElement('button');
        this.wallBtn.style.cssText = this.addBtn.style.cssText;  // same look
        this.wallBtn.addEventListener('click', () => {
            const on = !this.walls.placing;
            if (on) { this.setPlacing(false); this.setPlacingMain(false); }
            this.walls.setPlacing(on);
        });
        overlays.leftTools.appendChild(this.wallBtn);

        // Layout picker (dropdown + Add / Rename / Delete), left of the hint.
        this.layoutBarEl = document.createElement('div');
        Object.assign(this.layoutBarEl.style, {
            display: 'flex',
            gap: '4px',
            alignItems: 'center',
            padding: '4px',
            backgroundColor: 'rgba(30, 30, 30, 0.85)',
            borderRadius: '6px',
            pointerEvents: 'auto',
        });
        overlays.topStrip.appendChild(this.layoutBarEl);

        this.hintEl = document.createElement('div');
        Object.assign(this.hintEl.style, {
            padding: '8px 14px',
            backgroundColor: 'rgba(30, 30, 30, 0.85)',
            color: '#fff',
            borderRadius: '6px',
            fontFamily: 'Arial, sans-serif',
            fontSize: '13px',
            pointerEvents: 'none',
        });
        overlays.topStrip.appendChild(this.hintEl);

        this.inspectorEl = document.createElement('div');
        Object.assign(this.inspectorEl.style, {
            display: 'none',
            flexDirection: 'column',
            gap: '6px',
            padding: '12px',
            minWidth: '200px',
            backgroundColor: 'rgba(30, 30, 30, 0.92)',
            border: '1px solid #444',
            borderRadius: '6px',
            color: '#fff',
            fontSize: '12px',
            pointerEvents: 'auto',
        });
        overlays.rightInspector.appendChild(this.inspectorEl);

        this.listEl = document.createElement('div');
        Object.assign(this.listEl.style, {
            display: 'flex',
            flexDirection: 'column',
            minWidth: '200px',
            backgroundColor: 'rgba(30, 30, 30, 0.92)',
            border: '1px solid #444',
            borderRadius: '6px',
            color: '#fff',
            fontSize: '12px',
            pointerEvents: 'auto',
            overflow: 'hidden',
        });
        overlays.bottomLeft.appendChild(this.listEl);

        this.setPlacing(false);
    }

    public unmount(): void {
        this.setPlacing(false);
        this.setPlacingMain(false);
        this.mainBtn?.remove();
        this.mainBtn = null;
        this.selectedMain = null;
        this.walls.reset();
        this.wallBtn?.remove();
        this.wallBtn = null;
        this.addBtn?.remove();
        this.hintEl?.remove();
        this.layoutBarEl?.remove();
        this.layoutBarEl = null;
        this.renaming = false;
        this.inspectorEl?.remove();
        this.listEl?.remove();
        this.listEl = null;
        this.addBtn = null;
        this.inspectorEl = null;
        this.selected = null;
        this.dragging = false;
        this.hintEl = null;
        this.band.dispose();
        this.editorCtx = null;
        this.canvas = null;
    }

    private setPlacing(on: boolean): void {
        this.placing = on;
        if (!on) this.hover = null;
        if (on && this.walls.placing) this.walls.setPlacing(false);
        if (on && this.placingMain) { this.placingMain = false; this.mainHover = null; }
        // The selection stays: new sector lines go in right after it.
        this.updateHint();
    }

    private setPlacingMain(on: boolean): void {
        this.placingMain = on;
        if (!on) this.mainHover = null;
        if (on) {
            if (this.placing) { this.placing = false; this.hover = null; }
            if (this.walls.placing) this.walls.setPlacing(false);
        }
        this.updateHint();
    }

    private mainSectorLines(): MainSectorLine[] {
        if (!this.editorCtx) return [];
        const layout = activeLayout(this.editorCtx.trackState);
        return layout.mainSectorLines ??= [];
    }

    // Tool buttons + cursor for the current mode (from updateHint).
    private updateTools(): void {
        if (this.addBtn) {
            this.addBtn.textContent = this.placing ? 'Placing… (Esc)' : 'Add sector line';
            this.addBtn.style.backgroundColor = this.placing ? '#2a5a8a' : '#3a3a3a';
        }
        if (this.mainBtn) {
            const full = this.mainSectorLines().length >= 2;
            this.mainBtn.textContent = this.placingMain ? 'Placing main… (Esc)' : `Add main sector (${this.mainSectorLines().length}/2)`;
            this.mainBtn.style.backgroundColor = this.placingMain ? '#5a2a8a' : '#3a3a3a';
            this.mainBtn.disabled = full && !this.placingMain;
            this.mainBtn.style.opacity = this.mainBtn.disabled ? '0.45' : '1';
        }
        if (this.wallBtn) {
            this.wallBtn.textContent = this.walls.placing ? 'Drawing wall… (Enter)' : 'Add Tyre Wall';
            this.wallBtn.style.backgroundColor = this.walls.placing ? '#2a5a8a' : '#3a3a3a';
        }
        if (this.canvas) this.canvas.style.cursor = this.placing || this.placingMain || this.walls.placing ? 'crosshair' : 'grab';
    }

    // --- Layout picker ---

    private renderLayoutBar(): void {
        const bar = this.layoutBarEl;
        if (!bar || !this.editorCtx) return;
        bar.replaceChildren();
        const state = this.editorCtx.trackState;
        const active = activeLayout(state);

        if (this.renaming) {
            const input = document.createElement('input');
            input.type = 'text';
            input.value = active.name;
            Object.assign(input.style, layoutControlStyle(), { width: '140px' });
            // `done` guards against the blur that fires when the input is
            // removed from the DOM — without it, Esc would still save.
            let done = false;
            const finish = (save: boolean) => {
                if (done) return;
                done = true;
                const name = input.value.trim();
                if (save && name) active.name = name;
                this.renaming = false;
                this.renderLayoutBar();
            };
            input.addEventListener('keydown', (e) => {
                // Keep editor shortcuts (Delete, Esc…) from firing while typing.
                e.stopPropagation();
                if (e.key === 'Enter') finish(true);
                if (e.key === 'Escape') finish(false);
            });
            input.addEventListener('blur', () => finish(true));
            bar.appendChild(input);
            queueMicrotask(() => { input.focus(); input.select(); });
            return;
        }

        const select = document.createElement('select');
        Object.assign(select.style, layoutControlStyle());
        for (const l of state.layouts) {
            const opt = document.createElement('option');
            opt.value = l.id;
            opt.textContent = l.name;
            select.appendChild(opt);
        }
        select.value = active.id;
        select.addEventListener('change', () => this.switchLayout(select.value));
        bar.appendChild(select);

        bar.appendChild(this.layoutButton('Add', false, () => {
            const layout = createLayout();
            state.layouts.push(layout);
            this.switchLayout(layout.id);
        }));
        // Copy the active layout as-is (same direction, lap times + tyre walls included).
        bar.appendChild(this.layoutButton('Duplicate', false, () => {
            const layout = createLayout(`${active.name} (copy)`);
            layout.sectorLines = active.sectorLines.map(c => ({ ...c, pos: new Vector(c.pos.x, c.pos.y) }));
            layout.expectedLapTimes = { ...active.expectedLapTimes };
            layout.gridSlots = active.gridSlots;
            layout.gridPole = active.gridPole;
            if (active.mainSectorLines?.length) layout.mainSectorLines = active.mainSectorLines.map(m => ({ ...m, pos: new Vector(m.pos.x, m.pos.y) }));
            const v = (p: Vector) => new Vector(p.x, p.y);
            if (active.walls) layout.walls = active.walls.map(w => ({
                nodes: w.nodes.map(n => ({ ...n, pos: v(n.pos), in: n.in && v(n.in), out: n.out && v(n.out) })),
            }));
            state.layouts.push(layout);
            this.switchLayout(layout.id);
        }));
        // Loop layouts only: drive the active layout the other way, in place —
        // start stays first, the rest in reverse order, every `dir` flipped.
        // Lap times reset to 0 (they differ per direction).
        const loop = active.sectorLines.some(c => c.isStart && c.isFinish);
        bar.appendChild(this.layoutButton('Reverse', !loop, () => {
            if (!loop) return;
            const cps = active.sectorLines;
            const rest = cps.slice(1).reverse();
            cps.splice(1, rest.length, ...rest);
            for (const c of cps) c.dir = c.dir === 1 ? -1 : 1;
            for (const m of active.mainSectorLines ?? []) m.dir = m.dir === 1 ? -1 : 1;
            for (const car of Object.keys(active.expectedLapTimes)) active.expectedLapTimes[car] = 0;
            this.renderInspector(); // numbers changed → refresh inspector + list
            this.updateHint();
        }));
        bar.appendChild(this.layoutButton('Rename', false, () => {
            this.renaming = true;
            this.renderLayoutBar();
        }));
        bar.appendChild(this.layoutButton('Delete', state.layouts.length <= 1, () => {
            if (state.layouts.length <= 1) return;
            if (active.sectorLines.length > 0
                && !window.confirm(`Delete layout "${active.name}" and its ${active.sectorLines.length} sector line(s)?`)) {
                return;
            }
            const i = state.layouts.indexOf(active);
            state.layouts.splice(i, 1);
            this.switchLayout(state.layouts[Math.max(0, i - 1)].id);
        }));

        // Layout length along the driving line + re-space sector lines.
        const route = this.layoutRoute();
        const length = document.createElement('span');
        Object.assign(length.style, { color: '#ccc', fontSize: '12px', padding: '0 4px 0 8px', whiteSpace: 'nowrap' });
        if (route && 'error' in route) {
            length.textContent = 'Length: ?';
            length.title = route.error;
        } else {
            length.textContent = route ? `Length: ${fromPixelsToMeters(route.route.length).toFixed(1)} m` : 'Length: –';
        }
        bar.appendChild(length);

        const spacing = document.createElement('input');
        spacing.type = 'number';
        spacing.min = '1';
        spacing.step = '1';
        spacing.value = String(this.spacingM);
        spacing.title = 'Target distance between sector lines (m)';
        Object.assign(spacing.style, layoutControlStyle(), { width: '52px' });
        spacing.addEventListener('change', () => {
            const v = Number(spacing.value);
            if (Number.isFinite(v) && v > 0) this.spacingM = v;
            spacing.value = String(this.spacingM);
        });
        bar.appendChild(spacing);
        const unit = document.createElement('span');
        unit.textContent = 'm';
        Object.assign(unit.style, { color: '#ccc', fontSize: '12px' });
        bar.appendChild(unit);
        const canSpace = !!route && !('error' in route) && route.raced.length >= 2;
        const spaceBtn = this.layoutButton('Space', !canSpace, () => this.respace());
        spaceBtn.title = 'Re-space the sector lines evenly along the driving line '
            + '(keeps start, finish and the sector lines where the road changes)';
        bar.appendChild(spaceBtn);
    }

    // Driving line of the active layout through its raced sector lines (one-way:
    // start → finish; loop: a full lap). null without sector lines.
    private layoutRoute():
        | { route: Route; raced: SectorLine[]; unused: SectorLine[]; loop: boolean }
        | { error: string }
        | null {
        if (!this.editorCtx) return null;
        const cps = activeLayout(this.editorCtx.trackState).sectorLines;
        if (cps.length < 2) return null;
        const loop = cps.some(c => c.isStart && c.isFinish);
        const fi = cps.findIndex(c => c.isFinish);
        const raced = loop || fi < 0 ? [...cps] : cps.slice(0, fi + 1);
        const unused = cps.slice(raced.length);
        const route = buildRoute(this.flatPaths(), raced, loop);
        return 'error' in route ? route : { route, raced, unused, loop };
    }

    // Where a point on `path` meets the driving line: the share of the lap
    // (0 = the start line) and the direction of travel there; null when the
    // driving line doesn't pass within MAIN_SECTOR_SNAP_PX on that path
    // (`dir` given: only that way along it). Same rule as the game's Track.
    private onRoute(route: Route, path: string, pos: { x: number; y: number }, dir?: 1 | -1): { share: number; dir: 1 | -1 } | null {
        if (route.length <= 0) return null;
        let along = 0, best = MAIN_SECTOR_SNAP_PX;
        let found: { share: number; dir: 1 | -1 } | null = null;
        for (const leg of route.legs) {
            for (let i = 0; i < leg.points.length; i++) {
                const p = leg.points[i];
                if (i > 0) along += Math.hypot(p.x - leg.points[i - 1].x, p.y - leg.points[i - 1].y);
                if (p.path !== path || (dir !== undefined && p.dir !== dir)) continue;
                const d = Math.hypot(p.x - pos.x, p.y - pos.y);
                if (d < best) { best = d; found = { share: along / route.length, dir: p.dir }; }
            }
        }
        return found;
    }

    // The active layout's main sector lines with where each meets the
    // driving line (null = off it), and the shares of the two ends sorted
    // (null unless both are on it — the game then uses thirds).
    private mainSectorInfo(): { lines: { line: MainSectorLine; share: number | null }[]; ends: [number, number] | null; lengthPx: number } {
        const info = this.layoutRoute();
        const route = info && !('error' in info) ? info.route : null;
        const lines = this.mainSectorLines().map(line => ({ line, share: route ? this.onRoute(route, line.path, line.pos, line.dir)?.share ?? null : null }));
        const shares = lines.map(l => l.share).filter((x): x is number => x !== null).sort((a, b) => a - b);
        const ends: [number, number] | null = lines.length === 2 && shares.length === 2 && shares[0] !== shares[1] ? [shares[0], shares[1]] : null;
        return { lines, ends, lengthPx: route?.length ?? 0 };
    }

    // "Space": keep the start, the finish and every sector line at the edge of
    // a road section (prev or next on another path — that keeps the route
    // over connectors), and replace the others between each two kept ones
    // with sector lines evenly spaced along the driving line, as close to
    // `spacingM` apart as possible. Unused (after a one-way finish) stay.
    private respace(): void {
        const info = this.layoutRoute();
        if (!this.editorCtx || !info || 'error' in info) return;
        const { route, raced, unused, loop } = info;
        const n = raced.length;
        const kept = raced.map((cp, i) => {
            if (i === 0 || (!loop && i === n - 1)) return true;
            const prev = raced[i - 1], next = raced[(i + 1) % n];
            return (loop || i < n - 1) && (prev.path !== cp.path || next.path !== cp.path);
        });
        const keptIdx = kept.flatMap((k, i) => (k ? [i] : []));
        const target = fromMetersToPixels(this.spacingM);

        const result: SectorLine[] = [];
        // Stretches between consecutive kept sector lines (loop: the last one
        // runs back to the start).
        const stretches = loop ? keptIdx.length : keptIdx.length - 1;
        for (let k = 0; k < stretches; k++) {
            const from = keptIdx[k];
            const to = k + 1 < keptIdx.length ? keptIdx[k + 1] : n;
            result.push(raced[from]);
            const pts: RoutePoint[] = [];
            let len = 0;
            for (let i = from; i < to; i++) {
                const l = route.legs[i];
                pts.push(...(pts.length ? l.points.slice(1) : l.points));
                len += l.length;
            }
            const gaps = Math.max(1, Math.round(len / target));
            const at = Array.from({ length: gaps - 1 }, (_, j) => (len * (j + 1)) / gaps);
            for (const p of pointsAlong(pts, at)) {
                result.push({ pos: new Vector(p.x, p.y), path: p.path, dir: p.dir });
            }
        }
        if (!loop) result.push(raced[n - 1]);

        const before = raced.length, after = result.length;
        const gapM = fromPixelsToMeters(route.length) / (loop ? after : after - 1);
        if (!window.confirm(`Re-space "${activeLayout(this.editorCtx.trackState).name}": `
            + `${before} → ${after} sector lines (≈ ${gapM.toFixed(1)} m apart)?\n\n`
            + 'Only in memory until you save — reopen the file without saving to undo.')) return;

        const cps = activeLayout(this.editorCtx.trackState).sectorLines;
        cps.splice(0, cps.length, ...result, ...unused);
        this.select(null);
        this.updateHint();
    }

    private switchLayout(id: string): void {
        if (!this.editorCtx) return;
        this.walls.reset();  // walls belong to the previous layout
        this.editorCtx.trackState.activeLayoutId = id;
        this.hover = null;
        this.select(null);   // selection belonged to the previous layout
        this.updateHint();   // also re-renders list + layout bar
    }

    private layoutButton(label: string, disabled: boolean, onClick: () => void): HTMLButtonElement {
        const b = document.createElement('button');
        b.textContent = label;
        b.disabled = disabled;
        Object.assign(b.style, layoutControlStyle(), {
            cursor: disabled ? 'default' : 'pointer',
            opacity: disabled ? '0.45' : '1',
        });
        b.addEventListener('click', onClick);
        return b;
    }

    // Every path flattened, by id (cheap enough to redo per event/render).
    private flatPaths(): Map<string, FlatPath> {
        const paths = this.editorCtx ? flattenPaths(this.editorCtx.trackState.paths) : [];
        return new Map(paths.map(p => [p.id, p]));
    }

    // A sector line projected onto its own path (null if the path is gone or
    // has no geometry).
    private project(cp: { pos: Vector; path: string }, flats: Map<string, FlatPath>): CenterlineProjection | null {
        const path = flats.get(cp.path);
        return path ? projectOntoPath(path, cp.pos.x, cp.pos.y) : null;
    }

    // Where a new sector line goes in the list: right after the selected one;
    // none selected → end of the lap (one-way: just before the finish).
    private insertIndex(cps: SectorLine[]): number {
        const sel = this.selected ? cps.indexOf(this.selected) : -1;
        if (sel >= 0) return sel + 1;
        const fi = cps.findIndex(c => c.isFinish);
        return fi > 0 && !cps[fi].isStart ? fi : cps.length;
    }

    // Direction for a new sector line at `at` on `path`, inserted after `prev`:
    // same path → prev's dir; another path → the way along it that points
    // away from prev; first sector line → 1.
    private newDir(prev: SectorLine | undefined, path: string, at: CenterlineProjection): 1 | -1 {
        if (!prev) return 1;
        if (prev.path === path) return prev.dir;
        const dot = at.tangent.x * (at.pos.x - prev.pos.x) + at.tangent.y * (at.pos.y - prev.pos.y);
        return dot < 0 ? -1 : 1;
    }

    private updateHint(): void {
        this.renderList();
        this.renderLayoutBar();
        this.updateTools();
        if (!this.hintEl || !this.editorCtx) return;
        const hasTrack = hasGeometry(this.editorCtx.trackState);
        const cps = activeLayout(this.editorCtx.trackState).sectorLines;
        const count = cps.length;
        const loop = count > 0 && cps.some(c => c.isStart && c.isFinish);
        const base = !hasTrack
            ? 'Author a track in the Track tab first.'
            : this.walls.placing
                ? 'Click to place tyre-wall points · Enter / double-click finishes (Shift = no grid snap).'
            : this.placing
                ? 'Click the track to place a sector line.'
            : this.placingMain
                ? 'Click the driving line to end a main sector (2 lines: end of S1, end of S2).'
                : count === 0
                    ? 'No sector lines'
                    : `${count} sector line${count === 1 ? '' : 's'} · ${loop ? 'loop' : 'one-way'}`;
        const noOutline = hasTrack && !this.editorCtx.trackState.outline;
        this.hintEl.textContent = noOutline
            ? `${base} · Generate the outline (Outline tab) for exact sector lines.`
            : base;
    }

    // --- Render ---

    public render(ctx: CanvasRenderingContext2D, zoom: number): void {
        if (!this.editorCtx || !hasGeometry(this.editorCtx.trackState)) return;

        const outline = this.editorCtx.trackState.outline;
        const flats = this.flatPaths();
        const flatPaths = [...flats.values()];
        if (outline) this.drawOutlineSurface(ctx, outline, flatPaths, zoom);
        else this.band.draw(ctx, flatPaths, zoom);

        // Faded anchors (every path) — reference only, not editable here.
        ctx.save();
        ctx.fillStyle = 'rgba(74, 158, 255, 0.35)';
        const r = 4 / zoom;
        for (const a of this.editorCtx.trackState.paths.flatMap(p => p.anchors)) {
            ctx.beginPath();
            ctx.arc(a.pos.x, a.pos.y, r, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();

        // This layout's tyre walls (+ the selected one's points).
        this.walls.render(ctx, zoom);

        // Start grid boxes, under the start line.
        this.drawGrid(ctx, flats, zoom);

        // Sector lines in list (= lap) order, each re-projected onto its path.
        const cps = activeLayout(this.editorCtx.trackState).sectorLines;
        normalizeStartFinish(cps);
        const unused = unusedSet(cps);
        cps.forEach((cp, i) => {
            const proj = this.project(cp, flats);
            if (!proj) return;
            this.drawSectorLine(ctx, proj, i, cp.dir, zoom, {
                start: !!cp.isStart,
                finish: !!cp.isFinish,
                unused: unused.has(cp),
                ghost: false,
                selected: cp === this.selected,
            });
        });

        // Main sector lines (purple), labelled by where the lap passes them.
        const mains = this.mainSectorInfo();
        for (const { line, share } of mains.lines) {
            const proj = this.project(line, flats);
            if (!proj) continue;
            const label = share === null ? 'off the driving line'
                : mains.ends ? (share === mains.ends[0] ? 'S1 | S2' : 'S2 | S3')
                : 'main sector (place 2)';
            this.drawMainSectorLine(ctx, proj, line.dir, zoom, label, { ghost: false, invalid: share === null, selected: line === this.selectedMain });
        }
        if (this.placingMain && this.mainHover) {
            const h = this.mainHover;
            this.drawMainSectorLine(ctx, h.proj, h.dir ?? 1, zoom, h.dir === null ? 'not on the driving line' : 'main sector', { ghost: true, invalid: h.dir === null, selected: false });
        }

        // Ghost preview while placing — numbered by where it will be
        // inserted. The very first sector line previews as start + finish.
        if (this.placing && this.hover) {
            const first = cps.length === 0;
            const index = this.insertIndex(cps);
            const dir = this.newDir(cps[index - 1], this.hover.path, this.hover.proj);
            this.drawSectorLine(ctx, this.hover.proj, index, dir, zoom, {
                start: first, finish: first, unused: false, ghost: true, selected: false,
            });
        }
    }

    // Track surface from the outline (what the game draws and what the
    // sector lines reach), styled like the band: semi-transparent fill,
    // light edge, dashed centerlines.
    private drawOutlineSurface(ctx: CanvasRenderingContext2D, outline: OutlineRing[], paths: FlatPath[], zoom: number): void {
        if (outline !== this.surfaceFor) {
            this.surfaceFor = outline;
            this.surfacePath = outlinePath(outline);
        }
        const path = this.surfacePath!;
        ctx.save();
        ctx.fillStyle = `rgba(60, 60, 60, ${TRACK_SURFACE_ALPHA})`;
        ctx.fill(path, 'evenodd');
        ctx.strokeStyle = 'rgba(220, 220, 220, 0.9)';
        ctx.lineWidth = 2 / zoom;
        ctx.stroke(path);

        ctx.beginPath();
        for (const { flat, closed } of paths) {
            if (flat.length < 2) continue;
            ctx.moveTo(flat[0].pos.x, flat[0].pos.y);
            for (let i = 1; i < flat.length; i++) ctx.lineTo(flat[i].pos.x, flat[i].pos.y);
            if (closed) ctx.closePath();
        }
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = 1 / zoom;
        ctx.setLineDash([4 / zoom, 4 / zoom]);
        ctx.stroke();
        ctx.restore();
    }

    private drawSectorLine(
        ctx: CanvasRenderingContext2D,
        p: CenterlineProjection,
        index: number,
        dir: 1 | -1,
        zoom: number,
        style: { start: boolean; finish: boolean; unused: boolean; ghost: boolean; selected: boolean },
    ): void {
        const nx = -p.tangent.y;
        const ny = p.tangent.x;
        const w = p.halfWidth;
        // Line runs edge to edge of the outline (same as the game).
        const ends = sectorLineEnds(this.outlineGeometry(), p);
        const ax = ends.a.x, ay = ends.a.y;
        const bx = ends.b.x, by = ends.b.y;
        const color = style.unused ? '#888888'
            : style.start || style.finish ? '#ffffff'
            : '#3ddc84';

        // Selection glow underneath the line.
        if (style.selected) {
            ctx.save();
            ctx.strokeStyle = 'rgba(255, 207, 51, 0.8)';
            ctx.lineWidth = 10 / zoom;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(ax, ay);
            ctx.lineTo(bx, by);
            ctx.stroke();
            ctx.restore();
        }

        ctx.save();
        ctx.globalAlpha = style.ghost ? 0.5 : style.unused ? 0.35 : 1;
        ctx.lineCap = 'butt';

        if ((style.finish || style.start) && !style.unused) {
            // Start and finish: two-row checkered strip, same drawing as the
            // game (squares a constant 6 px on screen here).
            drawCheckeredLine(ctx, { x: ax, y: ay }, { x: bx, y: by }, 6 / zoom);
        } else {
            ctx.strokeStyle = color;
            ctx.lineWidth = (style.start ? 3 : 2) / zoom;
            ctx.beginPath();
            ctx.moveTo(ax, ay);
            ctx.lineTo(bx, by);
            ctx.stroke();
        }

        // Direction-of-travel arrow on every sector line (path tangent × dir);
        // the start's is longer.
        {
            ctx.strokeStyle = style.start || style.finish ? '#ffffff' : color;
            ctx.lineWidth = 2 / zoom;
            ctx.lineCap = 'round';
            const tx = p.tangent.x * dir, ty = p.tangent.y * dir;
            const len = Math.min(w, (style.start ? 40 : 24) / zoom);
            const tipX = p.pos.x + tx * len;
            const tipY = p.pos.y + ty * len;
            const head = 8 / zoom;
            ctx.beginPath();
            ctx.moveTo(p.pos.x, p.pos.y);
            ctx.lineTo(tipX, tipY);
            ctx.moveTo(tipX, tipY);
            ctx.lineTo(tipX - tx * head + nx * head * 0.6, tipY - ty * head + ny * head * 0.6);
            ctx.moveTo(tipX, tipY);
            ctx.lineTo(tipX - tx * head - nx * head * 0.6, tipY - ty * head - ny * head * 0.6);
            ctx.stroke();
        }

        // Number label just past one end of the line (constant screen size).
        const labelOffset = 12 / zoom;
        const lx = ax + nx * labelOffset;
        const ly = ay + ny * labelOffset;
        ctx.setTransform(ctx.getTransform().translate(lx, ly).scale(1 / zoom, 1 / zoom));
        ctx.font = 'bold 12px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = color;
        ctx.fillText(String(index + 1), 0, 0);
        ctx.restore();
    }

    // A main sector line: dashed purple across the track, the direction of
    // travel and its label (red when it isn't on the driving line).
    private drawMainSectorLine(
        ctx: CanvasRenderingContext2D,
        p: CenterlineProjection,
        dir: 1 | -1,
        zoom: number,
        label: string,
        style: { ghost: boolean; invalid: boolean; selected: boolean },
    ): void {
        const { a, b } = sectorLineEnds(this.outlineGeometry(), p);
        const color = style.invalid ? '#ff5252' : MAIN_SECTOR_COLOR;
        ctx.save();
        if (style.selected) {
            ctx.strokeStyle = 'rgba(255, 207, 51, 0.8)';
            ctx.lineWidth = 12 / zoom;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
        }
        ctx.globalAlpha = style.ghost ? 0.5 : 1;
        ctx.strokeStyle = color;
        ctx.lineWidth = 4 / zoom;
        ctx.setLineDash([8 / zoom, 5 / zoom]);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.setLineDash([]);
        // Direction of travel.
        const tx = p.tangent.x * dir, ty = p.tangent.y * dir, nx = -p.tangent.y, ny = p.tangent.x;
        const len = Math.min(p.halfWidth, 30 / zoom), head = 8 / zoom;
        const tipX = p.pos.x + tx * len, tipY = p.pos.y + ty * len;
        ctx.lineWidth = 2 / zoom;
        ctx.beginPath();
        ctx.moveTo(p.pos.x, p.pos.y);
        ctx.lineTo(tipX, tipY);
        ctx.lineTo(tipX - tx * head + nx * head * 0.6, tipY - ty * head + ny * head * 0.6);
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(tipX - tx * head - nx * head * 0.6, tipY - ty * head - ny * head * 0.6);
        ctx.stroke();
        // Label past the far end (constant screen size).
        const off = 16 / zoom;
        ctx.setTransform(ctx.getTransform().translate(b.x - nx * off, b.y - ny * off).scale(1 / zoom, 1 / zoom));
        ctx.font = 'bold 12px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = color;
        ctx.fillText(label, 0, 0);
        ctx.restore();
    }

    // --- Mouse / keys ---

    public onMouseMove(e: MouseEvent): boolean {
        if (this.walls.onMouseMove(e)) return true;
        if (this.dragging && this.selectedMain && this.editorCtx) {
            const world = this.editorCtx.worldFromClient(e.clientX, e.clientY);
            const proj = this.project({ path: this.selectedMain.path, pos: new Vector(world.x, world.y) }, this.flatPaths());
            if (proj) this.selectedMain.pos = new Vector(proj.pos.x, proj.pos.y);
            return true;
        }
        if (this.placingMain) {
            const hit = this.projectIfOnTrack(e);
            const info = this.layoutRoute();
            const at = hit && info && !('error' in info) ? this.onRoute(info.route, hit.path, hit.proj.pos) : null;
            this.mainHover = hit ? { path: hit.path, proj: hit.proj, dir: at?.dir ?? null } : null;
            return false;
        }
        if (this.dragging && this.selected && this.editorCtx) {
            // Drag stays on the sector line's own path: project the cursor (no
            // on-track requirement, so the drag doesn't stall when you overshoot).
            const world = this.editorCtx.worldFromClient(e.clientX, e.clientY);
            const proj = this.project({ ...this.selected, pos: new Vector(world.x, world.y) }, this.flatPaths());
            if (proj) this.selected.pos = new Vector(proj.pos.x, proj.pos.y);
            return true;
        }
        if (!this.placing) return false;
        this.hover = this.projectIfOnTrack(e);
        return false; // don't block shell behavior (e.g. middle-drag pan)
    }

    public onMouseDown(e: MouseEvent): boolean {
        if (e.button !== 0 || !this.editorCtx) return false;

        if (this.placingMain) {
            const h = this.mainHover;
            if (!h || h.dir === null) return true; // not on the driving line: nothing
            const lines = this.mainSectorLines();
            if (lines.length >= 2) return true;
            const line: MainSectorLine = { pos: new Vector(h.proj.pos.x, h.proj.pos.y), path: h.path, dir: h.dir };
            lines.push(line);
            this.selectMain(line);
            if (lines.length >= 2) this.setPlacingMain(false);
            else this.updateHint();
            return true;
        }

        if (this.placing) {
            const hit = this.projectIfOnTrack(e);
            if (!hit) return true; // clicked off-track while placing: swallow, do nothing
            const cps = activeLayout(this.editorCtx.trackState).sectorLines;
            const index = this.insertIndex(cps);
            const cp: SectorLine = {
                pos: new Vector(hit.proj.pos.x, hit.proj.pos.y),
                path: hit.path,
                dir: this.newDir(cps[index - 1], hit.path, hit.proj),
            };
            cps.splice(index, 0, cp);
            normalizeStartFinish(cps); // first sector line ever → start + finish
            this.select(cp);           // the next one goes in after this one
            this.updateHint();
            return true;
        }

        // Not placing. Priority: the selected wall's points/handles (or
        // drawing a wall) → a sector line (select + drag) → a wall's line
        // (select it / insert a point) → empty space deselects.
        if (this.walls.onMouseDown(e)) return true;
        const main = this.hitTestMainSectorLine(e);
        if (main) {
            this.selectMain(main);
            this.dragging = true;
            if (this.canvas) this.canvas.style.cursor = 'grabbing';
            return true;
        }
        const hit = this.hitTestSectorLine(e);
        if (hit) {
            this.select(hit);
            this.dragging = true;
            if (this.canvas) this.canvas.style.cursor = 'grabbing';
            return true;
        }
        if (this.walls.onMouseDownCurve(e)) return true;
        this.select(null);
        return false;
    }

    public onMouseUp(e: MouseEvent): boolean {
        if (this.walls.onMouseUp(e)) return true;
        if (this.dragging) {
            this.dragging = false;
            if (this.canvas) this.canvas.style.cursor = this.placing ? 'crosshair' : 'grab';
            this.renderLayoutBar(); // length changed
            this.renderInspector(); // a main sector line's place changed
            return true;
        }
        return this.placing;
    }

    public onKeyDown(e: KeyboardEvent): boolean {
        if (this.walls.onKeyDown(e)) return true;
        if (e.key === 'Escape') {
            if (this.placing) { this.setPlacing(false); return true; }
            if (this.placingMain) { this.setPlacingMain(false); return true; }
            if (this.selected) { this.select(null); return true; }
            if (this.selectedMain) { this.selectMain(null); return true; }
            return false;
        }
        const target = e.target as HTMLElement | null;
        const typing = !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
        if ((e.key === 'Delete' || e.key === 'Backspace') && this.selectedMain && !typing) {
            e.preventDefault();
            this.deleteSelectedMain();
            return true;
        }
        if ((e.key === 'Delete' || e.key === 'Backspace') && this.selected && !typing) {
            e.preventDefault();
            this.deleteSelected();
            return true;
        }
        if ((e.key === 'f' || e.key === 'F') && this.selected && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
            this.flipSelected();
            return true;
        }
        return false;
    }

    // --- Selection + edits ---

    // Selecting a sector line (or nothing) also drops the wall selection.
    private select(cp: SectorLine | null): void {
        this.selected = cp;
        this.selectedMain = null;
        this.walls.wall = null;
        this.walls.node = null;
        this.renderInspector();
    }

    // Selecting a main sector line drops the other selections.
    private selectMain(line: MainSectorLine | null): void {
        this.selectedMain = line;
        this.selected = null;
        this.walls.wall = null;
        this.walls.node = null;
        this.renderInspector();
    }

    private deleteSelectedMain(): void {
        if (!this.editorCtx || !this.selectedMain) return;
        const lines = this.mainSectorLines();
        const i = lines.indexOf(this.selectedMain);
        if (i >= 0) lines.splice(i, 1);
        this.selectMain(null);
        this.updateHint();
    }

    private hitTestMainSectorLine(e: MouseEvent): MainSectorLine | null {
        if (!this.editorCtx) return null;
        const flats = this.flatPaths();
        const world = this.editorCtx.worldFromClient(e.clientX, e.clientY);
        let best: MainSectorLine | null = null;
        let bestD = HIT_TOLERANCE_CSS / this.currentZoom();
        for (const line of this.mainSectorLines()) {
            const p = this.project(line, flats);
            if (!p) continue;
            const { a, b } = sectorLineEnds(this.outlineGeometry(), p);
            const d = distToSegment(world.x, world.y, a.x, a.y, b.x, b.y);
            if (d <= bestD) { bestD = d; best = line; }
        }
        return best;
    }

    private deleteSelected(): void {
        if (!this.editorCtx || !this.selected) return;
        const cps = activeLayout(this.editorCtx.trackState).sectorLines;
        const i = cps.indexOf(this.selected);
        if (i >= 0) cps.splice(i, 1);
        // Deleting the start → next in list (now first) becomes start.
        // Deleting the finish → the start becomes the finish too (loop).
        normalizeStartFinish(cps);
        this.select(null);
        this.updateHint();
    }

    private setRole(role: 'start' | 'finish'): void {
        if (!this.editorCtx || !this.selected) return;
        const cps = activeLayout(this.editorCtx.trackState).sectorLines;
        for (const c of cps) {
            if (role === 'start') c.isStart = undefined;
            else c.isFinish = undefined;
        }
        if (role === 'start') {
            this.selected.isStart = true;
            // Start is always #1: rotate the list to it (keeps a loop's order).
            const i = cps.indexOf(this.selected);
            if (i > 0) cps.push(...cps.splice(0, i));
        } else {
            this.selected.isFinish = true;
        }
        this.renderInspector();
        this.updateHint();
    }

    private flipSelected(): void {
        if (!this.selected) return;
        this.selected.dir = this.selected.dir === 1 ? -1 : 1;
        this.renderInspector();
        this.renderLayoutBar(); // route (and length) changed
    }

    // Move a sector line one step up/down the list. The start stays #1, so
    // nothing moves into or out of index 0.
    private move(cp: SectorLine, delta: -1 | 1): void {
        if (!this.editorCtx) return;
        const cps = activeLayout(this.editorCtx.trackState).sectorLines;
        const i = cps.indexOf(cp), j = i + delta;
        if (i <= 0 || j <= 0 || j >= cps.length) return;
        [cps[i], cps[j]] = [cps[j], cps[i]];
        this.renderInspector();
        this.updateHint();
    }

    // Hit-test the rendered sector lines (within a few CSS px of the line).
    private hitTestSectorLine(e: MouseEvent): SectorLine | null {
        if (!this.editorCtx) return null;
        const sectorLines = activeLayout(this.editorCtx.trackState).sectorLines;
        if (sectorLines.length === 0) return null;
        const flats = this.flatPaths();
        const world = this.editorCtx.worldFromClient(e.clientX, e.clientY);
        const tol = HIT_TOLERANCE_CSS / this.currentZoom();
        const geometry = this.outlineGeometry();
        let best: SectorLine | null = null;
        let bestD = tol;
        for (const cp of sectorLines) {
            const p = this.project(cp, flats);
            if (!p) continue;
            const { a, b } = sectorLineEnds(geometry, p);
            const d = distToSegment(world.x, world.y, a.x, a.y, b.x, b.y);
            if (d <= bestD) { bestD = d; best = cp; }
        }
        return best;
    }

    // --- Inspector ---

    // --- List (bottom-left) ---

    // Numbered list in lap order. Click a row to select that sector line.
    // Header toggles collapse. Rebuilt from updateHint/renderInspector, which
    // run on every sector line change.
    private renderList(): void {
        const el = this.listEl;
        if (!el || !this.editorCtx) return;
        el.replaceChildren();
        const sectorLines = activeLayout(this.editorCtx.trackState).sectorLines;

        const header = document.createElement('div');
        header.textContent = `${this.listCollapsed ? '▸' : '▾'} Sector lines (${sectorLines.length})`;
        Object.assign(header.style, {
            padding: '8px 10px',
            fontWeight: 'bold',
            cursor: 'pointer',
            userSelect: 'none',
        });
        header.addEventListener('click', () => {
            this.listCollapsed = !this.listCollapsed;
            this.renderList();
        });
        el.appendChild(header);
        if (this.listCollapsed) return;

        const unused = unusedSet(sectorLines);
        const body = document.createElement('div');
        Object.assign(body.style, { maxHeight: '240px', overflowY: 'auto', borderTop: '1px solid #444' });
        sectorLines.forEach((cp, i) => {
            const row = document.createElement('div');
            const tags = [cp.isStart ? 'Start' : '', cp.isFinish ? 'Finish' : '', unused.has(cp) ? 'unused' : '']
                .filter(Boolean).join(' · ');
            const label = document.createElement('span');
            label.textContent = tags ? `#${i + 1}  ${tags}` : `#${i + 1}`;
            label.style.flex = '1';
            row.appendChild(label);
            // ▲▼ reorder; the start (#1) is fixed and nothing moves above it.
            row.appendChild(this.moveButton('▲', i <= 1, () => this.move(cp, -1)));
            row.appendChild(this.moveButton('▼', i === 0 || i === sectorLines.length - 1, () => this.move(cp, 1)));
            const isSel = cp === this.selected;
            Object.assign(row.style, {
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                padding: '4px 6px 4px 10px',
                cursor: 'pointer',
                backgroundColor: isSel ? 'rgba(255, 207, 51, 0.25)' : 'transparent',
                opacity: unused.has(cp) ? '0.5' : '1',
            });
            row.addEventListener('click', () => this.select(cp));
            body.appendChild(row);
        });
        if (sectorLines.length > 0) el.appendChild(body);
        el.appendChild(this.mainSectorSection());
        el.appendChild(this.walls.listSection());
        el.appendChild(this.gridSection());
    }

    // Main sectors: S1 / S2 / S3 lengths (from the 2 lines, else thirds)
    // and a row per line (click selects it).
    private mainSectorSection(): HTMLElement {
        const section = document.createElement('div');
        Object.assign(section.style, { borderTop: '1px solid #444', padding: '6px 10px' });
        const info = this.mainSectorInfo();
        const header = document.createElement('div');
        header.textContent = 'Main sectors';
        header.style.fontWeight = 'bold';
        section.appendChild(header);
        const lap = fromPixelsToMeters(info.lengthPx);
        const ends = info.ends ?? [1 / 3, 2 / 3];
        const lengths = [ends[0], ends[1] - ends[0], 1 - ends[1]].map(x => `${(x * lap).toFixed(0)} m`);
        const summary = document.createElement('div');
        summary.textContent = lap > 0 ? `S1 ${lengths[0]} · S2 ${lengths[1]} · S3 ${lengths[2]}${info.ends ? '' : ' (thirds — place 2 lines)'}` : 'No driving line yet';
        Object.assign(summary.style, { opacity: '0.8', margin: '2px 0 4px', color: info.ends ? '#fff' : '#bbb' });
        section.appendChild(summary);
        for (const { line, share } of info.lines) {
            const row = document.createElement('div');
            row.textContent = share === null ? 'Line · off the driving line'
                : info.ends ? `${share === info.ends[0] ? 'S1 | S2' : 'S2 | S3'} · ${(share * lap).toFixed(0)} m`
                : `Line · ${(share * lap).toFixed(0)} m`;
            Object.assign(row.style, {
                padding: '2px 4px', cursor: 'pointer', color: share === null ? '#ff5252' : MAIN_SECTOR_COLOR,
                backgroundColor: line === this.selectedMain ? 'rgba(255, 207, 51, 0.25)' : 'transparent',
            });
            row.addEventListener('click', () => this.selectMain(line));
            section.appendChild(row);
        }
        return section;
    }

    // Start grid settings: this layout's positions + pole side, then the
    // track's spacing + box size (shared by every layout). The canvas
    // redraws every frame, so the boxes follow each change.
    private gridSection(): HTMLElement {
        const section = document.createElement('div');
        if (!this.editorCtx) return section;
        const state = this.editorCtx.trackState;
        const layout = activeLayout(state);

        const header = document.createElement('div');
        header.textContent = `${this.gridCollapsed ? '▸' : '▾'} Start grid`;
        Object.assign(header.style, {
            padding: '8px 10px',
            fontWeight: 'bold',
            borderTop: '1px solid #444',
            cursor: 'pointer',
            userSelect: 'none',
        });
        header.addEventListener('click', () => {
            this.gridCollapsed = !this.gridCollapsed;
            this.renderList();
        });
        section.appendChild(header);
        if (this.gridCollapsed) return section;

        const body = document.createElement('div');
        Object.assign(body.style, { display: 'flex', flexDirection: 'column', gap: '4px', padding: '0 10px 10px' });
        const subhead = (text: string) => {
            const d = document.createElement('div');
            d.textContent = text;
            Object.assign(d.style, { opacity: '0.7', marginTop: '4px' });
            body.appendChild(d);
        };

        subhead('This layout');
        body.appendChild(this.gridRow('Positions', layout.gridSlots ?? GRID_MIN_SLOTS, '', 1, GRID_MIN_SLOTS,
            v => { layout.gridSlots = Math.floor(v); }));
        body.appendChild(this.gridChoice<'left' | 'right'>('Pole', [['Left', 'left'], ['Right', 'right']], layout.gridPole ?? 'left',
            v => { layout.gridPole = v; }));

        subhead('All layouts (track)');
        const g = state.grid;
        body.appendChild(this.gridChoice('Staggered', [['On', true], ['Off', false]], g.staggered ?? GRID_DEFAULTS.staggered,
            v => { g.staggered = v; }));
        const setting = (label: string, key: Exclude<keyof GridSettings, 'staggered'>, step: number) =>
            body.appendChild(this.gridRow(label, g[key] ?? GRID_DEFAULTS[key], 'm', step, step,
                v => { g[key] = v; }));
        setting('Gap', 'gapM', 0.1);
        setting('Row', 'rowM', 0.1);
        setting('Columns', 'columnM', 0.1);
        setting('Box length', 'boxLengthM', 0.1);
        setting('Box width', 'boxWidthM', 0.1);

        section.appendChild(body);
        return section;
    }

    // One "label [A][B]" row; the current value's button is highlighted.
    private gridChoice<T>(label: string, options: [string, T][], value: T, set: (v: T) => void): HTMLElement {
        const row = document.createElement('div');
        Object.assign(row.style, { display: 'flex', alignItems: 'center', gap: '4px' });
        const name = document.createElement('span');
        name.textContent = label;
        name.style.flex = '1';
        row.appendChild(name);
        for (const [text, v] of options) {
            const b = this.moveButton(text, false, () => {
                set(v);
                this.renderList();
            });
            Object.assign(b.style, { padding: '3px 8px', fontSize: '11px',
                backgroundColor: v === value ? '#2a5a8a' : '#3a3a3a' });
            row.appendChild(b);
        }
        return row;
    }

    // One "label [number] unit" row. `set` gets a valid value ≥ min.
    private gridRow(label: string, value: number, unit: string, step: number, min: number, set: (v: number) => void): HTMLElement {
        const row = document.createElement('div');
        Object.assign(row.style, { display: 'flex', alignItems: 'center', gap: '4px' });
        const name = document.createElement('span');
        name.textContent = label;
        name.style.flex = '1';
        row.appendChild(name);
        const input = document.createElement('input');
        input.type = 'number';
        input.min = String(min);
        input.step = String(step);
        input.value = String(value);
        Object.assign(input.style, layoutControlStyle(), { width: '56px', padding: '3px 6px' });
        // Keep editor shortcuts (Delete, F…) from firing while typing.
        input.addEventListener('keydown', e => e.stopPropagation());
        input.addEventListener('change', () => {
            const v = Number(input.value);
            if (Number.isFinite(v) && v >= min) set(v);
            this.renderList();
        });
        row.appendChild(input);
        const u = document.createElement('span');
        u.textContent = unit;
        u.style.width = '12px';
        row.appendChild(u);
        return row;
    }

    // The active layout's start grid boxes (track's spacing + box size),
    // numbered from pole (yellow). The front edge is where a car's front goes.
    private drawGrid(ctx: CanvasRenderingContext2D, flats: Map<string, FlatPath>, zoom: number): void {
        if (!this.editorCtx) return;
        const state = this.editorCtx.trackState;
        const layout = activeLayout(state);
        drawGridLines(ctx, gridLines(flats, layout, state.grid), 2 / zoom, '#ffffff');
        drawGridLabels(ctx, gridSlots(flats, layout, state.grid), state.grid, zoom, i => i === 0 ? '#ffcf33' : '#ffffff');
    }

    private renderInspector(): void {
        this.renderList();
        const el = this.inspectorEl;
        if (!el) return;
        el.replaceChildren();
        if (this.walls.wall) {
            el.style.display = 'flex';
            this.walls.fillInspector(el, (label, disabled, onClick) => this.inspectorButton(label, disabled, onClick));
            return;
        }
        if (this.selectedMain && this.editorCtx) {
            el.style.display = 'flex';
            const info = this.mainSectorInfo();
            const share = info.lines.find(l => l.line === this.selectedMain)?.share ?? null;
            const title = document.createElement('div');
            title.textContent = 'Main sector line';
            Object.assign(title.style, { fontWeight: 'bold', fontSize: '13px', marginBottom: '2px' });
            el.appendChild(title);
            const what = document.createElement('div');
            what.textContent = share === null ? 'Not on the driving line — no effect (move it onto the route)'
                : !info.ends ? `At ${fromPixelsToMeters(share * info.lengthPx).toFixed(0)} m · place the other one too`
                : `${share === info.ends[0] ? 'Ends S1' : 'Ends S2'} · at ${fromPixelsToMeters(share * info.lengthPx).toFixed(0)} m`;
            what.style.opacity = '0.7';
            el.appendChild(what);
            const del = this.inspectorButton('Delete main sector line', false, () => this.deleteSelectedMain());
            del.style.backgroundColor = '#8a2a2a';
            el.appendChild(del);
            return;
        }
        if (!this.selected || !this.editorCtx) {
            el.style.display = 'none';
            return;
        }
        el.style.display = 'flex';
        const cp = this.selected;
        const number = activeLayout(this.editorCtx.trackState).sectorLines.indexOf(cp) + 1;

        const title = document.createElement('div');
        title.textContent = `Sector line #${number}`;
        Object.assign(title.style, { fontWeight: 'bold', fontSize: '13px', marginBottom: '2px' });
        el.appendChild(title);

        const roles = [cp.isStart ? 'Start' : '', cp.isFinish ? 'Finish' : ''].filter(Boolean).join(' + ');
        const roleEl = document.createElement('div');
        roleEl.textContent = roles || 'Regular sector line';
        roleEl.style.opacity = '0.7';
        el.appendChild(roleEl);

        el.appendChild(this.inspectorButton('Set as Start', !!cp.isStart, () => this.setRole('start')));
        el.appendChild(this.inspectorButton('Set as Finish', !!cp.isFinish, () => this.setRole('finish')));
        el.appendChild(this.inspectorButton('Flip direction (F)', false, () => this.flipSelected()));
        const del = this.inspectorButton('Delete sector line', false, () => this.deleteSelected());
        del.style.backgroundColor = '#8a2a2a';
        el.appendChild(del);
    }

    private inspectorButton(label: string, disabled: boolean, onClick: () => void): HTMLButtonElement {
        const b = document.createElement('button');
        b.textContent = label;
        b.disabled = disabled;
        Object.assign(b.style, {
            padding: '6px 10px',
            backgroundColor: '#3a3a3a',
            color: '#fff',
            border: '1px solid #555',
            borderRadius: '4px',
            cursor: disabled ? 'default' : 'pointer',
            opacity: disabled ? '0.45' : '1',
            fontSize: '12px',
            fontFamily: 'inherit',
        });
        b.addEventListener('click', onClick);
        return b;
    }

    // Project the cursor onto the NEAREST path's centerline; null if the
    // cursor isn't on that road's band (plus a small screen-space tolerance).
    private projectIfOnTrack(e: MouseEvent): { path: string; proj: CenterlineProjection } | null {
        if (!this.editorCtx) return null;
        const world = this.editorCtx.worldFromClient(e.clientX, e.clientY);
        const hit = projectOntoNearestPath([...this.flatPaths().values()], world.x, world.y);
        if (!hit) return null;
        const tolWorld = ON_TRACK_TOLERANCE_CSS / this.currentZoom();
        const { projection: proj } = hit;
        return proj.distance <= proj.halfWidth + tolWorld ? { path: hit.pathId, proj } : null;
    }

    private moveButton(label: string, disabled: boolean, onClick: () => void): HTMLButtonElement {
        const b = document.createElement('button');
        b.textContent = label;
        b.disabled = disabled;
        Object.assign(b.style, {
            padding: '1px 6px',
            backgroundColor: '#3a3a3a',
            color: '#fff',
            border: '1px solid #555',
            borderRadius: '3px',
            cursor: disabled ? 'default' : 'pointer',
            opacity: disabled ? '0.3' : '1',
            fontSize: '10px',
            fontFamily: 'inherit',
        });
        b.addEventListener('click', (e) => {
            e.stopPropagation(); // don't also select the row
            onClick();
        });
        return b;
    }

    // Query geometry for the track's outline, built once per outline object
    // (the outline only changes on the Outline tab, and switching tabs or
    // New/Open remounts this tab). null = no outline yet.
    // Rebuilt when the outline object or the active layout's walls change
    // (sector lines stop at walls, as in the game).
    private outlineGeometry(): TrackGeometry | null {
        const outline = this.editorCtx?.trackState.outline ?? null;
        const walls = this.walls.walls();
        const wallsKey = JSON.stringify(walls);
        if (outline !== this.geometryFor || wallsKey !== this.geometryWallsKey) {
            this.geometryFor = outline;
            this.geometryWallsKey = wallsKey;
            this.geometry = outline ? buildOutlineGeometry(outline, walls) : null;
        }
        return this.geometry;
    }

    private currentZoom(): number {
        if (!this.canvas || !this.editorCtx) return 1;
        const rect = this.canvas.getBoundingClientRect();
        const a = this.editorCtx.worldFromClient(rect.left, rect.top + rect.height / 2);
        const b = this.editorCtx.worldFromClient(rect.left + 100, rect.top + rect.height / 2);
        const d = b.x - a.x;
        return Math.abs(d) < 1e-9 ? 1 : 100 / d;
    }
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
    return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

function layoutControlStyle(): Partial<CSSStyleDeclaration> {
    return {
        padding: '5px 8px',
        backgroundColor: '#3a3a3a',
        color: '#fff',
        border: '1px solid #555',
        borderRadius: '4px',
        fontSize: '12px',
        fontFamily: 'inherit',
    };
}
