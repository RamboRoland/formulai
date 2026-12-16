import { Vector } from '../components/Vector';
import { mainPath, type Anchor, type SectorLine, type GridSettings, type Kerb, type KerbBand, type KerbLink, type TrackArea, type Layout, type MainSectorLine, type OutlineNode, type OutlineRing, type TrackJSON, type TrackPath, type TyreWall } from './types';
import { normalizeLapOrder, normalizeStartFinish } from './vector/layout';
import { GRID_MIN_SLOTS } from './vector/grid';

// The only place that knows the on-disk track format. Editor export/open and
// the runtime registry all go through here.

export type EditorBackground = NonNullable<TrackJSON['editorBackground']>;

export type TrackData = {
    name: string;
    displayName: string;
    paths: TrackPath[];
    layouts: Layout[];
    outline?: OutlineRing[];
    kerbs?: Kerb[];
    areas?: TrackArea[];
    grid?: GridSettings;
    editorBackground?: EditorBackground;
};

// Car classes selectable in sessions (see Session.chooseCar). Exported layouts
// get a 0 ("not configured") lap time for each one that isn't set yet.
export const CAR_CLASSES = ['HyrkartCentralen', 'Hyrkart270cc', 'Racingkart125cc', 'Hyrkart390cc'];

// Editor state → TrackJSON. Never mutates the input. Per layout:
// start/finish normalized, sector lines written in list order (= lap order,
// start first), unused sector lines (past the finish on one-way) dropped.
// Coordinates rounded to 0.01 px.
export function serializeTrack(data: TrackData): TrackJSON {
    const paths: TrackPath[] = data.paths.map(p => ({
        id: p.id,
        anchors: p.anchors.map(a => {
            const out: Anchor = { pos: vec(a.pos), halfWidth: round(a.halfWidth) };
            if (a.controlIn) out.controlIn = vec(a.controlIn);
            if (a.controlOut) out.controlOut = vec(a.controlOut);
            if (a.asymmetric) out.asymmetric = true;
            return out;
        }),
        closed: p.closed,
    }));

    const layouts: Layout[] = data.layouts.map(l => {
        const cps: SectorLine[] = l.sectorLines.map(c => ({ ...c }));
        normalizeStartFinish(cps);
        normalizeLapOrder(cps);

        const expectedLapTimes: Record<string, number> = {};
        for (const car of CAR_CLASSES) expectedLapTimes[car] = l.expectedLapTimes[car] ?? 0;
        for (const [car, t] of Object.entries(l.expectedLapTimes)) expectedLapTimes[car] = t;

        const out: Layout = {
            id: l.id,
            name: l.name,
            sectorLines: cps.map(c => {
                const cp: SectorLine = { pos: vec(c.pos), path: c.path, dir: c.dir };
                if (c.isStart) cp.isStart = true;
                if (c.isFinish) cp.isFinish = true;
                return cp;
            }),
            expectedLapTimes,
        };
        // A wall still being drawn (< 2 points) isn't a wall yet.
        const walls = (l.walls ?? []).filter(w => w.nodes.length >= 2);
        if (walls.length > 0) out.walls = walls.map(w => ({ nodes: w.nodes.map(writeNode) }));
        if (l.gridSlots !== undefined) out.gridSlots = l.gridSlots;
        if (l.gridPole !== undefined) out.gridPole = l.gridPole;
        if (l.mainSectorLines?.length) out.mainSectorLines = l.mainSectorLines.map(m => ({ pos: vec(m.pos), path: m.path, dir: m.dir }));
        return out;
    });

    const json: TrackJSON = {
        name: data.name,
        displayName: data.displayName,
        vector: { paths },
        layouts,
    };
    if (data.outline && data.outline.length > 0) {
        json.vector.outline = data.outline.map(ring => ring.map(writeNode));
    }
    // A kerb still being drawn (< 3 points) isn't an area yet.
    const kerbs = (data.kerbs ?? []).filter(k => k.nodes.length >= 3);
    if (kerbs.length > 0) json.vector.kerbs = kerbs.map(writeKerb);
    // An area still being drawn (< 3 points) isn't an area yet.
    const areas = (data.areas ?? []).filter(a => a.nodes.length >= 3);
    if (areas.length > 0) json.vector.areas = areas.map(a => ({ nodes: a.nodes.map(writeNode) }));
    if (data.grid && Object.keys(data.grid).length > 0) json.grid = { ...data.grid };
    if (data.editorBackground) json.editorBackground = { ...data.editorBackground };
    return json;
}

// Parsed JSON (unknown) → editor/runtime data with real Vector instances.
// Throws an Error with a readable message if the shape is wrong.
export function deserializeTrack(raw: unknown): TrackData {
    const j = raw as Partial<TrackJSON> | null;
    if (!j || typeof j !== 'object') throw new Error('Not a JSON object.');
    if (typeof j.name !== 'string' || !j.name) throw new Error('Missing "name".');
    if (!j.vector || typeof j.vector !== 'object') throw new Error('Missing "vector".');
    if (!Array.isArray(j.layouts) || j.layouts.length === 0) throw new Error('Missing "layouts" (need at least one).');

    // Older files: `vector.anchors` = the one closed loop → one path.
    const legacy = (j.vector as { anchors?: unknown }).anchors;
    const rawPaths: unknown = j.vector.paths
        ?? (Array.isArray(legacy) ? [{ id: 'path-1', anchors: legacy, closed: true }] : undefined);
    if (!Array.isArray(rawPaths) || rawPaths.length === 0) throw new Error('Missing "vector.paths" (need at least one).');

    const ids = new Set<string>();
    const paths: TrackPath[] = rawPaths.map((p: Partial<TrackPath> | null, i) => {
        const label = `Path ${i + 1}`;
        if (!p || typeof p.id !== 'string' || !p.id || !Array.isArray(p.anchors)) throw new Error(`${label} is malformed.`);
        if (ids.has(p.id)) throw new Error(`${label}: duplicate id "${p.id}".`);
        ids.add(p.id);
        const anchors: Anchor[] = p.anchors.map((a, k) => {
            if (!isPoint(a?.pos) || typeof a.halfWidth !== 'number') throw new Error(`${label}: anchor ${k + 1} is malformed.`);
            const out: Anchor = { pos: toVector(a.pos), halfWidth: a.halfWidth };
            if (isPoint(a.controlIn)) out.controlIn = toVector(a.controlIn);
            if (isPoint(a.controlOut)) out.controlOut = toVector(a.controlOut);
            if (a.asymmetric) out.asymmetric = true;
            return out;
        });
        return { id: p.id, anchors, closed: p.closed !== false };
    });

    // Older layouts: sector lines without `path`/`dir` (all on the main path,
    // stored in lap order) + a layout-level `reversed` that only counted on
    // loop layouts. They load as main-path sector lines with that direction.
    const main = mainPath(paths);
    const layouts: Layout[] = j.layouts.map((raw, i) => {
        // `checkpoints`: the old name of `sectorLines` (files saved before
        // 2026-12-04), read until every track is saved again.
        const l = raw as Partial<Layout> & { reversed?: unknown; checkpoints?: unknown } | null;
        const lines = Array.isArray(l?.sectorLines) ? l.sectorLines : l?.checkpoints;
        if (!l || typeof l.id !== 'string' || !Array.isArray(lines)) throw new Error(`Layout ${i + 1} is malformed.`);
        const label = `Layout "${l.name ?? l.id}"`;
        const rawCps = lines as Partial<SectorLine>[];
        const legacy = rawCps.every(c => c?.path === undefined);
        const loop = rawCps.some(c => c?.isStart && c?.isFinish);
        const legacyDir: 1 | -1 = loop && l.reversed ? -1 : 1;
        if (legacy && rawCps.length > 0 && !main) throw new Error(`${label}: has sector lines but no path.`);
        const sectorLines: SectorLine[] = rawCps.map((c, k) => {
            if (!isPoint(c?.pos)) throw new Error(`${label}: sector line ${k + 1} is malformed.`);
            let path: string, dir: 1 | -1;
            if (legacy) {
                path = main!.id;
                dir = legacyDir;
            } else {
                if (typeof c.path !== 'string' || !ids.has(c.path)) throw new Error(`${label}: sector line ${k + 1} has an unknown path.`);
                if (c.dir !== 1 && c.dir !== -1) throw new Error(`${label}: sector line ${k + 1} needs dir 1 or -1.`);
                path = c.path;
                dir = c.dir;
            }
            const cp: SectorLine = { pos: toVector(c.pos), path, dir };
            if (c.isStart) cp.isStart = true;
            if (c.isFinish) cp.isFinish = true;
            return cp;
        });
        normalizeStartFinish(sectorLines);
        normalizeLapOrder(sectorLines);
        const out: Layout = {
            id: l.id,
            name: typeof l.name === 'string' && l.name ? l.name : `Layout ${i + 1}`,
            sectorLines,
            expectedLapTimes: { ...(l.expectedLapTimes ?? {}) },
        };
        if (l.walls !== undefined) {
            if (!Array.isArray(l.walls)) throw new Error(`${label}: "walls" must be a list.`);
            out.walls = l.walls.map((w: Partial<TyreWall> | null, k) => {
                if (!w || !Array.isArray(w.nodes) || w.nodes.length < 2) throw new Error(`${label}: tyre wall ${k + 1} needs at least 2 nodes.`);
                return { nodes: w.nodes.map((n, m) => readNode(n, `${label}: tyre wall ${k + 1}, node ${m + 1}`)) };
            });
        }
        if (l.gridSlots !== undefined) {
            if (!Number.isInteger(l.gridSlots) || l.gridSlots < GRID_MIN_SLOTS) throw new Error(`${label}: "gridSlots" must be a whole number ≥ ${GRID_MIN_SLOTS}.`);
            out.gridSlots = l.gridSlots;
        }
        if (l.gridPole !== undefined) {
            if (l.gridPole !== 'left' && l.gridPole !== 'right') throw new Error(`${label}: "gridPole" must be "left" or "right".`);
            out.gridPole = l.gridPole;
        }
        if (l.mainSectorLines !== undefined) {
            if (!Array.isArray(l.mainSectorLines) || l.mainSectorLines.length > 2) throw new Error(`${label}: "mainSectorLines" must be a list of at most 2.`);
            out.mainSectorLines = l.mainSectorLines.map((m: Partial<MainSectorLine> | null, k): MainSectorLine => {
                if (!m || !isPoint(m.pos)) throw new Error(`${label}: main sector line ${k + 1} is malformed.`);
                if (typeof m.path !== 'string' || !ids.has(m.path)) throw new Error(`${label}: main sector line ${k + 1} has an unknown path.`);
                if (m.dir !== 1 && m.dir !== -1) throw new Error(`${label}: main sector line ${k + 1} needs dir 1 or -1.`);
                return { pos: toVector(m.pos), path: m.path, dir: m.dir };
            });
        }
        return out;
    });

    let outline: OutlineRing[] | undefined;
    if (j.vector.outline !== undefined) {
        if (!Array.isArray(j.vector.outline)) throw new Error('"vector.outline" must be a list of rings.');
        outline = j.vector.outline.map((ring, r) => {
            if (!Array.isArray(ring) || ring.length < 2) throw new Error(`Outline ring ${r + 1} is malformed.`);
            return ring.map((n, k) => readNode(n, `Outline ring ${r + 1}: node ${k + 1}`));
        });
    }

    let kerbs: Kerb[] | undefined;
    if (j.vector.kerbs !== undefined) {
        if (!Array.isArray(j.vector.kerbs)) throw new Error('"vector.kerbs" must be a list.');
        kerbs = j.vector.kerbs.map((k: Partial<Kerb> | null, i) => readKerb(k, `Kerb ${i + 1}`));
        const kerbIds = new Set<string>();
        for (const k of kerbs) {
            if (k.id === undefined) continue;
            if (kerbIds.has(k.id)) throw new Error(`Kerb id "${k.id}" is used twice.`);
            kerbIds.add(k.id);
        }
    }

    let areas: TrackArea[] | undefined;
    if (j.vector.areas !== undefined) {
        if (!Array.isArray(j.vector.areas)) throw new Error('"vector.areas" must be a list.');
        areas = j.vector.areas.map((a: Partial<TrackArea> | null, i) => {
            if (!a || !Array.isArray(a.nodes) || a.nodes.length < 3) throw new Error(`Area ${i + 1} needs at least 3 nodes.`);
            return { nodes: a.nodes.map((n, m) => readNode(n, `Area ${i + 1}, node ${m + 1}`)) };
        });
    }

    let grid: GridSettings | undefined;
    if (j.grid !== undefined) {
        if (!j.grid || typeof j.grid !== 'object') throw new Error('"grid" must be an object.');
        grid = {};
        for (const key of ['gapM', 'rowM', 'columnM', 'boxLengthM', 'boxWidthM'] as const) {
            const v = j.grid[key];
            if (v === undefined) continue;
            if (typeof v !== 'number' || !(v > 0)) throw new Error(`"grid.${key}" must be a number > 0.`);
            grid[key] = v;
        }
        if (j.grid.staggered !== undefined) {
            if (typeof j.grid.staggered !== 'boolean') throw new Error('"grid.staggered" must be true or false.');
            grid.staggered = j.grid.staggered;
        }
    }

    return {
        name: j.name,
        displayName: typeof j.displayName === 'string' && j.displayName ? j.displayName : j.name,
        paths,
        layouts,
        outline,
        kerbs,
        areas,
        grid,
        editorBackground: j.editorBackground ? { ...j.editorBackground } : undefined,
    };
}

// "GoKartTrackSix" → "gokart_track_six.json"-style file name stem.
export function trackFileStem(name: string): string {
    return name
        .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
        .replace(/[^A-Za-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .toLowerCase();
}

// Outline / tyre-wall node → JSON (0.01 px, handles only when set).
function writeNode(n: OutlineNode): OutlineNode {
    const out: OutlineNode = { pos: vec(n.pos) };
    if (n.in) out.in = vec(n.in);
    if (n.out) out.out = vec(n.out);
    if (n.asymmetric) out.asymmetric = true;
    return out;
}

// JSON → outline / tyre-wall node. `label` names it in the error.
function readNode(n: Partial<OutlineNode> | null | undefined, label: string): OutlineNode {
    if (!isPoint(n?.pos)) throw new Error(`${label} is malformed.`);
    const node: OutlineNode = { pos: toVector(n.pos) };
    if (isPoint(n.in)) node.in = toVector(n.in);
    if (isPoint(n.out)) node.out = toVector(n.out);
    if (n.asymmetric) node.asymmetric = true;
    return node;
}

// The kerb profile's numbers (optional; > 0, angles < 90°).
const KERB_NUMBERS = ['heightM', 'firstAngleDeg', 'firstWidthM', 'secondAngleDeg'] as const;

// Kerb → JSON (nodes as the outline's, the profile only where set).
function writeKerb(k: Kerb): Kerb {
    const out = {} as Kerb;
    if (k.id !== undefined) out.id = k.id;
    out.nodes = k.nodes.map(n => {
        const node = writeNode(n);
        if (n.on) node.on = { kerb: n.on.kerb, side: n.on.side, t: Math.round(n.on.t * 1e6) / 1e6 };
        return node;
    });
    if (k.flat) out.flat = true;
    if (k.inheritHeight) out.inheritHeight = true;
    if (k.band) out.band = { start: vec(k.band.start), end: vec(k.band.end), widthM: Math.round(k.band.widthM * 1000) / 1000, taperM: Math.round(k.band.taperM * 1000) / 1000, side: k.band.side };
    if (k.stripes === 'along') out.stripes = 'along';
    for (const key of KERB_NUMBERS) if (k[key] !== undefined) out[key] = Math.round(k[key]! * 1000) / 1000;
    return out;
}

// JSON → kerb: ≥ 3 nodes (a closed area), the profile's numbers checked.
function readKerb(k: Partial<Kerb> | null, label: string): Kerb {
    if (!k || !Array.isArray(k.nodes) || k.nodes.length < 3) throw new Error(`${label} needs at least 3 nodes.`);
    const kerb: Kerb = { nodes: k.nodes.map((n, m) => {
        const node = readNode(n, `${label}, node ${m + 1}`);
        const on = (n as Partial<OutlineNode> | null)?.on as Partial<KerbLink> | null | undefined;
        if (on !== undefined) {
            if (!on || typeof on.kerb !== 'string' || !on.kerb || !Number.isInteger(on.side) || on.side! < 0
                || typeof on.t !== 'number' || !(on.t >= 0 && on.t <= 1)) throw new Error(`${label}, node ${m + 1}: "on" is malformed.`);
            node.on = { kerb: on.kerb, side: on.side!, t: on.t };
        }
        return node;
    }) };
    if (k.id !== undefined) {
        if (typeof k.id !== 'string' || !k.id) throw new Error(`${label}: "id" must be a non-empty string.`);
        kerb.id = k.id;
    }
    if (k.flat !== undefined) {
        if (typeof k.flat !== 'boolean') throw new Error(`${label}: "flat" must be true or false.`);
        if (k.flat) kerb.flat = true;
    }
    if (k.inheritHeight !== undefined) {
        if (typeof k.inheritHeight !== 'boolean') throw new Error(`${label}: "inheritHeight" must be true or false.`);
        if (k.inheritHeight) kerb.inheritHeight = true;
    }
    if (k.band !== undefined) {
        const b = k.band as Partial<KerbBand> | null;
        if (!b || !isPoint(b.start) || !isPoint(b.end) || typeof b.widthM !== 'number' || !(b.widthM > 0)
            || typeof b.taperM !== 'number' || !(b.taperM >= 0) || (b.side !== 1 && b.side !== -1)) throw new Error(`${label}: "band" is malformed.`);
        kerb.band = { start: toVector(b.start), end: toVector(b.end), widthM: b.widthM, taperM: b.taperM, side: b.side };
    }
    if (k.stripes !== undefined) {
        if (k.stripes !== 'along') throw new Error(`${label}: "stripes" must be "along" (or left out).`);
        kerb.stripes = 'along';
    }
    for (const key of KERB_NUMBERS) {
        const v = k[key];
        if (v === undefined) continue;
        if (typeof v !== 'number' || !(v > 0) || (key.endsWith('Deg') && !(v < 90))) throw new Error(`${label}: "${key}" must be a number > 0${key.endsWith('Deg') ? ' and < 90' : ''}.`);
        kerb[key] = v;
    }
    return kerb;
}

function round(n: number): number {
    return Math.round(n * 100) / 100;
}

function vec(v: { x: number; y: number }): Vector {
    return new Vector(round(v.x), round(v.y));
}

function toVector(v: { x: number; y: number }): Vector {
    return new Vector(v.x, v.y);
}

function isPoint(v: unknown): v is { x: number; y: number } {
    return !!v && typeof (v as { x: unknown }).x === 'number' && typeof (v as { y: unknown }).y === 'number';
}
