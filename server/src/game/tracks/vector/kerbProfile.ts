import { KERB_DEFAULTS, type Kerb } from '../types';
import { EDGE_PAINT_M } from './grid';

// A kerb's cross-section (.claude/tasks/kerbs-3d.md; the server and the App
// each have this file, identical): from its inner edge — where it starts on
// the track, over the EDGE_PAINT_M edge line it covers (Robin 2026-12-13:
// the whole kerb rises, not just the part past the asphalt) — it rises at
// `firstAngleDeg` for `firstWidthM`, then at `secondAngleDeg`, up to
// `heightM`, level beyond. The 3D kerb mesh lifts its points by it (App);
// the kerb physics will use the server's copy.
// `level` (a kerb with inheritHeight, kerbProfiles): heightM all over it.
export type KerbProfile = { heightM: number; firstAngleDeg: number; firstWidthM: number; secondAngleDeg: number; level?: boolean };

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

// Every kerb's profile (kerbProfile), with "inherit height" (Robin
// 2026-12-16, .claude/tasks/kerb-attach.md step 3): a kerb with
// `inheritHeight` attached to raised kerbs (its points' `on`) is LEVEL at
// the highest top among them — it continues their top, no step. Attached
// to none / only flat ones: its own profile. Chains follow (a kerb it
// inherits from may inherit too); a loop is cut where it closes (the kerb
// met again there counts with its own profile) — never endless.
export function kerbProfiles(kerbs: readonly Kerb[]): (KerbProfile | null)[] {
    const index = new Map<string, number>();
    kerbs.forEach((k, i) => { if (k.id !== undefined && !index.has(k.id)) index.set(k.id, i); });
    const out: (KerbProfile | null | undefined)[] = kerbs.map(() => undefined);
    const visiting = new Set<number>();
    const profileOf = (i: number): KerbProfile | null => {
        if (out[i] !== undefined) return out[i]!;
        const own = kerbProfile(kerbs[i]);
        if (!kerbs[i].inheritHeight || visiting.has(i)) return own;
        visiting.add(i);
        let top: number | null = null;
        for (const n of kerbs[i].nodes) {
            const t = n.on ? index.get(n.on.kerb) : undefined;
            if (t === undefined || t === i) continue;
            const p = profileOf(t);
            if (p) top = Math.max(top ?? 0, p.heightM);
        }
        visiting.delete(i);
        out[i] = top === null ? own : { ...(own ?? kerbProfile({ nodes: [] })!), heightM: top, level: true };
        return out[i]!;
    };
    return kerbs.map((_, i) => profileOf(i));
}

// Height above the asphalt (m) at `edgeDistanceM` from the track edge
// (+ = off the asphalt, − = on it); 0 before the kerb's inner edge. A
// level profile: heightM everywhere on the kerb.
export function kerbHeightAt(edgeDistanceM: number, profile: KerbProfile): number {
    if (profile.level) return profile.heightM;
    const distanceM = edgeDistanceM + EDGE_PAINT_M;
    if (!(distanceM > 0)) return 0;
    const rad = Math.PI / 180;
    const first = Math.min(distanceM, profile.firstWidthM) * Math.tan(profile.firstAngleDeg * rad);
    const second = Math.max(0, distanceM - profile.firstWidthM) * Math.tan(profile.secondAngleDeg * rad);
    return Math.min(profile.heightM, first + second);
}
