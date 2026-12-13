import type { TrackArea } from '~/tracks/types';
import { mergeAreaIntoOutline } from '~/tracks/vector/outlineMerge';
import { computeSmoothOutline } from '~/tracks/vector/outline';
import { shapePath, type AreaKind } from './AreaEditor';
import { pathsKey } from './EditorTab';

// The road edge the Track tab shows (the roads' band, no areas): what Alt
// snaps an area's points onto. Built again only when the roads change.
let roadEdge: { key: string; rings: { x: number; y: number }[][] } | null = null;

// Extra asphalt areas on the Track tab (.claude/tasks/kerbs.md "Track
// areas"): a shape the paths can't make, beside the main line. Drawn as
// asphalt-grey with its edge. "Add to outline" merges it into the stored
// outline (hand edits kept; outlineMerge); an area that doesn't touch the
// track is refused. Generate (Outline tab) includes areas too.
const messages = new WeakMap<TrackArea, { text: string; error: boolean }>();

export const trackAreaKind: AreaKind<TrackArea> = {
    noun: 'Area',
    items: state => state.areas,
    create: () => ({ nodes: [] }),
    draw(ctx, area, zoom, state) {
        ctx.save();
        ctx.fillStyle = 'rgba(160, 160, 160, 0.35)';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = 1.5 / zoom;
        shapePath(ctx, area.nodes, state);   // connected sides follow the edge, as when merged
        ctx.stroke();
        ctx.fill();
        ctx.restore();
    },
    rowLabel: (_area, m2) => `${m2.toFixed(1)} m²`,
    edge(state) {
        const key = pathsKey(state.paths);
        if (roadEdge?.key !== key) roadEdge = { key, rings: computeSmoothOutline(state.paths) };
        return roadEdge.rings;
    },
    fillInspector(el, area, changed, button, state) {
        const add = button('Add to outline', !state.outline, () => {
            if (!state.outline) return;
            const result = mergeAreaIntoOutline(state.outline, area.nodes);
            if ('error' in result) messages.set(area, { text: result.error, error: true });
            else {
                state.outline = result.outline;
                messages.set(area, { text: 'Added to the outline (Outline tab). Your hand edits elsewhere are kept.', error: false });
            }
            changed();
        });
        add.title = 'Join this area into the track edge; only the edge near it is refitted.';
        el.appendChild(add);
        const msg = messages.get(area) ?? (state.outline ? null : { text: 'Generate the outline first (Outline tab).', error: true });
        if (msg) {
            const m = document.createElement('div');
            m.textContent = msg.text;
            m.style.color = msg.error ? '#ff8a80' : '#9be39b';
            el.appendChild(m);
        }
    },
};
