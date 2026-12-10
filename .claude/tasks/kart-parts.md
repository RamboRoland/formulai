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
