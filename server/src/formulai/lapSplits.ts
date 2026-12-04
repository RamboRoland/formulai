import type { Player } from '../game/Player';

// Split times for the live delta: a lap's time (s) at every 1/SPLIT_POINTS
// of it — where the car's centre first got there, by `Player.lapDistance`
// (from the start line: 1 → 0). The reference lap (the session best, else
// the WR) has one, and so does every car's lap in progress; the delta =
// the car's time at the last point it passed − the reference's there.
export const SPLIT_POINTS = 1000; // Lycksele GP ~600 m → 0.6 m apart
export type Splits = number[]; // SPLIT_POINTS + 1 times; index 0 = the start line

// A list counts only if it started at the line: its first point at most
// this far into the lap (a car moves ~0.5 m = ~1 point a step).
const START_POINTS = 5;

// One car's lap in progress: the stage, the lap (lapsCompleted when it
// began), the times so far (`splits.length - 1` = the last point passed),
// the lap clock as read last (unrounded — the splits are rounded to ms, so
// a clock standing still while paused would look like it went back) and
// whether the list started at the line (`fromLine`; else no delta, never a
// reference).
type Lap = { stage: number; lap: number; splits: Splits; clock: number; fromLine: boolean };

export class SplitRecorder {
    private laps = new Map<string, Lap>(); // carId → its lap in progress

    // After every step: each car's progress, if it's in a timed lap. A new
    // stage, a new lap, a restart (the lap clock went back) → a fresh list.
    // A paused car's clock stands still: nothing changes.
    public sample(player: Player): void {
        const stage = player.stage();
        const lapTime = player.lapTime();
        let lap = this.laps.get(player.id);
        if (!lap || lap.stage !== player.currentStageId || lap.lap !== stage.lapsCompleted || lapTime < lap.clock) {
            lap = { stage: player.currentStageId, lap: stage.lapsCompleted, splits: [0], clock: 0, fromLine: true };
            this.laps.set(player.id, lap);
        }
        lap.clock = lapTime;
        if (!(lapTime > 0) || player.isStageCompleted(stage)) return;
        const point = Math.min(SPLIT_POINTS, Math.floor((1 - player.lapDistance(player.progress.stage().track)) * SPLIT_POINTS));
        if (lap.splits.length === 1 && point > START_POINTS) lap.fromLine = false;
        while (lap.splits.length <= point) lap.splits.push(round(lapTime));
    }

    // A lap is done (lapCompleted, before the next sample): its splits, the
    // points it didn't reach in the last step at the lap time. Null if the
    // list didn't record this lap from the line.
    public finish(carId: string, lapTime: number): Splits | null {
        const lap = this.laps.get(carId);
        this.laps.delete(carId);
        if (!lap || !lap.fromLine || lap.splits.length < 2) return null;
        while (lap.splits.length <= SPLIT_POINTS) lap.splits.push(round(lapTime));
        return lap.splits;
    }

    // The car's delta (s, − = ahead) to a reference at the last point it
    // passed; null when it isn't in a timed lap on that stage.
    public delta(player: Player, reference: Splits | null): number | null {
        const lap = this.laps.get(player.id);
        const at = lap ? lap.splits.length - 1 : 0;
        if (!lap || !lap.fromLine || !reference || at < 1 || lap.stage !== player.currentStageId || reference.length <= at) return null;
        return round(lap.splits[at] - reference[at]);
    }

    // The car's split times so far in this lap (shared, not a copy: a new
    // list = a new lap); null when the list didn't start at the line or is
    // from another stage.
    public current(player: Player): Splits | null {
        const lap = this.laps.get(player.id);
        return lap && lap.fromLine && lap.stage === player.currentStageId ? lap.splits : null;
    }

    public forget(carId: string): void {
        this.laps.delete(carId);
    }
}

const round = (seconds: number) => Math.round(seconds * 1000) / 1000;
