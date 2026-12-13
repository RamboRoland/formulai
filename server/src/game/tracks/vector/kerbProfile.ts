import { KERB_DEFAULTS, type Kerb } from '../types';
import { EDGE_PAINT_M } from './grid';

// A kerb's cross-section (.claude/tasks/kerbs-3d.md; the server and the App
// each have this file, identical): from its inner edge — where it starts on
// the track, over the EDGE_PAINT_M edge line it covers (Robin 2026-12-13:
// the whole kerb rises, not just the part past the asphalt) — it rises at
// `firstAngleDeg` for `firstWidthM`, then at `secondAngleDeg`, up to
// `heightM`, level beyond. The 3D kerb mesh lifts its points by it (App);
// the kerb physics will use the server's copy.
export type KerbProfile = { heightM: number; firstAngleDeg: number; firstWidthM: number; secondAngleDeg: number };

// The kerb's profile with the defaults filled in; null = a flat kerb (no rise).
export function kerbProfile(kerb: Kerb): KerbProfile | null {
    if (kerb.flat) return null;
    return {
        heightM: kerb.heightM ?? KERB_DEFAULTS.heightM,
        firstAngleDeg: kerb.firstAngleDeg ?? KERB_DEFAULTS.firstAngleDeg,
        firstWidthM: kerb.firstWidthM ?? KERB_DEFAULTS.firstWidthM,
        secondAngleDeg: kerb.secondAngleDeg ?? KERB_DEFAULTS.secondAngleDeg,
    };
}

// Height above the asphalt (m) at `edgeDistanceM` from the track edge
// (+ = off the asphalt, − = on it); 0 before the kerb's inner edge.
export function kerbHeightAt(edgeDistanceM: number, profile: KerbProfile): number {
    const distanceM = edgeDistanceM + EDGE_PAINT_M;
    if (!(distanceM > 0)) return 0;
    const rad = Math.PI / 180;
    const first = Math.min(distanceM, profile.firstWidthM) * Math.tan(profile.firstAngleDeg * rad);
    const second = Math.max(0, distanceM - profile.firstWidthM) * Math.tan(profile.secondAngleDeg * rad);
    return Math.min(profile.heightM, first + second);
}
