// Turn-in: step steer from straight, understeer gradient, gas vs lift. Measure only.
// Toggles (in memory): NOJACK=1 (jacking 0), LIFTS=<s> (liftSeconds), TRANSFER=<s>, NOSPOOL=1, NOPUSH=1, PART=<id>
const path = require('path');
const SRC = process.env.SRC || '/Users/robinljungstrom/Projects/formula-ai/formulai/server/src';
const ra = require(path.join(SRC, 'game/cars/physics/rearAxle'));
const loads = require(path.join(SRC, 'game/cars/physics/loads'));
if (process.env.NOSPOOL) ra.spoolForce = () => 0;
if (process.env.NOPUSH) { const o = ra.outerBrakeMoment; ra.outerBrakeMoment = (b, u, t) => o(Math.max(0, b), u, t); }
if (process.env.TRANSFER) loads.TRANSFER_SECONDS = +process.env.TRANSFER;
const DT = 1 / 60, R2D = 180 / Math.PI;
const make = (k) => { const c = new (require(path.join(SRC, 'game/cars/gokarts', k))[k])({ startPosition: { x: 0, y: 0 }, startAngle: 0 });
  if (process.env.NOJACK) c.slip.jacking = 0; if (process.env.LIFTS) c.slip.liftSeconds = +process.env.LIFTS; return c; };
const clamp = (x, lo = -1, hi = 1) => Math.max(lo, Math.min(hi, x));
// gasMode: 'hold' (speed PI to v0) | number (fixed) ; steerFn(t) ; returns per-tick rows
function drive(kart, v0, steerFn, gasFn, T, pre = 0) {
  const car = make(kart); car.speed = v0; let iV = 0, t = -pre, course = 0; const rows = [];
  let prevCourse = null;
  while (t < T - 1e-9) {
    const v = Math.hypot(car.speed / 3.6, car.lateralSpeed);
    let gas = gasFn(t, car);
    if (gas === 'hold') { const ev = v0 / 3.6 - v; iV += ev * DT; gas = clamp(0.25 + 0.8 * ev + 0.4 * iV, 0, 1); }
    car.controls = { forward: gas, backward: 0, steering: steerFn(t, car), brake: 0, restart: false };
    car.applyControls(DT); t += DT;
    const f = car.speed / 3.6, s = car.lateralSpeed, vv = Math.hypot(f, s);
    const c = car.angle / R2D + Math.atan2(s, Math.max(f, 1e-9)); // course angle
    let dc = prevCourse === null ? 0 : c - prevCourse; dc = ((dc + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; prevCourse = c;
    rows.push({ t, v: vv * 3.6, yaw: car.yawRate * R2D, curv: dc / DT / Math.max(vv, 0.5), beta: Math.atan2(s, Math.max(f, 1e-9)) * R2D,
      aF: -car.slipFront * R2D, aR: -car.slipRear * R2D, lift: car.rearLift, latG: car.lateralG, gas, steer: car.steeringAngle / car.steeringLock, wheel: car.wheelAngle });
  }
  return rows;
}
const mean = (rs, k) => rs.reduce((a, r) => a + r[k], 0) / rs.length;
const win = (rows, a, b) => rows.filter(r => r.t > a && r.t <= b);
const KARTS = (process.env.KARTS || 'Hyrkart270cc,Hyrkart390cc,Racingkart125cc,HyrkartCentralen').split(',');
const SPEEDS = (process.env.SPEEDS || '30,45,60').split(',').map(Number);
const PART = process.env.PART || '123';
const f = (n, d = 1) => (n >= 0 ? '+' : '') + n.toFixed(d);
for (const k of KARTS) for (const v0 of SPEEDS) {
  const car0 = make(k);
  // steady sweep at held speed: steering → steady latG / curvature (mean 3–4 s), β ok < 10°
  const sweep = [];
  for (let s = 0.02; s <= 1.0001; s += 0.02) {
    const rows = drive(k, v0, () => s, () => 'hold', 4);
    const w = win(rows, 3, 4), slid = rows.some(r => Math.abs(r.beta) > 10);
    sweep.push({ s, g: Math.abs(mean(w, 'latG')), curv: mean(w, 'curv'), v: mean(w, 'v'), slid, aF: mean(w, 'aF'), lift: mean(w, 'lift') });
  }
  const ok = sweep.filter(x => !x.slid && x.v > v0 - 2);
  const gmax = Math.max(...ok.map(x => x.g));
  const sBest = ok.find(x => x.g >= 0.98 * gmax);
  const cBest = ok.reduce((m, x) => x.curv > m.curv ? x : m, ok[0]);
  if (PART.includes('2')) {
    const at = (g) => { const x = ok.find(o => o.g >= g); return x ? (x.s * car0.wheelLock).toFixed(1) : '–'; };
    console.log(`U ${k} ${v0}: max steady ${gmax.toFixed(2)} g at steer ${sBest.s.toFixed(2)} (${(sBest.s * car0.wheelLock).toFixed(1)}° whl, front slip ${sBest.aF.toFixed(1)}°); wheel° for 0.25/0.5/0.75/0.9 × max: ${[0.25, 0.5, 0.75, 0.9].map(q => at(q * gmax)).join(' / ')}; kinematic for max: ${(Math.atan(car0.wheelbaseMeters * gmax * 9.81 / (v0 / 3.6) ** 2) * R2D).toFixed(1)}°; curvature peaks at steer ${cBest.s.toFixed(2)}; lift at max ${sBest.lift.toFixed(2)}${ok.length < sweep.length ? `; ${sweep.length - ok.length} runs slid/slowed` : ''}`);
  }
  if (PART.includes('1')) for (const q of [0.25, 0.5, 0.75, 1.0, 1.5]) {
    const sStep = Math.min(1, q * sBest.s);
    for (const [pm, gasFn] of [['hold', () => 'hold'], ['coast', () => 0], ['full', () => 1]]) {
      const rows = drive(k, v0, (t) => t < 0 ? 0 : sStep, (t) => t < 0 ? 'hold' : gasFn(t), 2.5, 1.0).filter(r => r.t > 0);
      const pk = rows.filter(r => r.t <= 1).reduce((m, r) => r.curv > m.curv ? r : m, rows[0]);
      const st = win(rows, 2.0, 2.5), cSt = mean(st, 'curv'), yPk = Math.max(...rows.filter(r => r.t <= 1).map(r => r.yaw)), ySt = mean(st, 'yaw');
      const c03 = mean(win(rows, 0.25, 0.35), 'curv'), c20 = mean(win(rows, 1.95, 2.05), 'curv');
      const liftMin = Math.min(...rows.map(r => r.lift)), t90 = rows.find(r => 1 - r.lift >= 0.9 * (1 - liftMin));
      const minB = Math.min(...rows.map(r => r.beta));
      console.log(`S ${k.slice(0, 9)} ${v0} ${(q * 100).toFixed(0)}% s${sStep.toFixed(2)} ${pm.padEnd(5)}| curv pk ${pk.curv.toFixed(3)} @${pk.t.toFixed(2)}s st ${cSt.toFixed(3)} ratio ${(pk.curv / cSt).toFixed(2)} | c0.3 ${c03.toFixed(3)} c2.0 ${c20.toFixed(3)} | yaw pk ${yPk.toFixed(0)} st ${ySt.toFixed(0)} (${(yPk / ySt).toFixed(2)}) | lift pk ${pk.lift.toFixed(2)} st ${mean(st, 'lift').toFixed(2)} min ${liftMin.toFixed(2)} t90 ${t90 ? t90.t.toFixed(2) : '–'} | β ${f(minB)}/${f(Math.max(...rows.map(r => r.beta)))} aF pk ${Math.max(...rows.map(r => r.aF)).toFixed(1)} aR pk ${Math.max(...rows.map(r => r.aR)).toFixed(1)} | v ${rows[rows.length - 1].v.toFixed(0)}`);
    }
  }
  if (PART.includes('3')) {
    // steady corner at ~0.8 × gmax: steering = least with g ≥ 0.8 gmax; settle 4 s at held speed, then switch gas, steering held
    const s8 = ok.find(x => x.g >= 0.8 * gmax).s;
    const out = [];
    for (const [pm, g] of [['lift', 0], ['full', 1], ['hold', null]]) {
      const rows = drive(k, v0, () => s8, (t, car) => t < 0 ? 'hold' : (g === null ? 'hold' : g), 0.6, 4);
      const b = win(rows, -0.2, 0), a = rows.filter(r => r.t > 0);
      const at = (tt) => a.find(r => r.t >= tt - 1e-9);
      const c0 = mean(b, 'curv'), y0 = mean(b, 'yaw');
      out.push(`${pm}: yaw ${f(at(0.25).yaw - y0, 0)}/${f(at(0.5).yaw - y0, 0)}°/s, curv ${f((at(0.25).curv / c0 - 1) * 100, 0)}/${f((at(0.5).curv / c0 - 1) * 100, 0)}%, lift ${b[b.length - 1].lift.toFixed(2)}→${at(0.5).lift.toFixed(2)}, β→${f(Math.min(...a.map(r => r.beta)))}`);
    }
    console.log(`G ${k} ${v0} steer ${s8.toFixed(2)} (0.8×${gmax.toFixed(2)} g), Δ at 0.25/0.5 s: ${out.join(' | ')}`);
  }
}
