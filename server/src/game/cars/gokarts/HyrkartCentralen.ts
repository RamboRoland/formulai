import type { Track } from "../../tracks/Track";
import { Car, type DriveValues, type SlipValues } from "../Car";
import type { BrakeValues } from "../physics/brakes";
import { SODI_RENTAL_BRAKES } from "./sodiRentalBrakes";
import { gearRatioAt } from "../physics/drivetrain";

const WHEEL_RADIUS_METERS = 0.1455; // 11x7.10-5, Ø 291 mm (Sodi)

// Sodi RSX2 electric (IPM motor, 42 Nm, 48 V lithium) — the single-seat
// rental kart at Gokartcentralen, Göteborg (gokartcentralen.se/gokartarna:
// ~60 km/h, can reverse; the model is inferred from identical specs).
// Size and weight from Sodi (sodikart.com, RSX2); the rest are estimates
// (nothing published): .claude/tasks/tyre-slip-steering.md.
export class HyrkartCentralen extends Car {
    public name = 'HyrkartCentralen';
    public lengthM = 1.865;
    public widthM = 1.35;
    public brakes: BrakeValues = { ...SODI_RENTAL_BRAKES }; // rear disc brake, the rental values (estimates: sodiRentalBrakes.ts)
    public maxSpeed = 60; // km/h
    public gripG = 1.15; // g sideways, hard rental tyres (estimate 1.0–1.3; same tyres as Hyrkart270cc)
    public steeringLock = 90; // degrees per side (steering wheel)
    public override steeringRate = 360; // °/s on the wheel: 0 → full lock in 0.25 s
    public override antiGasBrake = true; // Sodi RSX2: "Anti gas brake system" (sodikart.com)
    public wheelLock = 32; // degrees per side, front wheels (estimate)
    public wheelbaseMeters = 1.04; // from Sodi's drawing
    public tyreWidthMeters: [number, number] = [0.114, 0.18]; // 10x4.50-5 / 11x7.10-5: 4.50" / 7.10" section width
    public weight = 186; // kg, with batteries, without driver
    public driverKg = 80;
    public override slip: SlipValues = {
        massKg: this.weight + this.driverKg,
        rearShare: 0.42,       // ~42 / 58 front / rear (battery low between the axles)
        yawInertia: 60,        // estimate 55–65
        peakSlipDeg: 8,        // estimate 6–10 (same tyres as Hyrkart270cc)
        slideGrip: 0.75,       // estimate
        rearTrackMeters: 1.125, // estimate 1.10–1.15
        axleStiffness: 10,
        frontTrackMeters: 1.05, // estimate (Ackermann, roll)
        jacking: 0.5,          // estimated, tuned against the braking-spin tests
        liftSeconds: 0.15,
        cgHeightMeters: 0.23,  // estimate: battery low, heaviest kart (0.32 m for 80 + 50 kg, Mihalić 2023)
        loadSensitivity: -0.1,  // estimate (no kart data; Milliken -0.12, FSAE -0.15; hard compound: less)
    };

    // Drivetrain: .claude/tasks/analog-pedals.md. 42 Nm from the venue;
    // the rest estimates (Sodi publishes none): power as the BSR R3 rental
    // e-kart (10 kW).
    public drive: DriveValues = {
        torqueNm: 42,
        powerW: 10_000,          // estimate (BSR R3: 10 kW nominal)
        gearRatio: gearRatioAt(4000, 60, WHEEL_RADIUS_METERS), // estimate: 4000 rpm motor at the 60 km/h limit
        efficiency: 0.95,        // estimate
        wheelRadiusMeters: WHEEL_RADIUS_METERS,
        dragArea: 0.55,          // estimate: upright driver, bumpers (racing kart 0.45, CFD)
        rollingResistance: 0.02, // estimate, hard rental tyres
        liftOffG: 0.1,           // regen, estimate
        liftOffFromKmh: 0,
    };

    constructor(track: Track) {
        super(track);
    }
}
