import type { Car } from "./Car";
import type { SteeringTable } from "../../protocol/player";

// The keyboard aid's best steering (plan .claude/tasks/keyboard-aid-best.md):
// per speed, the steering (0..1 of lock) that holds the most steady lateral g
// — found by driving the kart's own physics headless on an open area, ONCE
// per kart class (cached for the life of the process, as kartConstants).
// One table at full gas, one coasting: the solid axle turns differently with
// the drive on the outer rear wheel.
const DT = 1 / 60;
const HOLD_TICKS = 48;             // steering held 0.8 s (the yaw has settled; the
const MEASURE_TICKS = 12;          // speed has moved little) → lateral g = the mean of the last 0.2 s
const NEAR_BEST = 0.98;            // the least steering within this share of the best g (scrubs least)
const MAX_BODY_SLIP_DEG = 10;      // a run sliding more than this doesn't count
const SPEED_STEP_KMH = 5;
const LOWEST_SPEED_KMH = 10;
const STEERING_STEP = 0.02;

const byClass = new Map<Function, SteeringTable>();

export const steeringTable = (car: Car): SteeringTable => {
    let table = byClass.get(car.constructor);
    if (!table) {
        table = compute(car);
        byClass.set(car.constructor, table);
    }
    return table;
};

const compute = (car: Car): SteeringTable => {
    const speeds: number[] = [];
    for (let v = LOWEST_SPEED_KMH; v < car.maxSpeed; v += SPEED_STEP_KMH) speeds.push(v);
    speeds.push(car.maxSpeed);
    return { speeds, gas: settle(car, speeds, speeds.map(v => best(car, v, 1))), coast: settle(car, speeds, speeds.map(v => best(car, v, 0))) };
};

// Full lock where even full lock can't turn tighter than the grip allows
// (wheel angle of the tightest circle, wheelbase / (v² / (gripG · g)), past
// the lock: the runs there only measure the kart slowing down); above it the
// best steering never rises with speed (the circle only widens; a higher
// value is a run that spun or ploughed, e.g. a lift-off slide).
const settle = (car: Car, speeds: number[], found: number[]): number[] => {
    let previous = 1;
    return speeds.map((v, i) => {
        const metresPerSecond = v / 3.6;
        const tightestDeg = car.wheelbaseMeters * car.gripG * 9.81 / (metresPerSecond * metresPerSecond) * 180 / Math.PI;
        previous = tightestDeg >= car.wheelLock ? 1 : Math.min(previous, found[i]);
        return previous;
    });
};

// The least steering within NEAR_BEST of the most steady lateral g from
// `speedKmh` with this gas (every run sliding → the least steering).
const best = (car: Car, speedKmh: number, gas: number): number => {
    const runs: { steering: number; g: number }[] = [];
    for (let i = 1; i * STEERING_STEP <= 1 + 1e-9; i++) {
        const steering = Math.round(i * STEERING_STEP * 100) / 100;
        runs.push({ steering, g: steadyG(car, speedKmh, gas, steering) });
    }
    const most = Math.max(...runs.map(run => run.g));
    return most > 0 ? runs.find(run => run.g >= NEAR_BEST * most)!.steering : STEERING_STEP;
};

// Mean |lateralG| over the last MEASURE_TICKS of HOLD_TICKS, 0 if the kart
// slid past MAX_BODY_SLIP_DEG on the way.
const steadyG = (car: Car, speedKmh: number, gas: number, steering: number): number => {
    const Kart = car.constructor as new (track: unknown) => Car;
    const kart = new Kart({ startPosition: { x: 0, y: 0 }, startAngle: 0 });
    kart.speed = speedKmh;  // rolling straight; the rear axle starts at road speed
    let sum = 0;
    for (let tick = 0; tick < HOLD_TICKS; tick++) {
        kart.controls = { forward: gas, backward: 0, steering, brake: 0, restart: false };
        kart.applyControls(DT);
        const bodySlipDeg = Math.abs(Math.atan2(kart.lateralSpeed, Math.max(kart.speed / 3.6, 0.1))) * 180 / Math.PI;
        if (bodySlipDeg > MAX_BODY_SLIP_DEG) return 0;
        if (tick >= HOLD_TICKS - MEASURE_TICKS) sum += Math.abs(kart.lateralG);
    }
    return sum / MEASURE_TICKS;
};
