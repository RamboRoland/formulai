import type { SlipValues } from "../Car";

// A raised kerb under the wheels (.claude/tasks/kerbs-physics.md phase C;
// the scratch model of kart-parts.md, `physics-kerb.ts`): a kart has no
// suspension, so when a wheel stands higher on a kerb its rigid frame
// TWISTS. The twist (warp) = (zFL − zFR) / frontTrack − (zRL − zRR) /
// rearTrack (rad; + = left front up / left rear down) goes through three
// springs in series — the front tyres, the rear tyres and the frame — and
// its moment moves load DIAGONALLY, like caster jacking (loads.jackingTransfer):
// raising the left front loads the left front and the right rear, unloads
// the right front and the left rear; total load and pitch / roll moments
// unchanged (four-corner statics). Values (kart-parts-frontend-research.md):
// tyre radial stiffness 150 / 200 kN/m front / rear (Mikler 2019, Table 1),
// frame torsion 120 N·m/° (Horváth & Zelei 2024, one measured frame; no
// rental-frame data — an estimate for the rental karts). Grip on a kerb =
// the asphalt's (no factor; Robin 2026-12-13 "effects first") — research +
// sources: .personal/vector-tracks.md "Kerbs" → "Kerb grip vs asphalt".
export const KERB_TYRE_RATE_FRONT = 150000;   // N/m per tyre
export const KERB_TYRE_RATE_REAR = 200000;    // N/m per tyre
export const KERB_FRAME_NM_PER_DEG = 120;     // N·m per degree of twist

// Each wheel's load change (N; FL, FR, RL, RR) from the ground heights
// under them (m).
export function kerbWarpLoads(slip: SlipValues, zFL: number, zFR: number, zRL: number, zRR: number): { FL: number; FR: number; RL: number; RR: number } {
    const tf = slip.frontTrackMeters, tr = slip.rearTrackMeters;
    const warp = (zFL - zFR) / tf - (zRL - zRR) / tr;
    if (warp === 0) return { FL: 0, FR: 0, RL: 0, RR: 0 };
    const frame = KERB_FRAME_NM_PER_DEG * 180 / Math.PI;   // N·m per rad
    const compliance = 2 / (KERB_TYRE_RATE_FRONT * tf * tf) + 2 / (KERB_TYRE_RATE_REAR * tr * tr) + 1 / frame;
    const moment = warp / compliance;                     // N·m
    return { FL: moment / tf, FR: -moment / tf, RL: -moment / tr, RR: moment / tr };
}

// The same as the two numbers the load code takes (as jackingTransfer):
// N ONTO the inner front, N OFF the inner rear; inner = the side the front
// wheels point to (delta > 0 = right; straight → left, as the scratch).
export function kerbDiagonal(loads: { FL: number; FR: number; RL: number; RR: number }, delta: number): { innerFront: number; innerRear: number } {
    const right = delta > 0;
    return { innerFront: right ? loads.FR : loads.FL, innerRear: -(right ? loads.RR : loads.RL) };
}
