import { createHash } from 'crypto';
import type { RenderTrack } from '../protocol';
import type { Track } from '../game/tracks/Track';
import { TRACK_REGISTRY, TRACK_SOURCE } from '../game/tracks/registry';
import { placeTrackProps } from '../game/engine/trackProps';
import { kerbProfiles } from '../game/tracks/vector/kerbProfile';

const cache = new WeakMap<Track, RenderTrack>();

// Everything the App needs to draw one layout, computed here once per Track
// (the same data the App's renderer read from Track before): the bezier
// outline for the sharp 2D fill, its flattened rings for the 3D asphalt,
// tyre walls, grid lines, sector lines, 3D paint, tyres, kerbs, props, bounds.
// `key` = track + layout + a hash of the track file, so a saved track gets
// a new key.
export function renderTrack(track: Track): RenderTrack {
    const cached = cache.get(track);
    if (cached) return cached;
    // The file this Track was built from (not a newer published one).
    const json = TRACK_SOURCE.get(track) ?? TRACK_REGISTRY[track.name];
    const hash = createHash('sha1').update(JSON.stringify(json ?? null)).digest('hex').slice(0, 12);
    const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));
    const profiles = kerbProfiles(track.kerbs);
    const result: RenderTrack = plain({
        key: `${track.name}::${track.layoutId}::${hash}`,
        name: track.name,
        layout: track.layoutName,
        bounds: track.bounds,
        outline: track.outline,
        rings: track.geometry?.rings ?? [],
        walls: track.geometry?.walls.lines ?? [],
        gridLines: track.gridLines(),
        sectorLines: track.sectorLines,
        startIndex: track.startIndex,
        finishIndex: track.finishIndex,
        paintStrips: track.paintStrips(),
        paintQuads: track.paintQuads(),
        tyres: track.tyres(),
        kerbs: track.kerbRings().map((ring, i) => ({ nodes: track.kerbs[i].nodes, ring, flat: !!track.kerbs[i].flat, stripes: track.kerbs[i].stripes ?? 'across', profile: profiles[i] })),
        props: placeTrackProps(track),
    });
    cache.set(track, result);
    return result;
}
