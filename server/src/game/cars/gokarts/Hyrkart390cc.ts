import type { Track } from "../../tracks/Track";
import { Car, type DriveValues, type SlipValues } from "../Car";
import type { BrakeValues } from "../physics/brakes";
import { SODI_RENTAL_BRAKES } from "./sodiRentalBrakes";

const WHEEL_RADIUS_METERS = 0.1455; // rear Ø291 mm (Sodi RT8 / RT10 technical drawing)

// Sodi RT10 (RT8 until ~2023), Honda GX390 (390cc, 4-stroke) — the "Pro kart"
// at Karting Genk, Belgium (kartinggenk.be/en/karts-and-circuit: "Sodikart RT8,
// 390cc, 90 km/h, adjustable pedals, 55 karts"; the photo there and the 2025
// race rules say RT10 — same size and tyres, +3 kg). Plan
// .claude/tasks/kart-390cc.md. Sourced values marked; the rest copied from
// Hyrkart270cc (verified against Torslanda, .claude/tasks/torslanda-270cc-
// reference.md) until the Genk track can check them against real laps
// (Pro track 1360 m: fast amateurs 1:10.0–1:11.5).
export class Hyrkart390cc extends Car {
    public name = 'Hyrkart390cc';
    public lengthM = 1.865; // Sodi RT8 / RT10: 1865 × 1350 mm
    public widthM = 1.35;
    public brakes: BrakeValues = { ...SODI_RENTAL_BRAKES }; // rear disc brake, the rental values (estimates: sodiRentalBrakes.ts)
    public maxSpeed = 90; // km/h, the venue's figure
    public gripG = 1.45; // as Hyrkart270cc (Torslanda-verified); Genk runs "slicks provided by the organisation" — check against Genk's laps
    public steeringLock = 90; // degrees per side (steering wheel)
    public override steeringRate = 360; // °/s on the wheel: 0 → full lock in 0.25 s
    public override antiGasBrake = true; // Sodi RT10: "Anti gas brake system" (sodikart.com)
    public wheelLock = 32; // degrees per side, front wheels (estimate, as Hyrkart270cc)
    public wheelbaseMeters = 1.07; // estimate: Sodi's side drawing scales to ~1.04–1.07 (not published)
    public tyreWidthMeters: [number, number] = [0.114, 0.18]; // 10x4.50-5 / 11x7.10-5 (inferred from Sodi's Ø262 / Ø291 mm)
    public weight = 177.6; // kg without driver, WITH a full tank: Karting Genk's own figure (Reglement 6H / 10H 2023; Sodi: RT10 GX390 159 kg dry — the rest bumpers, head system, weight box)
    public driverKg = 75; // a fast driver (as Hyrkart270cc)
    public override slip: SlipValues = {
        massKg: this.weight + this.driverKg,
        rearShare: 0.415,      // as Hyrkart270cc (estimate)
        yawInertia: 55,        // as Hyrkart270cc (estimate)
        peakSlipDeg: 8,        // steering aids only (the tyre: frontTyreData)
        frontTyreData: true,   // front = tyre.frontKartTyre, as Hyrkart270cc
        slideGrip: 0.75,       // estimate
        rearTrackMeters: 1.175, // as Hyrkart270cc (not published)
        axleStiffness: 10,
        frontTrackMeters: 1.05, // as Hyrkart270cc (not published)
        jacking: 0.5,          // as Hyrkart270cc
        liftSeconds: 0.15,
        cgHeightMeters: 0.25,  // as Hyrkart270cc (estimate)
        loadSensitivity: -0.1,  // as Hyrkart270cc (estimate)
    };

    // Drivetrain: Honda GX390 (Honda Japan technical sheet, June 2022):
    // 8.7 kW net @ 3600, 26.5 Nm @ ~2650; the torque curve read off its chart
    // (±0.2 Nm; the chart's representative engine gives 8.5 kW at 3600 —
    // above it held at the 8.7 kW limit, no data for a de-governed GX390: an
    // estimate, as Hyrkart270cc). Chain straight from the crankshaft (no 2:1
    // reduction): 44/14 — Sodi's factory second-hand RT8 / RT10 GX390 listings
    // (14/44 most often; 12–15/44 seen) → 90 km/h at ~5160 rpm (de-governed:
    // governed, 3600 rpm, it would top out at ~63 km/h; Genk's own sprockets
    // unknown). Clutch: centrifugal (type and engagement not found).
    public drive: DriveValues = {
        torqueCurve: [[2000, 24.8], [2250, 26.1], [2500, 26.4], [3000, 26.1], [3250, 24.9], [3500, 23.4], [3600, 22.6]],
        powerW: 8_700,
        gearRatio: 44 / 14,
        efficiency: 0.92,        // as Hyrkart270cc (chain)
        wheelRadiusMeters: WHEEL_RADIUS_METERS,
        dragArea: 0.55,          // as Hyrkart270cc (upright driver, bumpers)
        rollingResistance: 0.02, // as Hyrkart270cc
        liftOffG: 0,             // centrifugal clutch: freewheels off the gas (estimate)
        liftOffFromKmh: 0,
    };

    constructor(track: Track) {
        super(track);
    }
}
