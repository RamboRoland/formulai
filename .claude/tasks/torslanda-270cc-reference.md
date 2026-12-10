# Reference: Torslanda GP × Hyrkart270cc (the verified rental kart)

Written 2026-12-09 (branch feat/outer-drive) as the baseline to compare the next
rental kart against — **Genk** (International Circuit of Genk, Robin will build
it): **Sodi RT8, 390cc 4-stroke (Honda GX390), 90 km/h, adjustable pedals.**
Read this before tuning any other kart: what was measured, what is real data,
what is an estimate, and how it was verified.

## 1. Real-world data (the ground truth)

| What | Value | Source |
|---|---|---|
| Track | Göteborgs Gokartcenter, Torslanda, outdoor, **1010 m**, "many long sweeping curves" | gokart.se (Utomhusbanan) |
| Layout in game | Torslanda / GP, a true replica (Robin: don't doubt the drawing); racing line 1017–1019 m | — |
| Kart (now) | **Sodi SR5, 9 hp Honda** (GX270), 20 karts, since ~autumn 2023 | gokart.se/information (2023-10-03); Wayback |
| Kart (before) | Caroli Hammerhead 9 hp (2016–2023); the 2022 video below is on these | Wayback copies |
| Drive | GX270 RHQ: Honda 2:1 reduction + wet centrifugal clutch (engages 1800, locks 2200 rpm), belt **27/51** → overall **3.78** | sodikart.com second-hand SR5 OC1975; sodikart-uk; Honda GX brochure |
| Engine | GX270 net 6.3 kW @ 3600, 19.1 Nm @ 2500 (curve 18.6/19.1/18.5/17.2/16.8 Nm @ 2000…3600); governed 3850 ± 150 rpm → **must be de-governed** for 80 km/h (≈ 5500 rpm with 27/51) | Honda EU sheet, LS Engineers |
| Top speed | "close to 80 km/h on the long straights" | gokart.se |
| Kerbs | at the apexes, **~1.0–1.2 m wide** (a little less than a kart's width), drivers put the inside wheels on them | Robin; video frames |
| Lap times | Robin **59 s**; others 58 s; venue best **58.0 s** (stock karts); SM ~56 s (Robin's belief, unverified) | Robin; gokart.se |
| Lap-time TARGET (Robin, 2026-12-10) | **58.6 s** = the video lap (58.59), **with small bits left to push**: the physics' best (a perfect line + kerbs) should be a little quicker, toward the venue best 58.0 s — not exactly 58.6 | Robin |
| Video lap (2022-08-17, Caroli karts, new asphalt) | **58.59 s** = the venue's timing: on-screen "Snabbaste varvet 58.59" (fastest lap) at 1:03.6 (Robin, 2026-12-10). The two FILMED laps measure ≈ 59.6 / 59.5 s checkered line to checkered line (0:03.1 → 1:02.75 → ~2:02.2, frame reading ±0.3 s) — the fastest lap may be another lap of the session, or the timing loop sits off the painted line; the video's apex times are from a ~59.5 s lap. Video landmarks (from the line at 0:03.1): T7 apex 0:38.3, hairpin 2 apex 0:46.2, white line across (junction) 0:49.9, last-corner apex ~0:55.4, pit-lane split 0:57.3, yellow line 1:02.1, checkered 1:02.75. Bot (branch) vs these: within ~0.2 s up to the last corner, ~1 s slower last corner → line; apex splits from the line: hairpin 1 **14 s**, T4 **23 s**, T7 **35 s**, hairpin 2 **43 s**, finish **59 s** (whole seconds) | youtube.com/watch?v=HqkGqaSvi10 (Robin's timestamps, video 2:05 long → apexes at 0:18/0:27/0:39/0:47) |
| Apex times, filmed lap 1 (Robin, 2026-12-10, whole seconds) | video 0:03 start → corner 1 0:07, 2 0:10, 3 (hairpin 1) 0:18, 4 (T4) 0:27, 5 0:30, 6 0:33, 7 (T7) 0:38, 8 (hairpin 2) 0:46, 9 + 10 = the last right's two apexes 0:54 / 0:55 (Robin), finish 1:02 → splits from the line **4 / 7 / 15 / 24 / 27 / 30 / 35 / 43 / 51 / 52 / finish 58.59** (finish = the official lap time; the corners are whole-second video times) | Robin |
| Last-corner line (Robin, 2026-12-10, driving knowledge) | The last right has two apexes (corners 9 + 10). You don't aim at apex 9: from the turn-in at 9 you aim for apex 10 — one arc, a late apex, wide at 9. The bot's min-curvature line clips 9 and turns again for 10 (R 16.5 m, brakes twice). Checked 2026-12-10: the drawn outline matches the aerial trace's white lines (~8.0 m); kerbs (~1 m) inside both apexes + outside at the exit are on the image but not in the track JSON (outline = crash edge) | Robin |
| Driving principle (Robin, 2026-12-10) | "The most important in karting: hold on to speed as much as you can." Apex 4 is important: cut it well so you hardly have to brake, for the long straight ("maybe brake a little more to gas out") | Robin |
| Line tests 2026-12-10 (bot, copies; 270cc, main physics, Space-identical track) | Last corner one arc (stay off the C9 inside +2 m, aim at C10): one brake instead of two, 55–57 km/h held, C10 R 16.5 → 17.4 m; best clean 59.73 s (margin 0.5, setting 0.97) vs 60.23; with margin 0.3: 59.48 (fragile). C4 later / tighter apex (slow in, fast out): slower in every variant (+0.15–0.7 s) — the 270cc's ~0.1–0.15 g acceleration never repays a slower apex; the bot already brakes once and is on full gas just past the C4 apex. Kerbs on the aerial trace (~1 m inside both last-corner apexes) are not in the JSON (outline = crash edge); est. ~0.1–0.2 s at the last corner. The apparent C4 → C6 loss = whole-second rounding / C6 matched to the wrong kink | agent |
| Last-corner hint ON THE BRANCH (2026-12-10, `scripts/lineHints.ts`) | Torslanda GP: the line keeps 2 m off apex 9's inside (one arc to apex 10). Branch physics (brakes + anti gas/brake): 270cc best clean flying **59.75 s @0.97** (was 60.25 @0.95); apexes H1 13.6, T4 22.7, T7 34.4, H2 42.5, C9 50.5 / C10 52.6 at ~57 km/h. T4 already edge → apex → edge (~17 m radius, 64.6 → 53.6 km/h, a lift + 3 light taps ~0.27 pedal, 0.35 s); bigger only with the kerb (~1 m inside the apex) — kerbs next (Robin). Only Torslanda GP's line changed (all 9 loop lines hashed) | branch |
| Speed-holding audit 2026-12-10 (bot, copies, 270cc main physics) | Every brake / coast event ends at 100–110 % of the 1.37 g speed for its radius: the speed plan never brakes below the limit (class C = 0). Cost vs holding the limit (upper bound): today A (at the grip limit) 1.23 s — H1 0.57 (77 → 42 km/h, R 9.8), H2 0.54 (67 → 41, R 9.2), C1 / C9 small; B (line shape: double apexes, 1 s coast into T7) 0.54 s → 0.24 s on the C9-arc line. Top speed 77 km/h = straight length + power (54 → 79 km/h needs ~250 m; ~150 m after C1), not a limiter. Remaining time: line ≤ ~0.5 s; the hairpins (1.1 s) only with larger radius (kerbs) or a kart that rotates more in a hairpin (step-out work) | agent |
| Driving principle 2 (Robin, 2026-12-10) | With a low-torque kart it's better to turn ONCE (one steering input / one arc) than many small turns within a corner: sliding too much scrubs speed, and you want to be on the throttle so you have good rpm out of the corner | Robin |
| Venue's own line drawing | 6 "reduce speed" zones (end of start straight, both hairpins, 3 more), rest acceleration / full speed | gokart.se image (Utomhusbanan) |
| Driving feel | flat from the last corner (exit 45–50 km/h) through T1 to the first hairpin; hard braking + trail braking, then full gas; "no corner under 30 km/h" | Robin |

## 2. The model (Hyrkart270cc.ts, physics/) — value, status

| Value | Model | Status |
|---|---|---|
| Mass | **157.5 kg** kart (SR5 GX270 153 kg dry + 6.1 L fuel 4.5 kg; 150 kg until 2026-12-09) + **75 kg** driver = 232.5 kg | Sodi; full tank = Robin's rule (karts as driven); driver = estimate for a fast driver. The full tank: bot 59.83 → 60.23 s, grip not re-tuned |
| gripG | **1.45** (≈ 1.36–1.40 g steady) | **set from lap times + video** (not a tyre measurement) |
| Front tyre | **tyre.frontKartTyre** (`frontTyreData: true`): fastest-lap MF 5.2 front shape C 2.13, E 0.8, pKy1 34.1, pKy2 1.6, pKy4 2.0, Fz0' 1434 N → peak **4.9°**, 95 % @ 8°, 83 % @ 13°, 69 % @ 20° | data shape (fastest-lap 0660208; ref. Lot & Dal Bianco 2016; measured-or-fitted unknown) |
| Rear tyre | TMeasy, fastest-lap rear shapes (κ peak ~0.1), slideGrip 0.75, load sensitivity −0.10 | data shapes + estimates |
| Weight split / CoG | rear 58.5 %, CoG height 0.25 m, wheelbase 1.07, rear track 1.175, front track 1.05, yaw inertia 55 | estimates |
| Inner-rear lift | roll + caster jacking 0.5, liftSeconds 0.15 | estimates, tuned on the braking suite |
| Rear axle | rigid (spool, axleStiffness 10), outer-wheel brake **and drive** moment (gas push, `outerBrakeMoment(−Fx…)`) | Milliken ch. 20; Lot & Dal Bianco |
| Drive | gearRatio **2 × 51/27 = 3.78**, efficiency 0.92, power cap 6.3 kW above 3600 rpm (held flat — no data for de-governed above 3600), CdA 0.55, Crr 0.02, liftOffG 0 | ratio sourced; above-3600 power = estimate |
| Brakes | rear only; brakeLock **0.65** (pedal where the rear locks, straight, top speed) | model |

## 3. What the kart does (measured in the sim, 2026-12-09)

| Behaviour | Value |
|---|---|
| Full gas 0→20 / 40 / 58 / 70 / 78 km/h | 3.3 / 6.7 / **10.7** / 15.3 / 21.1 s; top 79.6 km/h |
| Steady cornering, max (suite ST30, 30 km/h) | **1.36 g**; at 30 km/h max 1.40 g, front 97 % / rear 100 % / inner rear 87 % lifted = **balanced** at the limit |
| Braking, straight | ~0.58 g peak at threshold (rear-only ceiling μ·rear/(1+μh/L)); STOP 50→0 at L 15.0 m; full pedal locks |
| Overdriven (too much steering) | **pushes** (front past its 4.9° peak loses grip) — not spins. Robin on keyboard: "felt good, and tolerant like a rental kart is" (61 s on keyboard) |
| Corner exit, full gas, ~40 km/h, ~1.25 g | ~0.0–0.1 g forward only: front scrub drag (F_side·sin δ ≈ 240 N) ≈ the engine's pull at the wheel — physics, real for a 9 hp kart |
| Braking suite vs main (`npm run braking-suite -- --src <main> --compare src`) | **0 tests worse**, PASS 64 → 68, FAIL 20 → 20, 0 g-alarms (270cc limits 0.9 / 1.65 g) |

## 4. The lap (line bot, `scripts/lineBot.ts`, Torslanda GP, setting 0.95)

Bot lap 2: **59.83 s** (lap 1 from the grid 65.7 s; expectedLapTime 85.3 = 65.6 × 1.3).

| Apex (line m) | Bot km/h | Bot time | Video (real) |
|---|---|---|---|
| Hairpin 1 (271) | 42 | 13.9 s | 14 s |
| T4 (410) | 55 | 23.0 s | 23 s |
| T7 (604) | 50 | 34.1 s | 35 s |
| Hairpin 2 (740) | 41 | 42.8 s | 43 s |
| Last corner (876) | 55 | 51.8 s | — |
| Finish | — | **59.8 s** | **59 s** |

Max 77 km/h (at ~232 m, before hairpin 1). Real best 58.0 s ≈ bot + lap-time line (−0.5 s,
`minTimeLine.ts`) + kerbs (−0.35 s calc) ≈ **58.9 s**.

## 5. How we got here (what moved the lap time — the lessons)

| Change | Lap effect | Why |
|---|---|---|
| Centreline → min-curvature racing line | −10 s | a karting line uses the full width |
| Old pure-pursuit bot → line bot (feed-forward + Stanley + turn-rate, speed plan with exit drag) | bot within 0.1–0.5 s of the calc | the bot must not be the limit |
| SR5 gearing (4500 → ~5500 rpm at 80) | −0.8 s | pull out of slow corners |
| Lap-time line (exit drag aware, later apex) | −0.5 s (at 1.3) | low-power kart: straighter exits |
| Data front tyre + gripG 1.3 → 1.45 | −2.2 s | the real grip; the old front (96 % at 13°) made high grip SPIN; the data front makes it PUSH |
| Kerbs 1.0–1.2 m (calc only, not in game) | −0.35 s | |
| NOT the cause: braking strength (+40 % = −0.1 s), CdA, Crr, efficiency (≈ −0.4 s together), CVT (SR5 has none) | | |

Wrong turns to avoid next time: trusting a lap calc that ignores front scrub on exits (it was
2–3 s optimistic); a ±6 m curvature measure hid an undrivable kink in an optimised line; the
"perfect lap" calc must be checked by the bot in the real physics.

## 6. For Genk (Sodi RT8, GX390, 90 km/h) — what to compare

Expect / check, in this order:
1. **Real data first**: venue lap times (record + typical), a video with apex timestamps (as
   Torslanda: time from the line to each apex), the venue's kart page (chassis, engine, top speed),
   kerb widths. Count on venue pages being stale (Torslanda's home page still says Caroli).
2. **Drivetrain**: GX390 = Honda net 8.7 kW @ 3600, ~26 Nm (check Honda's sheet); RT8 pulleys
   (sodikart.com second-hand listings give "nn / mm Transmission"); 90 km/h → rpm → ratio;
   governed or not. Weight of the RT8 (Sodi page) + a 75 kg driver.
3. **Tyres**: same rental compound? Start from gripG 1.45 + frontTyreData (Torslanda-verified)
   and only change grip if the lap times / splits say so. Note the 2022 video was on new asphalt.
4. **Verify the same way**: braking suite vs main (0 worse), steady max g (balanced: front ≈ rear
   at the limit), bot laps on the Genk GP line, apex times vs the video, keyboard drive by Robin.
5. Also at Genk: the Centralen-type kart and the Racingkart (Rotax) against real times —
   see memory genk-benchmark (their front tyre and the gas-push regressions wait for it).

Scripts (server/scripts): `racingLine.ts` + `lineBot.ts` (the line and its bot; laptimes
uses them for loops), `botApex.ts` (the apex table above: TRACK, LAYOUT, KART, SETTING),
`minTimeLine.ts` (lap calc with the exit drag + lap-time line; kerb / rpm what-ifs — see its
header), `brakingSuite.ts`. Run with `node --env-file=.env -r ts-node/register scripts/<x>.ts`.
