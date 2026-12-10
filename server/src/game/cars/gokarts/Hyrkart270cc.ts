import type { Track } from "../../tracks/Track";
import { Car, type DriveValues, type SlipValues } from "../Car";
import type { BrakeValues } from "../physics/brakes";
import { SODI_RENTAL_BRAKES } from "./sodiRentalBrakes";

const WHEEL_RADIUS_METERS = 0.1455; // 11x7.10-5, Ø 291 mm

// Caroli Hammerhead, Honda GX270 (9 hp) — the outdoor rental kart at
// Göteborgs Gokartcenter, Torslanda (gokart.se/utomhus, carolimotor.com)
// until ~2023; since then 20 Sodi SR5 with a 9 hp Honda (gokart.se/information,
// 2023-10). Gearing below from the SR5.
// Size from Caroli, weight from Sodi (SR5); the rest are estimates (nothing published):
// .claude/tasks/tyre-slip-steering.md.
export class Hyrkart270cc extends Car {
    public name = 'Hyrkart270cc';
    public lengthM = 1.95;
    public widthM = 1.35;
    public brakes: BrakeValues = { ...SODI_RENTAL_BRAKES }; // rear disc brake, the rental values (estimates: sodiRentalBrakes.ts)
    public maxSpeed = 80; // km/h
    public gripG = 1.45; // g sideways, hard rental tyres → ~1.36–1.4 g steady (2026-12-09, .claude/tasks/racing-line-bot.md): set from real lap times (Robin + a 2022 video: 59 s, splits match; venue best 58.0 s, gokart.se) — the line bot laps Torslanda GP in 59.8 s (lap-time line + kerbs ≈ 58.9). Clean in the braking suite with the data front tyre (tyre.frontKartTyre: an overdriven kart pushes); with the old front (96 % grip at 13° slip) 1.45 spun, 1.3 was the limit. Published range for rental tyres 1.0–1.5
    public steeringLock = 90; // degrees per side (steering wheel)
    public override steeringRate = 360; // °/s on the wheel: 0 → full lock in 0.25 s
    public override antiGasBrake = true; // Sodi SR5: "Anti gas brake system" (sodikart.com)
    public wheelLock = 32; // degrees per side, front wheels (estimate: inner 35–40, outer 25–30)
    public wheelbaseMeters = 1.07; // estimate 1.04–1.10
    public tyreWidthMeters: [number, number] = [0.114, 0.18]; // 10x4.50-5 / 11x7.10-5: 4.50" / 7.10" section width
    public weight = 153 + 4.5; // kg without driver, WITH a full tank (Robin 2026-12-09: every kart as driven): Sodi SR5 GX270 153 kg dry (sodikart.com; was Caroli's 150 until 2026-12-09) + GX270 6.1 L tank × 0.74 kg/L
    public driverKg = 75; // a fast driver (estimate, 65–85; series minimums 85–90 kg include ballast)
    public override slip: SlipValues = {
        massKg: this.weight + this.driverKg,
        rearShare: 0.415,      // ~41.5 / 58.5 front / rear
        yawInertia: 55,        // estimate 40–70
        peakSlipDeg: 8,        // estimate 6–10; steering aids only (the tyre: frontTyreData)
        frontTyreData: true,   // front = tyre.frontKartTyre (peak ~4.9°): an overdriven kart pushes (2026-12-09)
        slideGrip: 0.75,       // estimate
        rearTrackMeters: 1.175, // estimate 1.15–1.20
        axleStiffness: 10,
        frontTrackMeters: 1.05, // estimate (Ackermann, roll)
        jacking: 0.5,          // estimated, tuned against the braking-spin tests
        liftSeconds: 0.15,
        cgHeightMeters: 0.25,  // estimate: 150 kg kart + driver (0.32 m for 80 + 50 kg, Mihalić 2023)
        loadSensitivity: -0.1,  // estimate (no kart data; Milliken -0.12, FSAE -0.15; hard compound: less)
    };

    // Drivetrain: .claude/tasks/analog-pedals.md. Honda GX270 brochure
    // (6.3 kW net @ 3600, 19.1 Nm @ 2500); ratio = the Sodi SR5's (80 km/h
    // ≈ 5500 rpm; was an estimate of 4500 rpm until 2026-12-09; 80 km/h is
    // the venue's top speed, Robin has driven it). Torque curve: Honda's GX270 net
    // torque chart (engines.honda.com, curves/gx270.gif), 2000–3600 rpm;
    // above it the 6.3 kW limit (.claude/tasks/torque-curve.md; no source
    // for a de-governed GX270 above 3600 rpm — held flat, an estimate).
    public drive: DriveValues = {
        torqueCurve: [[2000, 18.6], [2500, 19.1], [3000, 18.5], [3500, 17.2], [3600, 16.8]],
        powerW: 6_300,
        gearRatio: 2 * 51 / 27,  // Sodi SR5 GX270: Honda's 2:1 reduction (wet centrifugal clutch) + 27/51 belt (sodikart.com second-hand SR5 OC1975) → 80 km/h at ~5500 rpm (de-governed: a governed GX270, 3850 rpm, would top out at ~55 km/h)
        efficiency: 0.92,        // estimate: chain 95–97 % × clutch + bearings
        wheelRadiusMeters: WHEEL_RADIUS_METERS,
        dragArea: 0.55,          // estimate: upright driver, bumpers (racing kart 0.45, CFD)
        rollingResistance: 0.02, // estimate, hard rental tyres
        liftOffG: 0,             // centrifugal clutch: freewheels off the gas (estimate)
        liftOffFromKmh: 0,
    };

    constructor(track: Track) {
        super(track);
    }
}
