import type { Car } from "./Car";
import type { BrakeTable } from "../../protocol/player";

// The keyboard aid's best brake (plan .claude/tasks/keyboard-aid-best.md;
// Robin: "my spacebar should always brake max what it can"): per speed and
// steering, the most brake (0..1) that doesn't lock the rear or slide the
// kart round — below the lock more brake slows harder; past it the locked
// rear grips less and can't steer. Found by braking the kart's own physics
// headless on an open area, ONCE per kart class (cached for the life of the
// process, as kartConstants).
//
// A kart locks while it is ALREADY braking (the axle slowed, the load moved
// forward), not in the first moment: a run for speed v starts LEAD_KMH
// faster and must get THROUGH v (to v − SPEED_STEP_KMH) clean.
const DT = 1 / 60;
const LEAD_KMH = 15;
const MAX_REAR_SLIP_DEG = 10;      // the rear tyres sliding more than this = sliding round (the body's
                                   // angle at low speed + big steering is geometry, not a slide)
const MARGIN = 0.02;               // below the edge found (other loads, a turn-in on the way)
const SEARCH_STEPS = 7;            // binary search, ~0.01 of the pedal
const SPEED_STEP_KMH = 5;
const LOWEST_SPEED_KMH = 15;       // the App holds this row below it
const STEERINGS = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1];

const byClass = new Map<Function, BrakeTable>();

export const brakeTable = (car: Car): BrakeTable => {
    let table = byClass.get(car.constructor);
    if (!table) {
        table = compute(car);
        byClass.set(car.constructor, table);
    }
    return table;
};

const compute = (car: Car): BrakeTable => {
    const speeds: number[] = [];
    for (let v = LOWEST_SPEED_KMH; v < car.maxSpeed; v += SPEED_STEP_KMH) speeds.push(v);
    speeds.push(car.maxSpeed);
    const best: number[][] = [];
    speeds.forEach((v, i) => {
        const found = STEERINGS.map(s => edge(car, v, s));
        // Near top speed a run can't start LEAD_KMH faster (too short a test):
        // at most the row below (the edge doesn't rise with speed).
        best.push(v + LEAD_KMH > car.maxSpeed && i > 0 ? found.map((b, j) => Math.min(b, best[i - 1][j])) : found);
    });
    return { speeds, steerings: STEERINGS, best };
};

// The most brake that gets clean through `speedKmh` with this steering (− MARGIN).
const edge = (car: Car, speedKmh: number, steering: number): number => {
    if (passes(car, speedKmh, steering, 1)) return 1;
    let clean = 0, failed = 1;
    for (let i = 0; i < SEARCH_STEPS; i++) {
        const brake = (clean + failed) / 2;
        if (passes(car, speedKmh, steering, brake)) clean = brake; else failed = brake;
    }
    return Math.max(0, Math.round((clean - MARGIN) * 100) / 100);
};

// From speedKmh + LEAD_KMH (at most top speed), brake + steering held: true if
// the kart gets below speedKmh − SPEED_STEP_KMH (or stops) without the rear
// locking or sliding past MAX_REAR_SLIP_DEG.
const passes = (car: Car, speedKmh: number, steering: number, brake: number): boolean => {
    const Kart = car.constructor as new (track: unknown) => Car;
    const kart = new Kart({ startPosition: { x: 0, y: 0 }, startAngle: 0 });
    kart.speed = Math.min(car.maxSpeed, speedKmh + LEAD_KMH);  // rolling straight; the axle at road speed
    const until = Math.max(1, speedKmh - SPEED_STEP_KMH);
    for (let tick = 0; tick < 600 && kart.speed > until; tick++) {
        kart.controls = { forward: 0, backward: 0, steering, brake, restart: false };
        kart.applyControls(DT);
        if (kart.rearLocked || Math.abs(kart.slipRear) * 180 / Math.PI > MAX_REAR_SLIP_DEG) return false;
    }
    return true;
};
