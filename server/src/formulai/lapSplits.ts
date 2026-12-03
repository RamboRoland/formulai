import type { Player } from '../game/Player';

// Split times for the live delta: a lap's time (s) at every 1/SPLIT_POINTS
// of it — where the car's centre first got there, by `Player.lapDistance`
// (from the start line: 1 → 0). The reference lap (the session best, else
// the WR) has one, and so does every car's lap in progress; the delta =
// the car's time at the last point it passed − the reference's there.
export const SPLIT_POINTS = 1000; // Lycksele GP ~600 m → 0.6 m apart
export type Splits = number[]; // SPLIT_POINTS + 1 times; index 0 = the start line

// One car's lap in progress: the stage, the lap (lapsCompleted when it
// began) and the times so far (`splits.length - 1` = the last point passed).
type Lap = { stage: number; lap: number; splits: Splits };

export class SplitRecorder {
    private laps = new Map<string, Lap>(); // carId → its lap in progress

    // After every step: each car's progress, if it's in a timed lap. A new
    // stage, a new lap, a restart (the lap clock went back) → a fresh list.
    public sample(player: Player): void {
        const stage = player.stage();
        const lapTime = player.lapTime();
        let lap = this.laps.get(player.id);
        const last = lap?.splits[lap.splits.length - 1] ?? 0;
        if (!lap || lap.stage !== player.currentStageId || lap.lap !== stage.lapsCompleted || lapTime < last) {
            lap = { stage: player.currentStageId, lap: stage.lapsCompleted, splits: [0] };
            this.laps.set(player.id, lap);
        }
        if (!(lapTime > 0) || player.isStageCompleted(stage)) return;
        const point = Math.floor((1 - player.lapDistance(player.progress.stage().track)) * SPLIT_POINTS);
        while (lap.splits.length <= Math.min(point, SPLIT_POINTS)) lap.splits.push(round(lapTime));
    }

    // A lap is done (lapCompleted, before the next sample): its splits, the
    // points it didn't reach in the last step at the lap time. Null if the
    // list doesn't belong to this lap (e.g. it started mid-lap).
    public finish(carId: string, lapTime: number): Splits | null {
        const lap = this.laps.get(carId);
        this.laps.delete(carId);
        if (!lap || lap.splits.length < 2) return null;
        while (lap.splits.length <= SPLIT_POINTS) lap.splits.push(round(lapTime));
        return lap.splits;
    }

    // The car's delta (s, − = ahead) to a reference at the last point it
    // passed; null when it isn't in a timed lap on that stage.
    public delta(player: Player, reference: Splits | null): number | null {
        const lap = this.laps.get(player.id);
        const at = lap ? lap.splits.length - 1 : 0;
        if (!lap || !reference || at < 1 || lap.stage !== player.currentStageId || reference.length <= at) return null;
        return round(lap.splits[at] - reference[at]);
    }

    public forget(carId: string): void {
        this.laps.delete(carId);
    }
}

const round = (seconds: number) => Math.round(seconds * 1000) / 1000;
