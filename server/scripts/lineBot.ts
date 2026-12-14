// The lap bot on the racing line (plan .claude/tasks/racing-line-bot.md,
// phase 2): drives the real game (LobbyGame, fast: stepped by hand, 1/60 s)
// along racingLine() of a loop layout. Scripts only (laptimes), not game code.
//
// Steering (front axle): the line's curvature ahead as a wheel angle
// (feed-forward, wheelbase × curvature) + the heading error + a Stanley
// correction (atan(gain × distance off the line / speed)) + a turn-rate
// term (the line's speed × curvature vs the kart's own yaw rate: at the
// limit the wheel needs ~2× the geometric angle, the tyres' slip angles).
// The wheel is kept within the front tyre's peak slip angle of where the
// front axle is moving (kartConstants.frontPeakSlipDeg): past the peak the
// tyre only drags and lets go (tyre.frontKartTyre), as a driver feels.
//
// Speed: a plan from the line's curvature (setting × √(gripG · g · R), at
// most top speed), forwards with the kart's own full-gas acceleration
// (measured once, straight) minus the corner-exit cost (front scrub drag
// m·ay·front share·sin(L/R + EXIT_SLIP), the rear's drive inside its grip
// circle), backwards with its best straight braking (brakeTable, measured
// once) inside the grip circle; full gas below the plan, the best brake
// for the speed + steering (brakeTable) above it.
// Tuned 2026-12-09 on Torslanda GP (270cc 59.8 s at setting 0.95; the
// plan's exit cost matched the bot within 0.1 s).
import { LobbyGame } from '../src/LobbyGame';
import type { Car } from '../src/game/cars/Car';
import type { Track } from '../src/game/tracks/Track';
import { brakeTable } from '../src/game/cars/brakeTable';
import { kartConstants } from '../src/game/cars/physics/kartConstants';
import { racingLine, radii, type Point } from './racingLine';

const PX = 24, G = 9.81, DT = 1 / 60;
const MAX_SECONDS = 400;
const MARGIN_METERS = Number(process.env.LINE_MARGIN ?? 0.6); // the line's clearance beyond half the kart's width (the bot strays ~0.3–0.5 m); 0.6 on the kerb line = what gripG 1.60 was fitted with (kerbs-physics.md; Robin 2026-12-14); LINE_MARGIN = a test override
const RADIUS_CHORD = 6;            // points (≈ m) before / after for the plan's radius
const STANLEY_GAIN = 3;            // 1/s: how hard the bot steers back to the line
const STANLEY_SOFT = 2;            // m/s: keeps the correction finite at low speed
const YAW_GAIN = 0.1;              // s: wheel (rad) per rad/s of turn-rate error
const FEED_AHEAD_SECONDS = 0.15;   // the curvature used for the feed-forward, this far ahead
const PLAN_AHEAD_METERS = 3;       // the speed target, this far ahead (the controls act next tick)
const EXIT_SLIP_DEG = 3.2;         // front − rear slip at the grip limit in the plan's scrub drag (calibrated against the bot)
const GAS_OVER = 0.5;              // m/s: full gas until this far over the plan
const BRAKE_OVER = 0.6;            // m/s: the best brake past this far over it

const lines = new Map<string, Point[] | null>();
function lineFor(track: Track, car: Car): Point[] | null {
    const clearance = car.widthM / 2 + MARGIN_METERS, key = `${track.name}::${track.layoutId}::${clearance}`;
    if (!lines.has(key)) lines.set(key, racingLine(track, clearance));
    return lines.get(key)!;
}

// The kart's full-gas acceleration (m/s², per km/h) and best straight braking
// (m/s², per km/h), measured once per class on an open area.
const measured = new Map<Function, { accel: number[]; brake: number[] }>();
function kartCurves(car: Car) {
    let m = measured.get(car.constructor);
    if (m) return m;
    const Kart = car.constructor as new (track: unknown) => Car;
    const open = { startPosition: { x: 0, y: 0 }, startAngle: 0 };
    const accel: number[] = [], brake: number[] = [];
    const k1: any = new Kart(open);
    for (let i = 0; i < 3600 && k1.speed < k1.maxSpeed - 0.3; i++) {
        k1.controls = { forward: 1, backward: 0, steering: 0, brake: 0, restart: false }; k1.applyControls(DT);
        const kmh = Math.floor(k1.speed); if (accel[kmh] === undefined) accel[kmh] = k1.longitudinalG * G;
    }
    const table = brakeTable(car), k2: any = new Kart(open);
    k2.speed = car.maxSpeed;
    for (let i = 0; i < 3600 && k2.speed > 2; i++) {
        const pedal = interpolate(table.speeds, table.best.map(row => row[0]), k2.speed);
        k2.controls = { forward: 0, backward: 0, steering: 0, brake: pedal, restart: false }; k2.applyControls(DT);
        const kmh = Math.floor(k2.speed); if (brake[kmh] === undefined && i > 12) brake[kmh] = -k2.longitudinalG * G;
    }
    m = { accel, brake };
    measured.set(car.constructor, m);
    return m;
}
const atKmh = (curve: number[], kmh: number) => {
    let i = Math.max(0, Math.min(curve.length - 1, Math.floor(kmh)));
    while (i > 0 && curve[i] === undefined) i--;
    while (curve[i] === undefined && i < curve.length - 1) i++;
    return Math.max(0.05, curve[i] ?? 0.05);
};
function interpolate(xs: number[], ys: number[], x: number): number {
    if (x <= xs[0]) return ys[0];
    for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
    return ys[ys.length - 1];
}

// Target speed (m/s) per line point (closed line).
function speedPlan(line: Point[], car: Car, setting: number): number[] {
    const n = line.length, top = car.maxSpeed / 3.6, curves = kartCurves(car), slip = car.slip!;
    const R = radii(line, RADIUS_CHORD);
    const limit = R.map(r => Math.min(top, setting * Math.sqrt(car.gripG * G * r)));
    const v = limit.slice();
    const mu = setting * setting * car.gripG, front = 1 - slip.rearShare;
    const share = (i: number, speed: number) => Math.min(1, speed * speed / R[i] / (mu * G)); // lateral grip in use
    for (let rep = 0; rep < 3; rep++) {
        for (let i = 0; i < n; i++) {
            const j = (i + 1) % n, ds = Math.hypot(line[j].x - line[i].x, line[j].y - line[i].y) / PX, u = share(i, v[i]);
            const scrub = u * mu * G * front * Math.sin(car.wheelbaseMeters / R[i] + EXIT_SLIP_DEG * u * Math.PI / 180);
            const a = Math.min(atKmh(curves.accel, v[i] * 3.6) - scrub, mu * G * slip.rearShare * Math.sqrt(Math.max(0, 1 - u * u)));
            v[j] = Math.min(limit[j], Math.sqrt(Math.max(0, v[i] ** 2 + 2 * a * ds)));
        }
        for (let i = n - 1; i >= 0; i--) {
            const j = (i + 1) % n, ds = Math.hypot(line[j].x - line[i].x, line[j].y - line[i].y) / PX;
            const d = atKmh(curves.brake, v[j] * 3.6) * Math.sqrt(Math.max(0, 1 - share(j, v[j]) ** 2));
            v[i] = Math.min(v[i], Math.sqrt(v[j] ** 2 + 2 * Math.max(0.3, d) * ds));
        }
    }
    return v;
}

export type LineRun = { laps: number[]; maxOffMeters: number; planLap?: number; speeds?: number[]; plan?: number[] } | null;

// Drives `laps` laps from pole on the racing line; the lap times (s) and the
// largest distance off the line, null if it collided, ran out of time or the
// layout has no loop.
export function driveLine(trackName: string, layoutId: string, kart: string, setting: number, laps = 1, log?: (line: string) => void): LineRun {
    const game = new LobbyGame({ name: 'Laptimes', displayName: 'Laptimes', cars: [kart], stages: [{ track: trackName, layout: layoutId, laps }] }, false, true);
    const player = game.addPlayer('bot', 'bot', kart, '#fff');
    game.start();
    const car = player.car, line = lineFor(car.track, car);
    if (!line) return null;
    const n = line.length, plan = speedPlan(line, car, setting), curv = radii(line, RADIUS_CHORD).map(r => 1 / r);
    const table = brakeTable(car), peakSlipDeg = kartConstants(car).frontPeakSlipDeg;
    const frontToCog = car.wheelbaseMeters * (1 - car.slip!.rearShare);
    const bestBrake = (kmh: number, steer: number) => interpolate(table.speeds, table.best.map(row => interpolate(table.steerings, row, Math.abs(steer))), kmh);
    // signed curvature (+ = turning right, as the game's angles: y down)
    const turn = line.map((_, i) => {
        const a = line[(i - RADIUS_CHORD + n) % n], b = line[i], c = line[(i + RADIUS_CHORD) % n];
        return Math.sign((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)) * curv[i];
    });
    let near = -1, maxOff = 0;
    const lastLap: number[] = new Array(n).fill(0);
    let planLap = 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n; planLap += Math.hypot(line[j].x - line[i].x, line[j].y - line[i].y) / PX / plan[i]; }
    for (let tick = 0; tick < MAX_SECONDS / DT; tick++) {
        const stage = player.stage();
        if (stage.lapsCompleted >= laps) return { laps: stage.lapTimes.slice(), maxOffMeters: maxOff, planLap, speeds: lastLap, plan };
        if (stage.lapsCompleted >= 1 && near >= 0) lastLap[near] = Math.max(0, car.speed / 3.6);
        if (car.hasCollision) return null;
        const angle = car.angle * Math.PI / 180, speed = Math.max(0, car.speed / 3.6);
        const cx = car.x + car.widthPx / 2, cy = car.y + car.lengthPx / 2;
        const half = car.wheelbaseMeters / 2 * PX;
        const fx = cx + Math.cos(angle) * half, fy = cy + Math.sin(angle) * half; // front axle
        if (near < 0) { let best = Infinity; for (let i = 0; i < n; i++) { const d = Math.hypot(line[i].x - fx, line[i].y - fy); if (d < best) { best = d; near = i; } } }
        else { let best = Infinity, at = near; for (let k = -3; k < 30; k++) { const i = (near + k + n) % n, d = Math.hypot(line[i].x - fx, line[i].y - fy); if (d < best) { best = d; at = i; } } near = at; }
        const p = line[near], q = line[(near + 1) % n];
        const lineHeading = Math.atan2(q.y - p.y, q.x - p.x);
        let headingError = lineHeading - angle;
        while (headingError > Math.PI) headingError -= 2 * Math.PI;
        while (headingError < -Math.PI) headingError += 2 * Math.PI;
        // + = the front axle is left of the line (must steer right)
        const off = ((p.x - fx) * -Math.sin(lineHeading) + (p.y - fy) * Math.cos(lineHeading)) / PX;
        maxOff = Math.max(maxOff, Math.abs(off));
        const ahead = (near + Math.round(Math.max(1, FEED_AHEAD_SECONDS * speed))) % n;
        const feed = Math.atan(car.wheelbaseMeters * turn[ahead]);
        const yawError = speed * turn[ahead] - car.yawRate;
        const wanted = (feed + headingError + Math.atan(STANLEY_GAIN * off / (speed + STANLEY_SOFT)) + YAW_GAIN * yawError) * 180 / Math.PI;
        // within the front tyre's peak slip of where the front axle is moving
        const frontMoves = Math.atan2(car.lateralSpeed + frontToCog * car.yawRate, Math.max(1, speed)) * 180 / Math.PI;
        const wheelDeg = Math.max(frontMoves - peakSlipDeg, Math.min(frontMoves + peakSlipDeg, wanted));
        const steering = Math.max(-1, Math.min(1, wheelDeg / car.wheelLock));
        const target = plan[(near + PLAN_AHEAD_METERS) % n];
        const brake = speed > target + BRAKE_OVER ? bestBrake(car.speed, steering) : 0;
        const forward = speed < target + GAS_OVER ? 1 : 0;
        game.setControls('bot', { forward, backward: 0, brake, steering, restart: false });
        game.step();
        if (log && tick % 30 === 0) log(`${(tick * DT).toFixed(1)} s @${near} v ${(speed * 3.6).toFixed(1)} plan ${(target * 3.6).toFixed(1)} off ${off.toFixed(2)} st ${steering.toFixed(2)} gas ${forward} brk ${brake.toFixed(2)} latG ${car.lateralG.toFixed(2)} slipF ${(car.slipFront * 57.3).toFixed(1)} slipR ${(car.slipRear * 57.3).toFixed(1)} gF ${car.gripFront.toFixed(2)} gR ${car.gripRear.toFixed(2)} lonG ${car.longitudinalG.toFixed(2)} wheel ${car.wheelAngle.toFixed(1)}`);
    }
    return null;
}
