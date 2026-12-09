// The line bot's lap 2 (env TRACK, LAYOUT, KART, SETTING; default Torslanda GP,
// Hyrkart270cc, 0.95): apexes (speed minima under 66 km/h) with their speed and
// time from the line's start — to set against a real lap video's apex
// timestamps (.claude/tasks/torslanda-270cc-reference.md). Scripts only.
// Run: node --env-file=.env -r ts-node/register scripts/botApex.ts
import { registerTracks } from '../src/game/tracks/registry';
import { readOnlyBucket } from '../src/storage';
import { TRACK_PREFIXES } from '../src/trackStore';
import { spaceSettings } from './space';
import { driveLine } from './lineBot';
(async () => {
  const space = readOnlyBucket(spaceSettings()); const jsons: any[] = [];
  for (const { key } of await space.listObjects(TRACK_PREFIXES.published)) { if (!key.endsWith('.json')) continue; const o = await space.getBytes(key); if (o) jsons.push(JSON.parse(Buffer.from(o.bytes).toString('utf8'))); }
  registerTracks(jsons);
  const tj = jsons.find(j => j.name === (process.env.TRACK ?? 'Torslanda')); const lay = tj.layouts.find((l: any) => l.name === (process.env.LAYOUT ?? 'GP'));
  const r = driveLine(tj.name, lay.id, process.env.KART ?? 'Hyrkart270cc', Number(process.env.SETTING ?? 0.95), 2)!;
  const v = r.speeds!.slice(), n = v.length;
  for (let i = 0; i < n; i++) if (!(v[i] > 0)) { let a = i, b = i; while (!(v[(a - 1 + n) % n] > 0)) a--; while (!(v[(b + 1) % n] > 0)) b++; v[i] = (v[(a - 1 + n) % n] + v[(b + 1) % n]) / 2; }
  const cum = [0]; for (let i = 0; i < n; i++) cum.push(cum[i] + 1 / v[i]);
  const mins: number[] = [];
  for (let i = 1; i < n - 1; i++) if (v[i] <= v[i - 1] && v[i] < v[i + 1] && v[i] * 3.6 < 66) { if (mins.length && i - mins[mins.length - 1] < 30) { if (v[i] < v[mins[mins.length - 1]]) mins[mins.length - 1] = i; } else mins.push(i); }
  console.log(`laps ${r.laps.map(t => t.toFixed(2)).join(' / ')} s; lap 2 from speeds ${cum[n].toFixed(2)} s; max ${(Math.max(...v) * 3.6).toFixed(1)} km/h at ${v.indexOf(Math.max(...v))} m`);
  for (const m of mins) console.log(`  apex ${String(m).padStart(4)} m  ${(v[m] * 3.6).toFixed(0)} km/h  t ${cum[m].toFixed(1)} s`);
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
