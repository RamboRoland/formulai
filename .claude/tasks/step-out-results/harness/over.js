// Overspeed entry: straight approach at k × steady max speed, turn into a circle of radius R. Measure only.
const path = require('path');
const SRC = process.env.SRC || '/Users/robinljungstrom/Projects/formula-ai/formulai/server/src';
const ra = require(path.join(SRC, 'game/cars/physics/rearAxle'));
const mom = { spool: 0, push: 0 };
const ram0 = ra.rearAxleMoment;
ra.rearAxleMoment = (s, tr, side, ob) => { mom.spool = -s * tr * Math.sign(side || 1); mom.push = -ob; return ram0(s, tr, side, ob); }; // both + = into the turn (side force direction)
const { kartConstants } = require(path.join(SRC, 'game/cars/physics/kartConstants'));
const DT = 1 / 60, G = 9.81, D2R = Math.PI / 180, R2D = 180 / Math.PI;
const clamp = (x, lo = -1, hi = 1) => Math.max(lo, Math.min(hi, x));
const make = (k) => new (require(path.join(SRC, 'game/cars/gokarts', k))[k])({ startPosition: { x: 0, y: 0 }, startAngle: 0 });
const OVERDRIVE = +(process.env.OD || 2); // driver may push the front to OD × its peak slip
const KB = 1.5; // catch: + KB × (β past 3°) / wheelLock (the App's keyboard countersteer aid formula)

// mode: 'steady' (circle from the start, speed PI) | 'lift' | 'part' | 'brake0.3' | 'brake0.6'
function run(kart, R, vKmh, mode, T = 3) {
  const car = make(kart), K = kartConstants(car), peak = K.frontPeakSlipDeg;
  const v0 = vKmh / 3.6;
  let x = 0, y = 0, t = mode === 'steady' ? 0 : -2, steer = 0, iY = 0, iV = 0, gas = 0.3, partGas = null;
  car.speed = vKmh; if (mode === 'steady') car.yawRate = v0 / R;
  const L = car.brakeLock(), rows = [];
  // the line: straight along +x to (0,0) [t<0 region: x<0], then circle centre (0,R)
  if (mode !== 'steady') x = -v0 * 2;
  while (t < T) {
    const vx = car.speed / 3.6, vy = car.lateralSpeed, v = Math.hypot(vx, vy);
    const beta = Math.atan2(vy, Math.max(vx, 1e-9)) * R2D;
    const onCircle = mode === 'steady' || x >= 0;
    let brake = 0;
    if (mode === 'steady' || t < 0) { const ev = v0 - v; iV += ev * DT; gas = clamp(0.25 + 0.8 * ev + 0.4 * iV, 0, 1); }
    if (t >= 0 && mode !== 'steady') {
      if (partGas === null) partGas = gas;
      gas = mode === 'part' ? partGas : 0;
      if (mode.startsWith('brake')) brake = +mode.slice(5) * L * Math.max(0, 1 - t / 0.5);
    }
    let cmd;
    if (!onCircle) { cmd = -0.05 * y - 0.5 * car.yawRate; } // hold the straight
    else {
      const dist = Math.hypot(x, y - R), rT = v / R + 2 * (dist - R) / R * v / R;
      const e = rT - car.yawRate;
      cmd = Math.atan(car.wheelbaseMeters * rT / Math.max(v, 1)) * R2D / car.wheelLock + 0.6 * e + 1.5 * iY;
      const maxCmd = (Math.atan2(vy + K.a * car.yawRate, Math.max(vx, 1)) * R2D + OVERDRIVE * peak) / car.wheelLock;
      if (cmd > maxCmd) cmd = maxCmd; else iY += e * DT;
      if (beta < -3) cmd += KB * (beta + 3) / car.wheelLock; // catch the rear (β < 0 = rear out in this right turn)
    }
    steer = clamp(steer + 0.3 * (clamp(cmd) - steer));
    car.controls = { forward: gas, backward: 0, steering: steer, brake, restart: false };
    car.applyControls(DT);
    const h = car.angle * D2R, f = car.speed / 3.6, s = car.lateralSpeed;
    x += (Math.cos(h) * f - Math.sin(h) * s) * DT; y += (Math.sin(h) * f + Math.cos(h) * s) * DT; t += DT;
    if (t > 0) rows.push({ t, beta: Math.atan2(s, Math.max(f, 1e-9)) * R2D, steer: car.steeringAngle / car.steeringLock, wheelDeg: car.steeringAngle,
      aF: -car.slipFront * R2D, aR: -car.slipRear * R2D, dev: Math.hypot(x, y - R) - R, v: Math.hypot(f, s) * 3.6, lift: car.rearLift,
      latG: car.lateralG, gR: car.gripRear, spool: mom.spool, push: mom.push, inCircle: x >= 0 || mode === 'steady' });
  }
  return { rows, peak, partGas, L };
}
// steady max: highest speed (0.5 km/h steps) that holds the circle 6 s (|dev| < 0.5 m last 2 s, β > -6°)
function vmax(kart, R) {
  let best = 0;
  for (let v = 15; v <= 110; v += 0.5) {
    const o = run(kart, R, v, 'steady', 6), tail = o.rows.filter(r => r.t > 4);
    if (tail.every(r => Math.abs(r.dev) < 0.5 && r.beta > -6) && tail[tail.length - 1].v > v - 1.5) best = v; else if (best) break;
  }
  return best;
}
const f = (n, d = 1) => (n >= 0 ? '+' : '') + n.toFixed(d);
const KARTS = (process.env.KARTS || 'Hyrkart270cc,Hyrkart390cc,Racingkart125cc').split(',');
const RADII = (process.env.RADII || '10,25').split(',').map(Number);
console.log('kart R k mode | worst β | peak aF (front peak) / aR | max dev m | steer min (wheel°) t | min lift | push/spool N·m at worst β | outcome');
for (const k of KARTS) for (const R of RADII) {
  const vm = vmax(k, R);
  console.log(`== ${k} R ${R} m: steady max ${vm} km/h`);
  for (const kk of [1.05, 1.10, 1.20]) for (const mode of ['lift', 'part', 'brake0.3', 'brake0.6']) {
    const o = run(k, R, vm * kk, mode), rs = o.rows.filter(r => r.inCircle);
    const w = rs.reduce((m, r) => r.beta < m.beta ? r : m, rs[0]);
    const nose = Math.max(...rs.map(r => r.beta));
    const aF = Math.max(...rs.map(r => r.aF)), aR = Math.max(...rs.map(r => r.aR)), dev = Math.max(...rs.map(r => r.dev));
    const mn = rs.reduce((m, r) => r.steer < m.steer ? r : m, rs[0]), opp = rs.find(r => r.steer < 0);
    const spun = rs.some(r => Math.abs(r.beta) > 45);
    const outcome = spun ? 'SPUN' : w.beta < -5 ? (rs[rs.length - 1].beta > -3 ? 'caught slide' : 'still sliding') : dev > 1.5 ? 'ran wide' : 'held line';
    const fp = aF > o.peak * 1.2 ? 'F past peak' : '';
    console.log(`${k.slice(0, 7)} ${R} ${kk} ${mode.padEnd(8)}| ${f(w.beta)} (nose-in max ${f(nose)}) | ${aF.toFixed(1)} (${o.peak.toFixed(1)}) / ${aR.toFixed(1)} ${fp} | ${dev.toFixed(1)} | ${opp ? f(mn.steer, 2) + ' (' + f(mn.wheelDeg, 0) + '°) ' + opp.t.toFixed(2) + 's' : 'none'} | ${Math.min(...rs.map(r => r.lift)).toFixed(2)} | ${w.push.toFixed(0)}/${w.spool.toFixed(0)} | ${outcome}${mode === 'part' ? ' gas ' + o.partGas.toFixed(2) : ''}`);
  }
}
