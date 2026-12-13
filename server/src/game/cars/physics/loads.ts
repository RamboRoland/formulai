import type { SlipValues } from "../Car";
import { G } from "./constants";

// The axle and wheel loads (N) the tyres grip with (Car.slide): weight
// transfer, the inner rear wheel's lift (load sensitivity: tyre.peakGrip).
// Short math names (m, a / b, L, delta, …): SYMBOLS.md.

// Weight transfer: the axle loads follow the acceleration along the nose
// this much later (s) — a kart has no suspension, but its frame flexes;
// an instant shift feeds back on itself and destabilises.
export const TRANSFER_SECONDS = 0.08;

// Standing still: each axle's share of the weight by the CoG's place (a =
// CoG → front axle, b = CoG → rear axle, L = wheelbase, m).
export const staticLoads = (massKg: number, a: number, b: number, L: number): { front: number; rear: number } =>
    ({ front: massKg * G * b / L, rear: massKg * G * a / L });

// The acceleration along the nose moves load between the axles — m × a ×
// cgHeight / wheelbase (Beckman, The Physics of Racing 1). longAccel = the
// ACTUAL acceleration (tyres, drag, rolling, front scrub; no cap, braking-strength.md 1f),
// already lagged (lag, TRANSFER_SECONDS): braking unloads the rear, so
// turning hard on the brake brings it round. Never below 0.
export const axleLoads = (staticFront: number, staticRear: number, massKg: number, longAccel: number,
    cgHeightMeters: number, L: number): { front: number; rear: number } => {
    const loadShift = massKg * longAccel * cgHeightMeters / L; // + = onto the rear
    return { front: Math.max(0, staticFront - loadShift), rear: Math.max(0, staticRear + loadShift) };
};

// Inner rear wheel lift (no suspension: the frame flexes): the share of
// the inner rear wheel's load (`rearWheelLoad`: each rear wheel's, N) still on it, 1 = down, 0 =
// lifted. Roll moves side force × cgHeight / mean track across the kart,
// the rear its static share; the steering's caster jacking adds `jacking`
// of the wheel's static load at full lock (delta = front wheel angle,
// rad). Lifted when the two take all the inner wheel's load (lateralG of
// the last substep; braking unloads the rear → it lifts sooner). Roll
// alone lifts it fully only past ~2 g (partly before: ~0.42 of the load
// moved per g on the rental karts, braking-strength 2f): in a kart the steering does it, in slow
// corners (Lot & Dal Bianco 2016; frame study,
// real.mtak.hu/209612/1/article-p66.pdf). The chassis rolls onto it over
// liftSeconds (lag). `extraRear` (N) = more taken off the inner rear: a
// raised kerb's frame twist (physics/kerb.ts; − = pressed on).
export const innerRearLift = (slip: SlipValues, rearWheelLoad: number, lateralG: number, staticFront: number, staticRear: number,
    delta: number, sinWheelLock: number, meanTrackMeters: number, extraRear = 0): number => {
    const rollLoadTransfer = Math.abs(lateralG) * slip.massKg * G * slip.cgHeightMeters / meanTrackMeters;
    const jackingLoad = jackingTransfer(slip, staticRear, delta, sinWheelLock).rear + extraRear;
    return rearWheelLoad > 0 ? Math.max(0, 1 - (rollLoadTransfer * staticRear / (staticFront + staticRear) + jackingLoad) / rearWheelLoad) : 0;
};

// Caster jacking's load transfer (N), DIAGONAL (.claude/tasks/step-out.md,
// "Diagonal jacking"): steering presses the inner front down and lifts the
// outer front; on a stiff frame on four tyres, with the total load and the
// pitch and roll moments unchanged, the only possible change is the
// diagonal pattern — inner front +front, outer front −front, inner rear
// −rear, outer rear +rear — with equal roll moments: front × frontTrack =
// rear × rearTrack (four-corner statics). Size: `jacking` of a rear
// wheel's static load off the inner rear at full lock, ∝ sin|delta|
// (calibrated, 0.5 on the rental karts; from caster geometry: ~0.2–0.3 with a
// measured frame twist stiffness, ~0.47 with fastest-lap's kart model —
// .claude/tasks/kart-parts-frontend-research.md). The front part matters: the
// uneven front loads lose a little total grip through load sensitivity
// (step-out.md 6e). The caller caps the front part at half the front axle
// load (Car.slide).
export const jackingTransfer = (slip: SlipValues, staticRear: number, delta: number, sinWheelLock: number): { front: number; rear: number } => {
    const rear = staticRear / 2 * slip.jacking * Math.sin(Math.abs(delta)) / sinWheelLock;
    return { front: rear * slip.rearTrackMeters / slip.frontTrackMeters, rear };
};

// A value following its target over `seconds` (first-order lag, step dt).
export const lag = (value: number, target: number, dt: number, seconds: number): number =>
    value + (target - value) * Math.min(1, dt / seconds);
