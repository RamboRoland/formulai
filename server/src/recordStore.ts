import { trackFileStem } from './game/tracks/serialize';
import type { WorldRecord } from './protocol';
import { putJson } from './storage';

// World records (WR) in S3 (storage.ts): the fastest lap ever per track,
// layout and kart class, from any real-time lobby (fast lobbies don't
// count). One file per track, records/<track stem>.json:
//   { "<layoutId>": { "<kart>": WorldRecord } }
// Keyed by layout id: a renamed or republished layout keeps its WR (reset
// by hand: edit or delete the file in S3, restart the server). Read at
// start (loadGameFiles), held here, written through on every new WR —
// one server per bucket.
export const RECORD_PREFIX = 'records/';
type TrackRecords = Record<string, Record<string, WorldRecord>>;
const records = new Map<string, TrackRecords>(); // track file stem → its file
// Writes per file, one after the other (each writes the file as it is then)
// — two new WRs close together can't land in S3 out of order.
const writes = new Map<string, Promise<void>>();

// Called by loadGameFiles with the record files (by key) it read; each held
// by its stem (records/<stem>.json), as trackFileStem(track name) finds it.
export function rememberRecordFiles(files: Record<string, unknown>): void {
    records.clear();
    for (const [key, raw] of Object.entries(files)) {
        if (raw && typeof raw === 'object') records.set(key.slice(RECORD_PREFIX.length, -'.json'.length), raw as TrackRecords);
    }
}

export function worldRecord(track: string, layoutId: string, kart: string): WorldRecord | null {
    const record = records.get(trackFileStem(track))?.[layoutId]?.[kart];
    return record && record.lapTime > 0 ? record : null;
}

// A lap: the new WR if it beats the one there (true). Written to S3 in the
// background; a failed write is logged and the record kept in memory.
export function offerLap(track: string, layoutId: string, kart: string, lap: Omit<WorldRecord, 'at'>): boolean {
    const old = worldRecord(track, layoutId, kart);
    if (old && old.lapTime <= lap.lapTime) return false;
    const stem = trackFileStem(track);
    const file = records.get(stem) ?? {};
    records.set(stem, file);
    file[layoutId] = { ...file[layoutId], [kart]: { ...lap, at: new Date().toISOString() } };
    const write = (writes.get(stem) ?? Promise.resolve())
        .then(() => putJson(`${RECORD_PREFIX}${stem}.json`, records.get(stem)))
        .catch(err => console.error(`World record for ${track} / ${layoutId} / ${kart} not saved: ${err instanceof Error ? err.message : String(err)}`));
    writes.set(stem, write);
    return true;
}
