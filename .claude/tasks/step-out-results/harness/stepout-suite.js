// Step-out suite (spec v2, .claude/tasks/step-out-spec.md): one line per scenario × kart.
// node -r ts-node/register stepout-suite.js [--src <server/src>] [--karts a,b] [--only <regex>] [--brk <braking-suite output>]
// Measure only: drives the kart classes headless (no track), right-hand turns.
const path = require('path');
const fs = require('fs');
const argv = process.argv.slice(2);
const arg = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const SRC = path.resolve(arg('--src') || '/Users/robinljungstrom/Projects/formula-ai/formulai/server/src');
const ONLY = arg('--only') ? new RegExp(arg('--only')) : null;
const BRK = arg('--brk');
const KARTS = (arg('--karts') || 'Hyrkart270cc,Hyrkart390cc,Racingkart125cc,HyrkartCentralen').split(',');
const SHORT = { Hyrkart270cc: '270cc', Hyrkart390cc: '390cc', Racingkart125cc: 'Racing', HyrkartCentralen: 'Centralen' };
const RENTAL = (k) => k === 'Hyrkart270cc' || k === 'Hyrkart390cc';
const REPORT_ONLY = (k) => k === 'HyrkartCentralen';
const { kartConstants } = require(path.join(SRC, 'game/cars/physics/kartConstants'));
const { steeringTable } = require(path.join(SRC, 'game/cars/steeringTable'));
const DT = 1 / 60, G = 9.81, R2D = 180 / Math.PI, D2R = Math.PI / 180;
const clamp = (x, lo = -1, hi = 1) => Math.max(lo, Math.min(hi, x));
const classes = {};
const make = (k) => { classes[k] = classes[k] || require(path.join(SRC, 'game/cars/gokarts', k))[k]; return new classes[k]({ startPosition: { x: 0, y: 0 }, startAngle: 0 }); };
const f0 = (n) => n.toFixed(0), f1 = (n) => n.toFixed(1), f2 = (n) => n.toFixed(2);

// ---------------------------------------------------------------- simulation
// Right turn. Straight along +x until turn-in at x = 0 (pre seconds before), circle centre (0, R).
// ctl(s) → { gas: number | 'hold', brake, steer: number | 'arc' | 'catch' | 'kbd' } ; s has t (0 = turn-in), car, beta, betaOut, …
function sim(kart, o) {
  const car = make(kart), K = kartConstants(car);
  const R = o.R || 1e9;
  car.speed = o.v0;
  if (o.onCircle) car.yawRate = o.v0 / 3.6 / R;
  let x = o.onCircle ? 0 : -(o.v0 / 3.6) * (o.pre || 0), y = 0, t = -(o.pre || 0), iY = 0, iV = 0, steerCmd = 0, prevCourse = null;
  const vHold = (o.vHold ?? o.v0) / 3.6;
  const rows = [], mem = { cue: null };
  const table = o.kbd ? steeringTable(car) : null;
  while (t < o.T - 1e-9) {
    const vx = car.speed / 3.6, vy = car.lateralSpeed, v = Math.hypot(vx, vy);
    const beta = Math.atan2(vy, Math.max(vx, 1e-9)) * R2D;
    const s = { t, car, beta, betaOut: -beta, v, mem, x, y };
    const c = o.ctl(s);
    // gas
    let gas = c.gas ?? 0;
    if (gas === 'hold') { const ev = (c.vHold ?? vHold) - v; iV += ev * DT; gas = clamp(0.25 + 0.8 * ev + 0.4 * iV, 0, 1); }
    // steering
    let target;
    const arc = () => {
      const dist = Math.hypot(x, y - R), rT = v / R + 2 * (dist - R) / R * v / R;
      const e = rT - car.yawRate;
      let cmd = Math.atan(car.wheelbaseMeters / R) * R2D / car.wheelLock + 0.6 * e + 1.5 * iY;
      const maxCmd = (Math.atan2(vy + K.a * car.yawRate, Math.max(vx, 1)) * R2D + K.frontPeakSlipDeg) / car.wheelLock; // lineBot: the front within its peak
      if (cmd > maxCmd) cmd = maxCmd; else iY += e * DT;
      iY = clamp(iY, -1, 1);
      return clamp(cmd);
    };
    if (c.steer === 'arc') target = arc();
    else if (c.steer === 'catch') target = clamp((beta - 0.05 * (car.yawRate - v / R) * R2D) / car.wheelLock); // CATCH-H: wheels along the travel
    else if (c.steer === 'kbd') {
      const at = (row) => { const sp = table.speeds; const kmh = v * 3.6; if (kmh <= sp[0]) return row[0]; for (let i = 1; i < sp.length; i++) if (kmh <= sp[i]) return row[i - 1] + (row[i] - row[i - 1]) * (kmh - sp[i - 1]) / (sp[i] - sp[i - 1]); return row[row.length - 1]; };
      const limit = at(table.coast) + (at(table.gas) - at(table.coast)) * gas;
      const counter = Math.abs(beta) > 3 ? 1.5 * (beta - Math.sign(beta) * 3) / car.wheelLock : 0;
      target = clamp((c.side ?? 1) * limit + counter);
    } else target = c.steer;
    if (c.steer === 'arc') steerCmd = steerCmd + 0.3 * (target - steerCmd); else steerCmd = target;
    if (c.scale !== undefined) steerCmd = target * c.scale; // turn-in ramp of the arc command
    car.controls = { forward: gas, backward: 0, steering: steerCmd, brake: c.brake ?? 0, restart: false };
    car.applyControls(DT);
    const h = car.angle * D2R, fw = car.speed / 3.6, sd = car.lateralSpeed;
    x += (Math.cos(h) * fw - Math.sin(h) * sd) * DT; y += (Math.sin(h) * fw + Math.cos(h) * sd) * DT; t += DT;
    const vv = Math.hypot(fw, sd), course = h + Math.atan2(sd, Math.max(fw, 1e-9));
    let dc = prevCourse === null ? 0 : course - prevCourse; dc = ((dc + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; prevCourse = course;
    const b = Math.atan2(sd, Math.max(fw, 1e-9)) * R2D;
    rows.push({ t, v: vv * 3.6, k: car.yawRate / Math.max(vv, 0.5), kp: dc / DT / Math.max(vv, 0.5), beta: b, betaOut: -b, wheel: car.wheelAngle, steer: car.steeringAngle / car.steeringLock, lift: car.rearLift, locked: car.rearLocked, cmd: steerCmd });
  }
  return { rows, car };
}
// metrics
const within = (rows, a, b) => rows.filter(r => r.t > a && r.t <= b);
const mean = (rs, k) => rs.length ? rs.reduce((a, r) => a + r[k], 0) / rs.length : NaN;
const maxOf = (rs, k) => rs.length ? Math.max(...rs.map(r => r[k])) : NaN;
const TR = (rows, tw) => maxOf(within(rows, tw + 0.2, tw + 0.5), 'k') / mean(within(rows, tw + 1.5, tw + 2.0), 'k');
const spun = (rows) => rows.some(r => r.v > 8 && Math.abs(r.beta) > 45);
const outPeak = (rows, a = -1e9, b = 1e9) => maxOf(within(rows, a, b).filter(r => r.v > 8), 'betaOut');
// countersteer needed: wheel past straight (against the right turn) ≥ 0.1 s while the path still bends right
const counterNeeded = (rows) => { let n = 0, best = 0; for (const r of rows) { if (r.t > 0 && r.steer < 0 && r.kp > 0) { n++; best = Math.max(best, n); } else n = 0; } return best >= 6; };
const minSteer = (rows) => Math.min(...rows.filter(r => r.t > 0).map(r => r.steer));
const snapTime = (rows) => { const a = rows.find(r => r.betaOut >= 5); if (!a) return null; const b = rows.find(r => r.t > a.t && r.betaOut >= 20); return b ? b.t - a.t : null; };
const isSnap = (kart, rows) => { const s = snapTime(rows); return s !== null && s < (kart === 'Racingkart125cc' ? 0.15 : 0.25); };
// caught: from the cue (β_out ≥ 5°), β_out < 5° held 0.3 s, no overshoot past −10°; returns seconds or null
const caughtTime = (rows) => {
  const cue = rows.find(r => r.betaOut >= 5); if (!cue) return { none: true };
  let start = null;
  for (const r of rows) { if (r.t <= cue.t) continue; if (r.betaOut < -10) return { t: null, overshoot: true }; if (r.betaOut < 5) { if (start === null) start = r.t; if (r.t - start >= 0.3) return { t: start - cue.t, peak: outPeak(rows) }; } else start = null; }
  return { t: null, peak: outPeak(rows) };
};

// ---------------------------------------------------------------- kart data: steady max g (held speed, steering sweep)
const sweepCache = {};
function steady(kart, kmh) {
  const key = kart + kmh; if (sweepCache[key]) return sweepCache[key];
  const runs = [];
  for (let s = 0.02; s <= 1.0001; s += 0.02) {
    const { rows } = sim(kart, { v0: kmh, T: 4, ctl: () => ({ gas: 'hold', steer: s }) });
    const w = within(rows, 3, 4);
    runs.push({ s, g: mean(w, 'k') * (mean(w, 'v') / 3.6) ** 2 / G, v: mean(w, 'v'), slid: rows.some(r => Math.abs(r.beta) > 10) });
  }
  let ok = runs.filter(r => !r.slid && r.v > kmh - 2);
  if (!ok.length) ok = runs.filter(r => !r.slid); // the kart can't hold this speed at any steering (low power): keep the runs that didn't slide
  if (!ok.length) ok = runs;
  const gmax = Math.max(...ok.map(r => r.g));
  const best = ok.find(r => r.g >= 0.98 * gmax);
  return (sweepCache[key] = { gmax, s: best.s, runs: ok });
}
const amax = (kart, kmh) => steady(kart, Math.max(20, Math.round(kmh / 5) * 5)).gmax;
// clean speed on R: √(0.95 · a_max · R), a_max measured near that speed (2 passes)
const vClean = (kart, R) => { let v = Math.sqrt(0.95 * 1.35 * G * R) * 3.6; for (let i = 0; i < 2; i++) v = Math.sqrt(0.95 * amax(kart, v) * G * R) * 3.6; return v; };

// ---------------------------------------------------------------- entries
// seq: 'a' brake 0.6L released while steering in, 'b' brake on 0.2 s into the turn-in, 'c' full gas → lift 0.3 s → steer, 'plain' (gasMode before),
// ramp: wheel-in seconds. after: { driver: 'arc'|'catch'|'kbd'|'none', gasAfter: 'apex'|'hold'|'lift'|'full' }
function entry(kart, R, vIn, seq, ramp, after = {}) {
  const probe = make(kart), L = probe.brakeLock();
  const BRK = 0.6 * L, pre = seq === 'c' ? 1.3 : 0.8;
  // straight braking: start faster so the turn-in speed ≈ vIn
  let v0 = vIn;
  if (seq === 'a' || seq === 'b') {
    const drop = (vs) => { const r = sim(kart, { v0: vs, T: 0.8, ctl: () => ({ brake: BRK, steer: 0 }) }).rows; return vs - r[r.length - 1].v; };
    v0 = vIn + drop(vIn + 10); v0 = vIn + drop(v0);
  }
  const driver = after.driver || 'arc', gasAfter = after.gasAfter || 'apex', tKbdSide = after.kbdSide ?? 1;
  return sim(kart, {
    v0, R, pre, T: 3.2, vHold: vIn, kbd: driver === 'kbd',
    ctl: (s) => {
      const t = s.t, m = s.mem;
      if (t < 0) { // the straight
        if (seq === 'a' || seq === 'b') return { brake: BRK, steer: 0 };
        if (seq === 'c') return { gas: t < -0.3 ? 1 : 0, steer: 0 };
        return { gas: after.gasBefore ?? 'hold', steer: 0 };
      }
      let brake = 0;
      if (seq === 'a') brake = BRK * Math.max(0, 1 - t / ramp);
      if (seq === 'b') brake = t < 0.2 ? BRK : 0;
      let gas = 0;
      if (gasAfter === 'apex') gas = t >= 1.0 ? 'hold' : 0;
      else if (gasAfter === 'hold') gas = 'hold';
      else if (gasAfter === 'full') gas = 1;
      else if (gasAfter === 'fullAtApex') gas = t >= 1.0 ? 1 : 0;
      if (m.cue === null && s.betaOut >= 5 && s.v > 8 / 3.6) m.cue = t;
      if (driver !== 'arc' && m.cue !== null) {
        if (driver === 'none') { if (m.frozen === undefined) m.frozen = s.car.steeringAngle / s.car.steeringLock; return { gas, brake, steer: m.frozen }; }
        if (driver === 'kbd') return { gas, brake, steer: 'kbd', side: after.kbdRelease ? 0 : tKbdSide };
        if (driver === 'catch' && t >= m.cue + 0.2 && !m.done) {
          if (s.betaOut < 5) { m.below = m.below ?? t; if (t - m.below >= 0.3) m.done = true; } else m.below = undefined;
          return { gas, brake, steer: 'catch' };
        }
      }
      if (t < ramp) return { gas, brake, steer: 'arc', scale: t / ramp };
      return { gas, brake, steer: 'arc' };
    },
  });
}

// ---------------------------------------------------------------- grading
const out = [];
const counts = {};
const rank = { PASS: 3, '≈': 2, FAIL: 1, INFO: 0 };
const worst = (...vs) => vs.filter(Boolean).reduce((a, b) => (rank[b] < rank[a] ? b : a), 'PASS');
const atMost = (v, pass, approx) => v <= pass ? 'PASS' : v <= approx ? '≈' : 'FAIL';
const atLeast = (v, pass, approx) => v >= pass ? 'PASS' : v >= approx ? '≈' : 'FAIL';
const inRange = (v, lo, hi, alo, ahi) => v >= lo && v <= hi ? 'PASS' : v >= alo && v <= ahi ? '≈' : 'FAIL';
function line(group, id, kart, measured, criterion, verdict) {
  if (REPORT_ONLY(kart) && verdict !== 'INFO') verdict = `INFO(${verdict})`;
  const g = group; counts[g] = counts[g] || {}; const c = counts[g][kart] = counts[g][kart] || { PASS: 0, '≈': 0, FAIL: 0, INFO: 0 };
  c[verdict.startsWith('INFO') ? 'INFO' : verdict]++;
  out.push({ group, id, kart, measured, criterion, verdict });
  console.log(`${group.padEnd(2)} ${id.padEnd(22)} ${SHORT[kart].padEnd(9)} ${verdict.padEnd(10)} ${measured}   [${criterion}]`);
}
const want = (id) => !ONLY || ONLY.test(id);
const catchVerdict = (ct, pass, approx) => ct.none ? null : ct.overshoot ? 'FAIL' : ct.t === null ? 'FAIL' : (ct.peak ?? 0) >= 45 ? 'FAIL' : atMost(ct.t, pass, approx);
const ctStr = (ct) => ct.none ? 'no step-out' : ct.overshoot ? 'overshoot past −10°' : ct.t === null ? `not caught (peak ${f0(ct.peak)}°)` : `caught ${f2(ct.t)} s (peak ${f0(ct.peak)}°)`;
const snaps = [];
const noteSnap = (id, kart, rows) => { if (isSnap(kart, rows)) snaps.push(`${id} ${SHORT[kart]} (${f2(snapTime(rows))} s)`); };

// ---------------------------------------------------------------- braking-suite rows (N1, N7, N8 + old verdicts)
let brk = null;
if (BRK && fs.existsSync(BRK)) {
  brk = {};
  for (const l of fs.readFileSync(BRK, 'utf8').split('\n')) {
    const p = l.split('|').map(x => x.trim()); if (p.length < 8) continue;
    brk[`${p[1]}::${p[2]}`] = { result: p[5], status: p[6] };
  }
}
const brkRow = (id, kart) => brk && brk[`${id}::${SHORT[kart] === 'Racing' ? 'Racing125' : SHORT[kart]}`];

for (const kart of KARTS) {
  const car0 = make(kart), RK = kart === 'Racingkart125cc';
  const wheelSteer = (w) => clamp(w * 32 / 90 / car0.wheelLock); // rental steering-wheel degrees → this kart's steering, same front-wheel angle (suite convention)

  // ---------- T1 STEP
  if (want('T1')) {
    const res = [];
    for (const kmh of RK ? [60, 80] : [45, 60]) {
      const st = steady(kart, kmh);
      const { rows, car } = sim(kart, { v0: kmh, T: 2.6, pre: 0.5, ctl: (s) => ({ gas: 'hold', steer: s.t < 0 ? 0 : st.s }) });
      const tw = rows.find(r => r.t > 0 && Math.abs(r.steer - st.s) < 1e-6)?.t ?? 0.1;
      res.push({ kmh, tr: TR(rows, tw), bo: outPeak(rows, 0, 0.8) }); noteSnap('T1', kart, rows);
    }
    const hi = res[1];
    line('T', 'T1 STEP', kart, `TR ${f2(hi.tr)} at ${hi.kmh} (${f2(res[0].tr)} at ${res[0].kmh}); β_out ${f1(hi.bo)}°`, 'TR ≥ 1.15 (≈ 1.08) at the higher speed', atLeast(hi.tr, 1.15, 1.08));
  }

  // ---------- T2 ENTRY (R 25 m, 1.05 × v_c)
  const vc25 = vClean(kart, 25), vT2 = 1.05 * vc25;
  const t2 = {};
  if (want('T2') || want('T6') || want('G4') || want('C')) {
    for (const seq of ['a', 'b', 'c']) {
      const arc = entry(kart, 25, vT2, seq, 0.3);
      const ct = caughtTime(entry(kart, 25, vT2, seq, 0.3, { driver: 'catch' }).rows);
      const tr = TR(arc.rows, 0.3), bo = outPeak(arc.rows, 0, 0.8), cn = counterNeeded(arc.rows);
      t2[seq] = { tr, bo, cn, ct, rows: arc.rows }; noteSnap(`T2${seq}`, kart, arc.rows);
      if (want('T2')) line('T', `T2 ENTRY (${seq})`, kart, `${f1(vT2)} km/h: TR ${f2(tr)}, β_out ${f1(bo)}°, countersteer ${cn ? 'yes ' + f2(minSteer(arc.rows)) : 'no'}, CATCH-H ${ctStr(ct)}`,
        'TR ≥ 1.15 (≈ 1.08); β_out 3–15° (≈ 2–18); countersteer yes; caught ≤ 1.0 s (≈ 1.5)',
        worst(atLeast(tr, 1.15, 1.08), inRange(bo, 3, 15, 2, 18), cn ? 'PASS' : 'FAIL', catchVerdict(ct, 1.0, 1.5)));
    }
  }
  // ---------- T3 STEER-RATE
  if (want('T3')) {
    const r = [0.1, 0.25, 0.5, 1.0].map(ramp => { const e = entry(kart, 25, vT2, 'a', ramp); return { ramp, tr: TR(e.rows, ramp), bo: outPeak(e.rows, 0, ramp + 0.8) }; });
    const mono = r.every((x, i) => i === 0 || (x.tr <= r[i - 1].tr + 0.02 && x.bo <= r[i - 1].bo + 1));
    const last = r[3];
    line('T', 'T3 STEER-RATE', kart, r.map(x => `${x.ramp}s TR ${f2(x.tr)} β ${f1(x.bo)}`).join(' | '), 'not decreasing with faster steering (±0.02 / 1°); 1.0 s clean TR ≤ 1.05, β_out ≤ 5°',
      worst(mono ? 'PASS' : 'FAIL', atMost(last.tr, 1.05, 1.08), atMost(last.bo, 5, 7)));
  }
  // ---------- T4 SPEED
  if (want('T4') || want('G3')) {
    const speeds = RK ? [30, 40, 50, 60, 70, 80, 90] : [30, 40, 50, 60, 70];
    const r = speeds.map(kmh => { const a = amax(kart, kmh), R = (kmh / 1.05 / 3.6) ** 2 / (0.95 * a * G); const e = entry(kart, R, kmh, 'a', 0.3); noteSnap(`T4 ${kmh}`, kart, e.rows); return { kmh, R, tr: TR(e.rows, 0.3), bo: outPeak(e.rows, 0, 1.1), cn: counterNeeded(e.rows) }; });
    const mono = r.every((x, i) => i === 0 || (x.tr >= r[i - 1].tr - 0.02 && x.bo >= r[i - 1].bo - 1));
    const at30 = r[0], high = r.filter(x => x.kmh >= 50);
    line('T', 'T4 SPEED', kart, r.map(x => `${x.kmh}(R${f0(x.R)}) TR ${f2(x.tr)} β ${f1(x.bo)}${x.cn ? ' CS' : ''}`).join(' | '),
      'rotation not decreasing with speed (±0.02 / 1°); 30 km/h no countersteer; ≥ 50 km/h countersteer needed',
      worst(mono ? 'PASS' : 'FAIL', at30.cn ? 'FAIL' : 'PASS', high.every(x => x.cn) ? 'PASS' : high.some(x => x.cn) ? '≈' : 'FAIL'));
  }
  // ---------- T6 THEN PUSH
  if (want('T6')) {
    // replay with +50 % lock from 1.8 s (1.5 s after the wheel is in)
    const rows2 = (() => {
      let lock = null;
      const probe = make(kart), L = probe.brakeLock(), BRK = 0.6 * L;
      let v0 = vT2; const drop = (vs) => { const r = sim(kart, { v0: vs, T: 0.8, ctl: () => ({ brake: BRK, steer: 0 }) }).rows; return vs - r[r.length - 1].v; };
      v0 = vT2 + drop(vT2 + 10); v0 = vT2 + drop(v0);
      return sim(kart, { v0, R: 25, pre: 0.8, T: 3.2, vHold: vT2, ctl: (s) => {
        if (s.t < 0) return { brake: BRK, steer: 0 };
        const brake = BRK * Math.max(0, 1 - s.t / 0.3), gas = s.t >= 1.0 ? 'hold' : 0;
        if (s.t >= 1.8) { if (lock === null) lock = clamp(1.5 * s.car.steeringAngle / s.car.steeringLock); return { gas, brake, steer: lock }; }
        if (s.t < 0.3) return { gas, brake, steer: 'arc', scale: s.t / 0.3 };
        return { gas, brake, steer: 'arc' };
      } }).rows;
    })();
    const kBefore = mean(within(rows2, 1.5, 1.8), 'k'), kAfter = mean(within(rows2, 2.7, 3.2), 'k');
    const bBefore = mean(within(rows2, 1.5, 1.8), 'betaOut'), bAfter = maxOf(within(rows2, 1.8, 3.2), 'betaOut');
    const rise = (kAfter / kBefore - 1) * 100;
    line('T', 'T6 THEN PUSH', kart, `k ${rise >= 0 ? '+' : ''}${f1(rise)} %, β_out ${f1(bBefore)} → peak ${f1(bAfter)}°`, 'k rises ≤ 2 % (≈ 4), β_out does not rise (≈ +1°)',
      worst(atMost(rise, 2, 4), atMost(bAfter - bBefore, 0.5, 1.5)));
  }

  // ---------- N1 STRAIGHT (braking suite)
  if (want('N1')) {
    if (!brk) line('N', 'N1 STRAIGHT', kart, 'no braking-suite output (--brk)', '', 'INFO');
    else {
      const stops = Object.keys(brk).filter(k => k.startsWith('STOP ') && k.endsWith('::' + (SHORT[kart] === 'Racing' ? 'Racing125' : SHORT[kart])));
      const slips = stops.map(k => +(brk[k].result.match(/slip ([\d.]+)°/) || [0, NaN])[1]).filter(x => !isNaN(x));
      const h1 = brkRow('H1', kart), st = h1 ? +(h1.result.match(/straight ([\d.]+)°/) || [0, NaN])[1] : NaN;
      line('N', 'N1 STRAIGHT', kart, `STOP rows (${slips.length}) worst ${f1(Math.max(...slips))}°; H1 straight ${f1(st)}° (old ${h1?.status})`, '|β| ≤ 2° (≈ 3); H1 < 1°', worst(atMost(Math.max(...slips), 2, 3), atMost(st, 0.99, 1.5)));
    }
  }
  // ---------- N2 L2
  if (want('N2')) {
    const kmh = kart === 'HyrkartCentralen' ? 60 : 75;
    const res = [0.25, 1].map(w => {
      const { rows } = sim(kart, { v0: kmh, T: 4, ctl: () => ({ brake: 1, steer: wheelSteer(w) }) });
      const lk = rows.find(r => r.locked); const t0 = lk ? lk.t : 0;
      const b = maxOf(within(rows, t0, t0 + 0.5), 'betaOut');
      const at30 = rows.find(r => r.v < 30); const b30 = at30 ? Math.abs(at30.beta) : NaN;
      return { w, b, b30, spin: spun(rows) };
    });
    const worstB = Math.max(...res.map(r => r.b));
    line('N', 'N2 L2', kart, res.map(r => `w ${r.w}°: β_out ${f1(r.b)}° in 0.5 s of the lock, |β| ${f0(r.b30)}° at 30 km/h${r.spin ? ', spins' : ''}`).join(' | ') + ` (old L2 ${brkRow('L2', kart)?.status ?? '?'})`,
      'β_out < 10° within 0.5 s of the lock (≈ 15°); [decision 4: catchable below ~30 km/h = INFO]', atMost(worstB, 9.99, 15));
  }
  // ---------- N3 GAS-EXIT (rentals) and G1 rentals
  const vc10 = vClean(kart, 10);
  if (RENTAL(kart) && (want('N3') || want('G1'))) {
    const s3 = (gas, driver) => {
      const { rows } = sim(kart, { v0: vc10, R: 10, onCircle: true, T: 5.5, ctl: (s) => {
        if (s.t < 4) return { gas: 'hold', steer: 'arc' };
        if (driver === 'hold') { if (s.mem.h === undefined) s.mem.h = s.car.steeringAngle / s.car.steeringLock; return { gas, steer: s.mem.h }; }
        return { gas, steer: 'arc' };
      } });
      const after = rows.filter(r => r.t > 4);
      return { bo: outPeak(after), cn: counterNeeded(after.map(r => ({ ...r, t: r.t - 4 }))), rows: after };
    };
    const held = s3(1, 'hold'), arc = s3(1, 'arc');
    noteSnap('N3', kart, held.rows);
    if (want('N3')) line('N', 'N3 GAS-EXIT', kart, `R10 at ${f1(vc10)}: held β_out ${f1(held.bo)}°; ARC β_out ${f1(arc.bo)}°, countersteer ${arc.cn ? 'yes' : 'no'}`, 'β_out ≤ 5° (≈ 8), no countersteer',
      worst(atMost(held.bo, 5, 8), arc.cn ? 'FAIL' : 'PASS'));
    if (want('G1')) {
      const lv = [0.25, 0.5, 0.75, 1].map(g => s3(g, 'hold').bo);
      line('G', 'G1 GAS (rental)', kart, lv.map((b, i) => `${[0.25, 0.5, 0.75, 1][i]}: ${f1(b)}°`).join(' | '), 'flat, ≤ 5° (≈ 8)', atMost(Math.max(...lv), 5, 8));
    }
  }
  // ---------- N4 GAS-ANY (rentals)
  if (RENTAL(kart) && want('N4')) {
    let worstB = -1e9, where = '', anySpin = false;
    for (const kmh of [30, 45, 60]) { const st = steady(kart, kmh); for (const q of [0.25, 0.5, 0.75, 1, 1.5]) {
      const s = clamp(q * st.s); const { rows } = sim(kart, { v0: kmh, T: 2, ctl: () => ({ gas: 1, steer: s }) });
      const b = outPeak(rows); if (b > worstB) { worstB = b; where = `${kmh}/${q * 100}%`; } if (spun(rows)) anySpin = true; noteSnap(`N4 ${kmh}/${q}`, kart, rows);
    } }
    line('N', 'N4 GAS-ANY', kart, `worst β_out ${f1(worstB)}° (${where})${anySpin ? ', SPIN' : ''}`, 'no spin, β_out ≤ 10° (≈ 12)', worst(anySpin ? 'FAIL' : 'PASS', atMost(worstB, 10, 12)));
  }
  // ---------- N5 FAST-FLAT
  if (want('N5')) {
    const kmh = { Hyrkart270cc: 57.5, Hyrkart390cc: 65, HyrkartCentralen: 55, Racingkart125cc: 80 }[kart];
    const a = amax(kart, kmh), R = (kmh / 3.6) ** 2 / (0.85 * a * G);
    const { rows } = sim(kart, { v0: kmh, R, pre: 0.5, T: 3, ctl: (s) => s.t < 0 ? { gas: 1, steer: 0 } : s.t < 1 ? { gas: 1, steer: 'arc', scale: s.t } : { gas: 1, steer: 'arc' } });
    const bo = outPeak(rows, 0), tr = TR(rows, 1.0); noteSnap('N5', kart, rows);
    line('N', 'N5 FAST-FLAT', kart, `${kmh} km/h R ${f1(R)} m: β_out ${f1(bo)}°, TR ${f2(tr)}, end ${f0(rows[rows.length - 1].v)} km/h`, 'β_out ≤ 5° (≈ 8), TR ≤ 1.05 (≈ 1.08)', worst(atMost(bo, 5, 8), atMost(tr, 1.05, 1.08)));
  }
  // ---------- N6 CLEAN-HAIRPIN
  if (want('N6')) {
    const R = RK ? 12 : 10, vc = vClean(kart, R);
    let apexCmd = null;
    const { rows } = sim(kart, { v0: vc, R, pre: 0.5, T: 3.2, ctl: (s) => {
      if (s.t < 0) return { gas: 0, steer: 0 };
      if (s.t < 0.3) return { gas: 0, steer: 'arc', scale: s.t / 0.3 };
      if (s.t < 1.0) return { gas: 0, steer: 'arc' };
      if (apexCmd === null) apexCmd = s.car.steeringAngle / s.car.steeringLock;
      return { gas: Math.min(1, (s.t - 1) / 0.5), steer: apexCmd * Math.max(0, 1 - (s.t - 1)) };
    } });
    const bo = outPeak(rows, 0); noteSnap('N6', kart, rows);
    line('N', 'N6 CLEAN-HAIRPIN', kart, `R ${R} at ${f1(vc)} km/h: β_out ${f1(bo)}°`, 'β_out ≤ 7° (≈ 10)', atMost(bo, 7, 10));
  }
  // ---------- N7 / N8 from the braking suite
  if (want('N7') && brk) {
    const hp = brkRow('HAIRPIN', kart), s2 = brkRow('S2', kart), m3 = brkRow('M3', kart);
    const vals = [hp && +(hp.result.match(/worst ([\d.]+)°/) || [])[1], s2 && +(s2.result.match(/slip ([\d.]+)°/) || [])[1], m3 && +(m3.result.match(/slip ([\d.]+)°/) || [])[1]];
    const w = Math.max(...vals.filter(x => !isNaN(x)));
    line('N', 'N7 COAST-PUSH', kart, `HAIRPIN ${vals[0]}° (old ${hp?.status}), S2 ${vals[1]}°, M3 ${vals[2]}° (|slip|, either side)`, RK ? 'Racing ≤ 15° (≈ 25)' : 'rental ≤ 10° (≈ 15)', RK ? atMost(w, 15, 25) : atMost(w, 10, 15));
  }
  if (want('N8') && brk) {
    const co = brkRow('COAST', kart), st = brkRow('ST30', kart), F = brkRow('F', kart);
    const w = +(co?.result.match(/worst ([\d.]+)°/) || [])[1];
    line('N', 'N8 PART-GAS / STAND', kart, `COAST worst ${w}° (${co?.result.split('(')[1]?.split(')')[0]}; old ${co?.status}), ST30 ${st?.status}, F ${F?.status}`, 'COAST ≤ 7° (≈ 10); ST30 / F as today',
      worst(atMost(w, 7, 10), F?.status === 'FAIL' ? 'FAIL' : 'PASS'));
  }

  // ---------- S1 OVERSPEED (rentals) + G2 + C4
  if (RENTAL(kart) && (want('S1') || want('G2') || want('C'))) {
    for (const R of [10, 25]) {
      const vc = vClean(kart, R);
      for (const gasMode of ['hold', 'lift']) for (const x of [1.10, 1.20, 1.30]) {
        const vIn = vc * x, opt = { gasAfter: gasMode === 'hold' ? 'hold' : 'lift', gasBefore: 'hold' };
        const arc = entry(kart, R, vIn, 'plain', 0.3, opt);
        const ct = caughtTime(entry(kart, R, vIn, 'plain', 0.3, { ...opt, driver: 'catch' }).rows);
        const bo = outPeak(arc.rows, 0), cn = counterNeeded(arc.rows), sp = spun(arc.rows); noteSnap(`S1 R${R} ${x} ${gasMode}`, kart, arc.rows);
        const above = x >= 1.15;
        if (want('S1')) line('S', `S1 R${R} ×${x} ${gasMode}`, kart, `${f1(vIn)} km/h: β_out ${f1(bo)}°, countersteer ${cn ? 'yes ' + f2(minSteer(arc.rows)) : 'no'}${sp ? ', SPIN' : ''}; CATCH-H ${ctStr(ct)}`,
          above ? 'β_out 10–40° (≈ 8–45), countersteer yes, caught ≤ 1.5 s (≈ 2.5)' : 'below X = 1.15: clean β_out ≤ 7° (≈ 10)',
          above ? worst(inRange(bo, 10, 40, 8, 45), cn ? 'PASS' : 'FAIL', catchVerdict(ct, 1.5, 2.5) ?? 'FAIL', sp ? 'FAIL' : null) : atMost(bo, 7, 10));
        if (want('C') && x === 1.2 && gasMode === 'hold' && R === 25) {
          const none = entry(kart, R, vIn, 'plain', 0.3, { ...opt, driver: 'none' }).rows;
          line('C', 'C4 NO-CATCH S1 R25×1.2', kart, `NONE: peak β_out ${f1(outPeak(none, 0))}°${spun(none) ? ', spins' : ''}, end ${f1(none[none.length - 1].betaOut)}°`, 'report only', 'INFO');
          for (const rel of [false, true]) { const k = entry(kart, R, vIn, 'plain', 0.3, { ...opt, driver: 'kbd', kbdRelease: rel }).rows; const c2 = caughtTime(k);
            line('C', `C2 KEYBOARD S1 R25×1.2 ${rel ? 'released' : 'held'}`, kart, ctStr(c2) + (spun(k) ? ', SPIN' : ''), 'caught ≤ 2.5 s, no spin', c2.none ? 'INFO' : worst(catchVerdict(c2, 2.5, 2.75), spun(k) ? 'FAIL' : null)); }
        }
      }
      if (want('G2')) {
        const xs = [1.00, 1.05, 1.10, 1.15, 1.20, 1.25, 1.30], bs = xs.map(x => outPeak(entry(kart, R, vc * x, 'plain', 0.3, { gasAfter: 'hold' }).rows, 0));
        const ok = bs.every((b, i) => i === 0 || (b >= bs[i - 1] - 1 && b - bs[i - 1] <= 8));
        line('G', `G2 OVERSPEED R${R}`, kart, xs.map((x, i) => `${x}: ${f1(bs[i])}°`).join(' | '), 'not decreasing (±1°), ≤ 8° per 5 % step', ok ? 'PASS' : 'FAIL');
      }
    }
  }
  // ---------- S2 POWER (Racing) + G1 + C1-R + C4 + C2
  const s2run = (kartName, gas, mode) => sim(kartName, { v0: 45, R: 12, onCircle: true, T: 6.5, ctl: (s) => {
    if (s.t < 4) return { gas: 'hold', steer: 'arc' };
    if (s.mem.h === undefined) s.mem.h = s.car.steeringAngle / s.car.steeringLock;
    let g = gas;
    if (s.mem.cue === undefined && s.betaOut >= 5) s.mem.cue = s.t;
    if (mode === 'ease' && s.mem.cue !== undefined && s.t >= s.mem.cue + 0.2) g = 0.5;
    if (mode === 'kbd' && s.mem.cue !== undefined) return { gas: g, steer: 'kbd', side: 1 };
    return { gas: g, steer: s.mem.h };
  }, kbd: mode === 'kbd' });
  if (RK && (want('S2') || want('G1') || want('C'))) {
    const lv = [0.25, 0.5, 0.75, 1].map(g => { const r = s2run(kart, g).rows.filter(r => r.t > 4); return { g, bo: outPeak(r), sp: spun(r), rows: r }; });
    const top = lv[3]; noteSnap('S2 gas1', kart, top.rows);
    if (want('S2')) line('S', 'S2 POWER', kart, lv.map(x => `${x.g}: ${f1(x.bo)}°${x.sp ? ' SPIN' : ''}`).join(' | '), 'grows from ~0; at 1.0: 10–30° (≈ 8–35), no spin', worst(inRange(top.bo, 10, 30, 8, 35), top.sp ? 'FAIL' : null));
    if (want('G1')) { const ok = lv.every((x, i) => i === 0 || (x.bo >= lv[i - 1].bo - 1 && x.bo - lv[i - 1].bo <= 6));
      line('G', 'G1 GAS (Racing)', kart, lv.map(x => f1(x.bo)).join(' → ') + '°', 'not decreasing (±1°), step ≤ 6° per gas level', ok ? 'PASS' : 'FAIL'); }
    if (want('C')) {
      const ease = s2run(kart, 1, 'ease').rows.filter(r => r.t > 4).map(r => ({ ...r, t: r.t - 4 })); const ce = caughtTime(ease);
      line('C', 'C1-R EASE (S2 gas 1)', kart, ctStr(ce), 'caught ≤ 1.0 s (≈ 1.5), no full lift', ce.none ? 'INFO' : catchVerdict(ce, 1.0, 1.5));
      const none = s2run(kart, 1).rows.filter(r => r.t > 4);
      line('C', 'C4 NO-CATCH S2 gas 1', kart, `NONE: peak β_out ${f1(outPeak(none))}°${spun(none) ? ', spins' : ''}, end ${f1(none[none.length - 1].betaOut)}°`, 'report only', 'INFO');
      const kb = s2run(kart, 1, 'kbd').rows.filter(r => r.t > 4).map(r => ({ ...r, t: r.t - 4 })); const ck = caughtTime(kb);
      line('C', 'C2 KEYBOARD S2 gas 1', kart, ctStr(ck) + (spun(kb) ? ', SPIN' : ''), 'caught ≤ 2.5 s, no spin', ck.none ? 'INFO' : worst(catchVerdict(ck, 2.5, 2.75), spun(kb) ? 'FAIL' : null));
    }
  }
  // ---------- S3 BRAKE-PIVOT (+ light)
  if (want('S3')) {
    const kmh = RK ? 50 : 35, s = wheelSteer(40);
    const tap = (b, driver) => sim(kart, { v0: kmh, T: 2.0, ctl: (st) => {
      if (driver === 'catch' && st.mem.cue === null && st.betaOut >= 5) st.mem.cue = st.t;
      if (driver === 'catch' && st.mem.cue !== null && st.t >= st.mem.cue + 0.2) return { brake: 0, steer: 'catch' };
      return { brake: st.t < 0.35 ? b * make(kart).brakeLock() : 0, steer: s };
    } }).rows;
    const baseRows = tap(0), base = outPeak(baseRows);
    // extra rotation = the largest β_out(tap) − β_out(no tap) at the same moment (both > 8 km/h)
    const extraOf = (r) => Math.max(...r.map((x, i) => (x.v > 8 && baseRows[i] && baseRows[i].v > 8) ? x.betaOut - baseRows[i].betaOut : -1e9));
    const res = [0.2, 0.3, 0.5, 0.7, 0.85].map(b => { const r = tap(b); noteSnap(`S3 ${b}L`, kart, r); return { b, extra: extraOf(r), peak: outPeak(r), ct: caughtTime(tap(b, 'catch')), sp: spun(r) }; });
    for (const x of res) {
      const light = x.b < 0.5;
      const crit = light ? '+1–6° (≈ +0.5–8; Q3: "rotates a 270cc a little")' : x.b === 0.5 ? '+4–15° (≈ 3–17), caught' : '+10–25° (≈ 8–28), caught';
      const v = light ? inRange(x.extra, 1, 6, 0.5, 8) : worst(x.b === 0.5 ? inRange(x.extra, 4, 15, 3, 17) : inRange(x.extra, 10, 25, 8, 28), x.ct.none ? null : catchVerdict(x.ct, 1.5, 2.5), x.sp ? 'FAIL' : null);
      line('S', `S3${light ? '-light' : ''} ${x.b}L`, kart, `${kmh} km/h w 40°: +${f1(x.extra)}° vs no tap at the same moment (peak β_out ${f1(x.peak)}°, no tap ${f1(base)}°); CATCH-H ${ctStr(x.ct)}`, crit, v);
    }
  }
  // ---------- C1 HUMAN summary (T2 rows) and C3 no-snap
  if (want('C') && t2.a) {
    const cts = ['a', 'b', 'c'].map(q => t2[q].ct);
    line('C', 'C1 HUMAN (T2 a/b/c)', kart, cts.map(ctStr).join(' | '), 'caught ≤ 1.5 s (≈ 2.5), peak < 45°', cts.every(c => c.none) ? 'INFO' : worst(...cts.map(c => c.none ? null : catchVerdict(c, 1.5, 2.5))));
    const none = entry(kart, 25, vT2, 'a', 0.3, { driver: 'none' }).rows;
    line('C', 'C4 NO-CATCH T2(a)', kart, `NONE: peak β_out ${f1(outPeak(none, 0))}°${spun(none) ? ', spins' : ''}`, 'report only', 'INFO');
    for (const rel of [false, true]) { const k = entry(kart, 25, vT2, 'a', 0.3, { driver: 'kbd', kbdRelease: rel }).rows; const c2 = caughtTime(k);
      line('C', `C2 KEYBOARD T2(a) ${rel ? 'released' : 'held'}`, kart, ctStr(c2) + (spun(k) ? ', SPIN' : ''), 'caught ≤ 2.5 s, no spin', c2.none ? 'INFO' : worst(catchVerdict(c2, 2.5, 2.75), spun(k) ? 'FAIL' : null)); }
  }
  // ---------- I1 LIFT / I2 GAS-EARLY (rentals, INFO)
  if (RENTAL(kart) && want('I')) {
    const st = steady(kart, 45), s8 = st.runs.find(r => r.g >= 0.8 * st.gmax).s;
    const lift = (gas) => { const { rows } = sim(kart, { v0: 45, T: 4.5, ctl: (s) => ({ gas: s.t < 4 ? 'hold' : gas, steer: s8 }) }); const b = within(rows, 3.8, 4), a = within(rows, 4.4, 4.5);
      return { dk: (mean(a, 'k') / mean(b, 'k') - 1) * 100, db: mean(a, 'betaOut') - mean(b, 'betaOut') }; };
    const l = lift(0), g = lift(1);
    line('I', 'I1 LIFT (45, 0.8 a_max)', kart, `lift: k ${f1(l.dk)} %, β_out ${f1(l.db)}° | full gas: k ${f1(g.dk)} %, β_out ${f1(g.db)}° (at 0.5 s)`, 'INFO (forums: lift → rotation)', 'INFO');
    const early = entry(kart, 25, vc25, 'plain', 0.3, { gasAfter: 'full' }).rows, late = entry(kart, 25, vc25, 'plain', 0.3, { gasAfter: 'fullAtApex' }).rows;
    const ke = mean(within(early, 0.5, 1.0), 'k'), kl = mean(within(late, 0.5, 1.0), 'k');
    line('I', 'I2 GAS-EARLY (R25)', kart, `k 0.5–1.0 s: gas at turn-in ${(ke).toFixed(4)} vs at apex ${(kl).toFixed(4)} (${f1((ke / kl - 1) * 100)} %)`, 'INFO (forums: early gas → understeer)', 'INFO');
  }
  // ---------- G3 (from T3 / T4 lines) and G4 kart order
  if (want('G4') && t2.a) {
    let s2b = NaN;
    if (RK) s2b = outPeak(s2run(kart, 1).rows.filter(r => r.t > 4));
    else { const { rows } = sim(kart, { v0: Math.min(45, vClean(kart, 12)), R: 12, onCircle: true, T: 6.5, ctl: (s) => { if (s.t < 4) return { gas: 'hold', steer: 'arc' }; if (s.mem.h === undefined) s.mem.h = s.car.steeringAngle / s.car.steeringLock; return { gas: 1, steer: s.mem.h }; } }); s2b = outPeak(rows.filter(r => r.t > 4)); }
    line('G', 'G4 KART ORDER', kart, `T2(a) TR ${f2(t2.a.tr)}; S2-type gas 1 β_out ${f1(s2b)}°`, RK ? 'TR ≥ 1.15; power step-out ≥ 10°' : 'TR ≥ 1.15; no power step-out (≤ 5°)',
      worst(atLeast(t2.a.tr, 1.15, 1.08), RK ? atLeast(s2b, 10, 8) : atMost(s2b, 5, 8)));
  }
}
if (want('C')) line('C', 'C3 NO-SNAP (all rows)', KARTS[0], snaps.length ? snaps.join('; ') : 'no snap in any run', 'no snap (5 → 20° faster than 0.25 s rental / 0.15 s Racing)', 'INFO');
console.log('\nSummary (group × kart: PASS / ≈ / FAIL / INFO):');
for (const g of Object.keys(counts)) console.log(`  ${g}: ` + Object.entries(counts[g]).map(([k, c]) => `${SHORT[k]} ${c.PASS}/${c['≈']}/${c.FAIL}/${c.INFO}`).join('  '));
console.log('  v_c (km/h): ' + KARTS.map(k => `${SHORT[k]} R10 ${f1(vClean(k, 10))} R25 ${f1(vClean(k, 25))}`).join(' | '));
if (arg('--json')) fs.writeFileSync(arg('--json'), JSON.stringify(out, null, 1));
