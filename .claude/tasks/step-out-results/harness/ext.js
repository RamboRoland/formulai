// Scope addition: controllability, gas sweep, steering step. Measure only.
const path = require('path');
const SRC = process.env.SRC || '/Users/robinljungstrom/Projects/formula-ai/formulai/server/src';
const { kartConstants } = require(path.join(SRC, 'game/cars/physics/kartConstants'));
const DT = 1 / 60, G = 9.81, D2R = Math.PI / 180, R2D = 180 / Math.PI;
const clamp = (x, lo = -1, hi = 1) => Math.max(lo, Math.min(hi, x));
const make = (k) => new (require(path.join(SRC, 'game/cars/gokarts', k))[k])({ startPosition: { x: 0, y: 0 }, startAngle: 0 });
const KP = 0.6, KI = 1.5, SM = 0.3;
// exit(t, st) → { gas, steer?: number | 'ctl' }; returns rows after t=0
function sim(kart, v0kmh, ayf, exitFn, T = 3) {
  const car = make(kart), K = kartConstants(car);
  const v0 = v0kmh / 3.6, R = v0 * v0 / (ayf * car.gripG * G);
  car.speed = v0kmh; car.yawRate = v0 / R;
  let x = 0, y = 0, t = -6, steer = 0, iY = 0, iV = 0, gas = 0.3, st0 = null;
  const rows = [], mem = {};
  while (t < T) {
    const vx = car.speed / 3.6, vy = car.lateralSpeed, v = Math.hypot(vx, vy);
    const beta = Math.atan2(vy, Math.max(vx, 1e-9)) * R2D;
    let mode = 'ctl';
    if (t < 0) { const ev = v0 - v; iV += ev * DT; gas = clamp(0.25 + 0.8 * ev + 0.4 * iV, 0, 1); }
    else { if (!st0) st0 = { steer, gas }; const o = exitFn(t, { beta, st0, mem, car }); gas = o.gas; mode = o.steer; }
    if (mode === 'ctl') {
      const dist = Math.hypot(x, y - R), rT = v / R + 2 * (dist - R) / R * v / R;
      const e = rT - car.yawRate;
      let cmd = Math.atan(car.wheelbaseMeters * rT / Math.max(v, 1)) * R2D / car.wheelLock + KP * e + KI * iY;
      const maxCmd = (Math.atan2(vy + K.a * car.yawRate, Math.max(vx, 1)) * R2D + K.frontPeakSlipDeg) / car.wheelLock;
      if (cmd > maxCmd) cmd = maxCmd; else iY += e * DT;
      steer = clamp(steer + SM * (clamp(cmd) - steer));
    } else steer = mode;
    car.controls = { forward: gas, backward: 0, steering: steer, brake: 0, restart: false };
    car.applyControls(DT);
    const h = car.angle * D2R, f = car.speed / 3.6, s = car.lateralSpeed;
    x += (Math.cos(h) * f - Math.sin(h) * s) * DT; y += (Math.sin(h) * f + Math.cos(h) * s) * DT; t += DT;
    if (t > 0) rows.push({ t, beta: Math.atan2(s, Math.max(f, 1e-9)) * R2D, steer: car.steeringAngle / car.steeringLock, wheel: car.wheelAngle,
      aF: car.slipFront * R2D, aR: car.slipRear * R2D, yaw: car.yawRate * R2D, radius: Math.hypot(x, y - R), v: Math.hypot(f, s) * 3.6, gas, eased: mem.eased });
  }
  return { rows, R, st0 };
}
const f = (n, d = 1) => (n >= 0 ? '+' : '') + n.toFixed(d);
const minB = rs => Math.min(...rs.map(r => r.beta));
const KARTS = (process.env.KARTS || 'Racingkart125cc,Hyrkart270cc,Hyrkart390cc').split(',');
const V = +(process.env.V || 45), AYF = +(process.env.AYF || 0.75);
for (const k of KARTS) {
  console.log(`\n### ${k}  entry ${V} km/h, ${AYF} × gripG`);
  // 3. gas sweep, steering held
  const sweep = [0.25, 0.5, 0.75, 1].map(g => { const o = sim(k, V, AYF, (t, s) => ({ gas: g, steer: s.st0.steer }), 2.5);
    return `${g}: β ${f(minB(o.rows))}° aR ${Math.max(...o.rows.map(r => -r.aR)).toFixed(1)}°`; });
  console.log(`gas sweep (held steer, 2.5 s, worst β / rear slip): ${sweep.join(' | ')}`);
  // 2a. ease gas at |β| > 5°
  for (const eg of [0.5, 0]) {
    const o = sim(k, V, AYF, (t, s) => { if (!s.mem.eased && s.beta < -5) s.mem.eased = t; return { gas: s.mem.eased ? eg : 1, steer: s.st0.steer }; }, 4);
    const te = o.rows.find(r => r.eased)?.eased;
    if (te === undefined) { console.log(`ease→${eg}: β never past −5° on full gas (worst ${f(minB(o.rows))}°)`); continue; }
    const after = o.rows.filter(r => r.t >= te), worst = minB(after), back = after.find(r => r.beta > -2 && r.t > te);
    console.log(`ease→${eg} at ${te.toFixed(2)} s: worst β after ${f(worst)}° (+${(worst + 5).toFixed(1)} past trigger), overshoot max β ${f(Math.max(...after.map(r => r.beta)))}°, back < 2° ${back ? 'after ' + (back.t - te).toFixed(2) + ' s' : 'NO within ' + (4 - te).toFixed(1) + ' s'}${worst < -45 ? ' SPIN' : ''}`);
  }
  // 2b. path controller full gas: smoothness of the countersteer
  const c = sim(k, V, AYF, () => ({ gas: 1, steer: 'ctl' }), 2.5);
  let rev = 0, maxRate = 0; for (let i = 2; i < c.rows.length; i++) { const d1 = c.rows[i].steer - c.rows[i - 1].steer, d0 = c.rows[i - 1].steer - c.rows[i - 2].steer; if (d1 * d0 < 0 && Math.abs(d1) > 0.003) rev++; maxRate = Math.max(maxRate, Math.abs(d1) / DT); }
  const mn = c.rows.reduce((m, r) => r.steer < m.steer ? r : m, c.rows[0]), opp = c.rows.find(r => r.steer < 0);
  console.log(`hold-R full gas: min steer ${f(mn.steer, 2)} (${f(mn.wheel)}° whl) at ${mn.t.toFixed(2)} s, opp-lock ${opp ? 'from ' + opp.t.toFixed(2) + ' s' : 'none'}, worst β ${f(minB(c.rows))}°, steer reversals ${rev}, max rate ${maxRate.toFixed(1)}/s${minB(c.rows) < -45 ? ' SPIN' : ''}`);
  // 4. steering step at the steady part gas
  for (const [add, G1] of [[0.1, 0], [0.25, 0], [0.5, 0], [0.1, 1], [0.25, 1], [0.5, 1]]) {
    const o = sim(k, V, AYF, (t, s) => ({ gas: G1 ? 1 : s.st0.gas, steer: clamp(s.st0.steer + add) }), 2);
    const last = o.rows[o.rows.length - 1];
    const yawMax = Math.max(...o.rows.map(r => r.yaw));
    console.log(`steer +${add} (→${f(clamp(o.st0.steer + add), 2)}), gas ${G1 ? '1.00' : o.st0.gas.toFixed(2)}: worst β ${f(minB(o.rows))}°, peak aF ${Math.max(...o.rows.map(r => -r.aF)).toFixed(1)}° aR ${Math.max(...o.rows.map(r => -r.aR)).toFixed(1)}°, yaw ${f(o.rows[0].yaw, 0)}→peak ${yawMax.toFixed(0)}°/s, radius ${o.R.toFixed(1)}→${last.radius.toFixed(1)} m, v ${last.v.toFixed(0)}`);
  }
}
