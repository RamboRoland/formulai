// Corner-exit countersteer measurement (no physics edits; optional in-memory toggles).
// node -r ts-node/register exit.js [--nopush] [--nospool] [--trace kart,speed,mode]
const path = require('path');
const SRC = process.env.SRC || '/Users/robinljungstrom/Projects/formula-ai/formulai/server/src';
const rearAxle = require(path.join(SRC, 'game/cars/physics/rearAxle'));
const argv = process.argv.slice(2);
const NOPUSH = argv.includes('--nopush');
const NOSPOOL = argv.includes('--nospool');
if (NOPUSH) { const orig = rearAxle.outerBrakeMoment; rearAxle.outerBrakeMoment = (braking, u, tr) => orig(Math.max(0, braking), u, tr); }
if (NOSPOOL) { rearAxle.spoolForce = () => 0; }
const TRACE = argv.includes('--trace') ? argv[argv.indexOf('--trace') + 1].split(',') : null;
const AYF = argv.includes('--ay') ? +argv[argv.indexOf('--ay') + 1] : 0.75; // steady lateral g = AYF × gripG
const { kartConstants } = require(path.join(SRC, 'game/cars/physics/kartConstants'));

const KP = +(process.env.KP ?? 0.6), KI = +(process.env.KI ?? 1.5), SMOOTH = +(process.env.SM ?? 0.3);
const DT = 1 / 60, G = 9.81, D2R = Math.PI / 180, R2D = 180 / Math.PI;
const FAKE_TRACK = { startPosition: { x: 0, y: 0 }, startAngle: 0 };
const make = (k) => new (require(path.join(SRC, 'game/cars/gokarts', k))[k])(FAKE_TRACK);
const clamp = (x, lo = -1, hi = 1) => Math.max(lo, Math.min(hi, x));

// One run: settle 4 s on a right-hand circle radius R at v0 (gas PI on speed,
// steering PI on yaw rate = v/R + path correction), then 2.5 s exit phase.
// mode 'held' = steering frozen, full gas; 'R' = full gas, hold radius R;
// 'ay' = full gas, curvature = ay0 / v² (radius opens, lateral g held).
function run(kart, v0kmh, mode) {
    const car = make(kart);
    const AY = AYF * car.gripG;
    const v0 = v0kmh / 3.6, R = v0 * v0 / (AY * G);
    const peak = kartConstants(car).frontPeakSlipDeg, a = kartConstants(car).a;
    let clampedHits = 0;
    car.speed = v0kmh;
    // start on the circle: centre at (0, R) right of a car heading +x at (0,0)
    let x = 0, y = 0, t = 0, steer = 0, gas = 0.3, iYaw = 0, iV = 0;
    car.yawRate = v0 / R;
    const rows = [];
    let heldSteer = null, ay0 = null, exitStart = 6;
    const T = exitStart + 2.5;
    while (t < T - 1e-9) {
        const vx = car.speed / 3.6, vy = car.lateralSpeed;
        const v = Math.hypot(vx, vy);
        const hd = car.angle * D2R;
        // path: distance from centre (0,R); velocity heading vs tangent
        const dx = x - 0, dy = y - R, dist = Math.hypot(dx, dy);
        const exiting = t >= exitStart;
        if (exiting && heldSteer === null) { heldSteer = steer; ay0 = car.lateralG; }
        let rTarget;
        if (!exiting || mode === 'R') rTarget = v / R + 0.5 * (dist - R) / R * v / R * 4; // too far out → turn more
        else if (mode === 'ay') rTarget = AY * G / Math.max(v, 1);
        if (!exiting) {
            // speed PI
            const ev = v0 - v; iV += ev * DT;
            gas = clamp(0.25 + 0.8 * ev + 0.4 * iV, 0, 1);
        } else gas = 1;
        if (exiting && mode === 'held') steer = heldSteer;
        else {
            const e = rTarget - car.yawRate;
            // steering command (−1..1) ← yaw error (rad/s); feedforward kinematic
            const ff = Math.atan(car.wheelbaseMeters * rTarget / Math.max(v, 1)) * R2D / car.wheelLock;
            let cmd = ff + KP * e + KI * iYaw;
            // a driver doesn't steer past the front's peak: wheel ≤ front-axle flow + peak slip (into the turn)
            const flow = Math.atan2(vy + a * car.yawRate, Math.max(vx, 1)) * R2D;
            const maxCmd = (flow + peak) / car.wheelLock;
            if (cmd > maxCmd) { cmd = maxCmd; if (exiting) clampedHits++; } else iYaw += e * DT;
            steer = clamp(steer + SMOOTH * (clamp(cmd) - steer));
        }
        car.controls = { forward: gas, backward: 0, steering: steer, brake: 0, restart: false };
        car.applyControls(DT);
        const h = car.angle * D2R, f = car.speed / 3.6, s = car.lateralSpeed;
        x += (Math.cos(h) * f - Math.sin(h) * s) * DT; y += (Math.sin(h) * f + Math.cos(h) * s) * DT;
        t += DT;
        rows.push({
            t: t - exitStart, clampedHits, v: Math.hypot(f, s) * 3.6, steer: car.steeringAngle / car.steeringLock, wheel: car.wheelAngle,
            yaw: car.yawRate * R2D, beta: Math.atan2(s, Math.max(f, 1e-9)) * R2D,
            aF: car.slipFront * R2D, aR: car.slipRear * R2D, lift: car.rearLift, kappa: car.slipRatio,
            gR: car.gripRear, gF: car.gripFront, latG: car.lateralG, lonG: car.longitudinalG,
            radius: Math.hypot(x, y - R), gas,
        });
    }
    return { R, rows, heldSteer };
}

const f = (n, d = 1) => (n >= 0 ? ' ' : '') + n.toFixed(d);
const KARTS = ['Racingkart125cc', 'Hyrkart270cc'];
const SPEEDS = [30, 45, 60];
if (TRACE) {
    const [k, sp, mode] = TRACE;
    const { R, rows } = run(k, +sp, mode);
    console.log(`${k} ${sp} km/h R ${R.toFixed(1)} m mode ${mode}`);
    console.log('   t     v  steer  whl°  yaw°/s  beta  aF°   aR°  lift  kappa  gR   gF  latG  lonG  dist');
    for (const r of rows) if (r.t > -0.3 && Math.round((r.t + 6) * 60) % 3 === 0)
        console.log([r.t.toFixed(2), r.v.toFixed(1), f(r.steer, 2), f(r.wheel), f(r.yaw, 0), f(r.beta), f(r.aF), f(r.aR), r.lift.toFixed(2), f(r.kappa, 3), r.gR.toFixed(2), r.gF.toFixed(2), f(r.latG, 2), f(r.lonG, 2), r.radius.toFixed(1)].join(' '));
    process.exit(0);
}
console.log(`toggles: nopush ${NOPUSH} nospool ${NOSPOOL}; steady ${AYF} × gripG right-hander`);
console.log('kart speed R | steady steer/whl° beta aF aR lift | HELD: minBeta t|β|>5 peak aR/aF end v/R | HOLD-R: minSteer(whl°) tOpp minBeta | HOLD-AY: minSteer(whl°) tOpp minBeta');
for (const k of KARTS) for (const sp of SPEEDS) {
    const held = run(k, sp, 'held'), R = run(k, sp, 'R'), ay = run(k, sp, 'ay');
    const st = held.rows.filter(r => r.t <= 0).pop();
    const ex = (o) => o.rows.filter(r => r.t > 0);
    const minBy = (rs, key) => rs.reduce((m, r) => r[key] < m[key] ? r : m, rs[0]);
    const he = ex(held), e5 = he.find(r => r.beta < -5);
    const pk = (rs, key) => Math.max(...rs.map(r => Math.abs(r[key])));
    const ctl = (o) => { const e = ex(o), m = minBy(e, 'steer'), cs = e.find(r => r.steer < 0);
        return `${f(m.steer, 2)}(${f(m.wheel)}) ${cs ? cs.t.toFixed(2) + 's' : '  –  '} ${f(minBy(e, 'beta').beta)}`; };
    console.log(`${k.slice(0, 9)} ${sp} ${held.R.toFixed(1)} | ${f(st.steer, 2)}/${f(st.wheel)} ${f(st.beta)} ${f(st.aF)} ${f(st.aR)} ${st.lift.toFixed(2)} | ${f(minBy(he, 'beta').beta)} ${e5 ? e5.t.toFixed(2) + 's' : '  –  '} ${pk(he, 'aR').toFixed(1)}/${pk(he, 'aF').toFixed(1)} ${he[he.length - 1].v.toFixed(0)}/${he[he.length - 1].radius.toFixed(1)} | ${ctl(R)} | ${ctl(ay)}`);
}
