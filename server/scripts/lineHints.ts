// Racing-line hints (plan .claude/tasks/kart-parts.md, "Bot line"): driving
// knowledge the minimum-curvature line can't find by itself, per track +
// layout NAME. A hint keeps the line `extraMeters` further from one edge
// (`side` = the edge on the driver's right / left, seen in the direction of
// travel) within `radiusMeters` of a point (world px, as the track file).
// Scripts only (racingLine → the lap bot), never the track files.
import type { Track } from '../src/game/tracks/Track';

export type LineHint = { x: number; y: number; side: 'right' | 'left'; extraMeters: number; radiusMeters: number; why: string };

const HINTS: Record<string, LineHint[]> = {
    'Torslanda::GP': [
        // The last right-hander has two apexes (corners 9 + 10): from the
        // turn-in at 9 aim for apex 10 — one arc, wide at 9 (Robin
        // 2026-12-10). Keep 2 m off apex 9's inside (the right edge).
        { x: -1197, y: 1815, side: 'right', extraMeters: 2, radiusMeters: 12, why: 'Robin: from turn 9 aim at apex 10, one arc' },
    ],
};

export const lineHints = (track: Track): LineHint[] => HINTS[`${track.name}::${track.layoutName}`] ?? [];

// The extra clearance (px) a hint asks for at p on one side.
export const hintExtra = (hints: LineHint[], p: { x: number; y: number }, side: 'right' | 'left', px: number): number =>
    hints.reduce((extra, h) => h.side === side && Math.hypot(p.x - h.x, p.y - h.y) < h.radiusMeters * px ? Math.max(extra, h.extraMeters * px) : extra, 0);
