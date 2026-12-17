import type { KartSpec } from "../../protocol";
import type { Track } from "../tracks/Track";
import type { Car } from "./Car";
import { kartConstants } from "./physics/kartConstants";
import { HyrkartCentralen } from "./gokarts/HyrkartCentralen";
import { Hyrkart270cc } from "./gokarts/Hyrkart270cc";
import { Hyrkart390cc } from "./gokarts/Hyrkart390cc";
import { Racingkart125cc } from "./gokarts/Racingkart125cc";
import { CAR_CLASSES } from "../tracks/serialize";

// GET /api/karts' kartSpecs: each kart class's values for agents, from
// the kart files and its physics (kartConstants) — the server is the
// source, nothing typed by hand. Built once (a kart's values never change
// in a process, see kartConstants).
//
// A kart's values are instance fields, so one kart per class is built.
// Its constructor only reads the track's start position / angle; a stub
// stands in (no lobby, no reset(), never driven).
const STUB_TRACK = { startPosition: { x: 0, y: 0 }, startAngle: 0 } as unknown as Track;
const KART_BY_CLASS: Record<string, new (track: Track) => Car> = {
    HyrkartCentralen, Hyrkart270cc, Hyrkart390cc, Racingkart125cc,
};

// 6 decimals, rounded DOWN: a limit sent to an agent never overstates it.
const floor6 = (x: number): number => Math.floor(x * 1e6) / 1e6;

let specs: KartSpec[] | null = null;

export const kartSpecs = (): KartSpec[] => specs ??= CAR_CLASSES.map(name => {
    const Kart = KART_BY_CLASS[name];
    if (!Kart) throw new Error(`kartSpecs: no kart class ${name}`);
    const car = new Kart(STUB_TRACK);
    const constants = kartConstants(car);
    return {
        name,
        brakeLock: floor6(constants.brakeLock),
        steeringLockDeg: car.steeringLock,
        wheelLockDeg: car.wheelLock,
        maxBrakeDecelMps2: floor6(constants.maxStraightBraking),
    };
});
