# Keyboard aid: best steering + best braking at every speed

Robin 2026-12-08: "make keyboard assist better. It has to have max and best
steering at all speeds and also best braking". Chosen: C = tables first,
tyreGrip feedback trim on top only if still needed. Same worktree as the
outer-drive trial (feat/outer-drive): he drives both together.

Why: with the outer-wheel drive moment the 270cc's best steering at 70 km/h
is 0.12–0.15 of lock; the aid gives 0.31 (formula: wheelbase·gripG·g/v² +
peakSlipDeg, from before the solid-axle moments) → it rotates 8–10°.

## Step 1 — best steering table (server → App) — DONE in the worktree 2026-12-08
Result: `server/src/game/cars/steeringTable.ts` (0.8 s runs, last 0.2 s;
least steering within 98 % of the best g; < 10° body slip; full lock where
even full lock is under the grip limit; never rising with speed). ~0.2–0.4 s
per class at the first join. 270cc + outer drive, full gas: 0.14 at 70 km/h
(old aid 0.31). Headless kbd bot, Torslanda T1 from a 47 km/h exit, full
gas: flat to the hairpin (70.4 / 67.7 min / 74.5 at the hairpin) — only
without the trim; Robin: remove the trim (countersteer kept).
- [x] Server: per kart class, ONCE (cached like kartConstants): drive the
      kart headless on an open area — full gas from v, steering s held
      1.5 s — for v = 10 … maxSpeed (5 km/h steps) × s = 0.02 … 1 (0.02
      steps). Best s at v = the one with the highest steady |lateralG|
      (mean of the last 0.5 s) whose body slip stays < 10°.
- [x] `KartHandling.steering = { speeds: number[] (km/h), best: number[] (0..1) }`
      (both protocol copies; old fields kept).
- [x] App `steeringLimit`: interpolate the table; no table → old formula.
      Trim removed (Robin), countersteer kept.
- [x] Proof: print the table (main vs worktree), headless keyboard bot
      through Torslanda T1 with the new limit, start time of the table.

## Step 2 — best braking table — DONE in the worktree 2026-12-08
Robin: "my spacebar should always brake max what it can".
`server/src/game/cars/brakeTable.ts`: per speed (15 … top, 5 km/h) ×
|steering| (0 … 1): the most brake that gets the kart clean THROUGH that
speed (run starts 15 km/h faster, brake + steering held, down to v − 5; no
rear lock, rear slip ≤ 10°), binary search, − 0.02. First try (fresh 0.5 s
runs at v) locked in real stops: a kart locks while already braking, at
30–45 km/h. Top rows (no room for the lead) ≤ the row below. 270cc straight
0.55 (old Space 0.44), 70 km/h + steering 0.2: 0.24. App: Space ramps
(0.6 s) to the table value at the speed + |steering| (bilinear).
- [x] Proof (headless, Space ramped, steering held, to 5 km/h): no lock, no
      spin in any case (old: 70 km/h + 0.2 steering locked + 25–30°);
      straight 70 → 5: 270cc 38.8 m (old 46.2), Centralen 28.9 m (old 32.7).
- [ ] Braking suite KB-bend (uses its own 0.8 × lock copy — check / update).
- Racingkart (parked physics): above ~55 km/h with small steering any brake
  spins it → table 0.00 there (Space does nothing). Open.

## Step 3 — only if needed: tyreGrip feedback trim
- [ ] Hold front / rear tyreGrip ≈ 0.95 around the table values.

## Then
- Robin drives (5174 / 8081), braking suite vs main, docs, commit only after
  every agreed test passes.

## Grip + lap-time correlation (2026-12-08, same worktree)
- Robin: real 270cc at Torslanda 59 s (his), 58 s (others); 1,010 m.
- Lap calculation (scratch `server/scripts/_lapsim.ts`): centreline → ~70 s;
  the karting line (largest radius per corner inside the 8 m edges, MAXR
  search in `_t1drive.ts`) → 62.3 s at 1.13 g, 60.3 s at 1.25 g; ~6 s
  braking per lap, rest full gas / at the limit (matches Robin's driving).
  Our 270cc on fastest-lap's Vendrell optimal path ≈ its 72.9 s → kart
  physics agree with the reference; acceleration fits a stock GX270.
- Hyrkart270cc gripG 1.15 → 1.25 (steady 1.23 g at 70 km/h with the gas push).
  Braking suite vs main: 63 / 22 / 5 (main 64 / 20 / 6) — only the
  Racingkart worse (gas push, unchanged); 270cc ST30 0.79 → 1.13 g. New g
  alarms (fixed limits for gripG 1.15): KB-bend 270cc braking 0.80 g,
  mix 0.73 + 0.84 g; GS-EDGE mix 0.67 + 0.95 g — Robin to judge.
