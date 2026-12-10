// T5: the lap-bot line (scratch copy of lineBot with a per-tick log) on Torslanda GP, lap 2.
import { readFileSync } from 'fs';
import * as path from 'path';
const root = process.cwd();
const { registerTracks } = require(path.join(root, 'src/game/tracks/registry'));
const { driveLine } = require(path.join(root, 'scripts/lineBotTrace'));
const jsons = JSON.parse(readFileSync(process.argv[2], 'utf8')); registerTracks(jsons);
const kart = process.argv[3] ?? 'Hyrkart270cc', setting = Number(process.argv[4] ?? 0.95);
const tj = jsons.find((j: any) => j.name === 'Torslanda'); const lay = tj.layouts.find((l: any) => l.name === 'GP');
const lines: string[] = [];
const r = driveLine(tj.name, lay.id, kart, setting, 2, (l: string) => lines.push(l));
const rows = lines.map(l => { const g = (k: string) => Number(l.split(` ${k} `)[1]?.split(' ')[0]); return { v: g('v'), st: g('st'), latG: g('latG'), wheel: g('wheel'), slipR: g('slipR'), near: Number(l.split('@')[1].split(' ')[0]) }; });
const lap1 = r.laps[0], lap2 = r.laps[1], DT = 1 / 60, start = Math.round(lap1 / DT);
console.log(`${kart} setting ${setting}: laps ${r.laps.map((x: number) => x.toFixed(2)).join(' / ')} s (lap 2 = flying); video lap 58.59 s, T7 apex at 0:38.29 → ${(38.29 / 58.59).toFixed(3)} of the lap`);
const l2 = rows.slice(start, start + Math.round(lap2 / DT));
// apexes: speed minima < 66 km/h
const mins: number[] = [];
for (let i = 5; i < l2.length - 5; i++) if (l2[i].v <= l2[i - 5].v && l2[i].v < l2[i + 5].v && l2[i].v < 66) { if (mins.length && i - mins[mins.length - 1] < 60) { if (l2[i].v < l2[mins[mins.length - 1]].v) mins[mins.length - 1] = i; } else mins.push(i); }
for (const m of mins) console.log(`  apex t ${(m * DT).toFixed(2)} s (${(m * DT / lap2).toFixed(3)} of lap) ${l2[m].v.toFixed(0)} km/h, turning ${l2[m].latG > 0 ? 'right' : 'left'} (latG ${l2[m].latG})`);
// countersteer: wheel against the turn (sign(wheel) ≠ sign(latG), |latG| > 0.2) ≥ 6 ticks
let run = 0, from = 0;
for (let i = 0; i < l2.length; i++) {
  const x = l2[i], against = Math.abs(x.latG) > 0.2 && x.wheel !== 0 && Math.sign(x.wheel) !== Math.sign(x.latG);
  if (against) { if (!run) from = i; run++; } else { if (run >= 6) { const seg = l2.slice(from, i); console.log(`  COUNTERSTEER t ${(from * DT).toFixed(2)}–${(i * DT).toFixed(2)} s (${(from * DT / lap2).toFixed(3)}), ${seg[0].v.toFixed(0)} km/h, wheel min ${Math.min(...seg.map(s => Math.abs(s.wheel))).toFixed(1)}–max ${Math.max(...seg.map(s => Math.abs(s.wheel))).toFixed(1)}° against latG ${seg[0].latG}, slipR ${seg[0].slipR}°`); } run = 0; }
}
process.exit(0);
