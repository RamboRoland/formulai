import { torqueAt, type DriveValues } from "./drivetrain";
import { AXLE_INERTIA, axleInertia, spinStep } from "./rearAxle";

// The engine and its centrifugal clutch (.claude/tasks/kart-parts.md,
// "Next part: the engine"). The engine spins on
// its own (engineSpin, rad/s at the crankshaft); the clutch's shoes fly out
// with the ENGINE's speed: no grip below engageRpm, rising with the square of
// the speed (centrifugal force) to the engine's full torque at lockRpm.
// Honda GX Series brochure 2022 (the 2:1 reduction with a centrifugal
// clutch, as on the Sodi SR5): "Clutch engagement occurs at 1800 rpm and
// clutch lock occurs at 2200". Locked: engine = axle × gearRatio (one
// inertia, rearAxle.axleInertia); slipping: the clutch passes its capacity,
// the engine and the axle each spin on their own.

export type ClutchValues = {
    engageRpm: number; // the shoes start to grab (rpm)
    lockRpm: number;   // they hold the engine's full torque (rpm)
    idleRpm: number;   // the engine idles here with the gas up (rpm)
    frictionNm: number; // the engine's friction + pumping drag with the throttle closed (N·m)
};

const RAD_PER_RPM = 2 * Math.PI / 60;
// Idle: the carburettor's idle opening holds idleRpm — a little throttle
// that grows as the engine falls below it, full at IDLE_BAND rpm under
// (estimate: just enough to keep it running).
const IDLE_BAND = 200;

// The engine's torque (N·m at the crankshaft) at engineSpin (rad/s): the
// throttle (gas, or the idle opening, whichever is more; 0 at the governor /
// limiter) × the maker's NET curve (friction already taken out), at most its
// power; with the throttle closed its friction + pumping drag instead
// (frictionNm: throttle × net − (1 − throttle) × friction, so full gas is the
// maker's curve). Not spinning → no drag.
export const engineTorque = (drive: DriveValues, clutch: ClutchValues, gas: number, engineSpin: number, governed: boolean): number => {
    const rpm = engineSpin / RAD_PER_RPM;
    const curve = drive.torqueCurve ? torqueAt(drive.torqueCurve, rpm) : drive.torqueNm!;
    const available = Math.min(curve, drive.powerW / Math.max(engineSpin, 1));
    const idle = Math.max(0, Math.min(1, (clutch.idleRpm - rpm) / IDLE_BAND));
    const throttle = governed ? 0 : Math.max(gas, idle);
    return throttle * available - (engineSpin > 0 ? (1 - throttle) * clutch.frictionNm : 0);
};

// What a kart's clutch works out from its own values alone (once per kart
// class, kartConstants): ω_engage (rad/s) and its square, lock² − engage²,
// the engine's torque at lockRpm, and the locked inertia (the axle + the
// engine through the gearing, rearAxle.axleInertia).
export type ClutchConstants = { engage: number; engageSquared: number; range: number; atLock: number; lockedInertia: number };
export const clutchConstants = (drive: DriveValues, clutch: ClutchValues): ClutchConstants => {
    const engage = clutch.engageRpm * RAD_PER_RPM, lock = clutch.lockRpm * RAD_PER_RPM;
    return {
        engage, engageSquared: engage * engage, range: lock * lock - engage * engage,
        atLock: drive.torqueCurve ? torqueAt(drive.torqueCurve, clutch.lockRpm) : drive.torqueNm!,
        lockedInertia: axleInertia(drive),
    };
};

// What the clutch can pass (N·m) at engineSpin: 0 below engageRpm, ∝ (ω² −
// ω_engage²) above, the engine's torque at lockRpm there (so locked from
// lockRpm on at full gas).
export const clutchCapacity = (parts: ClutchConstants, engineSpin: number): number => {
    if (engineSpin <= parts.engage) return 0;
    return parts.atLock * (engineSpin * engineSpin - parts.engageSquared) / parts.range;
};

export const idleSpin = (clutch: ClutchValues): number => clutch.idleRpm * RAD_PER_RPM;

// What the clutch step moves: the axle's spin, the engine's spin (rad/s)
// and whether the clutch holds them together (Car's fields).
export type EngineAxle = { wheelSpin: number; engineSpin: number; clutchLocked: boolean };

// One substep of the engine and the axle through the clutch (Car.slide):
// locked = engine and axle as one (the engine's torque through the gearing,
// both inertias: rearAxle.axleInertia) while the clutch can pass what that
// takes; else slipping = the clutch's capacity against the slip, each side
// on its own (the engine: I·ω̇ = torque − passed); the slip closing with the
// shoes grabbing → locked again. brake, Fx, longitudinalStiffness, vx, dvx:
// as rearAxle.spinStep; governed: the governor / limiter cuts the throttle.
// parts: the kart's clutchConstants.
export const clutchStep = (state: EngineAxle, drive: DriveValues, clutch: ClutchValues, parts: ClutchConstants, gas: number, governed: boolean, dt: number,
    brake: number, Fx: number, longitudinalStiffness: number, vx: number, dvx: number, wheelRadius: number): void => {
    const ratio = drive.gearRatio, engineInertia = drive.engineInertia ?? 0;
    const torque = engineTorque(drive, clutch, gas, state.engineSpin, governed);
    const capacity = clutchCapacity(parts, state.engineSpin);
    const toTyre = ratio * drive.efficiency / wheelRadius; // N at the tyre per N·m at the crank
    let locked = state.clutchLocked;
    if (locked) {
        const spin = spinStep(state.wheelSpin, dt, torque * toTyre, brake, Fx, longitudinalStiffness, vx, dvx, wheelRadius, parts.lockedInertia);
        const through = torque - engineInertia * ratio * (spin - state.wheelSpin) / dt; // what the clutch must pass
        if (Math.abs(through) <= capacity) { state.wheelSpin = spin; state.engineSpin = spin * ratio; }
        else locked = false;
    }
    if (!locked) {
        // + = the engine turns faster than the axle (it drives); just let go
        // (equal speeds) → the way the engine's torque pushes
        const slipDirection = Math.sign(state.engineSpin - state.wheelSpin * ratio) || Math.sign(torque);
        const passed = capacity * slipDirection;
        const spin = spinStep(state.wheelSpin, dt, passed * toTyre, brake, Fx, longitudinalStiffness, vx, dvx, wheelRadius, AXLE_INERTIA);
        const engine = Math.max(0, state.engineSpin + dt * (torque - passed) / Math.max(engineInertia, 1e-3));
        if (capacity > 0 && slipDirection !== 0 && Math.sign(engine - spin * ratio) === -slipDirection) { locked = true; state.engineSpin = spin * ratio; }
        else state.engineSpin = engine;
        state.wheelSpin = spin;
    }
    state.clutchLocked = locked;
};

// The engine's spin when the slide starts (rad/s): at least idle; the clutch
// locked only if the axle already turns the engine faster than that.
export const startEngine = (state: EngineAxle, drive: DriveValues, clutch: ClutchValues): void => {
    state.engineSpin = Math.max(idleSpin(clutch), state.wheelSpin * drive.gearRatio);
    state.clutchLocked = state.engineSpin <= state.wheelSpin * drive.gearRatio;
};
