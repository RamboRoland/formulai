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
