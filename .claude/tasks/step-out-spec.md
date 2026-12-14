# Step-out spec — turn-in rotation, step-out and the catch (v2, for Robin)

Source of truth: `step-out.md` (Robin's points 1–6, the forums, the T7 countersteer, the
turn-in research and the model measurements). This is the test spec only. Nothing has been run against it yet.

Robin's model: **a kart has a lot of turn-in, and then you might have to countersteer,
depending on how much grip / power the rear has.** True for every class. More lock once the
kart is set in the corner → the axle binds → it pushes. Rental 270cc / 390cc: stable on
the gas, no power oversteer; they step out from turn-in at speed or from too much speed, and the catch is
with the steering. Racingkart: power oversteer, gradual with the gas, caught by easing the gas.

Tags: **V** video (frame reading, approximate), **R** Robin (a target, not a physics value),
**L** forums / coaching (qualitative, no numbers), **P** paper, **M** measured in today's
model (step-out.md), **D** derived from model values, **E** estimate — Robin to decide.
No logger / accelerometer trace of any of this exists.

## 0. Definitions

| Term | Definition |
|---|---|
| β, β_out | body slip atan(lateralSpeed / speed along the nose), ° (> 8 km/h); β_out = −sign(turn) × β = rear out. Hand check: right turn, rear out → velocity left of the nose → β < 0 → β_out > 0; countersteer = steer LEFT = sign(β) (`catchCtl` β / wheelLock ✓, keyboard 1.5 × (β + 3°) / wheelLock ✓) |
| Curvature k | yaw rate / speed (1/m), so slowing down doesn't count as rotation (the coast "overshoot" 1.07–1.45 in step-out.md was only the slowdown) |
| **Turn-in rotation TR** | peak k in the window 0.2–0.5 s after the wheel reaches its target ÷ steady k (mean over 1.5–2.0 s), speed held by the gas. Today 0.97–1.01 in every kart (**M**). Target at speed: TR ≥ 1.15 PASS, ≥ 1.08 ≈ (**E**; the only physical hint is the 10–30 % extra lift for ~0.1 s from a ~5 Hz roll mode, step-out.md, **P/E**) |
| Turn-in β_out | peak β_out within 0.8 s of turn-in: 3–15° at speed (**E**) |
| Countersteer needed | the line-holding driver (ARC) steers the wheel past straight (against the turn) for ≥ 0.1 s while its path still bends into the turn = the T7 sign (**V**) |
| Clean | peak β_out ≤ 7° PASS, ≤ 10° ≈ (**E**) |
| Spin | \|β\| > 45° (**E**) |
| Caught | β_out < 5° held 0.3 s, no overshoot past −10° (**E**) |
| Snap | β_out 5° → 20° faster than 0.25 s rental / 0.15 s Racingkart (**D/E**: 0.2 s reaction, unsourced, + the wheel at 360°/s) |

Drivers (script side): **ARC** holds a radius R (feed-forward atan(L/R) + yaw-rate feedback, as
lineBot; free to countersteer). **HOLD** = a fixed wheel. **CATCH-H**: cue β_out ≥ 5°, 0.2 s
later wheels along the travel (δ = β − 0.05 × (yaw − v/R)), the kart's steeringRate limits it.
Rental gas is KEPT (Robin: the catch is with the steering); Racingkart variant: gas eased 1.0 → 0.5,
no countersteer. **CATCH-K**: the App's KeyboardControls (aid + 1.5 × (β − 3°)), key held / released.
**NONE**: keeps its input.
Spots: R 10 m = a Torslanda hairpin (**D**: bot apex 41–42 km/h at ~1.36 g); R 12 m = a Genk
hairpin (Racingkart, exit 45–55 km/h **V**). v_c = clean speed √(0.95 · a_max · R), with a_max
measured (270cc / 390cc 1.35–1.38 g, Racingkart 1.44–1.57, Centralen 1.01–1.11, **M**).

## 1. Scenarios

### 1a. TURN-IN: rotate, then push (all karts; today none rotates → expected FAIL)

| ID | Setup | Pass criterion | Source |
|---|---|---|---|
| T1 STEP | speed held at 45 / 60 km/h (Racing 60 / 80), straight → wheel for max steady g in 0.1 s (rate-limited), held 2 s | TR ≥ 1.15 (≈ 1.08) at the higher speed; report the lower | Robin 1, 6 (**R**); forums: too much / too sudden steering at speed → rear slides (**L**); Mikler 2019 step steer ≤ 2 % yaw overshoot at 40 km/h (**P**, against) → T1 may stay ≈ 1; T2 is the main test |
| T2 ENTRY | 3 sequences into an ARC of R 25 m at 1.05 × v_c: (a) brake 0.6 L straight, released while steering in over 0.3 s; (b) the same with 0.2 s overlap (brake still on as the wheel goes in); (c) full gas → lift → steer. Gas to hold speed from the apex | TR ≥ 1.15 (≈ 1.08); turn-in β_out 3–15°; countersteer needed: yes; CATCH-H caught ≤ 1.0 s (≈ 1.5 s) | research: rotation = the entry sequence (steering large, lateral g still small, often braking / lifting) + diagonal jacking (**P/L**, step-out.md); T7 (**V**) |
| T3 STEER-RATE | T2(a) with the wheel in over 0.1 / 0.25 / 0.5 / 1.0 s | rotation (TR, β_out) not decreasing with faster steering; 1.0 s: clean (TR ≤ 1.05, β_out ≤ 5°) | forums "too sudden" (**L**); numbers **E** |
| T4 SPEED | T2(a) at 30 / 40 / 50 / 60 / 70 km/h (Racing to 90), R scaled to 1.05 × v_c | rotation not decreasing with speed; 30 km/h hairpin: no countersteer needed; from v_cs (Q2): countersteer needed | Robin 6 "with enough speed" (**R**); the 58.59 s lap's hairpin exits: no opposite lock (**V**) |
| T5 T7 SPOT | lineBot on a COPY of Torslanda GP at the 58.59 s lap's pace; T7 (apex ≈ 50 km/h) | bot's wheel goes past straight near the T7 apex (≈ 0.3–0.7 s), road still bending right; report elsewhere | HqkGqaSvi10 0:38.29 → 0:38.95, at the apex, ~2.7 s after turn-in began (**V**) |
| T6 THEN PUSH | after T2 settles (1.5 s), +50 % lock | k rises ≤ 2 %, β_out does not rise (pushes, axle binds) | Robin 1; KartPulse binding mid-corner (**L**); already true today (**M**) |

### 1b. MUST NOT step out

| ID | Kart | Setup | Pass criterion | Source |
|---|---|---|---|---|
| N1 STRAIGHT | all | STOP rows (kbd / 0.8L / L / full) + H1 straight part | \|β\| ≤ 2° (H1 < 1°) | brief rule H1 |
| N2 L2 | all | 75 (Centralen 60), locked, wheel 0.25° / 1° | β_out < 10° within 0.5 s of the lock (≈ 15°) | brief rule L2; Formula Fast (**L**); Q4 |
| N3 GAS-EXIT | 270cc, 390cc | R 10 m, ARC at v_c to the apex, then full gas with the steering HELD 1.5 s (replaces the old S1) | β_out ≤ 5° (≈ 8°), no countersteer needed | Robin 2 (**R**); today ≤ 2–3° (**M**) |
| N4 GAS-ANY | 270cc, 390cc | full gas from 30 / 45 / 60 km/h × wheel 25–150 % of max-g lock, 2 s | no spin, β_out ≤ 10° | Robin 2 "very hard to spin holding the throttle" (**R**) |
| N5 FAST-FLAT | all | ARC at 0.85 × a_max, full gas, 3 s (270cc 55–60 km/h R ≈ 21 m, 390cc 65, Centralen 55, Racing 80); reached by a gentle 1 s turn-in | β_out ≤ 5° (≈ 8°), TR ≤ 1.05 | Robin 5: Torslanda last corner → T1 flat, clean (**R**); fast corners clean in all videos (**V**) |
| N6 CLEAN-HAIRPIN | all | R 10 m (Racing 12), brake off before turn-in, ARC at v_c, at the apex gas 0 → 1 over 0.5 s, steering unwound over 1 s | β_out ≤ 7° (≈ 10°) | 58.59 s lap: steer in, unwind, no opposite lock (**V**) |
| N7 COAST-PUSH | all | coast, overdriven: HAIRPIN grid (20–40 × w 20–50°), S2 (65, w 45°), M3 (40, full lock) | rental ≤ 10° (≈ 15°); Racing ≤ 15° (≈ 25°) | Robin 1 (push past the limit, **R**); **M** |
| N8 PART-GAS / STAND | all | COAST "hold" rows, ST30; F | ≤ 7° (≈ 10°); F as today | existing |

### 1c. SHOULD step out

| ID | Kart | Setup | Pass criterion | Source |
|---|---|---|---|---|
| S1 OVERSPEED | rentals | R 10 m / 25 m at v_c × 1.10 / 1.20 / 1.30, ARC, gas at the hold level or lifted | from X (Q1): rotation, β_out 10–40°, countersteer needed, caught (C1); below X: clean | Robin 2 (**R**); cJYloNNW_Yc 2:33.7: ~30–40° caught in ~2.5 s (**V**); today: ploughs, rear ≤ 1° (**M**) |
| S2 POWER | Racing125 | R 12 m, apex 45 km/h, gas 0.25 / 0.5 / 0.75 / 1.0, steering held | β_out grows with the gas from ~0 (G1); at 1.0: 10–30° (≈ 8–35°), no spin | F0xPHscWOSc opposite lock on the gas, hairpin exit 45–55 km/h (**V**); Robin 3 (**R**) |
| S3 BRAKE-PIVOT | all | 35 (Racing 50), turn-in w 40°, brake 0.35 s at 0.5 / 0.7 L (P3 / P6 / P7) | +4–15° (0.5 L), +10–25° (0.7–0.85 L) vs no brake, caught | purpl.app trail braking (**L**); Robin's hairpin row (**R**); old P ranges (low) |
| S3-light | all | same at 0.2 / 0.3 L | Q3 | P2 / P5 / P10 |

### 1d. CATCHABLE (every T2 / T4 / S row) and INFO

| ID | Setup | Criterion | Source |
|---|---|---|---|
| C1 HUMAN | CATCH-H, rental gas kept | caught ≤ 1.5 s PASS, ≤ 2.5 s ≈; peak < 45° | 2.5 s video (**V**, amateur); 1.5 s **E** |
| C1-R EASE | Racingkart S2 at gas 1.0: gas eased to 0.5 (± countersteer) | caught ≤ 1.0 s (≈ 1.5 s); a FULL lift must not be needed | Robin 3 (**R**); today only a full lift catches it (**M**) → FAIL now |
| C2 KEYBOARD | CATCH-K, key held / released | caught ≤ 2.5 s, no spin | **E** |
| C3 NO-SNAP | every T, S, N row | no snap | **D/E** |
| C4 NO-CATCH | T2, S1, S2 with NONE | **report only, no pass/fail**: spins, or slides wide and catches itself | Robin 6, open |
| I1 LIFT | rentals: from 0.8 × a_max, lift the gas | **INFO**: k / β_out change; forums say lift → rotation, today none (**M**) | KartPulse lift-off (**L**), no numbers |
| I2 GAS-EARLY | rentals: gas at turn-in vs at the apex | **INFO**: k lower with early gas = understeer (today ≤ 4 %, **M**) | forums (**L**), no numbers |

### 1e. GRADUAL (no thresholds)

| ID | Setup | Criterion | Source |
|---|---|---|---|
| G1 GAS | S2 (Racing) | β_out not decreasing (±1°), step ≤ 6° between gas levels (today 0.3° → 6° at 0.25 → 0.5 = threshold, **M**); rentals (N3 grid): flat, ≤ 5° | Robin 3, 4 (**R**); steps **E** |
| G2 OVERSPEED | S1 at v_c × 1.00 … 1.30, 5 % steps | not decreasing, ≤ 8° per step | **E** |
| G3 STEER / SPEED | T3, T4 | as there | — |
| G4 KART ORDER | T2 at each kart's v_c; S2 gas 1 | turn-in rotation: every kart (Robin: a kart thing); power step-out: Racing only | Robin 1–4 (**R**); wheel pull at 45 km/h (**D**): 270cc 0.19 g, 390cc 0.21, Centralen 0.29, Racing 0.53 |

## 2. Existing suite tests

| Test | Today | Conflict? | Proposal |
|---|---|---|---|
| STOP *, H1 | straight ≤ 2° / < 1° | no | keep (N1) |
| TB 0.5 / 1.0 s | ≤ 12° (≈ 25°) | no (allows the entry rotation) | keep; add TR / countersteer as INFO |
| TB-CATCH | INFO | no | graded by C1 |
| LOCK-TIP, LOCK-DRIVER, GS-EDGE, A-limit, KB-bend, ST30, Gs alarms | INFO / as is | no | keep |
| A, A1, B, M1, M2, M4, #4 | spin ALLOWED | no | keep |
| C, C3/#10, #6, C1, F | rotate a little / caught | no | keep; add C3 no-snap |
| S1 sweeper (70, w 15°, 0.1L) | < 10° | no | keep |
| S2 (65, w 45°), M3 (40, full lock) | coast push < 15° | no (Robin: push once set) | keep (N7) |
| S3 (lift 60, w 20°) | < 15° | the ceiling no; forums want SOME rotation | keep the ceiling; rotation → I1 INFO |
| H2, H3, H4 | < 15° / < 20° | no | keep |
| L2 | ALLOWED | brief: roughly straight | Q4 → N2 |
| P1, P4 (no tap, w 40° step) | ≤ 5° (≈ 7°) | maybe, if a turn-in rotation is added (a step steer) | ≤ 7° (≈ 10°) at 30 / 40 km/h; re-check after T results |
| P2–P10 | require +2–25° | no (they already ask for rotation) | keep (S3); P2 / P5 / P10 → Q3 |
| COAST | < 15° | no | keep (N7 / N8) |
| HAIRPIN | rental ≤ 7° (≈ 12°), coast | 7° was a record, not a target | split: HAIRPIN-COAST ≤ 10° (≈ 15°) = N7; HAIRPIN-GAS (full gas from 1 s): rentals MUST NOT ≤ 8° (N3 / N4), Racing → G1 |
| BRK-SWEEP | 270cc 30 km/h ALL ≤ 8° (to 0.9 L × w 40°) | **yes**: contradicts P7 / P8 (+10–25° from the same hard tap) | 30 km/h ≤ 0.4 L → ≤ 8° (or Q3); ≥ 0.5 L × w ≥ 20° → step-out allowed, no spin within 1 s, caught (C1); 75 km/h ≤ 0.6 L × w ≤ 5° < 15° keep; w ≥ 10° ALLOWED |

Note: the incident logs flag |β| > 20° as a spin; caught step-outs (S1, T2) would be logged.

## 3. Open questions for Robin

1. **Overspeed (270cc)**: how much faster than the clean speed into a Torslanda hairpin before the
   rear steps out: 10, 20 or 30 %?
2. **Turn-in numbers**: is TR ≥ 1.15 (15 % more rotation in 0.2–0.5 s than steady) and β_out 3–15°
   right? From what speed does a rental need a countersteer (T7 ≈ 50 km/h; 30 km/h hairpins no)?
3. **Light trail braking** (0.2–0.3 × lock into a hairpin): rotates a few degrees, or neutral?
4. **L2** (straight lock, wheel 0.25–1°, 75 km/h): roughly straight, or keep "spin allowed"?
5. **Catch target**: 30–40° caught ≤ 2.5 s (video), scripted driver ≤ 1.5 s, > 45° = fail?
6. **Centralen** (instant 42 Nm, ~1.5× the 270cc's pull): rental-like (no power oversteer) or report-only?
Open item, kept as is: what the Racingkart's "better tyres" change (full lift → axle lets go,
or a sharper drop past the peak).

Sources: videos and forums with links in `step-out.md`; Mikler et al. 2019 (IDETC2019-98112),
Horváth & Zelei 2024 (real.mtak.hu/209612); purpl.app trail braking; Formula Fast (?p=9583).
No study gives a countersteer reaction time → 0.2 s stays **E**.
