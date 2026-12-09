// Lap calc + lap-time line for Hyrkart270cc (scripts only; plan
// .claude/tasks/racing-line-bot.md, .claude/tasks/torslanda-270cc-reference.md).
// Run: node --env-file=.env -r ts-node/register scripts/minTimeLine.ts
// A quasi-steady lap calc WITH the corner-exit cost (front scrub drag
// m·ay·front share·sin δ, δ = L/R + K·peakSlipDeg·ay/(μg); rear drive and braking
// inside the grip circle), then (OPT) the line's offsets along the base racing
// line's normals, inside the edges, optimised for that lap time with smooth bumps.
// Env: TRACK, LAYOUT (Torslanda GP), MU (steady g, 1.25), K (0.8; 0.4 matched the
// line bot on 2026-12-09 with the OLD front tyre — recalibrate: OPT=0 vs the bot),
// SCRUB (0 = the drag-free ideal), OPT (0 = calc only), OUT (the line, px, JSON),
// KERB (m on the inside of corners), RPM80 (engine rpm at 80 km/h), SIGMAS
// ("8,4,2" bump widths), CH (radius chord, 6; 4 avoids kinks), CLEAR (1.175 m).
import * as fs from 'fs';
import { registerTracks, createTrack, trackRef } from '../src/game/tracks/registry';
import { readOnlyBucket } from '../src/storage';
import { TRACK_PREFIXES } from '../src/trackStore';
import { spaceSettings } from './space';
import { racingLine, type Point } from './racingLine';
import { Hyrkart270cc } from '../src/game/cars/gokarts/Hyrkart270cc';
import { brakeTable } from '../src/game/cars/brakeTable';
import { gearRatioAt } from '../src/game/cars/physics/drivetrain';
// RPM80: the engine rpm at 80 km/h (sets the overall ratio; default the kart's own 4500)
const Kart: any = process.env.RPM80 ? class extends (Hyrkart270cc as any) { constructor(t: any) { super(t); const c: any = this; c.drive = { ...c.drive, gearRatio: gearRatioAt(Number(process.env.RPM80), 80, c.drive.wheelRadiusMeters) }; } } : Hyrkart270cc;
const PX = 24, G = 9.81, DT = 1 / 60, CLEAR = Number(process.env.CLEAR ?? 1.175);
const MU = Number(process.env.MU ?? 1.25), K = Number(process.env.K ?? 0.8), SCRUB = Number(process.env.SCRUB ?? 1);
(async () => {
  const space = readOnlyBucket(spaceSettings()); const jsons: any[] = [];
  for (const { key } of await space.listObjects(TRACK_PREFIXES.published)) { if (!key.endsWith('.json')) continue; const o = await space.getBytes(key); if (o) jsons.push(JSON.parse(Buffer.from(o.bytes).toString('utf8'))); }
  registerTracks(jsons);
  const tj = jsons.find(j => j.name === (process.env.TRACK ?? 'Torslanda')); const lay = tj.layouts.find((l: any) => l.name === (process.env.LAYOUT ?? 'GP'));
  const track: any = createTrack(trackRef(tj.name, lay.id));
  // kart curves (per km/h): full-gas acceleration (straight, rolling + drag in it) and best straight braking
  const kart: any = new (Kart as any)({ startPosition: { x: 0, y: 0 }, startAngle: 0 });
  const m = kart.slip.massKg, L = kart.wheelbaseMeters, front = 1 - kart.slip.rearShare, peak = kart.slip.peakSlipDeg, top = kart.maxSpeed / 3.6;
  const accel: number[] = [], brake: number[] = [];
  { const k: any = new (Kart as any)({ startPosition: { x: 0, y: 0 }, startAngle: 0 });
    for (let i = 0; i < 3600 && k.speed < k.maxSpeed - 0.3; i++) { k.controls = { forward: 1, backward: 0, steering: 0, brake: 0, restart: false }; k.applyControls(DT); const q = Math.floor(k.speed); if (accel[q] === undefined) accel[q] = k.longitudinalG * G; } }
  { const t = brakeTable(kart), k: any = new (Kart as any)({ startPosition: { x: 0, y: 0 }, startAngle: 0 }); k.speed = kart.maxSpeed;
    for (let i = 0; i < 3600 && k.speed > 2; i++) { let p = t.best[0][0]; for (let r = 0; r < t.speeds.length; r++) if (t.speeds[r] <= k.speed) p = t.best[r][0];
      k.controls = { forward: 0, backward: 0, steering: 0, brake: p, restart: false }; k.applyControls(DT); const q = Math.floor(k.speed); if (brake[q] === undefined && i > 12) brake[q] = -k.longitudinalG * G; } }
  const at = (c: number[], kmh: number) => { let i = Math.max(0, Math.min(c.length - 1, Math.floor(kmh))); while (i > 0 && c[i] === undefined) i--; while (c[i] === undefined && i < c.length - 1) i++; return c[i] ?? 0.05; };
  const base = racingLine(track, CLEAR)!, n = base.length;
  // normals + bounds (m) along them
  const nor: Point[] = [], lo: number[] = [], hi: number[] = [];
  for (let i = 0; i < n; i++) { const b = base[(i - 3 + n) % n], e = base[(i + 3) % n], h = Math.atan2(e.y - b.y, e.x - b.x), d = h * 180 / Math.PI;
    nor.push({ x: -Math.sin(h), y: Math.cos(h) }); hi.push(track.castRay(base[i].x, base[i].y, d + 90, 40 * PX) / PX - CLEAR); lo.push(-(track.castRay(base[i].x, base[i].y, d - 90, 40 * PX) / PX - CLEAR)); }
  // KERB (m): kerbs on the INSIDE of corners (base line R < 40 m) — the line may use that much more there
  const KERB = Number(process.env.KERB ?? 0);
  if (KERB > 0) for (let i = 0; i < n; i++) { const a = base[(i - 6 + n) % n], b = base[i], c = base[(i + 6) % n];
    const cr = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x), R = Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(c.x - b.x, c.y - b.y) * Math.hypot(a.x - c.x, a.y - c.y) / (2 * Math.abs(cr) + 1e-9) / PX;
    if (R < 40) { if (process.env.SIDE === "out") { if (cr > 0) lo[i] -= KERB; else hi[i] += KERB; } else if (process.env.SIDE === "both") { hi[i] += KERB; lo[i] -= KERB; } else { if (cr > 0) hi[i] += KERB; else lo[i] -= KERB; } } }  // cr > 0: turning right (y down) → inside = + normal (right)
  const off = new Array(n).fill(0);
  const pts = () => base.map((p, i) => ({ x: p.x / PX + nor[i].x * off[i], y: p.y / PX + nor[i].y * off[i] }));
  const CH = Number(process.env.CH ?? 6);
  const lapTime = (P: { x: number; y: number }[]) => {
    const ds: number[] = [], R: number[] = [];
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; ds.push(Math.hypot(P[j].x - P[i].x, P[j].y - P[i].y));
      const a = P[(i - CH + n) % n], b = P[i], c = P[(i + CH) % n], cr = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
      R.push(cr < 1e-9 ? 1e9 : Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(c.x - b.x, c.y - b.y) * Math.hypot(a.x - c.x, a.y - c.y) / (2 * cr)); }
    const lim = R.map(r => Math.min(top, Math.sqrt(MU * G * r))), v = lim.slice();
    const share = (i: number, vv: number) => Math.min(1, vv * vv / R[i] / (MU * G));          // lateral grip in use
    for (let rep = 0; rep < 3; rep++) {
      for (let i = 0; i < n; i++) { const j = (i + 1) % n, u = share(i, v[i]), ay = u * MU * G;
        let a = at(accel, v[i] * 3.6);
        if (SCRUB) { const delta = L / R[i] + K * peak * u * Math.PI / 180; a -= ay * front * Math.sin(delta); a = Math.min(a, MU * G * (1 - front) * Math.sqrt(Math.max(0, 1 - u * u))); }
        v[j] = Math.min(lim[j], Math.sqrt(Math.max(0, v[i] * v[i] + 2 * a * ds[i]))); }
      for (let i = n - 1; i >= 0; i--) { const j = (i + 1) % n, u = share(j, v[j]); const d = at(brake, v[j] * 3.6) * (SCRUB ? Math.sqrt(Math.max(0, 1 - u * u)) : 1);
        v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * Math.max(0.3, d) * ds[i])); } }
    let t = 0; for (let i = 0; i < n; i++) t += ds[i] / Math.max(0.5, v[i]); return { t, v };
  };
  const t0 = lapTime(pts()).t;
  console.log(`base line: lap ${t0.toFixed(2)} s (SCRUB ${SCRUB}, K ${K}, μ ${MU})`);
  if (process.env.OPT !== '0') {
    let best = t0;
    for (const sigma of (process.env.SIGMAS ?? "8,4,2").split(",").map(Number)) { let step = 0.4;
      for (let sweep = 0; sweep < 40 && step > 0.02; sweep++) { let improved = 0;
        for (let c = 0; c < n; c += Math.max(1, Math.floor(sigma / 2))) for (const s of [1, -1]) {
          const saved: [number, number][] = [];
          for (let k = -3 * sigma; k <= 3 * sigma; k++) { const i = (c + k + n) % n; saved.push([i, off[i]]); off[i] = Math.max(lo[i], Math.min(hi[i], off[i] + s * step * Math.exp(-k * k / (2 * sigma * sigma)))); }
          const t = lapTime(pts()).t; if (t < best - 1e-4) { best = t; improved++; break; } for (const [i, o] of saved) off[i] = o; }
        if (!improved) step /= 2; }
      console.log(`  σ ${sigma} m: ${best.toFixed(2)} s`); }
    const P = pts(); fs.writeFileSync(process.env.OUT!, JSON.stringify(P.map(p => ({ x: p.x * PX, y: p.y * PX }))));
    let maxOff = 0; for (const o of off) maxOff = Math.max(maxOff, Math.abs(o)); console.log(`optimised: ${best.toFixed(2)} s, moved up to ${maxOff.toFixed(2)} m`);
  }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
