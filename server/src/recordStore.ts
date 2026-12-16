import { trackFileStem } from './game/tracks/serialize';
import type { WorldRecord } from './protocol';
import { putText } from './storage';
import type { Splits } from './formulai/lapSplits';

// World records (WR) in S3 (storage.ts): the fastest lap ever per track,
// layout and kart class, from any real-time lobby (fast lobbies don't
// count). One file per track, records/<track stem>.json:
//   { "<layoutId>": { "<kart>": WorldRecord + splits } }
// `splits` (formulai/lapSplits.ts) = the record lap's time at every point
// along it, for the live delta; kept here, never sent to the App. A record
// without them (older, or edited by hand) has no live delta.
// Keyed by layout id: a renamed or republished layout keeps its WR (reset
// by hand: edit or delete the file in S3, restart the server). Read at
// start (loadGameFiles), held here, written through on every new WR —
// one server per bucket.
export const RECORD_PREFIX = 'records/';
type StoredRecord = WorldRecord & { splits?: Splits };
type TrackRecords = Record<string, Record<string, StoredRecord>>;
const records = new Map<string, TrackRecords>(); // track file stem → its file
// Writes per file, one after the other (each writes the file as it is then)
// — two new WRs close together can't land in S3 out of order.
const writes = new Map<string, Promise<void>>();
// trackFileStem by track name (a pure function of the name, three regexes;
// the WR lookups run for every car after every step).
const stems = new Map<string, string>();
function stemOf(track: string): string {
    let stem = stems.get(track);
    if (stem === undefined) stems.set(track, stem = trackFileStem(track));
    return stem;
}

// Called by loadGameFiles with the record files (by key) it read; each held
// by its stem (records/<stem>.json), as trackFileStem(track name) finds it.
export function rememberRecordFiles(files: Record<string, unknown>): void {
    records.clear();
    for (const [key, raw] of Object.entries(files)) {
        if (raw && typeof raw === 'object') records.set(key.slice(RECORD_PREFIX.length, -'.json'.length), raw as TrackRecords);
    }
}

function stored(track: string, layoutId: string, kart: string): StoredRecord | null {
    const record = records.get(stemOf(track))?.[layoutId]?.[kart];
    return record && record.lapTime > 0 ? record : null;
}

// The WR as the App gets it (without the splits).
export function worldRecord(track: string, layoutId: string, kart: string): WorldRecord | null {
    const record = stored(track, layoutId, kart);
    if (!record) return null;
    const { splits: _, ...wr } = record;
    return wr;
}

export function worldRecordSplits(track: string, layoutId: string, kart: string): Splits | null {
    const splits = stored(track, layoutId, kart)?.splits;
    return Array.isArray(splits) && splits.length > 1 ? splits : null;
}

// A lap: the new WR if it beats the one there (true). Written to S3 in the
// background; a failed write is logged and the record kept in memory.
export function offerLap(track: string, layoutId: string, kart: string, lap: Omit<WorldRecord, 'at'>, splits: Splits | null): boolean {
    const old = worldRecord(track, layoutId, kart);
    if (old && old.lapTime <= lap.lapTime) return false;
    const stem = stemOf(track);
    const file = records.get(stem) ?? {};
    records.set(stem, file);
    file[layoutId] = { ...file[layoutId], [kart]: { ...lap, at: new Date().toISOString(), ...(splits ? { splits } : {}) } };
    const write = (writes.get(stem) ?? Promise.resolve())
        .then(() => putText(`${RECORD_PREFIX}${stem}.json`, toText(records.get(stem))))
        .catch(err => console.error(`World record for ${track} / ${layoutId} / ${kart} not saved: ${err instanceof Error ? err.message : String(err)}`));
    writes.set(stem, write);
    return true;
}

// Pretty JSON (easy to edit by hand), each list of numbers on one line.
function toText(file: TrackRecords | undefined): string {
    return JSON.stringify(file ?? {}, null, 2).replace(/\[[\d.,\s-]*\]/g, list => list.replace(/\s+/g, '')) + '\n';
}
