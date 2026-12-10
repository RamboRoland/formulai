import { FERODO_KA, type BrakeValues } from "../physics/brakes";

// The rental karts' rear brake (Hyrkart270cc, Hyrkart390cc, HyrkartCentralen
// share it; each kart file copies it — `{ ...SODI_RENTAL_BRAKES }`, so a
// script can change one kart's). Plan .claude/tasks/kart-parts-brakes.md
// (step 1 + step 2 spec, 2026-12-10). The rental karts' brake hardware
// isn't published: the values are TEKNEEX F15's (Sodi's RACING karts —
// Furia 950, Sigma), borrowed; the layout and the rest are estimates.
export const SODI_RENTAL_BRAKES: BrakeValues = {
    pedalRatio: 3,                        // estimate (kart forums 2–3:1, cars 4–7:1)
    masterCylinderDiameters: [0.019],     // TEKNEEX F15 master Ø19 (borrowed)
    caliperPistonDiameters: [0.025, 0.025], // TEKNEEX F15 2 × Ø25; PER SIDE is a layout estimate
    padRadiusMeters: 0.072,               // estimate (TEKNEEX F15 Ø175 vented disc, borrowed; pad ~30 mm tall)
    padFriction: FERODO_KA,               // Ferodo Kart Attack KA at working temperature (maker chart; Robin 2026-12-10); the rental karts' own pads unknown (a dealer lists a sintered 'Typ 205 Rental' for the RT8)
};
