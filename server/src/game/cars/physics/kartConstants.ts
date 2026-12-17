import type { Car } from "../Car";
import { staticLoads } from "./loads";
import { brakeTorque, fullClampForce } from "./brakes";
import { axleInertia, lockingBrake, rearBrakeLimit, straightBrakingLimit } from "./rearAxle";
import { clutchConstants, type ClutchConstants } from "./clutch";
import { rollingForce } from "./resistance";
import { frontKartTyre, magicFormula } from "./tyre";

// Everything a kart's physics works out from its own values alone (no
// state, no controls): computed ONCE per kart class, the first time a kart
// of that class asks, then reused by every kart of the class for the life
// of the process — a deploy starts a new one (Robin 2026-11-14: "static
// values calculated once and then used per build"; plan
// .claude/tasks/kart-values.md). Short math names (a, b, L, m): SYMBOLS.md.
//
// A kart's values must not change after the first kart of its class is
// built — a script that tries values builds its own class for each
// (scripts/sensitivity.ts).
export type KartConstants = {
    a: number;                   // CoG → front axle (m)
    b: number;                   // CoG → rear axle (m)
    staticFront: number;         // front axle load standing (N)
    staticRear: number;          // rear axle load standing (N)
    frontTyreForce: (alpha: number, peakForce: number) => number; // tyre.frontKartTyre (slip.frontTyreData) at the kart's grip + static front wheel load, else tyre.magicFormula
    frontTyreForceTan: ((tanAlpha: number, peakForce: number) => number) | null; // the same from tan α (frontKartTyre only; null = magicFormula)
    frontPeakSlipDeg: number;    // its peak's slip angle (°; the keyboard aid's fallback, the lap bot)
    rollingForce: number;        // Crr·m·g (N)
    sinWheelLock: number;        // sin of the full-lock wheel angle (loads.innerRearLift)
    meanTrackMeters: number;     // (rear + front track) / 2 (roll, loads.innerRearLift)
    brakeLock: number;           // rearAxle.lockingBrake, the lowest over the speeds (Car.brakeLock)
    maxStraightBraking: number;  // rearAxle.straightBrakingLimit, the lowest over the same speeds (m/s²; GET /api/karts)
    brakeClampForce: number;     // brakes.fullClampForce: each side of the disc at the full pedal (N)
    fullBrakeDeceleration: number; // the full pedal's brake force ÷ m (m/s²; at top speed — the scripts' braking plans)
    reverseBrakeMax: number;     // rearAxle.rearBrakeLimit × m (N, Car.longitudinal)
    axleInertia: number;         // rearAxle.axleInertia (kg·m²; the axle's spin, Car.slide)
    clutch?: ClutchConstants;    // clutch.clutchConstants (drive.clutch karts; clutch.clutchStep)
};

const byClass = new Map<Function, KartConstants>();

export const kartConstants = (car: Car): KartConstants => {
    let constants = byClass.get(car.constructor);
    if (!constants) {
        constants = compute(car);
        byClass.set(car.constructor, constants);
    }
    return constants;
};

const compute = (car: Car): KartConstants => {
    const slip = car.slip!, drive = car.drive, m = slip.massKg, L = car.wheelbaseMeters;
    const b = L * slip.rearShare, a = L - b;
    const clampForce = fullClampForce(car.brakes);
    const { front: staticFront, rear: staticRear } = staticLoads(m, a, b, L);
    const front: { force: (alpha: number, peakForce: number) => number; forceTan?: (tanAlpha: number, peakForce: number) => number; peakSlipDeg: number } = slip.frontTyreData ? frontKartTyre(car.gripG, staticFront / 2)
        : { force: magicFormula(slip.peakSlipDeg, slip.slideGrip), peakSlipDeg: slip.peakSlipDeg };
    return {
        a, b, staticFront, staticRear,
        frontTyreForce: front.force,
        frontTyreForceTan: front.forceTan ?? null,
        frontPeakSlipDeg: front.peakSlipDeg,
        rollingForce: rollingForce(drive.rollingResistance, m),
        sinWheelLock: Math.sin(car.wheelLock * Math.PI / 180),
        meanTrackMeters: (slip.rearTrackMeters + slip.frontTrackMeters) / 2,
        brakeLock: lockLowest(car, clampForce),
        maxStraightBraking: Math.min(...lockSpeeds(car).map(kmh =>
            straightBrakingLimit(slip, drive, car.gripG, L, kmh / 3.6).deceleration)),
        brakeClampForce: clampForce,
        fullBrakeDeceleration: brakeTorque(1, clampForce, car.brakes, car.maxSpeed / 3.6 / drive.wheelRadiusMeters) / drive.wheelRadiusMeters / m,
        reverseBrakeMax: rearBrakeLimit(car.gripG, 1 - slip.rearShare, slip.cgHeightMeters / L) * m,
        axleInertia: axleInertia(drive),
        clutch: drive.clutch ? clutchConstants(drive, drive.clutch) : undefined,
    };
};

// Car.brakeLock: the lowest lock pedal from 5 km/h to top speed (every 5
// km/h + top), rolling (ω = v / r) — the
// top speed's drag moves load forward, the slower disc's pads grip more
// (Stribeck): the worst case can sit at either end.
const LOCK_SPEED_STEP_KMH = 5;
const lockSpeeds = (car: Car): number[] => {
    const speeds: number[] = [];
    for (let kmh = LOCK_SPEED_STEP_KMH; kmh < car.maxSpeed; kmh += LOCK_SPEED_STEP_KMH) speeds.push(kmh);
    speeds.push(car.maxSpeed);
    return speeds;
};
const lockLowest = (car: Car, clampForce: number): number => {
    const slip = car.slip!, drive = car.drive, wheelRadius = drive.wheelRadiusMeters;
    return Math.min(...lockSpeeds(car).map(kmh => {
        const v = kmh / 3.6;
        const fullTorque = brakeTorque(1, clampForce, car.brakes, v / wheelRadius);
        return lockingBrake(slip, drive, car.gripG, car.wheelbaseMeters, v, fullTorque);
    }));
};
