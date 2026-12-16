// The brakes (rear only, every kart): a hydraulic disc brake on the rear
// axle (plan .claude/tasks/kart-parts-brakes.md, Robin 2026-12-10). The
// driver's foot on the pedal → the master cylinder → the caliper pistons
// clamp the pads on the disc → a torque on the axle (rearAxle.spinStep: the
// brake only stops ω, never reverses it). The pad friction μ is the pad's at
// its working temperature, held there (Robin 2026-12-10: "have brakes at a
// constant optimal braking window" — no disc temperature, heating, cooling
// or fade; agents don't see temperatures), × Stribeck on the rubbing speed.
// New pads and discs always (no wear). Short math names (μ, ω): SYMBOLS.md.

// Pedal 1.0 = this foot force, the same driver in every kart (estimate:
// seated car drivers push 592 N (5th percentile) – 1241 N (median), Mortimer
// 1970 / HSRI HuF-6; a kart driver's foot rests on a pedal near the floor;
// no kart measurement found).
export const DRIVER_FOOT_FORCE = 800; // N

// Stribeck: the pads grip a little more the slower they rub. μ × (1 +
// STRIBECK_RISE × e^(−rubbing speed / STRIBECK_SPEED)): +5 % at the rental
// kart's 20 km/h (rubbing speed 2.75 m/s) vs its 80 km/h (11.0 m/s) — the
// centre of the 0–10 % the pad data shows (estimate; the shape and
// STRIBECK_SPEED, half the 80 km/h rubbing speed, are estimates too). At
// standstill (reverse) + 10.8 %.
const STRIBECK_SPEED = 5.5;          // m/s rubbing speed (estimate)
const STRIBECK_RISE = 0.05 / (Math.exp(-2.75 / STRIBECK_SPEED) - 1.05 * Math.exp(-11.0 / STRIBECK_SPEED)); // ≈ 0.108: solves g(2.75) = 1.05 × g(11.0)

// A kart's brake hardware (rear axle, one disc, one caliper). Estimates
// where nothing is published — sources: .claude/tasks/kart-parts-brakes.md.
export type BrakeValues = {
    pedalRatio: number;                   // pedal lever: force on the master cylinder ÷ foot force
    masterCylinderDiameters: number[];    // m, the master cylinder's pistons (pushed together)
    caliperPistonDiameters: number[];     // m, the caliper's pistons on ONE side of the disc (one pad)
    padRadiusMeters: number;              // the pads' mean radius on the disc (where the friction acts)
    padFriction: number;                  // the pad compound's μ at its working temperature
};

// Ferodo's kart pad Kart Attack KA (organic racing; maker chart "Mu vs
// Temperature", Ferodo Racing KART catalogue 2026 p. 5,
// ferodoracing.com/catalogues-brochures/download/4/kart-brake-pads): μ 0.39
// at 50–150 °C (0.40 at 200; read off the chart, ±0.01) — taken at the only
// measured kart rear-disc temperatures, 139–172 °C (Vroomkart 2016, FA kart,
// Viterbo, IR + logger; Robin 2026-12-10).
export const FERODO_KA = 0.39;

const pistonArea = (diameters: number[]): number => diameters.reduce((sum, d) => sum + Math.PI * d * d / 4, 0);

// The clamp force (N) on each side of the disc at the full pedal: foot ×
// pedal lever = the push on the master cylinder; the pressure it makes ×
// the caliper's piston area on one side (Pascal). Once per kart class.
export const fullClampForce = (brakes: BrakeValues): number =>
    DRIVER_FOOT_FORCE * brakes.pedalRatio * pistonArea(brakes.caliperPistonDiameters) / pistonArea(brakes.masterCylinderDiameters);

// Stribeck: × on the pad's μ at a rubbing speed (m/s; ω × padRadius).
export const stribeck = (rubbingSpeed: number): number => 1 + STRIBECK_RISE * Math.exp(-Math.abs(rubbingSpeed) / STRIBECK_SPEED);

// The brake torque on the axle (N·m): 2 pad faces × μ × Stribeck(rubbing
// speed) × clamp × pad radius. pedal 0..1, clampForce = fullClampForce,
// omega the axle's spin (rad/s; 0 = the static end).
// No pedal → no torque: the same ±0 the product gives (every other factor is
// finite and positive), without Stribeck's exp.
export const brakeTorque = (pedal: number, clampForce: number, brakes: BrakeValues, omega: number): number =>
    pedal === 0 ? pedal
        : 2 * brakes.padFriction * stribeck(omega * brakes.padRadiusMeters) * pedal * clampForce * brakes.padRadiusMeters;
