# Turn-in rotation, then understeer: what physically does it (research, 2026-12-10)

Research only. Nothing in the repo was changed. FACT = published or measured (source given).
READ = my reading of a published plot (approximate). INFER = my own reasoning or arithmetic.

## 0. Bottom line

- No source found shows a kart with a built-in yaw-rate PEAK at about 0.3 s that fades into
  understeer under a step steer at constant speed. The two published multibody kart step
  steers (Mikler 2019, Horváth & Zelei 2024) show yaw rate following the steering ramp with
  ≤ ~2 % overshoot (READ). The inner-rear unloading arrives together with the steering. Its
  only transient is a short ~5 Hz ring, gone in ~1 s (READ).
- The structural dynamics are FAST. Frame modes: 23–40 Hz (FACT). Roll / heave of the whole
  kart on its tyres + frame: ~5 Hz (READ + INFER). A frame that twists and then "relaxes" over
  0.3–1 s has no support.
- So the slow "rotates at turn-in, then settles and pushes" most likely comes from the INPUTS
  changing through the corner (INFER, but in line with practitioner accounts):
  (1) steering-angle (caster) jacking, which is large at entry where the steering angle is
  large and lateral g is still small, until lateral-g transfer takes over toward the apex;
  (2) braking or lift-off at entry (rear unloaded), then gas (rear loaded, spool drags);
  (3) speed falling.
- A step steer at constant speed and fixed steering angle is probably the WRONG test for
  Robin's behaviour. An entry sequence (brake/lift → steer → gas) is the right one.
- A mechanism the model is missing, with strong support: caster jacking is DIAGONAL. The
  inner front GAINS load and the outer front loses it. In both multibody karts the inner
  front ends up heavier than the outer front in a steady corner (FACT/READ). Ours only takes
  load off the inner rear.

## 1. Mechanisms

| # | Mechanism | Evidence for | Evidence against / limits | Numbers | Confidence |
|---|---|---|---|---|---|
| a | Caster / KPI jacking | Kinematic in steering angle: the inner front is pulled down and the outer front lifted "by a quantity proportional to the steering angle" (Semerano 2025, Polito thesis §3.1.3). Mikler 2019, 40 km/h step steer, caster 14°, KPI 13°: inner front 300 → 520–560 N, outer front 300 → 80–120 N, inner rear 350 → 75–125 N, outer rear 350 → 630 N (READ Fig. 5). Horváth 2024 Fig. 12: inner front ~440 N, outer front ≤ 0 (READ; negative values = a model artifact). Forum (dodo, KartPulse 14516): steering jacking is "mostly apparent on corner entry and less so at apex"; lateral g takes over later | No source shows a RATE (dynamic) term. Jacking is geometry. Its dependence on steering rate can only come through the roll dynamics (row c) | Diagonal load shift ≈ 200–250 N per front wheel at 15° steering wheel (Mikler, 133 kg kart) | FACT (static, ∝ steering angle); a dynamic part is NOT supported |
| b | Frame torsion as a slow spring | The frame's compliance sets how much the inner rear lifts. Flexible frame → inner rear lighter, but LESS yaw and lateral g than rigid (Horváth 2024) | Frame torsion 120 Nm/° (test) / 133 Nm/° (FE); first torsion mode 38.5 Hz bare frame (Horváth). 28–53 Hz with driver + engine masses (Fischetti 2022). → quasi-static on 0.1–1 s scales | Period ~25–35 ms | FACT (stiffness, modes); a slow relaxation is REJECTED |
| c | Roll / lift dynamics (tyre + frame springs, roll inertia) | Horváth Fig. 12: the inner-rear load drops within ~0.2–0.3 s of the steering, then rings at ~5 Hz (READ: ~6–8 cycles in 1.5 s) and decays in ~1–2 s. Lot & Dal Bianco's kart (fastest-lap port): per-wheel "chassis" springs 17.7 kN/m front / 60 kN/m rear, in series with tyres 61.3 / 64.5 kN/m, tyre damping 1 kN·s/m, Ixx 20 kg·m², m 165 kg, CoG 0.25 m | Overshoot is short (~0.1 s) and modest; not a 0.3–1 s peak | INFER from Lot's values: roll ωn ≈ 30 rad/s (≈ 5 Hz), ζ ≈ 0.3–0.7, so a fast input overshoots the lift by ~10–30 %, peaking ~0.1 s after it. Roll moment carried by the rear ≈ 75 % (ours: static share ~60 %) | FACT (sim ring); numbers INFER |
| d | Front tyre relaxation, self-aligning moment | Standard lag on tyre force | No kart relaxation data at all. A self-aligning moment acts on the steering, not on the body | INFER: σ ≈ 0.1–0.3 m (estimate) → 10–30 ms at 36–54 km/h; negligible at 0.3 s | No data |
| e | Lift-off | Practitioners: lift / a brake "brush" before turn-in rotates the kart (KartPulse 6485, 10812). Unloads the rear → inner rear lifts sooner | Size depends on how hard the kart slows on overrun (rental karts: no data). The forum phrase "un-twisting the frame" is a description, not a measured mechanism | No numbers found | Forum (practitioner); mechanism plausible (longitudinal transfer) |
| f1 | Spool moment vs drive | Hopkins & Metz, SAE 942485: a locked differential adds a CONSTANT understeer offset (linear tyres). Patent text: understeer moment when free rolling or engine braking, oversteer above a crossover with drive. Semerano: the spool gives "a yaw torque opposite to the yaw rate" | Full texts paywalled; Milliken ch. 20 not checked here | INFER, our 270cc: spool yaw damping ≈ Cκ·t²/(4v) ≈ 1000 N·m·s/rad at 12 m/s, about the same as the tyres' own (Cf·a² + Cr·b²)/v ≈ 1400 | Paper abstract + INFER |
| f2 | Plain 2-DOF yaw overshoot | Classic for cars | INFER, 270cc values (Iz 55, m 232.5, L 1.07, C ≈ 25–35 kN/rad estimated): ωn ≈ 23 rad/s, ζ ≈ 1.0 (1.1 with spool), so no overshoot. Mikler's ADAMS kart agrees (≤ ~2 %) | τ ≈ 0.05 s | INFER + READ: REJECTED as the source |
| f3 | Hopping | Inner rear drops, bites, lifts again (forums) | A ~5 Hz (roll mode) cycle, not the turn-in shape | — | Forum |
| f4 | Driver body / steering rate | "Input speed matters as much as angle; quick inputs can break the rear loose" (KartPulse 6485). Faster lift → "snappy" turn-in (setup slides) | Opinion; no data | — | Forum |

## 2. Time-scale data found

- Mikler et al. 2019 (ASME IDETC2019-98112, ADAMS/Car, 1308 N kart). 15° steering wheel
  ramped in 0.5 s at 40 km/h. Yaw rate follows the ramp to ~20–22.5 deg/s and is flat by the
  end of it. Overshoot ≤ ~0.5 deg/s (READ Fig. 7). Wheel loads move with the ramp, then stay
  flat (Fig. 5). Their trajectory radius grows over time (Fig. 6, "understeer"), cause not
  separated.
- Horváth & Zelei 2024 (Pollack Periodica 19(3):66–73, ADAMS flexible frame, 140 kg). 30 km/h,
  15° step between 1 and 2 s, speed falling to a stop. The inner-rear load falls to ~0–30 N
  (flexible frame) / ~80 N (rigid), rings at ~5 Hz for ~1–2 s, then slowly rises again over
  ~20 s as the speed decays (READ Fig. 12).
- Real logger traces of yaw rate at kart turn-in: NONE found (papers, AiM / MyChron
  material, KartPulse). Caveats found: a MyChron mounted on the steering wheel corrupts GyroZ
  near the apex (AiM, via KartPulse 9597). "GPS gyro" is the derivative of GPS heading:
  smoothed and coarse. Lot & Dal Bianco compared their model with one lap of pro telemetry,
  but the full text was not accessible.
- Inside-rear lift HEIGHT or timing from video: no measured value found. Forums only say
  "slight"; one poster proposes video / laser measurements but posts none (KartPulse 14516).

## 3. Modelling options for our single-track model (SUGGESTIONS, not facts), ranked by support

1. Diagonal jacking. Jacking moves load from the outer front + inner rear to the inner front
   + outer rear, ∝ sin|δ| (ours: inner rear only). Give each front wheel its own load,
   through load sensitivity. Support: strong (2 multibody models, thesis text, forums).
   Effect: at entry (large δ, little g) the front axle is evened out, so more front grip, and
   the rear is more uneven, so the spool is weaker → rotation. As g grows, roll transfer to
   the outer front takes over → push. This is the entry→apex crossover the forums describe.
   Cheap: one load term per front wheel.
2. Corner-entry test instead of a pure step steer. Brake / lift → steer → gas, plus a
   steering-rate sweep (lock in 0.05 vs 0.3 s). Measure yaw rate ÷ (v·δ/L) over time. With
   no source for an intrinsic overshoot, this is the honest way to check "rotates, then
   pushes".
3. Second-order lift instead of the first-order liftSeconds 0.15 s: ωn ≈ 30 rad/s,
   ζ ≈ 0.3–0.7. Support: medium (Lot & Dal Bianco's springs, Horváth's ~5 Hz ring). Gives a
   ~0.1 s lift overshoot on FAST steering only → steering-rate sensitivity, matching the
   forums. Short-lived: it will not give a 0.5 s peak by itself. Cheap: 2 states.
4. Rear share of the roll moment ~0.75 instead of the static share (INFER from Lot's
   springs). Support: medium-weak (one model's values, fitting unknown). Raises lift at a
   given g.
5. Longitudinal transfer into the lift at lift-off / gas (rental overrun decel: no data).
   Support: forums + basic statics. Matters only if lift-off actually slows the kart.
6. NOT recommended:
   - a steering-RATE jacking term (no physical source: jacking is geometry);
   - a slow frame-relaxation state (frame modes 23–40 Hz);
   - tyre relaxation as the cause (10–30 ms; no kart data).

## Sources
- Horváth & Zelei 2024, https://real.mtak.hu/209612/1/article-p66.pdf (doi 10.1556/606.2024.01050)
- Mikler et al. 2019, https://radar.brookes.ac.uk/radar/file/3d8f925a-d74b-4a82-9d13-645f1710b192/1/IDETC2019-98112.pdf
- Semerano 2025 (Polito MSc), https://webthesis.biblio.polito.it/secure/34657/1/tesi.pdf
- Fischetti 2022 (Polito MSc), https://webthesis.biblio.polito.it/22470/1/tesi.pdf
  (front / rear torsion "19 / 50 kN·mm/rad", units as printed, suspicious)
- Lot & Dal Bianco, VSD 54 (2016) 210–230, https://eprints.soton.ac.uk/385883/ (abstract only).
  Values via fastest-lap 0660208 database/vehicles/kart/roberto-lot-kart-2016.xml
- Hopkins & Metz, SAE 942485, https://saemobilus.sae.org/papers/oversteer-understeer-characteristics-a-locked-differential-942485 (abstract)
- Mirone, SAE 2003-01-2764 and IJAT 11 (2010) 461–469; Baudille / Biancolini / Reccia, IJVSMT
  2(3) 2007: paywalled, not read
- Biral et al. 2003, VSD 39(1) (motorcycle transfer functions): method only. Slalom
  0.2–0.7 Hz → frequency response; usable for a steering-sweep test
- KartPulse: 14516 (lift dynamics), 6485 (rotation), 9597 (gyro), 10812 (lift-off)
