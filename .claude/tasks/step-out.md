# Step-out: the rear lets go on the correct things

Started 2026-12-10. Goal (Robin): **make the physics so the kart steps out on the
correct things**, and only those, and a slide stays controllable. Nothing in
`server/src` has changed yet; everything below is observation, research and
measurements on scratch copies.

## Decisions

- **1A** (Robin, 2026-12-10): rental karts MAY step out in the right situations, as
  long as it can be caught; they MUST NOT in clean driving. The braking-suite tests
  that encode "rental ≤ 7° body slip" get rewritten (HAIRPIN, BRK-SWEEP; see the spec).
- Order: spec of scenarios → Robin reviews → measure today's physics (baseline) →
  experiment on a copy → Robin decides what is built.
- Spec v2 open questions — Robin accepted the suggested values ("yes go",
  2026-12-10): 1 overspeed ≈ 15 % before a 270cc steps out; 2 turn-in rotation
  TR ≥ 1.15, rear-out 3–15° shortly after turn-in, countersteer needed from
  ≈ 50 km/h; 3 light trail braking rotates a 270cc a little; 4 L2 (locked rear
  turning) may rotate but must be catchable below ~30 km/h; 5 catch target 30–40°
  caught within 2.5 s, > 45° = spin = fail; 6 Centralen report-only until Genk data.

## How real karts behave (Robin)

1. **Strong turn-in, then understeer.** At the start of a turn the kart rotates a
   lot; then it settles and understeers. Steering more than the tyres can take →
   understeer (pushes wide). This is the main behaviour for every kart.
2. **Rental karts (270cc / 390cc) are stable on the gas.** Too little power to push
   the rear past its grip → no power oversteer, very hard to spin holding the
   throttle. They step out mostly from **too much speed into the turn**; the catch
   is with the steering, not the throttle.
3. **Oversteer on the gas** happens when the rear gets more power than the tyres
   hold. The **125cc** does it "only because it has better tyres" (slicks).
   Open: what exactly "better tyres" changes (more lateral g → inner rear lifts
   fully → the axle lets go, or a sharper drop past the peak?).
4. The 270cc and 390cc otherwise act like the 125cc, milder; "the steering really
   makes the kart slide (torque dependent) but it's really controllable".
5. Torslanda's last corner → T1 is flat in a 270cc and clean ([[torslanda-t1-flat]]
   in memory; `torslanda-270cc-reference.md`).
6. **With enough speed you can turn too much, so you need to countersteer** — a
   kart thing, every class, not specific to one kart (Robin, from the T7 apex in
   the 58.59 s lap). Open: if you keep steering instead of catching it, does it
   spin, or slide wide and catch itself?

7. **Speed decides it** (Robin, 2026-12-10, "I think"): depending on speed you can
   turn too much and oversteer. At ~30 km/h you can use full lock (it doesn't
   come round: it turns / pushes — "quite sure"); at higher speed too much
   steering makes the rear step out. Forums agree rental karts push in slow
   hairpins (KartPulse "Hairpin turn in low hp kart", Rennlist rental
   understeer). Target: HAIRPIN 30 km/h coasting at near-full lock → push, not
   the 34–40° step-out the front-slip fix gave.

Forums on that (2026-12-10, practitioner advice, no rental-specific source):
too much / too sudden steering at speed → the rear can't keep up and slides
("if a driver uses too much steering input, the rear of the kart will begin to
oversteer and slide" — KartClass citing KartPulse; too much inside-rear lift too
quickly → "snappy" oversteer); not caught → can escalate into a spin (Racer,
general); adding steering once the kart has stopped rotating → the outer rear
overloads, "the rear axle can begin resisting the turn" → binds / hops / pushes
(understeer). Reading (inference): hard turn-in at speed → rear lets go;
more lock once set → axle binds → understeer. Sources:
[KartClass – Fixing oversteer](https://kartclass.com/blogs/news/fixing-oversteer),
[KartClass – How to steer a go-kart](https://kartclass.com/blogs/news/how-to-steer-a-go-kart),
[Red Bull – Karting mistakes](https://www.redbull.com/int-en/karting-mistakes-novices-make),
[Racer – Oversteer and understeer](https://racer.com/racerpedia/racing-101/what-are-oversteer-and-understeer).

## Video evidence (frame reading, approximate)

| Video | What | Where |
|---|---|---|
| Genk, IAME X30 125cc onboard ([F0xPHscWOSc](https://www.youtube.com/watch?v=F0xPHscWOSc)) | Opposite lock on the exit of the tight right hairpin, lap 1 (1:16.5, cold) and lap 2 (2:15.9, judged from the front tyres vs chassis). Lap ≈ 60–62 s. Fast corners clean. | Camera on the driver's body: the wheel's angle in the frame is unreliable. A 1:08.6 "countersteer" was a misread (exit of a right-hander, normal steering). |
| Torslanda, older rental karts ([cJYloNNW_Yc](https://www.youtube.com/watch?v=cJYloNNW_Yc), 2:18–3:03) | Kart #9: rear out ~30–40° on a right-hander exit, straight again within ~2.5 s (2:33.7 → 2:36.2); rear out on a left hairpin exit (2:40.4); rear clearly out on the exit of the left hairpin by the tower (2:59.2) with **long curved black rear-tyre marks on the outside of that exit** = routine there. Fast corners clean, no spins. | Helmet cam, low resolution, no wheel in view. Our own kart's hairpin exits looked like running wide. |
| Torslanda 2022, fast 58.59 s lap ([HqkGqaSvi10](https://www.youtube.com/watch?v=HqkGqaSvi10)) | Both hairpin exits (0:17–0:20, 0:45.6–0:50): steered into the turn, then unwound to straight — **no opposite lock seen**. | Helmet cam; steering judged from hands + front-tyre sidewall. Gap 0:48.0–0:49.8 not seen. |

**T7 apex countersteer (Robin's find, HqkGqaSvi10 0:35–0:41, right-hander, apex
≈ 0:39):** steered right on turn-in (0:35.6–0:38.3, right front showing its hub /
rim face); between **0:38.29 and 0:38.95** the right front swings to straight /
left (rim face gone) and the wheel rim rises on the left, **at the apex while the
road still bends right** = countersteer. Robin: it happens "because of speed, to
not turn too much" — the kart rotates more than the corner needs at speed and the
driver catches it. On the fast 58.59 s lap, i.e. a good driver. 0:39.0–0:40.8 not
seen (frame gap); by 0:40.9 on the exit.

Reading: the rear **can** step out on slow-corner exits (traffic, rental drivers),
a good driver doesn't let it happen or catches it within centre.

## Forums and setup guides (practitioner advice, 2026-12-10)

Agreement on the mechanism; disagreement on setup fixes.

- **A kart turns because the inside rear lifts.** Solid axle: the inside rear must
  unload for the kart to rotate; no lift → it won't turn in.
- **Steering lifts it through caster ("jacking").** More caster → more jacking,
  faster inside-rear lift → sharper turn-in.
- **Understeer = the lift isn't there or doesn't last** ("the lift also comes more
  slowly, causing more understeer throughout the corner"; "understeer from the apex
  and out … inside rear wheel does not lift").
- **Gas too early → understeer**: it "interrupts the necessary rotation, increases
  rear axle loading".
- **Lift-off → rotation**: lifting "takes the force away that is twisting the frame
  and getting the inside rear wheel unloaded" (lift-off oversteer).
- **Entry understeer can turn into exit snap** on tight corners (cause at entry,
  effect at exit).
- **Hopping**: the outside rear breaks loose, the inside rear drops, bites, lifts
  again — a lift/grip cycle mid-corner.

Sources: [KartPulse – Inside tire unloading](https://forums.kartpulse.com/t/inside-tire-unloading/5407),
[KartPulse – Lift-off oversteer](https://forums.kartpulse.com/t/lift-off-oversteer/10812),
[KartPulse – Binding mid-corner](https://forums.kartpulse.com/t/binding-mid-corner/6621),
[KartPulse – Front / Rear Track Width](https://forums.kartpulse.com/t/front-rear-track-width/7540),
[KartPulse – Hopping when exiting corner](https://forums.kartpulse.com/t/hopping-when-exitting-corner/8760),
[DIYGoKarts – Oversteer, understeer, lack of grip](https://www.diygokarts.com/community/threads/oversteer-understeer-lack-of-grip-bouncing-bogging.53013/post-640315),
[Kart setup tuning presentation](https://docs.google.com/presentation/d/1Zt8hjOuc0QCC_E6Mq05XPfRsxFD65OOi/htmlpresent),
[Kart setup](https://copper-pike-6n4z.squarespace.com/kart-setup),
[KartClass – Fixing understeer](https://kartclass.com/blogs/news/fixing-understeer),
[TKART – Effects of caster adjustments](https://tkart.it/en/magazine/expert-advice/effects-caster-adjustments-kart),
[TKART – Reduce oversteer](https://tkart.it/en/magazine/how-to/set-up-driving-tricks-reduce-oversteer),
[Flow Racers – Hopping](https://flowracers.com/blog/go-kart-hopping),
[Flow Racers – Rear track width](https://flowracers.com/blog/rear-track-width-affect-go-kart/),
[Kart Parts Depot – Exit oversteer](https://www.kartpartsdepot.com/EXIT_OVERSTEER_KARTING_p/029.htm),
[Purpl – Kart understeer / oversteer](https://purpl.app/blog/kart-understeer-oversteer/).

### What it may mean for our model (inference — to be measured)

1. The building blocks exist: jacking (0.5 rental, 0 Racingkart), `rearLift`, and
   the spool's (1 − u²) — "lift = rotation" is the spool weakening as the inner
   wheel lifts.
2. The **gas push** (`outerBrakeMoment` on drive, rearAxle.ts) turns the kart INTO
   the turn on the gas; the forums say the gas loads the rear axle → understeer.
   For the rental karts it loses to the spool, so it doesn't show — but the
   direction may be wrong for weak karts.
3. **Lift-off** frees the rear in reality; ours does almost nothing (270cc / 390cc
   liftOffG 0, no frame-twist effect).

## Measurements of today's physics (scratch harness, 2026-12-10, nothing changed)

Harnesses: scratchpad `exit.js`, `ext.js`, `over.js`, `moments.js` (lost on reboot;
re-create from these descriptions if needed).

- **Gas out of a steady corner** (30 / 45 / 60 km/h): 270cc / 390cc never step out
  (body slip ≤ 2–3°, no countersteer). Racingkart steps out at 45–60 km/h, but as a
  threshold (0.3° at gas 0.25 → 6 / 9 / 13° at 0.5 / 0.75 / 1.0) and is only caught
  by a full lift (0.15 s); half gas does not catch it. At 30 km/h it pushes (front
  at its 6° peak). Gas push off → no Racingkart oversteer at all; spool off → every
  tight case spins: the result is a push-vs-spool balance.
- **Extra steering** (part or full gas): every kart's front ploughs; more lock means
  *less* rear slide.
- **Overspeed into a 10 m / 25 m corner** (1.05 / 1.10 / 1.20 ×, lift / part gas /
  trail brake 0.3 / 0.6 × brakeLock): rental karts plough and run wide; rear ≤ 1° on
  the hairpin, ≤ 6.5° on 25 m; no spins; trail braking *stabilises* (the outer-rear
  brake moment acts against the turn). Steady max speed ≈ 40 km/h (10 m), ≈ 64 km/h
  (25 m) for all three.

### Step steer, understeer gradient, gas vs lift (2026-12-10, scratchpad `turnin.js`)

- **No turn-in rotation in any kart.** Step steer from straight (25–150 % of the
  lock for max steady g, 30 / 45 / 60 km/h): path curvature builds up steadily, no
  overshoot; curvature at 0.3 s = 74–100 % of the value at 2 s; peak ÷ steady
  0.97–1.01. The inner-rear lift reaches 90 % in 0.3–0.7 s and its value at the
  peak = the steady value. (Coast: yaw "overshoot" 1.07–1.45 is only the kart
  slowing down.)
- **Understeer past the limit: already there.** Every kart understeers mildly up
  to its max steady g (270cc / 390cc ≈ 1.35–1.38 g, Racingkart 1.44–1.57,
  Centralen 1.01–1.11), then more lock gives no more curvature (150 % step: same
  or less curvature, front slip 8–18°). Centralen pushes most.
- **Lift-off: no rotation.** From 0.8 × max g, lift → inner-rear lift unchanged
  (0.29 → 0.30); the small curvature gain is only the slowdown. **Gas:** rental
  karts ≤ 4 % less curvature (barely any understeer); Racingkart rotates on the gas
  at 45–60 km/h (gas push).
- **Why** (toggles measured, chain inferred from code): the lift chain
  (lateral g + jacking → rearLift through liftSeconds → spool weakens by
  (1 − u²), push grows by u·Fx → more yaw → more g → more lift) only goes one way,
  upwards; nothing makes the lift peak early and fade, and lifting the gas doesn't
  touch it. Jacking mostly sets the steady lift. TRANSFER_SECONDS plays no part.
- **Missing (inference, not tested):** a term strongest at turn-in that fades —
  e.g. jacking that depends on steering rate, a frame twist that relaxes, lift
  that fades as the corner settles, lift-off moving load off the inner rear.

### Literature on the turn-in transient (2026-12-10, `step-out-turnin-research.md`)

- **No source shows a kart rotating hard then fading with the steering stepped and
  held at constant speed.** Two kart multibody step-steer studies:
  [Mikler et al. 2019](https://radar.brookes.ac.uk/radar/file/3d8f925a-d74b-4a82-9d13-645f1710b192/1/IDETC2019-98112.pdf)
  (ADAMS, caster 14°, KPI 13°, 15° wheel over 0.5 s at 40 km/h): yaw rate follows
  the ramp, ≤ 2 % overshoot. **Jacking moves load diagonally**: inner front
  300 → 520–560 N, outer front 300 → 80–120 N, inner rear 350 → 75–125 N.
  [Horváth & Zelei 2024](https://real.mtak.hu/209612/1/article-p66.pdf) (flexible
  frame, 120 Nm/° measured, first torsion mode 38.5 Hz): inner rear unloads in
  ~0.2–0.3 s, rings ~5 Hz for 1–2 s; stiffer frame → more yaw and lateral g.
- Rejected as the cause: steering-rate jacking (jacking is geometry, angle only),
  slow frame relaxation (modes 23–40 Hz), tyre relaxation (~10–30 ms, estimate),
  plain yaw overshoot (≈ critically damped with our 270cc values, estimate).
- Real but short: roll/lift overshoot ~5 Hz, ζ 0.3–0.7 (estimate from Lot & Dal
  Bianco's values) → ~10–30 % extra lift for ~0.1 s on a fast turn-in.
- Lift-off rotation: forums only, no numbers.
- No real logger trace of kart yaw rate at turn-in found.
- **Likely reading:** "rotates at turn-in, then understeers" comes from the
  ENTRY SEQUENCE (brake / lift → steer → gas) plus the diagonal jacking load: at
  entry the steering angle is large and lateral g small → front strengthened, rear
  axle drags less → rotation; as lateral g builds, roll transfer takes over → push.
- **Missing in our model:** diagonal jacking (we only unload the inner rear; the
  inner front should gain load, the outer front lose it), with each front wheel's
  load through load sensitivity.
- Modelling options ranked (suggestions): 1 diagonal jacking; 2 test an entry
  sequence + steering-speed sweep instead of a pure step steer; 3 second-order
  lift (~30 rad/s, ζ 0.3–0.7) instead of the 0.15 s lag; 4 rear roll-moment share
  ~0.75; 5 lift-off / gas weight shift into the lift.

### Baseline: main against spec v2 (2026-12-10, `stepout-suite.js`)

Harness + outputs copied to `step-out-results/` (`harness/`: stepout-suite.js,
t5.ts, lineBotTrace.ts, exit / ext / over / moments / turnin.js; `baseline/`:
stepout-main.txt / .json, braking-suite-main.txt, t5-main.txt, turnin_*.txt).
The scripts were written for the scratchpad: paths inside them may need fixing
before a re-run. The tracks extract (`tracks.json`, from local S3) is NOT copied —
the repo is public; re-extract it from local S3 when needed. Run (from server/):
`TS_NODE_TRANSPILE_ONLY=1 node -r ts-node/register <harness>/stepout-suite.js
--brk <baseline>/braking-suite-main.txt [--src <copy>/server/src]`.

PASS / ≈ / FAIL / INFO per group (270cc · 390cc · Racingkart):
T turn-in 0/0/7/0 · 0/1/6/0 · 0/1/6/0; T5 (T7 at Torslanda, 270cc) FAIL; N must-not
7/0/1/0 · 6/1/1/0 · 3/0/3/0; S should 4/1/12/0 · 5/2/10/0 · 6/0/0/0; C catch
2/0/0/6 · 3/0/0/4 · 2/0/1/4; G gradual 3/0/1/0 · 3/0/1/0 · 1/0/1/0.
Old braking suite on main: 85 PASS / 5 ≈ / 29 FAIL / 69 INFO / 28 ALLOWED.

- **Turn-in:** TR 0.93–1.00 everywhere (≥ 1.15 wanted); entry with brake gives no
  rotation; only full gas → lift → steer rotates (390cc ≈, Racingkart TR 2.89 /
  15°). No countersteer at ≥ 50 km/h in the rental karts. T5: the lap bot never
  countersteers on the Torslanda lap.
- **Rental karts:** overspeed into a 10 m hairpin only ploughs (1–2° rear-out); at
  25 m ×1.3 they step out 7–13° and are caught. A brake tap adds **0°** rear-out
  (should rotate a little). More lock once set still adds curvature (+17 % 270cc).
- **Racingkart:** power and brake step-out pass and are caught; fails: half gas
  doesn't catch (β stays ~6°), more lock once set spins (47°), fast flat corner
  35°, COAST 62°.
- **N2 (locked rear + a touch of steering, 75 km/h):** every kart spins (23–60°
  within 0.5 s); the old suite marked it ALLOWED.
- No snap anywhere; the keyboard countersteer catches every step-out in ≤ 0.33 s.
- Spec fixes suggested by the harness (not applied): pair TR with rear-out > 3°
  (a kart can turn in and push and still get TR > 1); N5 radius chosen for the end
  speed; T6 assumes the kart is at its limit.

### Diagonal jacking experiment (2026-12-10, copy `candidates/diag`, not built)

- Derived (four-corner statics, rigid frame): caster jacking can only move load
  diagonally — inner front +D_f, outer front −D_f, inner rear −D_r, outer rear +D_r,
  D_r = D_f · t_f / t_r. Size from caster (not in the kart files: 14° from Mikler,
  lever 0.10 m — estimates) and warp stiffness: 117–446 N at full lock → today's
  `jacking` 0.5 (333 N rear) = **1×**, inside the derived range 0.3–1.2×; Mikler
  implies ~2× (unverified).
- **The front split alone is neutral or slightly weakening**: with load sensitivity
  two front wheels at L0 ± D grip ~1.5 % less than at L0 (derived and measured). The
  research's "front gets stronger" doesn't hold in our tyre model.
- 1×: identical to main (suite, braking suite 85 / 5 / 29); lap bot 270cc crash edge
  0.96 → 0.95.
- **1.5×** (all the gain is the rear half, jacking 0.5 → 0.75; the front split keeps
  it from spinning on the gas): S rows 4/1/12 → 8/1/8 (270cc), 5/2/10 → 8/2/7
  (390cc). Overspeed 25 m ×1.2 / ×1.3 PASS (10–11°, caught ≤ 0.38 s; ×1.1 → ≈ 7°);
  brake tap rotates +3 / +5 / +10° at 0.2 / 0.3 / 0.5 × brakeLock (PASS); a 35 km/h
  step with no brake now puts the rear out 6° — the first turn-in rotation.
  Still FAIL: all T rows except 390cc T2(c) (TR 1.17), T5 (no countersteer at T7),
  10 m hairpin overspeed (ploughs). Braking suite 84 / 8 / 27 (P5 rental FAIL → PASS;
  HAIRPIN rental 6.5 → 7.5° ≈ under the old 7°, fine under new N7 ≤ 10°). Laps:
  270cc 66.02 / 60.18 (main 66.28 / 60.23), 390cc 76.55 / 71.68 (76.25 / 71.70).
- Racingkart with jacking 0.5: harmful (54° at a 50 km/h step, G1 not gradual).
- Spec issue X3 confirmed: T6 started at the limit already passes on main.
- Not explained yet: the turn-in TRANSIENT (rotation larger early, then settling) —
  a steering-proportional term can't give TR > 1. Front roll transfer is still
  missing, so "push as lateral g builds" can't appear either.

### Diagonal jacking 1.5× + front roll transfer (2026-12-10, copy `candidates/diagroll`, not built)

- Front roll share s_f = 0.26 (Lot & Dal Bianco springs via fastest-lap; weak),
  same lag as the rear lift (liftSeconds). Today only the rear carries roll
  (static share), so no double count.
- **Harmful to neutral; turn-in-then-push does NOT appear.** TR stays 1.00 in every
  variant. Jacking (inner front +) and roll (inner front −) load opposite front
  wheels, so building g first EVENS the front out (stronger), and load
  sensitivity −0.10 only moves the axle peak ~1–3 %. With roll 0.26 the rental
  karts oversteer more at big lock: HAIRPIN 6.5 → 29–30° (FAIL), N4 18° (FAIL),
  brake tap 0.5 × brakeLock +18° (FAIL); X3: more lock once set now ADDS curvature
  (less push). Consistent rear 0.74 (variant d) broadly harmful (spins, 390cc
  Genk +1.0 s). T5: no countersteer at T7 in any variant.
- Inferred next: a front that loses grip as g builds for another reason (tyre
  relaxation / slip build-up, camber with roll, the loaded outer front's own
  tyre shape) — or the ENTRY INPUTS doing the rotating (brake / lift → steer →
  gas), which the research says is where real karts get it.

### Entry experiment (2026-12-10, `entry/`, copies only)

- **Entry inputs don't rotate the kart in our model** (main and diag 1.5×):
  braking at turn-in gives LESS rear-out than coasting. Straight braking at
  0.6 × brakeLock moves 225 N (17 %) off the rear, but it's back within ~0.1–0.15 s
  and lateral g is still low while it's off; the speed scrub lowers the rear's
  demand (grip use 0.93 → 0.78–0.83) while the front gains up to 24 % load. Yaw
  moments: spool −150 to −250 N·m dominates, outer-brake moment −6 to −110 N·m
  (against the turn). Lift-off on rental karts: rolling + drag only 0.04–0.06 g →
  20–33 N off the rear (~2 %).
- **e** (outer-rear brake moment): re-derived per wheel — correct as is (shared κ,
  each wheel's Fx ∝ its load; a lifted inner wheel doesn't lock the axle sooner).
  No change.
- **d** (lift-off engine braking 0.061 / 0.067 g): cancels itself — the engine
  braking acts through the rear axle and brings the stabilising outer-brake moment
  (−49 N·m) vs +51 N·m from the load moved forward; 390cc T2(c) TR 1.09 → 0.94,
  HAIRPIN 270cc 6.5 → 13.2°. Neutral to harmful.
- **T7 with too much speed (lap bot over its plan into T7):** diag 1.5× +5 % →
  **countersteer at the T7 apex** (0.42 s, 2.2° at the wheels ≈ 5–6° on the
  steering wheel, 52 km/h, rear slip ~10°, lateral 1.43 g, no crash); +10 % →
  3–4° wheels; main needs +10 % for a 1.1° flicker; +15 % crashes everywhere.
  Matches the video and Robin's point 6 ("with enough speed you turn too much").
- Not tested (inferred): per-wheel rear combined slip with load sensitivity; a
  harder, faster human brake-and-steer.

### Per-wheel rear combined slip (2026-12-10, `pw/`, copies only) — HARMFUL

- Derived: per-wheel κ_i = (ωR − v_x,i)/|v_x,i|, one ω, own TMeasy budget + load
  per wheel; yaw = −Σ y_i·Fx_i replaces spoolForce + outerBrakeMoment. Linear limit
  = today's push + spool exactly — but TMeasy's own κ slope (~32·Fz) makes the
  per-wheel spool ~3.2× stiffer than today's calibrated axleStiffness 10, then it
  collapses with the friction circle.
- Straight-line accel / braking identical to main; low speed stable.
- All four variants (± diag 1.5×, ± per-wheel load sensitivity) harmful: more
  understeer in steady corners (laps +1.1–1.8 s, 270cc bot crashes), snap at the
  limit (braking suite −7 to −12 PASS; C1 catch 46–61° FAIL on every kart;
  HAIRPIN rental 29–38°), Racingkart power oversteer a cliff into a spin at gas
  0.5–0.75. TR ≤ 0.99. T7 countersteer only in perwheel-diag, and at three other
  corners too (not occasional).
- braking-spin.md's rejection still holds (per-wheel load sensitivity → Racingkart
  TB spins 71° / 69°); without it the spool stiffness / saturation is a second cause.
- Matching today would need the per-wheel spool scaled to the calibrated
  stiffness — a tuned value, not tried. **Keep the analytic spool + push.**

### Axle research (2026-12-10, `step-out-axle-research.md`)

Hypothesis "a twisting axle limits the spool" is WRONG: axle torsion (~270 N·m/°
for Ø50 × 2 mm, computed) settles in 0.2–3 ms and gives exactly the rigid-axle
spool in steady state; bending is 1–3 % of the rear's vertical give. The spool is
set by the rear tyres' longitudinal stiffness and the inner wheel's load.
`axleStiffness` 10 = the tyre's effective Cκ / Fz. The 10-vs-32 gap (per-wheel
experiment) belongs in the TYRE: in combined slip near the peak slip angle the
longitudinal stiffness is well below its straight-line value, and TMeasy's 32·Fz
comes from the fastest-lap fit of unknown origin. Torsion spring between two wheel
spin states: ruled out (and ~140 Hz, numerically stiff).

### Rear tyre longitudinal stiffness (2026-12-10, `step-out-tyre-kx-research.md`)

- **Our TMeasy slope (32–36·Fz) is our own scaling, not the data:** dFx0 =
  Dy·Bx·pCx1 = fastest-lap's Kx × gripG / pDx1 (× 1.61). In MF 5.2 / brush models
  the slip stiffness doesn't depend on μ, so raising μx 0.9 → 1.45 shouldn't
  stiffen the tyre. fastest-lap's own value at 667 N: **22.4·Fz**, Kx ∝ Fz^0.69.
  A physical 22·Fz needs the peak slip ratio to move out to ~0.17 (TMeasy
  dFx0 ≥ 2·FxM/sxM) → changes lock timing (braking suite would move).
- No measured kart-tyre data anywhere. Road tyres 15–30·Fz; FSAE 10" Hoosier
  39–55·Fz (TTC belt, μ 2.2–2.9). fastest-lap's coefficients are copied by hand
  from Lot & Dal Bianco 2016 (origin unknown; paper blocked; μx 0.9 vs μy 1.5 odd).
- Combined slip: effective Cκ/Fz at 667 N ≈ 18–28 at α 2–3°, 14–16 at 5°, 10 at
  8°. TMeasy's combined drop already matches MF's Gxα — don't apply both.
- **`axleStiffness` 10 is only physical at/past the rear's lateral peak (α ≈
  7–8°)**; in a steady corner (α 2–5°) physics says 14–28 → 10 is absorbing
  something else (unknown) — matches the per-wheel ~3.2×. Our rear's real
  operating slip angle in steady corners: to measure.
- Shared ω: spool force = harmonic mean of the wheels' stiffnesses → K ∝ Fz gives
  Milliken's 1 − u² exactly; with Kx ∝ Fz^0.7 the spool fades slower (0.84 vs 0.75
  at u = 0.5). Longitudinal relaxation (~0.1–0.2 m) too fast to matter.
- Options for a per-wheel rear (untested): fastest-lap's Kx unscaled + peak κ
  ~0.17 (still ~2× today's 10 in a steady corner); or keep the analytic spool with
  axleStiffness computed from the tyre (Kx × combined drop at the rear slip
  angle). None reaches 10 without tuning.

## Build plan: diagonal jacking 1.5× (approved by Robin 2026-12-10, "1")

Measured on a copy (`candidates/diag`, DIAG_SCALE 1.5): overspeed + brake-tap
rotation PASS, T7 countersteer at +5 % entry speed, braking suite 84 / 8 / 27 (vs
85 / 5 / 29; HAIRPIN rental 6.5 → 7.5°, fine under the new N7 ≤ 10°), laps
unchanged (270cc 60.18 vs 60.23 s, 390cc 71.68 vs 71.70 s).

Worktree `~/Projects/formulai-step-out`, branch `feat/diagonal-jacking`
(test servers on 5174 / 8081, never 5173 / 8080).

- [x] 1. `physics/loads.ts`: one pure function for the caster-jacking load
      transfer, diagonal (derivation in this file): `jackingTransfer(slip,
      staticRear, delta, sinWheelLock)` → { rear (N off the inner rear), front
      (N onto the inner front / off the outer front) }, front = rear ×
      rearTrack / frontTrack, capped at half the front axle load.
      `innerRearLift` uses its rear part (same formula as today — no change at 1×).
- [x] 2. `Car.ts` (`slide`): per-front-wheel load [inner +front, outer −front] →
      each wheel's own peak through `peakGrip` (load sensitivity) instead of half
      the axle each; grip shares per wheel ÷ its own peak. No env variables.
- [x] 3. Kart values: `jacking` 0.5 → 0.75 for Hyrkart270cc and Hyrkart390cc
      (comment: diagonal jacking, step-out.md; derived range 0.3–1.2× of 0.5,
      Mikler ~2×). **Racingkart stays 0** (0.5 was harmful). **HyrkartCentralen:
      stays 0.5** (suggested default, Robin to confirm; it moved with the rental karts in the experiment;
      report-only so far).
- [x] 4. `tyreLoads()` (output only, GameState `tyreLoad`): front L / R now differ
      (the physics acts on it) — implemented as SENT (suggested default, Robin to confirm; values only,
      no protocol type change; easy to revert to front L = R).
- [x] 5. Proof (2026-12-10, scratchpad `build/`): Racingkart + straight-line
      physics-trace byte-identical; braking suite 85/5/29 → 85/7/27 (P5 rental
      FAIL → PASS, HAIRPIN rental 6.5 → 7.5° ≈); step-out suite = diag 1.5× for
      270cc / 390cc / Racingkart (Centralen differs, report-only); laps 270cc
      66.02 / 60.18 / edge 0.96 (main 66.28 / 60.23 / 0.95), 390cc 76.55 / 71.68
      (76.25 / 71.70); T7 countersteer at ×1.05 (0.42 s, 2.2° wheels). Was: physics-trace unchanged for the Racingkart (jacking 0 → the front
      split is 0); straight-line runs unchanged for all karts; braking suite
      `--compare` vs main; step-out suite vs the baseline; lap bot 270cc Torslanda
      + 390cc Genk incl. crash edge; T7 overdrive ×1.00 / 1.05 / 1.10.
- [x] 6. (2026-12-10: Space read-only, no --yes; main 0 changes, worktree 23 in
      8 files — mostly ±0.1–0.7 s; **Skovde GP 270cc 71.0 → 75.2, 390cc 69.5 → 73.5
      (+5.8 %) — to investigate**; Racingkart unchanged; Centralen moves via the
      front split; outputs scratchpad `build/laptimes-*.txt`.) `npm run laptimes` DRY RUN (no `--yes`): list which expectedLapTimes
      change; writing them is Robin's call at deploy.
- [ ] 6b. Skovde +4 s explained (2026-12-10, scratchpad `skovde/`): NOT a corner
      — flying laps equal main (49.00 vs 49.02). The whole loss is the grid
      launch: the grid box is 5 m off the line, the bot starts at ~20° of front
      wheel and the kart sits at 2.7 km/h for ~3.5 s on full gas. Cause: each
      front wheel's slip angle uses the front axle CENTRE's speed
      (`wheelSlip(body.vx, vyFront, …)`, Car.ts) — the per-wheel v_x − r·y is
      missing, so at large lock the two Ackermann wheels fight; with equal loads
      (main) it cancels, with the jacking's heavy inner front it doesn't.
      Fix (scratch copies): `wheelSlip(body.vx − body.r·y, vyFront, wheelAngle)`,
      y = ±frontTrack/2 → every lap-1 time back at or below main (Skovde 270cc
      70.7, 390cc 69.1); flying laps ±0.04 s; also slightly changes main.
      **Robin decides** whether it goes into this branch (then a new proof round).
- [x] 6c. Fix added to the worktree (Robin, 2026-12-10). Proof round
      (scratchpad `build2/`): straight-line traces identical; Skovde launch gone,
      every 270cc / 390cc lap at or below main; T7 unchanged (×1.05 countersteer);
      Racingkart power oversteer unchanged. **BUT HAIRPIN (coast into 30 km/h,
      17.8° at the wheels) 6.5° → 34–40° rear-out on the rental karts** — also with
      the fix alone on main (37.8°). The old push at full lock partly came from the
      Ackermann-fight artefact; with correct kinematics the front holds and the
      rear lets go (keyboard aid catches it at 10–11°). Our steering assumes 100 %
      Ackermann (estimate). **Robin decides**: (a) accept as catchable step-out,
      (b) keep the fix + partial Ackermann (needs a source), (c) drop the fix.
- [ ] 6d. Ackermann research (`step-out-ackermann-research.md`): partial Ackermann
      NOT supported as the push cause — no kart % published anywhere; guides tie
      Ackermann to inner-rear lift, not scrub; in our model going parallel at the
      hairpin gives ~+0.7 % front force (wrong direction) with equal front wheel
      loads. Rentals push from hard tyres / entry speed / too much lock (forums).
      Likelier lever: the inner-rear lift balance — roll lift (∝ lateral g, big at
      speed → step-out) vs caster jacking (∝ lock, big at low speed / full lock →
      today it frees the rear exactly where Robin expects a push). Jacking 0.5 was
      tuned with the Ackermann-fight artefact present. Wheel lock 32° at 100 %
      Ackermann = inner 42°, outer 25.6° (no source); SR5 steering wheel ±90° (manual).
- [ ] 6e. Jacking sweep on wt2 (2026-12-10, scratchpad `jack/`): **no jacking
      value gives Robin's balance.** Jacking ∝ sin δ is largest at big lock = low
      speed, so it can't give "push at low speed, step out at speed". Speed map
      (front overdriven 1.5 × max-g lock): ≥ 0.5 steps out at 25–35 km/h (after
      bleeding to 12–21 km/h), every variant pushes at 45–65 km/h (≤ 4.3°);
      0.2–0.3 push everywhere and crash the 270cc bot's flying lap at Torslanda.
      **J050 + front split + slip fix ≈ main with no regressions** (HAIRPIN 7.1 /
      8.9° ≈, laps = main, braking 82/8/29, Skovde launch fixed) but adds no S1 /
      S3 / T7 rotation. The diagonal front split matters at 0.5 (HAIRPIN 7–9° vs
      38–40° without) — uneven front loads lose total grip via load sensitivity,
      replacing the artefact's front weakness. wt2 (0.75): S1 / S3 / T7 but HAIRPIN
      34°. The high-speed step-outs come from entry speed (lateral g on the rear),
      not lock → the speed lever is the ROLL part of the inner-rear lift.
- [x] 6f. Branch REVISED (Robin, 2026-12-10, "yes continue"): jacking back to
      0.5 on every kart (as main); keeps the diagonal front split + the
      front-wheel slip fix = the measured J050 (no regressions, HAIRPIN push kept,
      Skovde launch fixed; no S1 / S3 / T7 gain yet). Final proof round running.
      Next experiment (copy): the ROLL part of the inner-rear lift (lateral-g
      driven, grows with speed) as the speed lever.
- [ ] 6g. Final proof round on the safe branch (scratchpad `final/`): ≡ J050;
      straight-line identical; braking 85/5/29 → 82/8/29 (HAIRPIN 270cc 6.5 → 7.1°
      ≈, 390cc 8.9° ≈, Centralen TB 1 s ≈; no FAIL added); step-out = main except
      **Racingkart HAIRPIN 7.1° → 38.9°** (N7 FAIL; from the slip fix — jacking 0
      → no front split to compensate), M3 9 → 11°; laps ±0.16 s; Skovde stall
      gone; T7 back to main (×1.10 small countersteer). Racingkart power
      oversteer unchanged. **Robin to weigh the Racingkart hairpin before commit.**
- [ ] 6h. Racingkart jacking 0.2 / 0.3 / 0.5 on the safe branch: all WORSE (HAIRPIN
      54–61°, G1 not gradual, braking −0 / −6 / −5 PASS) → Racingkart jacking stays 0.
      Robin: "we should not need to apply a full-lock value, our physics should make
      this happen by itself". → Racingkart with the DATA front tyre (RKFT, scratchpad
      `rkft/`): HAIRPIN 38.9 → 7.5° (push from the tyre itself), COAST 62 → 24°, +50 %
      lock once set pushes (−24 %), braking 84/6/29 (TB, S1, P6, COAST better; P4,
      P7 worse), steady g unchanged / higher at 60 km/h, laps = main. BUT power
      oversteer at full gas 11 → 6.4° (S2 FAIL, still gradual), brake-tap pivots S3
      FAIL (+0.2–3.4°). frontKartTyre has nothing rental-specific (source = a racing
      kart). Genk flying lap 62.6 s on all variants (bot edge 0.94; top speed 114 km/h
      ✓; corners slow) — Racingkart Genk data is UNVERIFIED ("Rotax pole 54.0" =
      one note; X30 video ~60–62 s my estimate) → no grip verdict.
- [ ] 11. Roll-share experiment on the committed branch (2026-12-10, scratchpad
      `roll/`): no rear roll share gives the speed-dependent balance — more rear
      roll adds rear-out at every speed and MOST at low speed / big lock (HAIRPIN
      37–43° for every share ≥ 0.65). **R65 (0.65) comes closest**: T7
      countersteer at +5 / +10 % (4.9 / 5.3° wheels), S1 25 m ×1.2 / 1.3 step out
      16–18° caught, N4 6°, braking 87/4/28 (+3), laps = branch, 390cc Genk 71.68 —
      but HAIRPIN 37°, ×1.1 11°, Racingkart HAIRPIN 47°. 0.74 / 0.85 / +front roll
      / faster lift: spins on the gas, worse. Speed map: the extra step-outs at
      25–35 km/h happen after the kart bleeds to 12–21 km/h at near-full lock.
- [~] 7. Robin drove it (before the fix): "felt good, but as usual it's hard
      to feel on keyboard". Robin drives it in Player mode (270cc Torslanda: T7, hairpins, a
      too-fast entry) — the feel test decides.
- [x] 8. (2026-12-10: .personal/CLAUDE.md tyre / loads / outputs / GameState,
      docs/agent-protocol.md tyreLoad, SYMBOLS.md wheelAcross + r; Racingkart
      frontTyreData + tyre.ts comment; worktree physics-trace byte-identical to
      the measured RKFT copy.) Docs: `.personal/CLAUDE.md` Car Physics (loads: diagonal jacking; per
      front wheel load), `physics/SYMBOLS.md` (new symbols), this file.
- [ ] 9. Spec: T7 overdrive (+5–10 %) becomes the main turn-in test; the fixed-speed
      TR rows become report-only; the three X fixes (TR with rear-out > 3°, N5
      radius for the end speed, T6 from the limit).
- [x] 10. (2026-12-10, Robin: commit but don't merge — "we still have much to
      do": 27a3121 feat(physics), 8d63143 feat(karts) Racingkart data front,
      db29780 docs; branch feat/diagonal-jacking, NOT merged / pushed.) Commit on the branch only after every agreed test passes; merge is
      Robin's call.

## Candidates tried on copies (not built)

| Candidate | Result | Verdict |
|---|---|---|
| (b) outer-rear brake moment sign | Derived: the loaded outer wheel braking harder turns the nose against the turn — current sign right; spool + push match the linear solid-axle equations. | no change |
| (d) lift-off engine braking 270cc / 390cc (0.061 / 0.067 g, estimate: clutch stays engaged on overrun; Heywood ch. 13) | barely moves anything; suite 1 test worse (HAIRPIN 270cc 6.5° → 13°, arguably the target); laps +0.02–0.04 s | neutral, parked |
| (a1) spool capped by the rear's remaining grip | rental karts step out on overspeed and are caught (7–33° opposite lock) — but positive feedback: Racingkart spins at gas 0.25 / 30 km/h; suite 12 tests worse; 270cc lap +0.4 s | harmful as built |
| (c) front tyre keeping more grip past its peak (the old 8° / 0.75 front) | hairpin steps out at 1.2× — but suite 12 tests worse; brings back a rejected tyre; no source | harmful |

Next physical candidate (not tried): **per-wheel rear combined slip** — each rear
wheel its own κ ± r·track/2v and load through TMeasy, giving spool and push
without the linear assumption. Close to the per-wheel loads rejected in
`braking-spin.md`; to be run as its own measured experiment.

## Coasting step-out in a hairpin (2026-12-14, measured on copies, physics unchanged)

What: 270cc / 390cc at gripG 1.60, coasting (no gas / brake) with the lock held
from 30–40 km/h, w 50–60°, 4 s: as the kart slows, both axles reach the limit
(~1.49 g, front 0.99 / rear 1.00, inner rear lift ~0.10 — NOT fully lifted), the
yaw rate keeps rising past v/R (2.25 → 3.4 rad/s) and the rear lets go between
~23 and 12 km/h (28–31°). On an edge: gripG 1.52 clean, 1.60 two cells, 1.68
almost every cell. (The slide snaps back at ~11 km/h = the low-speed blend
taking over at 3 m/s — not physics.)

Cause: the front tyres' scrub drag at big lock slows the kart → weight transfer
moves load forward → the rear unloads. Leaving frontDrag out of the transfer
makes the grid clean at 1.52 / 1.60 / 1.68 — but that is correct physics (the
transfer follows the kart's deceleration, whichever tyre makes it) and every
hairpin gets ~0.7 s slower (2.10 → 2.83 s). Not a fix.

Tried and rejected (scratch copies):
| Candidate | Result |
|---|---|
| roll statics: the front's share of roll on the front wheels + the roll a lifted inner rear can't carry → front axle | mixed: 35/50 better, 35/60 worse; 1.68 unchanged (~38°) |
| spool cap floor (inner wheel counts ≥ 0.2 / 0.3 of its load) | coast clean at 1.60, still 32–34° at 1.68; kills the gas step-out P5–P7 (270cc P7 +14° → +5°, FAIL) — what the Torslanda video shows; laps unchanged |

Exploit check (Robin: an agent would find a faster slide): brake from 40 to vT,
then w held + gas, time to 180°. At 1.60 no run sliding > 20° beats the clean
turn (270cc 2.10 s, 390cc 2.05 s at 8 m). At 1.68 a 28–32° slide is 0.14–0.35 s
faster (exit 3–4 km/h slower). → guard `HAIRPIN-EXPLOIT` in brakingSuite (PASS at
1.60, FAIL at 1.68, checked).

Robin: never coasts into a hairpin — brakes enough, then throttles through; a
rental kart going wide there would need far too much speed. Decision: leave the
physics, keep the guard. Open lead: how much grip the front keeps at big lock as
the kart slows (0.99 of its peak here; a real rental kart likely pushes more) —
the front tyre curve at big lock / low speed (an estimate, fastest-lap data).

## Spec of test scenarios

Draft by kart-driver: `step-out-spec.md` (next to this file). **Partly outdated**
by Robin's points above — to update before the baseline:
- rental karts: no step-out on the gas (its S1 for rentals is wrong → "must not");
- strong turn-in, then understeer, as the main behaviour for all karts;
- lift-off rotates; gas early → understeer (rental);
- Racingkart power oversteer from its tyres: gradual, caught by easing the gas.

Open questions from the spec still for Robin: overspeed before a 270cc steps out;
"30–40° caught within ~2.5 s" as the catch target, > 45° = fail; does light trail
braking rotate a 270cc; L2 (locked rear while turning) straight or spin allowed;
Centralen step out more than the 270cc or report-only.

## Next

1. Step-steer measurement (measure only): 270cc, 390cc, Racingkart — turn-in
   rotation in the first ~0.3–0.5 s (yaw-rate overshoot?), then understeer (lock
   needed rising?), gas vs lift effect on rotation.
2. Update the spec with Robin's points; Robin answers the open questions.
3. Baseline against the updated spec.
