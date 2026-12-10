# Kart rear axle: torsional and bending stiffness, and what they do to handling (2026-12-10)

Research only. Nothing in the repo was changed. FACT = what a source says, CALC = my arithmetic, INFER = my reading.

## 1. Axle specs

| Kart / axle | Ø × wall, length | Material / grades | Source (confidence) |
|---|---|---|---|
| Sodi RT8 (390cc rental, Genk) | Ø50, hollow; 2 bearings | "hollow steel"; frame CrMo | Sodi Australasia RT8 page (maker's dealer; good). Wall: not published |
| Sodi SR5 rental (270cc) | not published | — | sodikart.com SR5 page: no axle data (only 1332 mm overall width, 153 kg with GX270) |
| Sodi SR5 *racing* chassis (2008 CIK manual, a DIFFERENT kart) | Ø50 | Q20 flexible, Q25 standard, Q30 stiff, Q32 extra stiff (+ C20/C25); "flexible for high grip, stiff for low grip" | Sodi SR5 manual MAN027.002 (maker; good for that kart only) |
| Sodi RSX2 (Centralen), RT10 | no data | — | — |
| OTK (Tony Kart) racing | Ø50 × 1030 (short: 1000) | N = standard / medium; H, HD, HH harder; Q, U softer (retailers disagree on Q / U) | OTK setup guide (dealer copy, KartPulse); retail listings (weak) |
| Racing axles in general | Ø50 mostly 2 mm wall; Ø40 ~3 mm; Ø30 ~5 mm | heat-treated steel; Alto grades by hardness (N/mm²) | Comet Kart Sales blog, demon-tweeks Alto listing, KRP forum (forum / retail; medium) |
| PKT Ø50 "hard" | 2.5 mm wall (their thickest) | — | pointkarting.com via search snippet (retail; medium) |
| Kart Republic cadet | Ø30, 5 mm wall; dot grades 2 = medium, 4 = hard, 5 = super hard | — | Comet listing via search snippet (retail; medium) |
| Kart Racing Pro (a sim) axle chart | Ø50 soft / medium / hard "rigidity" 348 / 435 / 740, weights 2.38 / 3.28 / 4.57 kg | CALC from the weights: about 2.0 / 2.7 / 3.9 mm walls | KRP forum (game data, NOT measured; low) |

- FACT (materials, standard): steel's elastic moduli (E ≈ 205 GPa, G ≈ 80 GPa) hardly change with alloy or heat treatment; hardening raises the yield strength. Two axles with the same Ø and wall have the same static stiffness. Forum test (KartPulse "Do different stiffness axles do anything?"): a hard and a soft axle bent the same (0.015" under one load), one informal test. So "grade" differences in stiffness can only come from wall thickness (or bearing / hub setup). Some brands do vary the wall (KartPulse, KRP chart); others vary only the steel.
- No published torsional stiffness measurement for any kart axle found. No rental-kart axle wall thickness found.

## 2. Torsional stiffness (CALC; no measurement exists)

k = G·J / L, J = π(D⁴ − d⁴)/32, G = 80 GPa, L = 0.9 m hub to hub (estimate: 1030–1040 mm axle, hubs at the ends).

| Axle | k (N·m/rad) | N·m/° | where |
|---|---|---|---|
| Ø50 × 2.0 | 15 500 | 270 | typical racing; likely rental (wall unknown) |
| Ø50 × 2.5 | 18 800 | 327 | "hard" (PKT) |
| Ø50 × 3.0 | 21 800 | 381 | |
| Ø40 × 3 | 10 700 | 186 | older / junior |
| Ø30 × 5 (L 0.8) | 6 400 | 111 | cadet |

Drive and brake act between the hubs (sprocket on one side, disc near the middle), so each half is about 2× stiffer for drive / brake wind-up. Loads (CALC, 270cc): spool torque at most ≈ R·μ·Fz_inner ≈ 0.1455 × 1.45 × 660 N ≈ 140 N·m → twist ≈ 0.5°; braking 200 N·m (fastest-lap kart's max brake torque) → ≈ 0.4° per half. For comparison: kart FRAME torsion is 120–133 N·m/° (Horváth & Zelei 2024, measured / FE). That is about 2–3× softer than the axle, and it acts in a different direction (vertical warp, not wheel spin).

## 3. Handling effects in sources: torsion and bending

- **Every setup source means BENDING / overall rear "spring" (lift, load transfer), not torsional wind-up between the wheels.** None mentions wheel-speed difference absorbed by axle twist.
  - CRG / SSC Racing manual 2005 (dealer manual; medium): stiffer axle = more rear grip, used on cold or slippery tracks; softer axle for high grip and to "free up" low-power karts. "The softer the spring, the more/longer the inside rear wheel will stay up." It also says "the portion of the axle between the bearing and the hub is the part that flexes" (bending), and that hubs, bearings and seat struts tune the same spring.
  - OTK guide: harder H / HH gives more grip on slippery tracks; in high grip a too-soft axle "flexes too much and spring[s] back, which would drop the inner rear tyre … and bind up the kart". Loosening the third bearing frees the rear. (Bending.)
  - Sodi SR5 racing manual: flexible axle for high grip, stiff for low grip. This agrees with CRG and OTK.
  - Opposite claims: DPE / Kartech 2026 (KartSportNews) say softer = more grip and harder frees the kart. Comet Kart Sales: on newer karts the trend "is now completely opposite". KartPulse: mixed reports, and one blind axle swap found no difference.
- Papers: Lot & Dal Bianco 2016 (via fastest-lap's XML: one rigid axle, inertia 0.2, lumped rear "chassis" stiffness 60 kN/m), Horváth & Zelei 2024 (ADAMS; "the rear axle was modeled as a rigid body", wheels rigidly fixed) and Mikler 2019 (ADAMS electric kart, rigid axle) all treat the axle as RIGID. The flexibility they model is the frame's. I found no paper that models axle torsion or axle bending in kart handling. The Polimi hub thesis (Rongoni 2020) reports hub stiffness, but its PDF was blocked (403), so not read.

## 4. Dynamics: does axle torsion limit the spool? (CALC + derivation)

Set-up: two wheel spin states joined by a spring k. Each tyre has Fx = Cκ·(ω_i R − v_i)/v. In the relative mode the tyre acts as a DAMPER on the wheel, c = Cκ·R²/v. Wheel inertia is neglected for now (checked below).

- Twist φ: dφ/dt = Δω_ground − 2kφ/c, with Δω_ground = yaw·t/R.
- **Steady state:** φ_ss = c·Δω_ground/(2k), so the axle torque kφ_ss = Cκ·R·yaw·t/(2v). That is EXACTLY the rigid-axle spool, independent of k. The twist settles at a constant angle (both ends then spin at the same speed), and the tyres carry the full slip ±yaw·t/(2v), as with a rigid axle. A spring cannot absorb a steady speed difference. It winds up until its torque equals what the tyre slip produces, then stops. It does not wind up without limit, because the tyres' slip carries the difference.
- **Transient:** τ = Cκ·R²/(2·v·k). 270cc numbers (Fz ≈ 660 N per rear wheel, R 0.1455 m, k 15 500–21 800):
  - Cκ = 10·Fz (today's axleStiffness): τ = 0.2–0.9 ms (20 → 5 m/s).
  - Cκ = 32·Fz (TMeasy): τ = 0.5–2.9 ms.
  - At 1.4 g, 15 m/s: Δω = 7.4 rad/s, and the full 0.5° twist is wound up in about 1.2 ms.
- With wheel inertia (CALC, I ≈ 0.04 kg·m² per wheel + hub, estimate): twist mode ≈ 140 Hz, ζ ≈ 0.4 at 15 m/s, ≈ 1.3 at 5 m/s. That is far above handling (yaw ~1–5 Hz, frame modes 23–40 Hz) and faster than our substep (1/480 s = 2.1 ms). An explicit torsion spring would be numerically stiff.
- **Conclusion: axle torsion does NOT matter for handling, in steady state or in transients.** It cannot replace axleStiffness, and it cannot cause the 3× gap between TMeasy's κ slope and the calibrated 10. The rigid spool (TORCS-style one ω) is the right model for the torsion question. The hypothesis is refuted by the physics. This changes the plan: the spool's size is set by the TYRES' longitudinal stiffness and the inner wheel's LOAD, not by the axle.

## 5. Bending stiffness

- CALC: Ø50 × 2 mm, E 205 GPa → EI ≈ 17 800 N·m². The wheel overhangs its outer bearing by a = 0.15–0.25 m (estimate, no drawing). 1 kN vertical plus Fy·R ≈ 145 N·m at the hub gives 0.15–0.55 mm deflection and 0.1–0.2° camber / slope at the wheel (Ø50 × 3: 0.11–0.39 mm). This matches a KartPulse estimate of about 0.5 mm at 2 g (forum).
- In series: tyre radial stiffness 61–65 kN/m (fastest-lap XML) → about 16 mm at 1 kN. Frame warp is 120–133 N·m/° (Horváth & Zelei). Axle bending adds only about 1–3 % of the rear's vertical compliance. By statics it can't move the load split or the inner-rear lift noticeably. Setup guides' claims rest on driver feel. The physical path is unclear: candidates are damping / spring-back, slight camber, and the hub / bearing / third-bearing setup changing the effective overhang. Even the direction is disputed (§3).
- INFER: nothing in the numbers supports an axle-bending term in our model. The physical pieces of "rear stiffness → lift → rotation" are frame warp and caster jacking, which we already have (rearLift, jacking, liftSeconds; the diagonal-jacking derivation used frame warp stiffness).

## Modelling options, ranked by physical support (SUGGESTIONS, not tested)

1. **Keep the rigid axle (one ω) and the analytic spool.** Physics says torsion is invisible at kart time scales. Rename or redocument `axleStiffness` as what it really is: the rear tyre's effective longitudinal slip stiffness under cornering (Cκ / Fz). It is not an axle property.
2. **Look for the 10-vs-32 gap in the TYRE (INFER).** (a) In combined slip, the marginal dFx/dκ at a rear slip angle near the peak is well below the pure-κ slope. A measured rear slip angle could give an effective Cκ without tuning. (b) Kart tyre longitudinal stiffness itself has no data beyond the fastest-lap MF 5.2 fit (its origin is unknown), so 32·Fz is no stronger a "truth" than 10. (c) Longitudinal relaxation length is also a transient (~10–20 ms), so it is not a fix.
3. **Spool relief through load:** the inner-rear unload from frame warp + jacking is the sourced mechanism (OTK, CRG, Horváth & Zelei, Mikler). Already in the model as (1 − u²).
4. **Axle bending term:** no numeric support (≤ 3 % of the compliance). Not recommended.
5. **Torsion spring between two wheel spin states:** refuted. It adds a ~140 Hz stiff mode and changes no steady value.

Uncertain / not found: Sodi rental wall thicknesses; any measured axle torsion; the TKART "the axle" article (blocked); the Polimi hub thesis (blocked); kart tyre longitudinal-stiffness measurements (not searched in depth).

Sources: [Sodi Australasia RT8](https://www.sodirentalkarts.com.au/?view=article&id=56%3Asodi-rt8&catid=12), [Sodi SR5 rental](https://www.sodikart.com/en-gb/karts/rental/sr5-30.html), [Sodi SR5 manual (racing, 2008)](https://www.eccarburetors.com/assets/images/Sodi-Kart-SR5-Manual.pdf), [OTK setup guide](https://forums.kartpulse.com/uploads/short-url/r31B3z0cApoR43teuMisMgqxLzq.pdf), [CRG / SSC setup manual](https://nhka.net/wp-content/uploads/2018/02/crg-setup-guide.pdf), [Comet: Axle](https://cometkartsales.com/blogs/news/axle-not-just-a-singer-in-a-rock-band), [KartSportNews: Kartech grade](https://www.kartsportnews.com/2026/03/07/additional-axle-grade/), [KartPulse axle thread](https://forums.kartpulse.com/t/do-different-stiffness-axles-do-anything/986), [KRP axle chart](https://forum.kartracing-pro.com/index.php?topic=2555.0), [Chassis cornering dynamics](https://copper-pike-6n4z.squarespace.com/chassis-cornering-dynamics), [Horváth & Zelei 2024](https://real.mtak.hu/209612/1/article-p66.pdf), [Mikler et al. 2019](https://radar.brookes.ac.uk/radar/file/3d8f925a-d74b-4a82-9d13-645f1710b192/1/IDETC2019-98112.pdf), [fastest-lap kart XML](https://github.com/juanmanzanero/fastest-lap) (0660208, roberto-lot-kart-2016.xml), [Itaka Tekneex Ø50](https://www.itakashop.com/gb/kart-shafts-and-woodruff-keys/2984-hollow-shafts-diameter-50.html).
