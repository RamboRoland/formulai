# Racingkart125cc — Karting Genk GP reference (real lap)

Added 2026-12-10. Like `torslanda-270cc-reference.md` (270cc) and `kart-390cc.md`
(390cc): a real lap to check the Racingkart against before any tuning.

## The lap

- Video: IAME X30 125cc (~30 hp), slicks, onboard at Karting Genk —
  youtube.com/watch?v=F0xPHscWOSc ("DRIVER POV KARTING GENK!! (New chassis, new
  tires)", channel Noa Mengal; 9:24 long) — confirmed by Robin 2026-12-10.
- Robin's timestamps (whole seconds), start 2:44 → finish 3:40 = **56 s lap**
  (a later, warm lap; the first laps in the same video are cold, ~60–66 s).
- Splits from the line (s): corner 1 **6**, 2 **9**, 3 **11**, 4 **15**, 5 **18**,
  6 **26**, 7 **27**, 8 **29**, 9 **31**, 10 **35**, 11 **42**, 12 **44**,
  13 **50**, finish **56**. (Video 2:50 / 2:53 / 2:55 / 2:59 / 3:02 / 3:10 / 3:11 /
  3:13 / 3:15 / 3:19 / 3:26 / 3:28 / 3:34 / 3:40.)
- The corner times are APEX times (Robin, 2026-12-10).
- **New racing tyres and a new chassis** (Robin; the video title says so too):
  the 56 s lap is fresh slicks = the top of the grip range, not a worn / average
  tyre. A gripG fitted to it is the best case.
- **Decision (Robin, 2026-12-10): the sim Racingkart = fresh tyres — match the
  real lap** (as the 270cc / 390cc match real fast laps).
- Other numbers (weak): "Rotax pole 54.0 s" (one note in kart-390cc.md, class /
  year unknown); KZ record 50.603 s.

## Model today (2026-12-10, lap bot, local tracks)

- Racingkart best clean flying lap at Genk: **62.6 s** (main, the step-out branch
  and with the data front tyre alike; bot edge setting 0.94) → **~12 % slower**.
- Top speed on the straight 114.2 km/h (maxSpeed 115) — matches a 125cc.
- The gap is in the corners (bot apex speeds 52–65 km/h). gripG 1.6 is an
  estimate (memory: logged slicks 1.8–2.4 g).

## Apex comparison (2026-12-10, scratchpad `genkapex/`)

Bot flying lap (Racingkart, data front tyre RKFT; main within ±0.02 s on every
apex), highest clean setting 0.94, apex times by Σ 1/v along the line. Corners
matched by lap order (double apexes merged: C1, C3, C5, C9).

| corner | dir, radius | bot apex km/h | real s | bot s | segment ratio (bot / real) |
|---|---|---|---|---|---|
| 1 | R 14.6 m (double) | 53 | 6 | 6.98 | 1.16 (straight + braking) |
| 2 | L 17.8 | 58 | 9 | 10.00 | 1.01 |
| 3 | L 28 / 42 | 73 | 11 | 12.50 | 1.25 |
| 4 | L 32.3 | 78 | 15 | 16.31 | 0.95 (short straight) |
| 5 | R 14.1 | 52 | 18 | 20.45 | 1.38 |
| 6 | R 14.0 | 52 | 26 | 29.18 | 1.09 (straight) |
| 7 | L 19.7 | 62 | 27 | 30.62 | 1.43 (chicane) |
| 8 | R 21.7 | 64 | 29 | 32.41 | 0.90 |
| 9 | R 19 / 25 | 60 | 31 | 35.45 | 1.52 |
| 10 | L 14.3 | 53 | 35 | 39.74 | 1.07 |
| 11 | R 15.6 | 55 | 42 | 47.19 | 1.06 (straight) |
| 12 | L 22.2 | 65 | 44 | 50.16 | 1.48 |
| 13 | R 17.2 | 58 | 50 | 56.88 | 1.12 (straight) |
| finish | – | top 114 | 56 | 62.79 | **0.98** (main straight) |

- **Twisty segments** (never > 90 km/h): bot 1.22 × real, −4.2 s = 61 % of the
  loss in 34 % of the lap. Segments with a straight 1.07; the main straight 0.98.
- → The loss is corner speed (lateral grip / how close the bot runs to the
  limit), not power / drag / gearing (top speed and the straight match).
- Rough grip estimate (information, NOT a decision): corner speed ∝ √grip → gripG
  ≈ 2.4 (all of the 1.22), ≈ 2.1 if the bot's 0.94 plan accounts for ~6 %. Fits
  the remembered 1.8–2.4 g for slicks. Whole-second timestamps (±0.5 s); C7–C9 the
  least reliable; one amateur onboard; X30 vs the Rotax.

## Grip sweep (2026-12-10, scratchpad `rkgrip/`, data front tyre)

| gripG | steady g 30/45/60 | Genk flying | apex Δ vs real | S2 full gas | HAIRPIN | braking suite |
|---|---|---|---|---|---|---|
| 1.6 | 1.52/1.57/1.51 | 62.57 | +1.0…+6.9 | 6.4° gradual | 7.5° ✓ | 84/6/29 |
| 2.0 | 1.60/1.74/1.71 | 57.03 | +0.4…+1.65 | 33° at half gas (cliff) | 58° ✗ | 78/8/33 |
| **2.2** | 1.74/1.81/1.81 | **55.13** | **−0.63…+0.21** | spins from half gas | 62° ✗ | 75/4/40 |
| 2.4 | 1.94/1.97/1.90 | 53.48 | −0.4…−2.3 | spins from ¾ gas | 63° ✗ | 74/5/40 |

- **gripG ≈ 2.2 matches the real lap and splits** (twisty ratio 1.06).
- **But above 1.6 the kart becomes undriveable**: power oversteer is a cliff
  (0 → 33–54° between gas 0.25 and 0.5), not catchable by easing the gas; HAIRPIN,
  M3, COAST, brake tap, H rows and T6 all break; −7 to −11 braking-suite PASS; the
  Skovde bot only clean at 0.78–0.82.
- Inferred cause: with jacking 0 the inner rear lifts from roll alone ∝ lateral g
  and is fully up by 1.8–2.1 g (rearLift 0.18 / 0.09 / 0.01) → the spool's
  resistance is gone and the gas push maxed. Also not following gripG:
  brakeDeceleration 35 km/h/s, axleStiffness 10 (relatively weaker), jacking /
  liftSeconds / cgHeight, the braking suite's g-alarm limits.
- → Raising grip alone can't give a drivable Racingkart; the lift / roll split
  and the spool / push at ~2 g need a sourced look first.

## Next

- Bot apex times vs the splits above, corner by corner (like the 270cc / 390cc
  checks), on the Racingkart with the data front tyre.
- Only then: grip — Robin decides any change.
