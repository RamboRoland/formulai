import type { Player } from '../game/Player';
import type { Track } from '../game/tracks/Track';
import type { RecordSectors, SectorColour, SectorTime, SectorView } from '../protocol';
import { SPLIT_POINTS, type Splits } from './lapSplits';

// Sector times and their F1 colours, read from the split times (the lap's
// time at every 1/SPLIT_POINTS of it, lapSplits.ts): a sector's time = the
// split at its end − the split at its start. Per car the main sectors (S1 /
// S2 / S3, Track.mainSectorEnds) and the mini-sectors (Track.miniSectors) of
// its lap in progress; each gets its colour when it ends (it keeps it):
// - `wr`     faster than the world record lap's time there (its splits);
// - `purple` the fastest anyone has done it this session (same stage + kart);
// - `green`  the car's own best;
// - `yellow` slower than its own best.

// A track's sector ends as split indices, in lap order: the mini-sectors,
// and for each main sector the index of its last mini-sector's end. Each
// end at least one point after the one before.
type Ends = { minis: number[]; mains: [number, number, number]; counts: [number, number, number] };
const endsCache = new WeakMap<Track, Ends>();

function endsOf(track: Track): Ends {
    let ends = endsCache.get(track);
    if (ends) return ends;
    const minis: number[] = [];
    const mains: [number, number, number] = [0, 0, 0];
    const counts: [number, number, number] = [0, 0, 0];
    for (const mini of track.miniSectors) {
        const previous = minis.length ? minis[minis.length - 1] : 0;
        const end = Math.min(SPLIT_POINTS, Math.max(previous + 1, Math.round(mini.end * SPLIT_POINTS)));
        minis.push(end);
        mains[mini.main] = end;
        counts[mini.main]++;
    }
    ends = { minis, mains, counts };
    endsCache.set(track, ends);
    return ends;
}

// Best times per sector: mini-sectors and main sectors (undefined = none yet).
type Best = { minis: number[]; mains: number[] };

// One car's lap in progress: its split list (a new list = a new lap,
// lapSplits.ts) and the colours of the sectors it has done this lap. As
// F1, viewers see THIS lap only; `finished` = the lap just completed (all
// 3 main sectors), shown until this lap's first mini-sector is done — else
// its last sector would end and vanish in the same step.
type CarLap = {
    splits: Splits;
    stage: number;
    minis: SectorColour[];
    mains: SectorTime[];
    finished: { minis: SectorColour[]; mains: SectorTime[] } | null;
};

export class SectorTimer {
    private readonly session = new Map<string, Best>(); // `${stage}:${kart}`
    private readonly own = new Map<string, Best>();     // `${carId}:${stage}`
    private readonly cars = new Map<string, CarLap>();  // carId

    // After every step, and once more with a finished lap's full splits:
    // the car's lap so far (`splits` null = not a timed lap from the line)
    // → colours for the sectors it has just finished. `wr` = the world
    // record lap's splits on this track, layout and kart (null = none).
    public update(player: Player, kart: string, splits: Splits | null, wr: Splits | null): void {
        let car = this.cars.get(player.id);
        if (!splits) return;
        if (!car || car.splits !== splits) {
            // A completed lap on this stage stays on show a moment (above);
            // a restart mid-lap or a new stage → nothing.
            const old = car?.stage === player.currentStageId ? car : null;
            const finished = old && old.mains.length === 3 ? { minis: old.minis, mains: old.mains } : null;
            car = { splits, stage: player.currentStageId, minis: [], mains: [], finished };
            this.cars.set(player.id, car);
        }
        const ends = endsOf(player.progress.stage().track);
        const last = splits.length - 1;
        const miniDue = car.minis.length < ends.minis.length && ends.minis[car.minis.length] <= last;
        const mainDue = car.mains.length < 3 && ends.mains[car.mains.length] <= last;
        // Most steps end no sector: the bests are only looked up when one does.
        if (!miniDue && !mainDue) return;
        const session = this.best(this.session, `${car.stage}:${kart}`);
        const own = this.best(this.own, `${player.id}:${car.stage}`);
        while (car.minis.length < ends.minis.length && ends.minis[car.minis.length] <= last) {
            const i = car.minis.length;
            const start = i === 0 ? 0 : ends.minis[i - 1];
            car.minis.push(colour(span(splits, start, ends.minis[i])!, span(wr, start, ends.minis[i]), session.minis, own.minis, i));
        }
        while (car.mains.length < 3 && ends.mains[car.mains.length] <= last) {
            const i = car.mains.length;
            const start = i === 0 ? 0 : ends.mains[i - 1];
            const time = span(splits, start, ends.mains[i])!;
            car.mains.push({ time, colour: colour(time, span(wr, start, ends.mains[i]), session.mains, own.mains, i) });
        }
    }

    // What a viewer sees of `player`'s sectors (the followed car).
    public view(player: Player): SectorView {
        const track = player.progress.stage().track;
        const ends = endsOf(track);
        const car = this.cars.get(player.id);
        const here = car && car.stage === player.currentStageId ? car : null;
        // This lap's sectors (not run yet: null); right after the line, until
        // this lap's first mini-sector, the lap just completed.
        const shown = here && here.minis.length === 0 && here.finished ? here.finished : here;
        const mains = [0, 1, 2].map(i => shown?.mains[i] ?? null);
        const minis = ends.minis.map((_, i) => shown?.minis[i] ?? null);
        return { sector: player.mainSector(track), mains, minis, miniCounts: ends.counts };
    }

    // The car left the lobby (its own bests go with it).
    public forget(carId: string): void {
        this.cars.delete(carId);
        for (const key of this.own.keys()) if (key.startsWith(`${carId}:`)) this.own.delete(key);
    }

    private best(map: Map<string, Best>, key: string): Best {
        let best = map.get(key);
        if (!best) map.set(key, best = { minis: [], mains: [] });
        return best;
    }
}

// A record lap's sectors: the WR's S1–S3 times, and the session best's
// against the WR (viewers open them on the record rows).
export function wrSectorTimes(track: Track, wr: Splits | null): number[] | null {
    if (!wr) return null;
    const ends = endsOf(track);
    const times = [0, 1, 2].map(i => span(wr, i === 0 ? 0 : ends.mains[i - 1], ends.mains[i]));
    return times.every((t): t is number => t !== null) ? times : null;
}

export function sessionSectors(track: Track, best: Splits | null, wr: Splits | null): RecordSectors | null {
    if (!best) return null;
    const ends = endsOf(track);
    const versus = (start: number, end: number) => {
        const time = span(best, start, end)!;
        const reference = span(wr, start, end);
        const colour: SectorColour | null = reference === null ? null : time < reference ? 'wr' : time === reference ? 'purple' : 'yellow';
        return { time, colour };
    };
    const mains = [0, 1, 2].map(i => versus(i === 0 ? 0 : ends.mains[i - 1], ends.mains[i]));
    const minis = ends.minis.map((end, i) => versus(i === 0 ? 0 : ends.minis[i - 1], end).colour);
    return { mains, minis, miniCounts: ends.counts };
}

// The time (s, ms) from split `start` to split `end`; null without them.
function span(splits: Splits | null, start: number, end: number): number | null {
    if (!splits || splits.length <= end) return null;
    return Math.round((splits[end] - splits[start]) * 1000) / 1000;
}

// The colour of sector `i`'s new time, and the bests updated with it.
function colour(time: number, wr: number | null, session: number[], own: number[], i: number): SectorColour {
    const result: SectorColour = wr !== null && time < wr ? 'wr'
        : session[i] === undefined || time <= session[i] ? 'purple'
        : own[i] === undefined || time <= own[i] ? 'green'
        : 'yellow';
    if (session[i] === undefined || time < session[i]) session[i] = time;
    if (own[i] === undefined || time < own[i]) own[i] = time;
    return result;
}
