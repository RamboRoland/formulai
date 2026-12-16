import { Vector } from "../components/Vector";
import type { Track } from "../tracks/Track"
import type { ControlsState } from "../types";
import { fromMetersToPixels } from "../helper";
import { G } from "./physics/constants";
import { hypot } from "./physics/hypot";
import { clutchStep, startEngine } from "./physics/clutch";
import { axleDrive, drivePush, fullPull, governed, liftOffForce, type DriveValues } from "./physics/drivetrain";
import { airDrag } from "./physics/resistance";
import { brakeTorque, type BrakeValues } from "./physics/brakes";
import { axleSlip, newTmeasyLoad, peakGrip, slipSpeed, tmeasyForce, tmeasyLoad, wheelSlip, wheelSlipTan } from "./physics/tyre";
import { isLocked, outerBrakeMoment, rearAxleMoment, reverseBrake, slipRatio, spinStep, spoolForce } from "./physics/rearAxle";
import { axleLoads, innerRearLift, jackingTransfer, lag, TRANSFER_SECONDS } from "./physics/loads";
import { kartConstants } from "./physics/kartConstants";
import { kerbDiagonal, kerbWarpLoads } from "./physics/kerb";
import { carPointsAt } from "../engine/carBody";
import { frontWheels, steeringWheel, wheelAngleFrom } from "./physics/steering";
import { alongNose, integrate, kinematicBlend, SLIP_SUBSTEPS, steer, toDegrees, type Body } from "./physics/chassis";

// The rear wheels' TMeasy load parts (tyre.tmeasyLoad): scratch, filled and
// read within one substep (no allocation per substep).
const INNER_REAR_TYRE = newTmeasyLoad(), OUTER_REAR_TYRE = newTmeasyLoad();
// The four wheels' places (kerbDiagonalAt: [fx, fy, …] in, [x, y, …] px
// out): scratch, filled and read within one call.
const WHEEL_PLACES = [0, 0, 0, 0, 0, 0, 0, 0], WHEEL_POINTS = [0, 0, 0, 0, 0, 0, 0, 0];

// The physics, one module per part (physics/): tyre (slip + load → force:
// front Magic Formula, rear TMeasy combined slip, load sensitivity), loads
// (weight transfer, inner rear lift), rearAxle (the spool's spin, brake
// clamp, lock, spool and brake moments), drivetrain (engine, gearing,
// governor, lift-off), brakes (hydraulics, pad friction),
// resistance (rolling, air), steering (wheel, Ackermann), chassis (the body, substeps, low-speed blend, steer),
// kartConstants (what a kart works out from its own values, once per
// kart class). The
// Car holds the state and the order each tick. Short math names (m, vx,
// kappa, …): physics/SYMBOLS.md. Re-exported for older imports:
export { torqueAt, type DriveValues } from "./physics/drivetrain";

// Car.spawnId source, unique across all cars.
let spawnCounter = 0;

// A kart's values for tyre-slip steering (Car.slide). Estimates where
// nothing is published — sources: .claude/tasks/tyre-slip-steering.md.
export type SlipValues = {
    massKg: number;          // kart + driver (the kart files: weight + driverKg)
    rearShare: number;       // CoG → rear axle, share of the wheelbase (≈ front weight share)
    yawInertia: number;      // kg·m², kart + driver
    peakSlipDeg: number;     // front tyre slip angle of the most grip (tyre.magicFormula; with frontTyreData: the steering aids' estimate only — keyboard fallback, scripts' test drivers)
    frontTyreData?: boolean; // front tyre = tyre.frontKartTyre (fastest-lap data shape; peak kartConstants.frontPeakSlipDeg) instead of magicFormula(peakSlipDeg, slideGrip)
    slideGrip: number;       // grip left when fully sliding, share of the peak
    rearTrackMeters: number; // rear wheel centre to centre
    frontTrackMeters: number; // front wheel centre to centre (Ackermann, roll)
    axleStiffness: number;   // rear wheel grip along the wheel, per unit slip × wheel load
    // Caster / kingpin jacking: the share of the inner rear wheel's static
    // load the steering lifts off it at full lock (∝ sin of the wheel
    // angle). Estimated, tuned against the braking-spin tests
    // (.claude/tasks/braking-spin.md) — no kart data published.
    jacking: number;
    liftSeconds: number;     // how fast the chassis rolls onto / off the inner rear
    cgHeightMeters: number;  // CoG above the ground, kart + driver (weight transfer)
    // Tyre load sensitivity (Pacejka pDy2, ≤ 0): an axle's peak grip is
    // gripG × load × (1 + loadSensitivity × (load − static) / static) — a
    // tyre loaded more grips less per kg. Not set = 0 (grip ∝ load).
    loadSensitivity?: number;
};

export abstract class Car {
    // Class name, sent to the AI as GameState car.name.
    public abstract name: string;
    // Author-facing dimensions, in meters.
    // lengthM = along direction of travel (car front-to-back).
    // widthM  = across direction of travel.
    public abstract lengthM: number;
    public abstract widthM: number;
    // The rear brake's hardware (physics/brakes): pedal 1.0 = the driver's
    // DRIVER_FOOT_FORCE through it.
    public abstract brakes: BrakeValues;
    // Top speed (km/h): governor / speed limiter / rev limit.
    public abstract maxSpeed: number;
    // Tyre grip, in g of sideways acceleration: caps the turn rate at
    // gripG × 9.81 / speed, so the faster the car the less it can turn.
    public abstract gripG: number;
    public abstract drive: DriveValues;
    // Steering wheel, degrees per side (steering 1 = this far).
    public abstract steeringLock: number;
    // Front wheels, degrees per side (wheelAngle at steering 1).
    public abstract wheelLock: number;
    // Front to rear axle, metres.
    public abstract wheelbaseMeters: number;
    // Tyre tread width [front, rear], metres (the size code's section width;
    // tyre marks only).
    public abstract tyreWidthMeters: [number, number];
    // The kart without a driver, and the driver (kg): slip.massKg = their
    // sum (set in each kart file).
    public abstract weight: number;
    public abstract driverKg: number;
    // Steering wheel, degrees per second it can turn (a driver's hands);
    // not set → it jumps to controls.steering at once.
    public steeringRate?: number;
    // Anti gas/brake (Sodi's rental karts: "prevents the driver to
    // accelerate and to brake at the same time", sodikart.com feature page
    // "Anti gas brake system"; plan .claude/tasks/anti-gas-brake.md): any
    // brake > 0 gives the engine nothing — gas and reverse — as with the
    // pedal up (lift-off / regen act). The controls stay as sent (HUD,
    // incident logs show the foot). Not set → gas and brake act together.
    public antiGasBrake?: boolean;
    // Set → tyre-slip steering (slide; every kart has it); not set → steer
    // (.claude/tasks/tyre-slip-steering.md). steer also does reverse.
    public slip?: SlipValues;

    public x: number;
    public y: number;
    public angle: number;
    public speed: number = 0;
    public hasCollision: boolean = false;
    // Overwritten by GameEngine.tickPlayer each frame — initial length must
    // match RAY_ANGLE_OFFSETS in ~/engine/rays. Kept as a literal to avoid
    // a cars → engine import.
    public rays: number[] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    // Set by GameEngine.updateDirection each frame, against the track's
    // direction at the car (the centreline route). heading: direction of
    // travel — 1 the correct way, -1 the wrong way, 0 standing still or
    // blocked. facing: the nose points the correct way (within ±90°).
    // centerAngle: the nose vs the track's direction, degrees -180..180, + =
    // right of it (|centerAngle| < 90 ⇔ facing). The spawn faces the
    // direction of travel → 0 / true / 0.
    public heading: -1 | 0 | 1 = 0;
    public facing: boolean = true;
    public centerAngle = 0;
    // Set by applyControls each tick (held when the stage is completed), in
    // degrees, + = right. steeringAngle: the steering wheel (controls.steering
    // -1..1 × steeringLock). wheelAngle: the front wheels, following the
    // steering wheel by the ratio wheelLock / steeringLock.
    public steeringAngle: number = 0;
    public wheelAngle: number = 0;
    // Tyre-slip state (slide; 0 with steer): sideways speed (m/s) and turn
    // rate (rad/s), + = right; the inner rear wheel's share on the ground
    // (1 = down, 0 = lifted).
    public lateralSpeed: number = 0;
    public yawRate: number = 0;
    // Also from slide (0 with steer), for GameState: the tyres' side force
    // in g (+ = right, what an accelerometer reads), the force along the
    // nose in g (+ = speeding up, − = braking; gas / brake / coasting and
    // the front tyres' scrub), the share of each axle's grip in use (0–1)
    // and each axle's slip angle (radians, + = the axle moves to the right
    // of where its tyres point; the front's includes the steering).
    public lateralG: number = 0;
    public longitudinalG: number = 0;
    public gripFront: number = 0;
    public gripRear: number = 0;
    // Each front wheel's share of its own grip in use (Ackermann: the inner
    // one steers more; slide, last substep): tyreGrips.
    public gripFrontLeft: number = 0;
    public gripFrontRight: number = 0;
    public slipFront: number = 0;
    public slipRear: number = 0;
    // Share of the inner rear wheel's load still on it (1 = down, 0 = lifted;
    // slide). Public for the incident logs.
    // A raised kerb's frame twist this tick (N): onto the inner front / off the inner rear (physics/kerb.ts; 0 off the kerbs).
    public kerbInnerFront = 0;
    public kerbInnerRear = 0;
    public rearLift = 1;
    // Each axle's load ÷ its static load (weight transfer; 1 = standing,
    // < 1 = lighter; slide, last substep): scrub.
    public loadShareFront = 1;
    public loadShareRear = 1;
    // Each front wheel's load ÷ its static load, [inner, outer] (inner = the
    // side the wheels point to): the axle's share ± caster jacking's diagonal
    // transfer (loads.jackingTransfer; slide, last substep).
    public frontWheelShares: [number, number] = [1, 1];
    // Acceleration along the nose (m/s², + = forward; the actual one) the
    // axle loads follow, lagged by TRANSFER_SECONDS (slide; 0 with steer).
    private longAccel = 0;
    // The rear axle's spin (rad/s, both wheels: a spool; ≥ 0, slide) and
    // whether it is live (false → set to rolling when the slide starts).
    public wheelSpin = 0;
    private wheelSpinStarted = false;
    // The engine's own spin (rad/s at the crankshaft) and whether the
    // centrifugal clutch holds it to the axle (drive.clutch karts only;
    // physics/clutch; set when the slide starts).
    public engineSpin = 0;
    public clutchLocked = true;
    // The rear axle's slip ratio κ, last substep (− = braking, −1 = locked;
    // slide, 0 with steer).
    public slipRatio = 0;
    // The rear wheels are locked (κ ≤ −0.5, rearAxle.isLocked; slide, last
    // substep). Public for the incident logs, tyre marks.
    public rearLocked = false;
    public controls: ControlsState = {
        forward: 0,
        backward: 0,
        steering: 0,
        brake: 0,
        restart: false,
    }

    public track: Track;
    // New on every spawn (construction / reset). Rendering only: tells the
    // 3D view a wrecked car is back in one piece.
    public spawnId = ++spawnCounter;
    // Start grid box (0 = pole), set by GameEngine.assignGrid each stage.
    // reset() spawns in it, so a restart keeps it.
    public gridSlot = 0;

    constructor(track: Track) {
        this.track = track;

        this.x = this.track.startPosition.x;
        this.y = this.track.startPosition.y;
        this.angle = this.track.startAngle;
    }

    // Engine-facing dimensions, derived pixels.
    get lengthPx(): number { return fromMetersToPixels(this.lengthM); }
    get widthPx(): number { return fromMetersToPixels(this.widthM); }

    // Local-space bounding polygon (relative to car center, un-rotated).
    // Default = rectangle from length × width. Subclasses can override for
    // richer silhouettes (tapered front, hitbox cutouts).
    get bboxPolygon(): Vector[] {
        const halfLength = this.lengthPx / 2;
        const halfWidth = this.widthPx / 2;
        return [
            new Vector(-halfLength, -halfWidth),
            new Vector(+halfLength, -halfWidth),
            new Vector(+halfLength, +halfWidth),
            new Vector(-halfLength, +halfWidth),
        ];
    }

    // Where the tyres are, for drawing marks (px): [front track, rear track,
    // wheelbase, front tyre width, rear tyre width] (track = wheel centre to
    // centre; the wheelbase sits centred on the body).
    public wheels(): [number, number, number, number, number] {
        const front = this.slip?.frontTrackMeters ?? this.widthM * 0.8;
        const rear = this.slip?.rearTrackMeters ?? this.widthM * 0.8;
        return [front, rear, this.wheelbaseMeters, ...this.tyreWidthMeters]
            .map(meters => Math.round(fromMetersToPixels(meters) * 100) / 100) as [number, number, number, number, number];
    }

    // How much rubber each tyre scrubs off now, 0..1: [FL, FR, RR, RL]. Wear
    // ∝ force × distance slid (Archard): the share of the axle's grip in use
    // × its load against standing (weight transfer: braking unloads the
    // rear) × how far its contact patch slides per metre driven — rolling at
    // slip angle α: sin α; locked: all of it, at the sliding grip
    // (slideGrip). The inner rear × its share on the ground (lifted → none).
    // 0 without slide (reverse, blocked: grip and slips are 0).
    public scrub(): [number, number, number, number] {
        if (!this.slip) return [0, 0, 0, 0];
        const scrubbing = (grip: number, load: number, slipAngle: number) => Math.min(1, grip * load * Math.abs(Math.sin(slipAngle)));
        const front = scrubbing(this.gripFront, this.loadShareFront, this.slipFront);
        const rear = this.rearLocked
            ? Math.min(1, this.slip.slideGrip * this.loadShareRear)
            : scrubbing(this.gripRear, this.loadShareRear, this.slipRear);
        // The steering lifts the inner rear (caster jacking; roll alone only
        // past ~2 g, slide): wheels to the right → the right one.
        const right = this.wheelAngle > 0 ? rear * this.rearLift : rear;
        const left = this.wheelAngle < 0 ? rear * this.rearLift : rear;
        return [front, front, right, left].map(value => Math.round(value * 100) / 100) as [number, number, number, number];
    }

    // Each tyre's vertical load ÷ its static load: [FL, FR, RR, RL] (1 =
    // standing; slide, last substep). Front: the axle's share ± caster
    // jacking (frontWheelShares; inner = the side the wheels point to; no
    // roll transfer at the front). Rear: the lifted share of the
    // inner wheel's load (1 − rearLift) is on the outer one; inner = the
    // side the tyres push the kart to (lateralG, as rearAxleMoment's outer
    // brake) — the split drives the spool and outer-brake moments, the grip
    // takes half the axle per wheel. 1 without slide (reverse, blocked).
    public tyreLoads(): [number, number, number, number] {
        const [frontInner, frontOuter] = this.frontWheelShares;
        const frontRight = this.wheelAngle > 0 ? frontInner : this.wheelAngle < 0 ? frontOuter : frontInner;
        const frontLeft = this.wheelAngle < 0 ? frontInner : this.wheelAngle > 0 ? frontOuter : frontInner;
        const inner = this.loadShareRear * this.rearLift;
        const outer = this.loadShareRear * (2 - this.rearLift);
        const side = Math.sign(this.lateralG);
        const right = side > 0 ? inner : side < 0 ? outer : this.loadShareRear;
        const left = side < 0 ? inner : side > 0 ? outer : this.loadShareRear;
        return [frontLeft, frontRight, right, left];
    }

    // Each tyre's share of its grip budget in use: [FL, FR, RR, RL] (slide,
    // last substep). Front: each wheel its own (side force only, no front
    // brakes). Rear: braking, gas and turning together (one spool, half the
    // axle load each → both the same). 0 without slide (reverse, blocked).
    public tyreGrips(): [number, number, number, number] {
        return [this.gripFrontLeft, this.gripFrontRight, this.gripRear, this.gripRear];
    }

    // The brake (0..1) at which the rear wheels lock with the gas up
    // (rearAxle.lockingBrake: straight, worst case at top speed; 1 = never;
    // once per kart class, kartConstants).
    public brakeLock(): number {
        if (!this.slip) return 1;
        return kartConstants(this).brakeLock;
    }

    // The full pedal's deceleration (m/s²): its brake force ÷ the kart's
    // mass, at top speed (once per kart
    // class) — the scripts' braking plans (was brakeDeceleration / 3.6).
    public fullBrakeDeceleration(): number {
        return kartConstants(this).fullBrakeDeceleration;
    }

    // Reverse (and backing off from standstill): gas, reverse, brake and
    // coasting along the nose (speed, km/h) as forces, no tyre model
    // (Gillespie, Fundamentals of Vehicle Dynamics ch. 2–3). Pedals 0..1.
    // Gas and reverse: drivetrain; against the motion: resistance (rolling,
    // air), engine braking / regen and the brake (brakes.brakeTorque at the
    // static end, ω = 0 — no spin state in reverse — ÷ the wheel radius;
    // rearAxle.reverseBrake: at most what the rear tyres can stop, more
    // locks them) — never past
    // standing still (chassis.alongNose). Capped by drivetrain.governed.
    private longitudinal(deltaTimeSeconds: number): void {
        const drive = this.drive, slip = this.slip!, m = slip.massKg;
        const { gas, backward, brake } = this.pedals();
        const v = Math.abs(this.speed) / 3.6;
        const driveForce = drivePush(gas, backward, fullPull(drive, v)); // N, + = forward
        const constants = kartConstants(this);
        const brakeForce = brakeTorque(brake, constants.brakeClampForce, this.brakes, 0) / drive.wheelRadiusMeters;
        const braking = reverseBrake(liftOffForce(drive, v, gas, m) + brakeForce, constants.reverseBrakeMax, slip.slideGrip, v);
        const resistance = constants.rollingForce + airDrag(drive.dragArea, v) + braking;
        this.speed = governed(alongNose(this.speed, driveForce, resistance, m, deltaTimeSeconds), this.maxSpeed);
    }

    // Kinematic steering (chassis.steer): reverse, and karts without slip.
    protected steer(deltaTimeSeconds: number): void {
        steer(this, deltaTimeSeconds);
    }

    // Tyre-slip steering (dynamic bicycle model, karts with `slip`; forward
    // or standing): the car has a speed along the nose, a sideways speed
    // and a turn rate of its own. Per substep: the axle loads (loads, the
    // actual acceleration lagged), the front tyres' side force from their
    // slip angles (tyre.magicFormula, Ackermann), the rear axle's two wheels
    // (TMeasy combined slip, tyre.tmeasy: slip ratio κ from the axle's spin
    // + slip angle → Fx and Fy from ONE grip budget), the axle's spin
    // (rearAxle.spinStep: drive, brake, the tyres' Fx), its yaw moments
    // (spool, outer brake), then the body (chassis). Turning hands speed
    // over to lateralSpeed and the steered front tyres pull it back
    // (scrub), never below 0. GameEngine moves the car along speed +
    // lateralSpeed. Lock tipping point, lock vs turning / load / lift and
    // "a small slide costs speed" come out of the tyre + spin
    // (braking-strength.md 1c).
    protected slide(deltaTimeSeconds: number): void {
        const slip = this.slip!, drive = this.drive, m = slip.massKg;
        const L = this.wheelbaseMeters, wheelRadius = drive.wheelRadiusMeters;
        // The kart's own constants (once per kart class): a / b CoG → front
        // / rear axle, the static axle loads, the front tyre's curve, ...
        const constants = kartConstants(this);
        const { a, b, staticFront, staticRear, frontTyreForce } = constants;
        const loadSensitivity = slip.loadSensitivity ?? 0;
        const { gas, brake } = this.pedals();
        const delta = this.wheelAngle * Math.PI / 180;
        // The tick's front wheels (the wheel angle holds for the tick):
        // Ackermann angles (steering.frontWheels; [inner, outer], straight →
        // one wheel = the axle) with their cos / sin, each wheel's place
        // across the kart (m, + = right; inner = the side the wheels point
        // to), and caster jacking's transfer (loads.jackingTransfer).
        const frontWheelAngles = frontWheels(delta, L, slip.frontTrackMeters);
        const twoFrontWheels = frontWheelAngles.length > 1;
        const innerAngle = frontWheelAngles[0], outerAngle = twoFrontWheels ? frontWheelAngles[1] : 0;
        const innerCos = Math.cos(innerAngle), innerSin = Math.sin(innerAngle);
        const outerCos = Math.cos(outerAngle), outerSin = Math.sin(outerAngle);
        const innerAcross = twoFrontWheels ? 1 * Math.sign(delta) * slip.frontTrackMeters / 2 : 0;
        const outerAcross = twoFrontWheels ? -1 * Math.sign(delta) * slip.frontTrackMeters / 2 : 0;
        const frontWheelStatic = staticFront / frontWheelAngles.length;
        const jacking = jackingTransfer(slip, staticRear, delta, constants.sinWheelLock);
        const dt = deltaTimeSeconds / SLIP_SUBSTEPS;
        const body: Body = { vx: this.speed / 3.6, vy: this.lateralSpeed, r: this.yawRate, angle: this.angle * Math.PI / 180 };
        if (!this.wheelSpinStarted) {
            this.wheelSpin = Math.max(0, body.vx) / wheelRadius; this.wheelSpinStarted = true;
            if (drive.clutch) startEngine(this, drive, drive.clutch);
        }
        // A raised kerb under the wheels twists the frame → a diagonal load
        // change (physics/kerb.ts): N onto the inner front / off the inner rear.
        const kerb = this.kerbDiagonalAt(delta);
        this.kerbInnerFront = kerb.innerFront;
        this.kerbInnerRear = kerb.innerRear;
        for (let i = 0; i < SLIP_SUBSTEPS; i++) {
            const { front: loadFront, rear: loadRear } = axleLoads(staticFront, staticRear, m, this.longAccel, slip.cgHeightMeters, L);
            // Front: each wheel its own load — half the axle ± caster jacking's
            // diagonal transfer (inner +, outer −; loads.jackingTransfer, capped at
            // half the axle) — and its own peak (load sensitivity, tyre.peakGrip).
            const jackingFront = Math.max(-loadFront / 2, Math.min(loadFront / 2, jacking.front + kerb.innerFront));
            const innerFrontLoad = twoFrontWheels ? loadFront / 2 + jackingFront : loadFront;
            const outerFrontLoad = twoFrontWheels ? loadFront / 2 - jackingFront : 0;
            const innerFrontPeak = peakGrip(this.gripG, innerFrontLoad, frontWheelStatic, loadSensitivity);
            const outerFrontPeak = twoFrontWheels ? peakGrip(this.gripG, outerFrontLoad, frontWheelStatic, loadSensitivity) : 0;
            const frontPeak = twoFrontWheels ? 0 + innerFrontPeak + outerFrontPeak : 0 + innerFrontPeak;
            const rearWheelLoad = loadRear / 2; // each rear wheel's load (the inner one lifts: rearLift)
            this.rearLift = lag(this.rearLift, innerRearLift(slip, rearWheelLoad, this.lateralG, staticFront, staticRear, jacking.rear, constants.meanTrackMeters, kerb.innerRear), dt, slip.liftSeconds);
            // Front: each wheel's velocity in its own direction → slip angle
            // (Ackermann: each its own angle and its own grip).
            // vyFront: the front axle's sideways speed (m/s, + = right) — the
            // same at both wheels; along the nose each wheel has its own,
            // vx − r × its place across the kart: without it,
            // at big lock and low speed the two Ackermann wheels fight each
            // other — hidden while both carried the same load, not with caster
            // jacking's heavier inner front (step-out.md 6b, "Skovde").
            // Their side forces in the body: side (+ = right) and drag (the
            // scrub, slows the car).
            const vyFront = body.vy + a * body.r;
            // A front kart tyre takes tan α as it comes from the wheel's
            // velocity (frontTyreForceTan); α itself only for the output, on
            // the last substep.
            const tanForce = constants.frontTyreForceTan, last = i === SLIP_SUBSTEPS - 1;
            let innerAlpha = 0, innerSide: number;
            if (tanForce) {
                const tanAlpha = wheelSlipTan(body.vx - body.r * innerAcross, vyFront, innerCos, innerSin);
                innerSide = tanForce(-tanAlpha, innerFrontPeak);
                if (last) innerAlpha = Math.atan(tanAlpha);
            } else {
                innerAlpha = wheelSlip(body.vx - body.r * innerAcross, vyFront, innerCos, innerSin);
                innerSide = frontTyreForce(-innerAlpha, innerFrontPeak);
            }
            let frontSide = 0 + innerSide * innerCos, frontDrag = 0 + innerSide * innerSin;
            let outerAlpha = 0, outerSide = 0;
            if (twoFrontWheels) {
                if (tanForce) {
                    const tanAlpha = wheelSlipTan(body.vx - body.r * outerAcross, vyFront, outerCos, outerSin);
                    outerSide = tanForce(-tanAlpha, outerFrontPeak);
                    if (last) outerAlpha = Math.atan(tanAlpha);
                } else {
                    outerAlpha = wheelSlip(body.vx - body.r * outerAcross, vyFront, outerCos, outerSin);
                    outerSide = frontTyreForce(-outerAlpha, outerFrontPeak);
                }
                frontSide += outerSide * outerCos;
                frontDrag += outerSide * outerSin;
            }
            // Rear: two wheels on one axle spin, each at half the axle load
            // (load sensitivity per wheel; the lift doesn't move load between
            // them — rejected in braking-spin.md).
            const rearAcross = body.vy - b * body.r;
            const kappa = slipRatio(this.wheelSpin, wheelRadius, body.vx);
            // Each rear wheel its own load, peak and force (.claude/tasks/
            // kerbs-physics.md phase D; kart-parts.md scratch PERWHEEL): the
            // inner one carries `rearLift` of half the axle (roll + caster
            // jacking + a raised kerb's frame twist, innerRearLift), the outer
            // the rest — clamped so neither goes negative (a kerb can press the
            // inner one down: rearLift > 1). Its own peak = load sensitivity
            // (tyre.peakGrip); its own TMeasy force at the axle's slip. The
            // spool and the outer push stay as they are (step-out.md: a
            // per-wheel SPOOL was the harmful part).
            const sideSlip = -rearAcross / slipSpeed(body.vx);
            const innerShare = Math.max(0, Math.min(2, this.rearLift));
            const innerLoad = rearWheelLoad * innerShare, outerLoad = rearWheelLoad * (2 - innerShare);
            // Both wheels on the same load (the inner one fully down, rearLift
            // 1: driving straight) → the same peak and forces (the same
            // functions of the same numbers): the outer wheel's are the inner's.
            const sameLoad = innerLoad === outerLoad;
            const innerPeak = peakGrip(this.gripG, innerLoad, staticRear / 2, loadSensitivity);
            const outerPeak = sameLoad ? innerPeak : peakGrip(this.gripG, outerLoad, staticRear / 2, loadSensitivity);
            // Each wheel's load part once (tyre.tmeasyLoad), its force at κ
            // and at κ + a step (the slope below). tmeasyForce returns one
            // reused tuple: read each wheel's numbers at once.
            const innerTyre = tmeasyLoad(INNER_REAR_TYRE, innerLoad, innerPeak, slip.slideGrip);
            const outerTyre = sameLoad ? innerTyre : tmeasyLoad(OUTER_REAR_TYRE, outerLoad, outerPeak, slip.slideGrip);
            const innerForces = tmeasyForce(innerTyre, kappa, sideSlip);
            const innerFx = innerForces[0], innerFy = innerForces[1];
            let outerFx = innerFx, outerFy = innerFy;
            if (!sameLoad) {
                const outerForces = tmeasyForce(outerTyre, kappa, sideSlip);
                outerFx = outerForces[0]; outerFy = outerForces[1];
            }
            const Fx = innerFx + outerFx, rearSide = innerFy + outerFy, rearPeak = innerPeak + outerPeak;
            // The axle's spin is linearised with the tyres' LOCAL slope dFx/dκ
            // (the Jacobian a linearly implicit Euler step uses), at least 0:
            // past the peak the force falls and the wheel runs away — the
            // slope at κ = 0 there would act as extra axle inertia (2e / 2f).
            const kappaStep = 1e-3;
            const innerFxStepped = tmeasyForce(innerTyre, kappa + kappaStep, sideSlip)[0];
            const outerFxStepped = sameLoad ? innerFxStepped : tmeasyForce(outerTyre, kappa + kappaStep, sideSlip)[0];
            const longitudinalStiffness = Math.max(0, (innerFxStepped + outerFxStepped - Fx) / kappaStep);
            // Along the nose: rear tyres, front scrub, rolling + drag (only
            // while moving forward).
            const resistance = body.vx > 0 ? constants.rollingForce + airDrag(drive.dragArea, body.vx) : 0;
            const longitudinalAccel = (Fx - resistance - frontDrag) / m;
            // The axle's spin: drive (from ω: the engine sees the wheels),
            // brake + engine braking, the tyres' Fx; the kart's Δvx this
            // substep (explicit).
            const wheelSpeed = this.wheelSpin * wheelRadius;
            // The brake (physics/brakes): its torque at the axle's spin
            // now, as a force at the tyre.
            const discTorque = brakeTorque(brake, constants.brakeClampForce, this.brakes, this.wheelSpin);
            const brakingForce = discTorque / wheelRadius + liftOffForce(drive, wheelSpeed, gas, m);
            // A kart with a centrifugal clutch: its engine spins on its own
            // (physics/clutch); without: the drive straight on the axle.
            const dvx = (longitudinalAccel + body.vy * body.r) * dt;
            if (drive.clutch) clutchStep(this, drive, drive.clutch, constants.clutch!, gas, wheelSpeed >= this.maxSpeed / 3.6, dt, brakingForce, Fx, longitudinalStiffness, body.vx, dvx, wheelRadius);
            else this.wheelSpin = spinStep(this.wheelSpin, dt, axleDrive(drive, gas, wheelSpeed, this.maxSpeed), brakingForce, Fx, longitudinalStiffness, body.vx, dvx, wheelRadius, constants.axleInertia);
            const innerLoadMoved = 1 - this.rearLift;
            const spoolWheelForce = spoolForce(slip.axleStiffness, rearWheelLoad, body.r, slip.rearTrackMeters, body.vx, this.gripG, innerLoadMoved, this.rearLift);
            const outerBrake = outerBrakeMoment(-Fx, innerLoadMoved, slip.rearTrackMeters); // braking (−Fx > 0) against the turn, gas (Fx > 0) into it
            const axleMoment = rearAxleMoment(spoolWheelForce, slip.rearTrackMeters, frontSide + rearSide, outerBrake);
            this.lateralG = (frontSide + rearSide) / m / G; // also the next substep's roll (innerRearLift)
            // The outputs (GameState, HUD, tyre marks, incident logs): nothing
            // in the substeps reads them, so only the last substep's are set.
            if (i === SLIP_SUBSTEPS - 1) {
                this.loadShareFront = loadFront / staticFront;
                this.loadShareRear = loadRear / staticRear;
                this.frontWheelShares = twoFrontWheels
                    ? [innerFrontLoad / (staticFront / 2), outerFrontLoad / (staticFront / 2)]
                    : [this.loadShareFront, this.loadShareFront];
                this.slipFront = twoFrontWheels ? (0 + innerAlpha + outerAlpha) / 2 : (0 + innerAlpha) / 1;
                this.slipRear = axleSlip(rearAcross, body.vx);
                this.slipRatio = kappa;
                this.rearLocked = isLocked(kappa, body.vx);
                this.longitudinalG = longitudinalAccel / G;
                this.gripFront = frontPeak > 0 ? hypot(frontSide, frontDrag) / frontPeak : 0;
                this.gripRear = rearPeak > 0 ? hypot(Fx, rearSide) / rearPeak : 0;
                // Each front wheel: its side force ÷ its own peak (one wheel
                // straight = both).
                const innerGrip = innerFrontPeak > 0 ? Math.abs(innerSide) / innerFrontPeak : 0;
                const outerGrip = twoFrontWheels ? (outerFrontPeak > 0 ? Math.abs(outerSide) / outerFrontPeak : 0) : innerGrip;
                this.gripFrontRight = delta < 0 ? outerGrip : innerGrip;
                this.gripFrontLeft = delta < 0 ? innerGrip : outerGrip;
            }
            this.longAccel = lag(this.longAccel, longitudinalAccel, dt, TRANSFER_SECONDS);
            integrate(body, frontSide, rearSide, longitudinalAccel, axleMoment, a, b, m, slip.yawInertia, this.maxSpeed / 3.6, dt);
            kinematicBlend(body, delta, L, b, dt);
        }
        this.speed = body.vx * 3.6;
        this.lateralSpeed = body.vy;
        this.yawRate = body.r;
        this.angle = toDegrees(body.angle);
    }

    // No slide: blocked (collides where it stands) or steering kinematically.
    public stopSliding(): void {
        this.lateralSpeed = 0;
        this.yawRate = 0;
        this.rearLift = 1;
        this.loadShareFront = 1;
        this.loadShareRear = 1;
        this.frontWheelShares = [1, 1];
        this.longAccel = 0;
        this.lateralG = 0;
        this.longitudinalG = 0;
        this.gripFront = 0;
        this.gripRear = 0;
        this.gripFrontLeft = 0;
        this.gripFrontRight = 0;
        this.slipFront = 0;
        this.slipRear = 0;
        this.slipRatio = 0;
        this.rearLocked = false;
        this.wheelSpinStarted = false;
    }

    // Back to the start: in its grid box (gridSlot), facing the direction
    // of travel (Track.spawn), or at `spawn` (its CENTER + angle, e.g.
    // Track.randomSpawn). `x/y` is not the car's center (center = x +
    // widthPx/2, y + lengthPx/2), so convert.
    // The ground height (m) under each wheel — a raised kerb (Track.kerbHeightAt;
    // a track without that, e.g. a test stub: flat) — and the frame twist's
    // diagonal load from it (physics/kerb.ts). Wheels at ± half the wheelbase
    // and ± half their track from the box's centre (as Car.wheels()).
    private kerbDiagonalAt(delta: number): { innerFront: number; innerRear: number } {
        const slip = this.slip!;
        if (typeof this.track?.kerbHeightAt !== 'function') return { innerFront: 0, innerRear: 0 };
        const fx = this.wheelbaseMeters / this.lengthM;
        const rad = (this.angle * Math.PI) / 180, cos = Math.cos(rad), sin = Math.sin(rad); // one pose: carBody.carPoint's cos / sin once
        const widthM = this.widthM, places = WHEEL_PLACES;
        places[0] = fx; places[1] = -slip.frontTrackMeters / widthM;   // FL
        places[2] = fx; places[3] = slip.frontTrackMeters / widthM;    // FR
        places[4] = -fx; places[5] = -slip.rearTrackMeters / widthM;   // RL
        places[6] = -fx; places[7] = slip.rearTrackMeters / widthM;    // RR
        const p = carPointsAt(this, places, cos, sin, WHEEL_POINTS);
        const zFL = this.track.kerbHeightAt(p[0], p[1]), zFR = this.track.kerbHeightAt(p[2], p[3]);
        const zRL = this.track.kerbHeightAt(p[4], p[5]), zRR = this.track.kerbHeightAt(p[6], p[7]);
        if (zFL + zFR + zRL + zRR === 0) return { innerFront: 0, innerRear: 0 };
        return kerbDiagonal(kerbWarpLoads(slip, zFL, zFR, zRL, zRR), delta);
    }

    public reset(spawn: { x: number; y: number; angle: number } = this.track.spawn(this.lengthPx, this.gridSlot)): void {
        this.x = spawn.x - this.widthPx / 2;
        this.y = spawn.y - this.lengthPx / 2;
        this.speed = 0;
        this.angle = spawn.angle;
        this.hasCollision = false;
        this.rays = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        this.heading = 0;
        this.facing = true;
        this.centerAngle = 0;
        this.steeringAngle = 0;
        this.wheelAngle = 0;
        this.stopSliding();
        this.spawnId = ++spawnCounter;
    }

    // The pedals the engine and brake get: the controls, with gas and
    // reverse cut while braking on an antiGasBrake kart.
    private pedals(): { gas: number; backward: number; brake: number } {
        const { forward, backward, brake } = this.controls;
        const cut = !!this.antiGasBrake && brake > 0;
        return { gas: cut ? 0 : forward, backward: cut ? 0 : backward, brake };
    }

    public applyControls(deltaTimeSeconds: number): void {
        // Forward (or standing, not backing out): slide (the rear tyres'
        // forces). Otherwise reverse: longitudinal + steer.
        const controls = this.controls;
        const sliding = !!this.slip && (this.speed > 0 || (this.speed === 0 && !(controls.backward > 0 && !(controls.forward > 0))));
        if (!sliding) this.longitudinal(deltaTimeSeconds);

        // controls.steering (-1..1) → the steering wheel and front wheels,
        // degrees (steering.steeringWheel: at most steeringRate).
        this.steeringAngle = steeringWheel(this.steeringAngle, this.controls.steering, this.steeringLock, this.steeringRate, deltaTimeSeconds);
        this.wheelAngle = wheelAngleFrom(this.steeringAngle, this.wheelLock, this.steeringLock);
        // Reverse stays kinematic (the real karts have no reverse gear; it
        // only backs up from standstill — no slide, no spin).
        if (sliding) {
            this.slide(deltaTimeSeconds);
        } else {
            this.stopSliding();
            this.steer(deltaTimeSeconds);
        }
    }
}
