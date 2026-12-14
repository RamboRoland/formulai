# Karts built from parts (idea, not started)

Noted 2026-12-10 (Robin): "would be very cool if every kart is built out of parts
so each part becomes a real part in physics". To take up AFTER the step-out work
(`step-out.md`). Nothing planned or built yet.

## Idea

A kart = a list of real parts, each with measurable values and its own physics.
The physics values follow from the parts instead of being set by hand. E.g. the
Torslanda 270cc = Sodi SR5 frame + its rear axle + Honda GX270 + 2:1 reduction +
27/51 belt + rental tyres 10x4.50-5 / 11x7.10-5 + 75 kg driver.

Why: the step-out experiments keep finding that hand-tuned values stand in for a
real part (`axleStiffness` 10 ≈ the axle; `jacking` 0.5 ≈ caster geometry +
frame; `gripG` 1.45 ≈ the tyre + track, set from lap times). Parts can be checked
one at a time against real data; a new kart is mostly a choice of parts.

Already in place: the physics is split per part (`game/cars/physics/`: tyre,
rearAxle, drivetrain, loads, steering, chassis, resistance), and
`kartConstants.ts` works out derived values once per kart class. Missing: the
INPUTS as parts, with geometry / material, instead of tuned numbers.

## Parts and what physics gets from them

| Part | Real values | Physics it would feed |
|---|---|---|
| Rear axle | diameter, wall, length between hubs, steel grade | torsion + bending stiffness → spool, inner-rear lift (see the axle research) |
| Frame | torsional stiffness (e.g. 120 N·m/°, Horváth & Zelei 2024), wheelbase, tracks | load transfer, lift, diagonal jacking split |
| Front end | caster, kingpin inclination, spindle / scrub lever, Ackermann | jacking (diagonal), steering geometry |
| Tyres | model / size / compound → tyre data | grip, peak slip, load sensitivity, rolling |
| Engine + clutch | torque curve, rpm limits, clutch engagement / overrun | drive, engine braking |
| Driveline | reduction, sprocket / belt, efficiency | pull at the wheel |
| Brakes | rear-only, disc / caliper, max torque | brake torque, lock — **BUILT 2026-12-10** (`physics/brakes.ts`, feat/diagonal-jacking d2db722; plan kart-parts-brakes.md) |
| Seat / driver | driver mass, seat position | CoG height + position, inertia |
| Body | frontal area, bumpers | drag |

## Today's values for the 270cc, by part and by kind

Kinds: **real** = sourced from the maker / venue; **estimate** = a reasoned
guess; **tuned** = set against tests or lap times (a stand-in for a part).

| Value (Hyrkart270cc) | Part | Kind |
|---|---|---|
| weight 153 + 4.5 kg, gear 2 × 51/27, GX270 torque curve, power 6.3 kW, wheel radius 0.1455, tyre widths | frame / engine / driveline / tyres | real |
| lengthM, widthM | frame | real (Caroli size) |
| maxSpeed 80 km/h | engine + driveline | real (venue) |
| gripG 1.45 | tyres (+ track) | **tuned** (lap times + video) |
| axleStiffness 10 | rear TYRE (longitudinal slip stiffness, not the axle — see Open) | **tuned** |
| jacking 0.5 | front end + frame | **tuned** (braking-spin tests) |
| liftSeconds 0.15 | frame + tyres | estimate |
| wheelLock 32, steeringLock 90, steeringRate 360 | front end / steering | estimate |
| wheelbase 1.07, rearTrack 1.175, frontTrack 1.05 | frame | estimate |
| rearShare 0.415, cgHeight 0.25, yawInertia 55 | frame + driver | estimate |
| slideGrip 0.75, loadSensitivity −0.1, peakSlipDeg 8 | tyres | estimate |
| dragArea 0.55, rollingResistance 0.02, efficiency 0.92 | body / tyres / driveline | estimate |
| liftOffG 0 | engine + clutch | estimate (questioned: the clutch may stay engaged on overrun) |
| ~~brakeDeceleration 35~~ → brakes part: foot 800 N, pedal ratio 3, master / caliper Ø, pad radius, pad μ 0.39 (Ferodo KA) | brakes | hydraulics borrowed (rental) / listings (OTK); foot, ratio, pad radius estimates; μ maker data |
| front tyre shape (frontTyreData) | tyres | real data shape (fastest-lap kart tyre, MF 5.2) |

Missing as parts today: caster / kingpin angles (no value at all; 14° borrowed from
Mikler 2019 in the step-out experiments), frame torsional stiffness, axle
dimensions.

## First part: the front end (started 2026-12-10, Robin: "split logic into parts
of the kart, because that may make our logic better")

Why first: `jacking` (0.5 → 0.75 on the step-out branch) is a tuned number,
calibrated while an Ackermann slip-speed artefact made the front weak at big lock
(step-out.md 6b–6d). With the artefact fixed, jacking frees the rear at full lock
/ low speed — where Robin says a rental kart pushes. A front end with real
geometry (caster, KPI, spindle / scrub, lock) would give both effects from the
same angles:
- caster jacking → diagonal load transfer (today: the tuned `jacking`);
- camber change with lock (outer ≈ −4.5°, inner ≈ +5.7° at 20° lock for caster 15°
  / KPI 10°, estimate) → front grip loss at BIG lock = low speed — today missing.

Steps: 1 research (geometry values, γ(δ) / Δz(δ) formulas, tyre camber
sensitivity — running, `frontend-research.md`); 2 experiment on a copy (front-end
part: jacking from geometry + camber at lock → front grip); 3 measure (30 km/h
hairpin should push; overspeed + T7 step out, catchable; braking suite; laps);
4 Robin decides.

### Front-end research result (2026-12-10, `kart-parts-frontend-research.md`)

- **Jacking from geometry: 0.2–0.3** (measured frame 120 N·m/° + realistic
  spindle lever: 133–204 N off the inner rear at full lock); fastest-lap's own
  parameters (±0.058 m/rad hub travel, frame springs 17.7 / 60 kN/m) ≈ 0.47.
  Today's 0.5 is at the top; **0.75 needs a frame 3–4× stiffer** than measured.
  The frame (≈ 5× softer than the tyres in this twist) decides most of it. The
  sin δ shape of jackingTransfer is right; only the size was tuned.
- **Camber with lock:** both front wheels lean into the turn (hairpin: inner
  +5.5–6.5°, outer −3.3–4.1°; fast corner ±1°). fastest-lap's kart tyre has NO
  camber terms; no kart tyre camber data anywhere. At speed the lean adds ~+5 %
  front force (sharper → step-out direction); at the hairpin only an unknown
  peak penalty c remains (c = 5 → −3.5 % front). Speed-dependent, but unsourced.
- **Physically backed lever: caster jacking, lower** (0.2–0.5) → more push at
  big lock / low speed while roll still frees the rear at speed (inference).
- Geometry values: Mikler 2019 caster 14° / KPI 13°; OTK 401 RR 16.9°
  (Semerano 2025); Tecnokart caster 18° dry / 23° wet; CRG KPI 10.5–11°;
  spindle lever 0.10–0.18 m (estimate). **Rental karts: no data.**
- Two measurements would settle most of it: a Torslanda rental kart's caster
  (digital angle gauge) and its frame's twist stiffness.
- Suggested `FrontEnd` part: inputs caster, KPI, spindle length (+ lead), frame
  twist stiffness, tyre vertical stiffness → once per class the twist compliance
  and derived jacking; per substep each wheel's travel → jackingTransfer (no
  tuned factor); optional camber per wheel → peak × (1 − c·γ²) + fading thrust.

## Open

- Axle (research 2026-12-10, `step-out-axle-research.md`): torsion and bending
  barely matter physically. Ø50 × 2 mm ≈ 270 N·m/° (computed, G 80 GPa, 0.9 m;
  no measurement found); the spool (~140 N·m) twists it ~0.5°, settles in
  0.2–3 ms and doesn't change the steady spool. Bending is 1–3 % of the rear's
  vertical give (the tyre deflects ~16 mm). Hardness grades don't change stiffness
  (same steel modulus) — only wall thickness does. Setup guides' "axle stiffness"
  = bending, direction disputed. So `axleStiffness` is NOT an axle property: it's
  the rear tyre's effective longitudinal slip stiffness (Cκ / Fz) → belongs to
  the TYRE part. Sodi RT8: hollow Ø50 (dealer); SR5 rental / RSX2 axles: no data.
- How far to go: parts as data files (JSON per part, karts referencing them) vs
  TypeScript classes; the protocol / App only see the kart class.
- Re-calibration: once a tuned value becomes a part, gripG etc. must be re-set
  against real lap times (Torslanda 58.59 s, Genk).

## Goal (Robin 2026-12-10)
"we continue with another part until we get the correct time on torslanda" —
build part after part until the 270cc bot laps Torslanda GP at the real
58.59 s (bot today 60.25 s flying). Parts done: brakes (d2db722),
anti gas/brake (9b97570).

## Next part: the inner-rear lift (Robin 2026-12-10: "inner-rear") — PLAN, not started
Today (`loads.innerRearLift`): lift = roll (|lateralG| · m·g · cgHeight /
mean track × rear static share) + caster jacking (`jacking` 0.5 TUNED ×
inner static rear load × sin|δ| / sin wheelLock), lagged `liftSeconds` 0.15
(estimate). Known: no rear roll share gives the speed-dependent balance
(step-out.md 11); jacking from geometry would be 0.2–0.3 with the measured
frame (front-end research), and 0.2–0.3 pushed everywhere + crashed the 270cc
bot at Torslanda (step-out.md 6e) — so the part may NOT speed the lap up by
itself; measured, not assumed.
Part inputs: caster, KPI, spindle lever (front end); frame twist stiffness
(120 N·m/°, Horváth & Zelei 2024); tyre vertical stiffness; CoG height +
tracks (roll). Out: jacking from geometry (no tuned factor), roll as today.
Rental geometry: NO data (racing karts: caster 14–18°, KPI 10.5–13°).
Steps: 1 paper calc per kart from the parts (what jacking it gives) → 2 copy
build → 3 measure (hairpin push, T7 / overspeed step-out, braking + step-out
suites, Torslanda lap) → 4 Robin decides.
- Robin 2026-12-10: camber with lock LEFT OUT (no kart tyre camber data). Geometry: Robin asked "nothing standard for those karts?" → a targeted search for rental caster / KPI (RiMO manual, Sodi manuals, ISO 23215, forums, theses) started before choosing.
- Rental caster / KPI search (2026-12-10): NOTHING published for any rental kart (Sodi, RiMO, Praga, Birel, OTK, CRG…), no measurement in theses / forums. RiMO 2014 handbook (EN 16230-1): toe set to zero only, no caster / KPI / camber (consistent with fixed geometry — inference). Sodi SR5 2008 manual = the RACING SR5: caster by eccentrics "1 slot = 1°", no absolute angle. Racing karts, amateur angle-meter measurements (KartPulse): OTK ~18°, Kosmic 2012 18.0–19.7°, posters' range 15–22°. Mikler 2019 (measured): 14° / KPI 13°. EN 16230-1 paywalled.
- Robin 2026-12-10: rental geometry = Mikler 2019 caster 14° / KPI 13° (estimate for rentals).

### Inner-rear step 1: paper calc (2026-12-10, from kart-parts-frontend-research.md §2–3, Mikler 14° / 13°)
- Jacking = the warp spring: rear transfer D_r = (2e / t_f) / (1/K_f + 1/K_r + 1/K_frame) / t_r; e = antisymmetric wheel travel ∝ spindle lever s · sin ν · sin δ.
- 270cc (static rear wheel 667 N), frame 120 N·m/° (measured, racing kart), full lock 32°: tyres Mikler 150 / 200 kN/m → s 0.12 m: 159 N = jacking 0.24; s 0.18 m: ~238 N = 0.36. fastest-lap tyres 64.5 / 61.3 kN/m → 0.20 / 0.30. Today 0.5 (tuned). Hairpin 17.8°: 88–133 N vs today 192 N.
- Inputs still estimates: spindle lever s (no published value; stubs 70–125 mm, hubs 95 mm → 0.10–0.18 m), tyre radial stiffness (two sources differ ×2.5), frame stiffness for a RENTAL frame (only a racing-kart measurement).
- Warning from step-out.md 6e: jacking 0.2–0.3 pushed everywhere and crashed the 270cc bot's Torslanda lap (on an older branch state).

### Inner-rear step 2: built on a copy (2026-12-10, `candidates/ir`, variants `ir-v1..v4`, outputs `ir-out/`)
- Robin: "Build it, then measure"; also: re-fit the bot's lines / speed plan per variant so a stale bot doesn't cost the part time ("update your lines too, not lose ground").
- `physics/frontEnd.ts`: FrontEndValues { casterDeg, spindleMeters, frameWarpStiffness (N·m/°), front / rear tyre radial stiffness (N/m) }; jackingRearLoad = (2·s·sin ν·sin δ / t_f) / (2/(k_f t_f²) + 2/(k_r t_r²) + 1/K_frame) / t_r. KPI is NOT an input (its wheel travel is even: lifts the whole front, no diagonal load to first order). kartConstants.jacking = that at wheelLock ÷ the static rear wheel load, else slip.jacking; loads.jackingTransfer / innerRearLift take it. Shape ∝ sin δ unchanged.
- Refactor alone (no frontEnd) = branch, physics-trace byte-identical.
- Variants (rentals; Racingkart stays jacking 0), caster 14°, frame 120: v1 s 0.12 Mikler tyres 150 / 200 kN/m → 270cc 0.227, 390cc 0.209, Centralen 0.208; v2 s 0.18 Mikler → 0.340 / 0.313 / 0.312; v3 s 0.12 fastest-lap 64.5 / 61.3 → 0.190 / 0.174 / 0.173; v4 s 0.18 FL → 0.284 / 0.262 / 0.259 (today 0.5).

### Inner-rear step 3: measured (2026-12-10, `ir-out/`; base = branch 112798d)
| | jacking 270cc | braking suite | step-out counts | 270cc flying (best bot setting) | Centralen lap 1 | 270cc v_c R10 / R25 |
|---|---|---|---|---|---|---|
| branch | 0.5 | 86/5/28 | — | 60.25 @0.95 | 69.85 | 40.3 / 63.5 |
| v1 s0.12 Mikler | 0.227 | 87/4/28, 0 worse | 390cc one ≈ → FAIL | 61.07 @0.92 (0.95 crashes) | 71.08 | 39.2 / 63.0 |
| v2 s0.18 Mikler | 0.340 | 87/4/28, 0 worse | = | 60.75 @0.93 | 70.58 | 39.6 / 63.2 |
| v3 s0.12 FL | 0.190 | 87/4/28, 0 worse | 390cc one ≈ → FAIL | 61.22 @0.915 | 71.20 | 39.1 / 62.9 |
| v4 s0.18 FL | 0.284 | 87/4/28, 0 worse | = | 60.92 @0.925 | 70.82 | 39.4 / 63.1 |
- Better: Centralen TB 1 s ≈ → PASS. Step-out rows: slightly LESS rear-out everywhere (T1 / T2 / T4 / N3 / N4 / N5 β 0.1–0.6° lower), no step-out gained, HAIRPIN push kept (7.2°). Racingkart unchanged (jacking 0).
- Verdict: the geometry part (racing-kart frame + caster, hardware levers) makes the rental karts push more → corner speeds −1 km/h, the 270cc lap +0.5–1.0 s even with the bot's pace re-fitted: AWAY from 58.59. Either a rental frame is stiffer / its lever longer (no data), or the lap-time gap is elsewhere.
- Robin 2026-12-10: "Find the lap gap first" → inner-rear part PARKED on the copy (`candidates/ir`, `ir-v1..v4`).

### Lap gap, 270cc Torslanda (2026-12-10, branch 112798d = brakes + anti gas/brake; bot 0.95, `_botApexLocal.ts`)
| | H1 | T4 | T7 | H2 | last corner (C10) | lap |
|---|---|---|---|---|---|---|
| bot apex time (speed) | 14.0 s (42) | 23.2 (53) | 34.4 (50) | 43.2 (41) | 52.3 (54) | 60.25 |
| Robin's filmed lap (whole s) | 15 | 24 | 35 | 43 | 51 / 52 | ~59.5 filmed; 58.59 official |
- Bot is level with / ahead of the filmed lap up to H2, then loses ~0.7 s from H2 to the line = the LAST CORNER (bot: min-curvature line clips C9, turns again for C10, brakes twice). Earlier line test (torslanda-270cc-reference.md): Robin's one-arc line (aim C10 from C9) = 59.73 (margin 0.5) / 59.48 (0.3). Kerbs (~1 m, not in the JSON) ~0.1–0.2 s. Hairpins at the grip limit (1.1 s) only with kerbs or more rotation.
- → the gap points to the BOT'S LINE at the last corner (Robin: "update your lines too"), not a kart part.

### Bot line: lap-time line (2026-12-10, copy `candidates/line`, outputs `line-out/`; Robin "yes")
- Method: the existing `minTimeLine.ts` (quasi-steady lap calc with corner-exit scrub, optimises the line's offsets inside the same edges) → LINE_FILE into lineBot (scratch hook). Calc calibrated to the bot's 60.25 on the base line (μ 1.37, K 0.15 → 60.28; μ 1.40, K 0.3 → 60.28).
- Calc lap on the optimised line: 58.83–58.91 (σ 8,4,2), 59.28 (σ 8 only), 58.89 (σ 8,4); moves the line up to 3.8–3.9 m.
- BOT on it (best clean setting): σ 8,4,2 → 60.12–60.22 @0.91–0.92; σ 8 → **59.97 @0.93**; σ 8,4 → 59.98 @0.92. Crashes at 0.95 on every optimised line. Gain −0.28 s; the earlier hand-placed one-arc hint gave 59.73.
- Apexes (σ 8 @0.93 vs base @0.95): H1 13.9 / 14.0, T4 22.1 / 23.2 (line distance differs), T7 34.4 / 34.4, H2 43.1 / 43.2, last corner 52.2 / 52.3 — the optimiser does NOT find the big last-corner arc; the bot can't drive the calc's 58.9 (needs a lower setting: tracking margin).

### Bot line: last-corner hint (2026-12-10, Robin "Add a last-corner hint"; copy `candidates/hint`, `hint-out/`)
- `scripts/lineHints.ts` (new): per track + layout NAME, driving knowledge the min-curvature line can't find; a hint keeps the line `extraMeters` off one edge within `radiusMeters` of a point (world px). Torslanda GP: 2 m off apex 9's inside (right edge) within 12 m of (−1197, 1815) — Robin: "from turn 9 aim at apex 10". `racingLine.ts`: inside() + pushInside() add the hint's extra per side. Scripts only; track files untouched; no other layout has hints.
- 270cc best clean flying **59.75 @0.97** (base line 60.25 @0.95); @0.95 60.10, @0.96 59.90. Apexes @0.97: H1 13.6, T4 22.7, T7 34.4, H2 42.5, C9 50.5 (57 km/h), C10 52.6 (57) — one arc, ~57 km/h held. Racingkart lap 1 53.00 (53.03), Centralen lap 1 69.95 (69.85).
- Remaining to the filmed ~59.5 / official 58.59: kerbs (~1 m inside the apexes, not in the JSON; est. 0.1–0.2 s at the last corner) and the hairpins at the grip limit.

### Hairpins: turn once, then open up (2026-12-10, Robin's question; copy `candidates/turn`)
- Bot override in the two hairpins: at turn-in (bot steering > 0.25) hold A × lock until the apex, then only open up (never more steering). A 0.3: 60.12 / 59.90 / **59.73** @0.95 / 0.96 / 0.97 (bot 60.10 / 59.90 / 59.75), β 1.6–1.9°; A 0.4: 59.82 @0.97; A 0.5 crashes @0.97; A ≥ 0.6 crashes at every pace (pushes wide, front-limited). → turning once = as fast as the bot, no rotation (β < 2°): our kart lacks the turn-in rotation a real kart gets (step-out work).

### Bot at the grip limit: a learned pace per corner (2026-12-10, Robin "why don't you use all grip? you can script it"; copy `candidates/learn`, `learn-270.json`)
- lineBot plan limit × planScale[i] per corner region (apex ± half-way to the neighbours); `_learn.ts` = coordinate ascent from base 0.95: each corner ±1 % steps, kept only if the WORST of two flying laps gets faster (clean). 3 rounds (converged after 1).
- **270cc 59.55 s, both flying laps** (global pace best 59.75 @0.97). Biggest: T4 +12 % → apex 53.6 → **58 km/h** (Robin's "make T4 as large as you can, hardly brake"); +1–3 % at a few others; most corners stay 1.00 (raising them didn't gain or crashed). Corner detection is noisy (31 "corners" from a 3-point radius) — a coarser split + finer steps may find more.

### Hairpin rotation: diagnosis at hairpin 2 (2026-12-10, Robin chose "Hairpin rotation (physics)"; `candidates/turn`, TURN_DIAG)
- Bot (0.97, last-corner hint), apex ~40 km/h, R ~9 m, lateral 1.35–1.43 g: FRONT at its peak (grip 1.00, αF 4.8–5.2° = frontKartTyre peak 4.9°), REAR 0.84–0.99 (αR 2.6–4.5°, never past), β ≤ 1.7°, yaw 0.75–0.9 × kinematic → understeer / front-limited. Inner rear keeps 20–30 % of its static load (lift 0.21–0.27 = ~75–80 % unloaded; Mikler's ADAMS 350 → 75–125 N ≈ 64–79 % off at 15° / 40 km/h) → spool still resists ∝ 1 − u² ≈ 0.38 of full. Outer rear 1.75–1.80 × static.
- Turn once 0.4 lock: front PAST its peak (αF 10°, grip 0.88), yaw 0.45 × kinematic → pushes; rear unchanged (0.87–0.90) → no rotation.
- → in our model nothing makes the rear give at a hairpin: the front saturates first. Candidates: (a) the inner rear lifting FULLY at a hairpin (u → 1: no spool drag) — needs Robin's real-kart fact; (b) per-wheel rear grip (the 1.8 × loaded outer rear saturating first via load sensitivity; memory: next physical candidate; per-wheel loads rejected once in braking-spin.md); (c) trail-brake entry (exists, but a cliff: +10 % locks + spins).

### Front tyre peak later (2026-12-10, Robin: "is the front grip calculated correctly — does it peak too fast?"; copies fp55 / fp6 / fp7 = branch 9f38e83 with the front cornering stiffness × 0.88 / 0.80 / 0.68; outputs `fp-out/`)
- Peak slip 270cc / 390cc 4.9 → 5.6 / 6.1 / 7.2° (13°: 83 → 86 / 89 / 93 %), Racingkart 5.3 → 6.0 / 6.6 / 7.8°; same peak force. Centralen unchanged (old magicFormula, 8°).
| | braking suite (PASS/≈/FAIL) | worse / better | step-out S rows 270cc · 390cc · Racing | 270cc flying (best pace) | Racingkart lap 1 | H2 β max / yaw vs kinematic |
|---|---|---|---|---|---|---|
| today 4.9° | 86/5/28 | — | 4/1/12 · 5/2/10 · 0/0/6 | 59.75 @0.97 | 53.00 | 1.7° / 0.75–0.9 |
| fp55 5.6° | 85/4/30 | 0 / 1 | 5/1/11 · 5/2/10 · 0/2/4 | 59.80 @0.975 | 52.97 | 2.9° / up to 1.0 |
| fp6 6.1° | **87/8/24** | 0 / **8** | **6/1/10 · 6/1/10 · 3/2/1** | 59.82 @0.98 | 53.08 | 4.0° / ~1.0–1.1 on the exit |
| fp7 7.2° | 84/6/29 | 0 / 5 | 6/1/10 · 6/0/11 · **6/0/0** | 60.00 @0.99 | 52.70 | 5.2° / ~1.1 on the exit |
- fp6 better rows: the brake-tap pivots P5 / P6 / P7 (270cc, 390cc: +2–3° rotation, P7 +10° caught in 0.27 s), Racingkart P4 / P5. At H2 the rear now reaches its limit on the gas out of the apex (β 3–5°, yaw ≥ kinematic) = the kart rotates on exit, a catchable power slide; the front holds at its (later) peak.
- Lap time NOT faster (59.80–60.00 vs 59.75): the exit slide scrubs speed (Robin: "sliding too much scrubs speed"). The bot runs higher pace (0.975–0.99) without crashing.
- Source still missing: no rental (or any measured kart) front-tyre slip curve; 6–7° are estimates.
- Research (2026-12-10, Robin "Research first"): NO measured kart tyre Fy(α) curve and no other kart MF set publicly accessible (Lot & Dal Bianco 2016 closed / bot-walled; TU/e de Hoogh 2004 no full text; Amato–Frendo–Guiggiani SAE 2002-01-2179 closed; UC rig: no slip sweep). Closest measured: FSAE 10" Hoosier 43075 (TTC, Polito thesis Fig. 9.2 p. 71): peak ~7–8° at 222–444 N, 9–12° at 667–1112 N, ~flat to 12° (TTC stops at 12°). Forums: kart bias "around 4°" vs "about 9° or more". Theory (brush: tan α_sl = 3μFz / C): a harder / lower-μ rental compound peaks EARLIER. Verdict: 6° neither confirmed nor ruled out; 4.9° keeps the branch.

### Scripted hairpin grids on the four front tyres (2026-12-10/11, Robin: "test 6.1 … script it", "turn once, then open up and throttle", "brake more before the turn", "leave nothing off the table"; copies turn / fp55 / fp6 / fp7, `grid*.tsv` → `grid*-out.tsv`)
- Grid A (2944 runs): tyre × hairpin × entry 100/95/90/85 % × trail +0/20 % × (bot | turn once 0.3–0.8 lock × gas bot/open/full × open-up 0/4/8 m before apex). Best clean lap 2 per tyre: 4.9° **59.73** (H2 trail +20 %), 5.6° 59.83, 6.1° 59.92, 7.2° 60.07. Turn-once runs 96–98 % crashed at / before the apex (a FIXED lock can't hit the line), best clean 0.15–0.3 s slower than the bot. Biggest caught slides 33–35° β / 27° countersteer (entry 85 % + trail +20 %).
- Grid B (1216 runs): entry cap ends at the apex; turn-once AIMED at the apex (pure pursuit from the rear axle, wound in only). Entry slower = slower on every tyre (4.9°: 59.75 / 59.77 / 59.88–59.92 / 60.05–60.12). Aimed turn-once: 2 clean / 1152 — reaches the apex, then (front at its peak, opening only) pushes 1–2 m wide and crashes 0–15 m after it: the SCRIPT's limit (a driver adds a little steering), not a result.
- 6.1° rotates more (H2 β 4° on the bot line; trail +20 % → 16° caught) but ~0.17 s slower. 4.9° stays.

### Gas / rpm over a bot lap (2026-12-11, copy `candidates/eng`, `_gas.ts`; branch 9f38e83 physics, 270cc @0.97 = 59.75)
- Lap 2: gas 52.05 s, brake 4.20 s, coast 3.50 s; 216 mode changes (gas ↔ coast ↔ brake taps). No coast > 0.3 s. rpm 2678–5409; never < 2500. Hairpins: apex 43.1 km/h / 3019 rpm (H1), 40.3 / 2827 (H2); full gas from the apex; brake taps (0.33) between gas ticks from turn-in to the apex.
- H2 entry 90 / 85 %: apex 36.5 / 34.6 km/h, 2516 / 2381 rpm; the exit rate is the same (front scrub ≈ engine pull at ~40 km/h, ~0.0–0.1 g) → only a lower start.

### Brake earlier, then turn in and throttle (2026-12-11, Robin: "not brake more — brake EARLIER to turn in once and throttle"; copy turn, EARLY=turnIn:kmh:gas:apex:end, `gridE-out.tsv`)
- Bot today: H1 brakes 78 km/h @234 → turn-in @254 at 52 km/h → coast + taps to @269, apex 271; H2 67.5 @711 → turn-in @725 at 48.5 → taps to @738, apex 739.
- Scripted: braking done by turn-in (@ −8 / −4 / 0 m), no brake from turn-in, hold the turn-in speed to the apex, then gas (bot / full). Best clean: H1 turn-in @254 at 42 km/h **60.05** (+0.30 s), H2 @725 at 42 km/h **59.90** (+0.15 s); ≥ 44 km/h at turn-in → pushes wide on the exit and crashes; earlier turn-in points slower. Full gas from the apex = same or crashes (front-limited).
- On TODAY's engine braking earlier loses: the bot's brake taps cost nothing (no rpm state, the anti gas/brake only cuts the pedal for the tick). Rerun after the engine part.

## Next part: the engine (Robin 2026-12-11: "the whole point of karting is to maximise the output of the engine") — PLAN, not started
Today (`physics/drivetrain.ts` fullPull, checked 2026-12-11 with the branch code): rpm = wheel speed × ratio (no state); 270cc pull 444 N flat to 29 km/h (torque held below 2000 rpm), 401–454 N to 52 km/h (Honda's curve, ±12 %), then a flat 6.3 kW to 5510 rpm @ 80 km/h (estimate; 80 km/h needs only ~5.1 kW at the engine). Robin: brake too much → under a certain rpm → it bogs; rentals worse (anti gas/brake). Forums agree (kartpulse GX270 hairpin thread: "these 4 strokes really don't like losing revs", "touch them [brakes] and there goes the revs"; Autosport: "it just dies mid-corner").
Research (2026-12-11, kart-driver agent, web):
| Value | Number | Source | Confidence |
|---|---|---|---|
| Honda 2:1 reduction centrifugal clutch: engages / locks | 1800 / 2200 rpm (SR5 ≈ 26 / 32 km/h) | Honda GX Series brochure 2022 | maker |
| Idle | 1400 ± 150 rpm (GX390; GX270 assumed) | Honda owner's manual | maker |
| GX270 torque | 19.1 Nm @ 2500 confirmed; the other chart points read off Honda's image | Honda | maker / read |
| De-governed rental GX270 top | ~4800 rpm on the straight (one operator) | pkt.net.au | medium |
| Stock valve float | ~5000 rpm (GX200 clones) | DIYGoKarts forum | low |
| Real rental hairpin apex | 34–36 km/h (Rimo GX270) | kartpulse | driver estimate |
| Anti gas/brake | "prevents accelerating and braking at the same time"; protects pads + clutch; mechanism not published | sodikart.com | maker (no detail) |
| Engine + clutch inertia, torque < 2000 rpm, power > 3600 rpm stock, bog recovery time | not found | — | — |
Plan (each step on a copy, old vs new, Robin verifies before the next):
1. Engine rpm as a state (`engineSpin`), engine + clutch drum inertia (estimate 0.02–0.05 kg·m², marked).
2. Centrifugal clutch: no torque below 1800 rpm, slipping 1800 → 2200 (the clutch's capacity rises with rpm², engine and axle at different speeds), locked above 2200 (engine = axle × ratio). Idle 1400 rpm with the throttle closed.
3. Anti gas/brake: any brake → throttle 0 → the engine falls toward idle, the clutch opens (mechanism unconfirmed: estimate).
4. Top end above 3600 rpm: torque falls (estimate), still reaching 80 km/h (needs ~5.1 kW at 5500 rpm) — or the SR5's gearing is checked again against the ~4800 rpm report.
5. Measure: gas/rpm log of the hairpins, the brake-earlier grid, the lap, the braking + step-out suites vs the branch.

### Engine step 1: engine inertia (2026-12-11, Robin "yes"; copy `candidates/eng1`, base `eng1-base` = branch 9f38e83)
- `DriveValues.engineInertia` (kg·m² at the crank; 270cc 0.02 = estimate: flywheel ~3.5 kg at ~9 cm + crank/piston + clutch; ARC billet GX240/270 flywheel 2.2 kg), `rearAxle.axleInertia` = 0.2 + engineInertia × gearRatio² (0.29 extra) in spinStep + lockingBrake. Other karts byte-identical (physics trace).
- 270cc: 0→40/58/78 6.97/11.05/21.90 → 7.37/11.67/23.13 s; top 79.6; lock pedal 0.433 → 0.457; full-brake lock 0.067 → 0.117 s; lap 2 @0.97 59.75 → 60.08. Suite 86/5/28 → 86/4/29 (HAIRPIN 270cc 7.1 → 19.4°: the retired "rental ≤ 7°" row).

### Engine step 2: centrifugal clutch (2026-12-11, Robin "yes"; same copy, `physics/clutch.ts`)
- `drive.clutch { engageRpm 1800, lockRpm 2200, idleRpm 1400, frictionNm 2.5 }` (Honda brochure / manual; friction estimate). Engine spin = own state; capacity ∝ ω² − ω_engage², = the curve's torque at 2200; locked = one inertia while |torque through| ≤ capacity, else slipping (each side on its own, re-locks when the slip crosses 0). Throttle closed → −friction; idle opening holds 1400. Full gas = Honda's net curve (unchanged).
- Behaviour: launch → engine at 2200, clutch slips to ~32 km/h; coasting → the clutch lets go at ~26 km/h, engine to idle 1376. Brake 55 → X then full gas to 45: X 40/35/32/30/26/20 → 1.07/2.07/2.60/2.98/3.73/4.80 s; from idle (≤ 26 km/h) ~0.2 s of −0.02 g before the clutch grabs (the bog).
- 270cc: 0→58 11.40 s; lap 2 @0.97 **60.12** (branch 59.75, step 1 60.08); suite 86/5/28 = branch (HAIRPIN back to 7.1°).
- Brake-earlier grids on this engine: still slower than the bot (H1 best +0.33, H2 +0.16 s) — the bot's hairpins (≥ 40 km/h ≈ 2800 rpm) never get near the clutch (locked > ~29 km/h), so revs never matter at Torslanda with THIS gearing.
- Key open question: the gearing. 27/51 belt (a second-hand SR5 listing) → 80 km/h at 5510 rpm, hairpin 40 km/h ≈ 2750 rpm. If the real kart revs ~4800 rpm at 80 (pkt.net.au's de-governed GX270), 36–40 km/h ≈ 2160–2400 rpm = right at the clutch lock → the bog Robin describes. Measure: engine sound in Robin's video (4-stroke single: firing frequency = rpm / 120) at known speeds.

### Engine rpm from the video's sound (2026-12-11, Robin "yeah can try"; youtube HqkGqaSvi10 audio via yt-dlp in a scratch venv; `scratchpad/rpm.py`, `align.py`)
- Single-cylinder 4-stroke: firing frequency = rpm / 120; harmonic-sum f0 per 0.25 s (0.75 s window). Clean signal (6th harmonic ~241 Hz on the straight). NB the 2022 video kart = Caroli Hammerhead GX270, not the SR5.
- Straights: a FLAT ~4650–4850 rpm for ~10 s while the bot goes 72 → 77 km/h — the engine tops out at ~4800 rpm (pkt.net.au's de-governed rental: "max 4,800 rpm"). Mid speeds (45–75 km/h, n ≈ 200 points aligned to the bot's lap by time): rpm / km/h = 66–69 → our gearing 68.9 (5510 @ 80) CONFIRMED within ~3 %. → real top ≈ 4800 / 67.5 ≈ **71 km/h**, not 77–80; our flat 6.3 kW to 5510 rpm is too strong at the top.
- Hairpins: lowest ~3000–3200 rpm (H1 ~3170–3180, H2 3000–3120) → ≈ **44–47 km/h** at the apex with the fixed ratio, vs the bot's 41–43. The real kart is faster through the hairpins and slower on the straights; it never drops below ~3000 rpm → the clutch (locks 2200 ≈ 32 km/h) doesn't come into play on a clean fast lap.
- Caveats: alignment by time (bot 59.75 vs video ~59.5 s), 0.75 s windows smooth the minima (true minima maybe ~100–200 rpm lower), harmonic errors > 6000 rpm dropped.

### Engine step 4: the top end from the video's sound (2026-12-11, Robin: "don't change the top speed, change how it accelerates — with a long enough straight it will reach 80"; copy `candidates/eng3`, env TAIL, `_fit.ts`, `tails-out.tsv`)
- Torque points above 3600 rpm (the 6.3 kW cap stays above them), 57 candidates (4200: 13–16, 4800: 9–13, 5510: 9–10.5 Nm; 5510 ≥ 8.9 Nm = what holds 80 km/h against drag + rolling), each scored by the bot lap's engine rpm vs the sound's rpm (time-aligned as above).
- Best: **4200: 15, 4800: 9, 5510: 9.5 Nm** — rms 484 → 402 rpm (> 60 km/h: 548 → 472); max on Torslanda 5387 rpm / 77.8 → 4917 / 71.1 km/h (sound ~4850). Long straight: 70 km/h after 239 m, 75 after 438 m, 78 after 617 m, 79.5 after 740 m (top 79.6 = maxSpeed, as before). Lap 2 @0.97: 60.12 → **61.08**.
- The remaining rms is mostly the hairpins (sound 3000–3200 rpm vs sim ~2800) and time drift (a time alignment, not by distance). Steep fall 4200 → 4800 (15 → 9 Nm): fitted, no dyno source (valve float ~5000 on stock springs, a forum anecdote).
- Kept (Robin "yes" 2026-12-11): the fitted tail is fixed in `candidates/eng1` (270cc torqueCurve + [4200, 15], [4800, 9], [5510, 9.5]); lap 2 @0.97 61.08.

## Hairpins (Robin 2026-12-11: "engine first then hairpin") — diagnosis
- Like for like (the sim's engine rpm put through the same 0.75 s Hann window as the sound): H1 sim 3010 vs sound 3168–3180 rpm (+5 %), H2 sim 2814 vs sound 3000–3120 (+7–11 %) → the real kart is ~**+2 km/h at H1 (≈ 45 vs 43.1)** and ~**+3–4 km/h at H2 (≈ 43–44.5 vs 40.3)** at the slowest point (gearing 68.9; at the mid-speed ratio 67 even a bit more).
- Line radius (`_hpr.ts`, chord 6 as the plan): clearance half + 0.5 m (bot) H1 9.9 / H2 8.6 m; + 0.3 → 10.2 / 8.9; + 0 → 10.3 / 9.2; − 0.5 → 10.2 / 9.6; − 1 m breaks the smoother. Using every cm of road: ≤ +1 m at H2, ≈ +1 km/h. → at the bot's radii the real speeds need ~1.5–1.6 g (our steady max 1.36–1.40 g), or a clearly bigger radius (kerbs, a different line).

### Hairpin 2 kerb test (2026-12-11, Robin: "yes it has [a kerb]", "apex kerbs are often raised → pushes the kart onto the outer tyres", "A" = model the raised kerb; copies: `tracks-kerb*.json` = the scratch tracks JSON with the inside edge at H2's apex (line 742, 1.3 m from the edge) moved out by a cosine bump, `candidates/eng4` + `physics/kerb.ts`)
- Width only (±7 m bump): radius 8.6 → 8.9 / 9.1 / 9.4 m for 0.5 / 1 / 1.5 m (+1–2 km/h at 1.38 g); bot at its pace crashes on the H2 EXIT (750–759); 0.5 m @0.95: 61.27 vs 61.43.
- Raised kerb (frame-warp model: each wheel on the kerb strip +4 cm; warp (zFL − zFR)/t_f − (zRL − zRR)/t_r through tyres 150 / 200 kN/m + a racing frame 120 N·m/° → a 4 cm inner FRONT alone = ~221 N front / ~198 N rear diagonal): at lap pace 0.95 with only H2 pushed: no kerb clean to +3 % (40.6 km/h), flat 1 m kerb +0 % (40.8), raised 4 cm +0 % (40.8; both inside wheels ride it — 29 / 30 ticks — and the warp cancels to ~2 %), inner front only 4 / 8 cm +0 % (40.1 / 40.7). Every faster try crashes on the EXIT (750–755).
- Plain roll from riding a 4 cm kerb: ~2° tilt, ~17 N to the outside (2–3 % of the ~680 N lateral transfer at 1.4 g). A kerb sloping up towards the infield tilts its contact normal OUTWARDS (adverse banking).
- → in our model the H2 limit is the EXIT (front at its peak, the kart pushes wide on the gas), not the apex; the kerb doesn't move it. Real evidence of exit rotation at Torslanda: tyre marks at the tower hairpin exit, #9 rear out (video cJYloNNW_Yc, memory power-oversteer-reference).

### Per-wheel rear grip + raised kerb (2026-12-11, Robin: "the kerbs help the kart rotate, but to make that possible we need per-wheel grip; a rental rotates more because of kerbs, not torque"; copy `candidates/eng4` PERWHEEL=1 / `eng5` fixed on)
- Built: each rear wheel its own load (inner = half × rearLift incl. the kerb's diagonal, outer = the rest), own peak (load sensitivity), own TMeasy force; the calibrated spool + outer push UNCHANGED (the earlier per-wheel experiment's harmful part was the per-wheel spool, step-out.md).
- No kerb, branch jacking 0.5: suite 86/5/28 → 88/4/27 (better: P5 270cc / Racing, P6 270cc / 390cc — brake-tap pivots now rotate +2–8°; worse: HAIRPIN 270cc / 390cc 7 → 38° (the retired rental ≤ 7° row), Racing COAST 24 → 36°); lap @0.95 61.43 → 61.68, @0.97 crash at the H1 exit.
- H2 alone pushed (rest of the lap 0.93): every version — axle / per-wheel × no kerb / raised kerb × jacking 0.5 / 0.34 — tops out at +4 % (≈ 40 km/h) and crashes on the EXIT (749–756); with the kerb strip it already crashes at +4 %.
- Trace (per-wheel + kerb, +4 %): the front sits AT its peak the whole hairpin (grip 1.00, αF 4.8–5.1°, lateral 1.33–1.38 g), the bot can't steer more (front clamped at peak slip), the kart drifts 1.1 m wide on the exit. The kerb touch is SHORT (~0.15 s, @740–743): inner front up → +220 N inner front / −197 N inner rear (β 2.2 → 3.5°, rear grip 1.00: a rotation pulse), then the inner rear on the kerb with the front off → the opposite twist (−197 / −176). Inner rear keeps ~30 % of its load otherwise (lift 0.29–0.35).
- → the mechanism works (a rotation pulse) but my test kerb is short (±10 m cosine bump, 1 m) and the real geometry is unknown; the hairpin limit stays the front (1.33–1.38 g; the sound's 43–44.5 km/h at R ≈ 9 m needs ~1.6 g).
- Kerb profile (Robin: "kerbs have an angle"; "two angles — a shallow one where it touches the track, then a higher one, a shape that fits together"): `kerb.ts` height = depth past the original edge × slope (single 8° / 15°), or two angles (KERB_A1 over KERB_W1, then KERB_A2, up to KERB_H): 8° / 0.2 m → 25°, 5 cm; 10° / 0.3 m → 30°, 8 cm. H2 pushed: every profile, axle or per-wheel, clean at +0 % (39.8–40.0 km/h), crash at +4 % on the exit (752–754). The profile doesn't move the limit.
- The bot WASTES the kerb's rotation: after the pulse it takes steering off (wheel −6.5 → −4.9°) to hold its line; the front then carries the exit at its peak (1.33–1.38 g) and pushes wide. Next (proposed, Robin to decide): A — let the bot use a rotation (point at the exit, open the wheel, gas); B — front grip in slow corners; C — real kerbs drawn in the editor (a kerb feature).
- Robin 2026-12-11: kerbs TAPER — they don't start or end hard (height ramps up / down along the kerb). For C (real kerbs in the editor): profile across = two angles, along = tapered ends.

### Grip refit with the realistic engine (2026-12-11, Robin: "if we reach the first hairpin at the video's time it's fine — focus on the important things", "I want to make it realistic", "sure go"; copy `candidates/eng3` = engine steps 1 + 2 + top end A, env GRIPG / JACK; `grip-out.tsv`, `grip*-suite.txt`, `gj-*-suite.txt`)
- Variator (CVT) test first (`candidates/eng6`, CVT=low:hold): sound rms 434–519 vs fixed gear + tail 404; no variator source for the SR5 (Sodi pages: "dry centrifugal clutch" on some models) → fixed gear kept. With fixed gear the sound + video timing say: slower than our old kart on the straights (~71 km/h), FASTER in the corners → the 2026-12-09 gripG 1.45 was fitted with a too-strong top end.
- Video marks (from the line): T7 35.2, H2 apex 43.1 / slowest (sound) 42.4–43.0, C10 ~52.3, filmed laps ~59.5–59.6; sound hairpin minima (0.75 s Hann) H1 ~3130–3180, H2 ~3000–3100 rpm. Apex line indices: H1 270, T4 409, T7 611, H2 740, C10 891.
- gripG grid (jacking 0.5): 1.45 → 61.08 @0.97; 1.50 → 60.42 @0.98; 1.55 → 59.93; **1.60 → 59.52 @0.98 (H1 3176, H2 2981 rpm; T7 34.67, H2 42.58, C10 52.42)**; 1.65 → 59.15; 1.70 → 58.80.
- Braking suite vs branch (jacking 0.5): 1.50 = 87/5/27, 0 alarms (better); 1.55 = 83/7/29, clean turn-ins H1 / H2 spin 19–25°, P4 9°; 1.60 = 84/4/31, H1 25°, H2 36°, 6 alarms.
- With the GEOMETRIC jacking (frame + caster, inner-rear part: 0.19–0.34): **gripG 1.60 + jacking 0.25 = 87/4/28** (only change: Centralen TB 1 s ≈ → PASS; no turn-in spin, HAIRPIN unchanged), 5 g-alarms (270cc mix: braking ~0.7–0.86 g + lateral 1.07–1.34 g outside the 0.9 / 1.65 g ellipse). Lap @0.98 **59.55** (H1 3193 / H2 2976 rpm; T7 34.67, H2 42.58, C10 52.43). jacking 0.34: P4 FAIL, HAIRPIN 40°. 1.65 + 0.25: 88/3/28 but P4 FAIL, HAIRPIN 37°, 8 alarms; lap 59.13.
- JACK was applied to every rental kart (Centralen / 390cc too); the 390cc still uses gripG 1.45 (verified at Genk with the OLD engine model) → it needs the same engine + grip work before anything is merged.
- The 5 alarms (2026-12-11, Robin: "the 5 alarms"): the suite's 270cc limits come from its grip by a documented rule (brakingSuite.ts GS_LIMITS, Robin 2026-12-09): cornering = gripG + 0.2; braking = the rear-only ceiling μ·g·rearShare / (1 + μ·h/L) + ~0.2 g front cornering drag + margin (1.45 → 0.63 + 0.2 + 0.07 = 0.9). At gripG 1.60: 1.80 g / 0.68 + 0.2 + 0.07 = 0.95 g. Rerun with [0.95, 1.80] (a temporary copy of the suite): **0 alarms**, still 87/4/28. → not a physics problem: the limits must follow the grip (update GS_LIMITS together with gripG when this lands).

### 390cc at Genk with the same model (2026-12-11, Robin "yes"; copy `candidates/eng3`, env ENG390 / GRIPG390 / TAIL390, `_genk.ts`; video mwIqFoYoYtI audio in `scratchpad/video-genk`)
- Genk sound (lap 10, GPS overlay): noisy (other karts, wind, octave jumps); the cleaner apexes 1 / 2 / 5 / 11 give 66–73 rpm per km/h vs 14/44's 57 → maybe 12/44 (seen in listings); not usable for a torque fit. GPS: max **84 km/h** on the straight, corner speeds 44–62.
- 390cc engine part (estimates): engineInertia 0.03, the same clutch numbers (Sodi: "dry centrifugal clutch", no rpm), friction 3.5 Nm. The 270cc-shaped top end (scaled to the GX390: 4200 20.2, 4800 12.1, 5510 12.8 Nm) caps Genk at 81.5 km/h vs the GPS 84 → the 390cc keeps Honda's curve + 8.7 kW (reaches 84.2–84.5).
- Genk @0.95: old model 71.68 (apex times within ~0.2 s of the video lap 71.18 — the driver's PB, "a little held up"); new + 1.60 70.13. @0.98: old 70.93; new grip 1.45 crash / 1.50 70.70 / **1.55 69.97** (= the fastest amateur laps 69.98–70.35) / 1.60 69.30.
- Torslanda @0.98 (jacking 0.25): 1.55 → 60.00 (T7 34.92, H2 42.90, C10 52.85; H1 3140 / H2 2927 rpm); 1.60 → 59.55. Torslanda's filmed 59.5 needs 1.60, its official 58.59 ~1.67; Genk's best amateurs need 1.55 → Torslanda wants ~0.05–0.1 more grip. Candidate reason: Torslanda's kerbs (H2, T4, last corner) aren't in our track → the bot makes up kerb time with grip. With kerbs (C) one grip (~1.55) may fit both.
- Suite at 1.55 / jacking 0.25 (270cc + 390cc, alarm limits by the rule: 0.93 / 1.75): 87/4/28, 0 alarms (only change: Centralen TB 1 s ≈ → PASS).

### Engine part ON THE BRANCH (2026-12-11, Robin "yes" to grip 1.55 for the 270cc + 390cc; uncommitted, for Robin's review)
- Code: `physics/clutch.ts` (engineTorque, clutchCapacity, clutchStep, startEngine), `drivetrain.ts` (DriveValues.clutch / engineInertia), `rearAxle.ts` (AXLE_INERTIA, axleInertia; spinStep takes the inertia), `Car.ts` (engineSpin, clutchLocked; clutchStep for drive.clutch karts). 270cc: gripG 1.55, jacking 0.25, clutch + inertia 0.02, the top end tail. 390cc: gripG 1.55, jacking 0.25, clutch + inertia 0.03, Honda's curve + 8.7 kW (no tail). Centralen kept at jacking 0.5 (0.25 made its Torslanda lap crash at every pace; its grip wasn't refitted). brakingSuite GS_LIMITS 270cc / 390cc [0.93, 1.75] by the rule. Docs: .personal/CLAUDE.md, README, docs/agent-protocol.md, SYMBOLS.md.
- Proof: the clutch moved from Car.ts into clutch.ts = physics trace BYTE-IDENTICAL to the measured copy (eng1, then eng3 with GRIPG / GRIPG390 / ENG390 / JACK=0.25 before the Centralen revert); vs 9f38e83 only the 270cc + 390cc rows change (Centralen, Racingkart identical).
- vs 9f38e83: braking suite 86/5/28 → 86/5/28 (same verdicts), 0 alarms. 270cc Torslanda lap 2 @0.95–0.98: 60.10 / 59.90 / 59.75 / crash → 60.48 / 60.27 / 60.12 / **60.00**. 390cc Genk: 71.68 / 71.37 / 71.10 / 70.93 → 70.82 / 70.47 / 70.20 / **69.97**. Lock pedal 270cc 0.433 → 0.481, 390cc 0.469 → 0.519. 270cc 0–60 11.7 → 12.1 s, 0–70 15.9 → 19.0 s; 390cc 0–80 17.1 → 17.5 s; tops unchanged (79.6 / 89.5).
- Not done: `npm run laptimes` (expectedLapTimes) — only with Robin; kerbs (C) + per-wheel rear + kerb physics (copies eng4 / eng5).

## RESUME HERE (2026-12-11, Robin: "note down everything you need to continue the car-part stuff later")

**State**
- `feat/diagonal-jacking` (worktree `~/Projects/formulai-step-out`), NOT merged / pushed. Top: ff117bb engine part (engine rpm + centrifugal clutch `physics/clutch.ts`, 270cc top end from the video sound, gripG 1.55 for 270cc + 390cc, jacking 0.25 for 270 / 390, Centralen 0.5) + 6cf433b docs. Branched from main 5112c61 — main has since got the kerbs (merge e4f79d3 deployed; 4d524d7 = edge line 12 cm + kerbs over the line, merged, NOT pushed — Robin deploys). Merge main into this branch before the kerb physics.
- Measured (this branch vs 9f38e83): braking suite 86/5/28 unchanged, 0 alarms; Torslanda 270cc lap 2 60.00 @0.98 (filmed ~59.5, official 58.59); Genk 390cc 69.97 @0.98 (fastest amateurs 69.98–70.35).
- expectedLapTimes NOT written (dry run 2026-12-11: 30 values change) — only after kerbs, with Robin (`npm run laptimes -- --yes`).
- Scratch work saved in `kart-parts-scratch/` (README there): raised-kerb frame-warp model, per-wheel rear grip, bot scratch hooks, measuring scripts, the video rpm data.

**Robin is now drawing the real kerbs** (Torslanda first) in the live editor. Then:
1. `npm run fetch` with Robin (Space → local S3) to get the real kerbs.
2. Merge main into this branch.
3. Kerb physics (phase 2, `.claude/tasks/kerbs.md` in the kerbs worktree / main): kerb = road (TrackGeometry: outline ∪ kerb areas, use `followEdge` shapes); a wheel on a RAISED kerb stands higher by its profile (depth from the asphalt edge → first angle over firstWidthM, then second angle, up to heightM; flat kerbs: no rise) → frame warp → diagonal load (port `kart-parts-scratch/patches/physics-kerb.ts`); per-wheel rear grip (port the PERWHEEL block — without kerbs it made HAIRPIN rows 38° and the lap +0.25 s, with kerbs it gave a rotation pulse; re-measure with REAL kerbs); kerb grip (painted / wet?) is an open question.
4. The bot uses the kerbs (line generator: kerb areas as road; Robin uses the H2, T4 and last-corner kerbs).
5. Re-check gripG 1.55 at Torslanda (target the filmed 59.5 / official 58.59 with kerbs) and Genk; braking + step-out suites; then laptimes with Robin.

**Open questions / leads (Robin's facts in memory: kart-driving-principles)**
- Hairpin 2: the real kart is ~3–4 km/h faster (sound); in the sim the limit is the EXIT (front at its peak, the kart pushes wide). Kerbs + per-wheel rear are the candidates; the bot also wastes rotation (it steers it away).
- Bog-down: modelled via the clutch (below ~26 km/h the engine idles; back on the gas it bogs ~0.2 s). Robin: "brake too much → under a certain rpm → it bogs"; rentals worse (anti gas/brake).
- 390cc gearing: Genk sound hints 12/44 (66–73 rpm per km/h) vs our 14/44 (57) — unconfirmed.
- Torslanda kerbs are green/yellow + white (Göteborg 2025 orthophoto) — kerb colour option? (Robin to decide.)
- Open orthophoto source (CC0): Göteborgs Stad WMS `https://opengeodata.goteborg.se/services/ortofoto/wms/v1`, layer `orto_2025`, ~8 cm/px fetched at the track.
