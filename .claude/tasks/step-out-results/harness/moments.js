// Wraps the rear axle's moment terms (in memory) and prints them around gas-on, steering held.
const path = require('path');
const SRC = '/Users/robinljungstrom/Projects/formula-ai/formulai/server/src';
const ra = require(path.join(SRC, 'game/cars/physics/rearAxle'));
const last = {};
const sp0 = ra.spoolForce, ob0 = ra.outerBrakeMoment, ram0 = ra.rearAxleMoment;
ra.spoolForce = (...a) => (last.spool = sp0(...a));
ra.outerBrakeMoment = (...a) => (last.outer = ob0(...a));
ra.rearAxleMoment = (s, tr, side, ob) => { last.spoolM = -s * tr; last.pushM = -Math.sign(side) * ob; return (last.axle = ram0(s, tr, side, ob)); };
const { kartConstants } = require(path.join(SRC, 'game/cars/physics/kartConstants'));
const [kart, v0kmh, ayf] = process.argv.slice(2);
const car = new (require(path.join(SRC, 'game/cars/gokarts', kart))[kart])({ startPosition: { x: 0, y: 0 }, startAngle: 0 });
const { a, b } = kartConstants(car);
const DT = 1 / 60, G = 9.81, v0 = v0kmh / 3.6, AY = ayf * car.gripG, R = v0 * v0 / (AY * G);
// settle with a slow PI on yaw (front clamp omitted: these are mild cases), then hold
car.speed = +v0kmh; car.yawRate = v0 / R;
let t = 0, steer = 0, iY = 0, iV = 0, held;
while (t < 8.5) {
  const v = Math.hypot(car.speed / 3.6, car.lateralSpeed);
  const on = t >= 6;
  if (on && held === undefined) held = steer;
  let gas;
  if (!on) { const e = v / R - car.yawRate; iY += e * DT; const ff = Math.atan(car.wheelbaseMeters / R) * 180 / Math.PI / car.wheelLock;
    steer += 0.3 * (Math.max(-1, Math.min(1, ff + 0.6 * e + 1.5 * iY)) - steer);
    const ev = v0 - v; iV += ev * DT; gas = Math.max(0, Math.min(1, 0.25 + 0.8 * ev + 0.4 * iV)); }
  else { steer = held; gas = 1; }
  car.controls = { forward: gas, backward: 0, steering: steer, brake: 0, restart: false };
  car.applyControls(DT); t += DT;
  const k = Math.round(t * 60);
  if ([354, 366, 372, 390, 420, 450, 480].includes(k)) {
    const yawFront = a * car.lateralG * 0; // placeholder
    console.log(`t ${(t - 6).toFixed(2)} gas ${gas.toFixed(2)} lift ${car.rearLift.toFixed(2)} lonG ${car.longitudinalG.toFixed(2)} latG ${car.lateralG.toFixed(2)} gR ${car.gripRear.toFixed(2)} | spool ${last.spoolM.toFixed(0)} N·m, gas push ${last.pushM.toFixed(0)} N·m (+ = into the right turn) | yaw ${(car.yawRate * 57.3).toFixed(0)}°/s beta ${(Math.atan2(car.lateralSpeed, car.speed / 3.6) * 57.3).toFixed(1)}°`);
  }
}
