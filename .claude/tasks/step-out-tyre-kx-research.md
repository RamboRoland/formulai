# Kart rear tyre: longitudinal slip stiffness Cκ, straight and in combined slip (2026-12-10)

Research only, no repo changes. FACT = a source says it; CALC = my arithmetic (throwaway
`scratchpad/calc/kx.py`, a copy of tyre.ts's TMeasy + the MF 5.2 Gxα); INFER = my reading.

## 1. Values found

| Tyre | Cκ / Fz (at load) | Combined rBx1 / rCx1 | Source | Confidence |
|---|---|---|---|---|
| fastest-lap kart rear (MF 5.2) | pKx1 20 at Fz0 896 N; CALC 27 / 25 / 22.4 / 20 / 18 at 300 / 450 / 667 / 896 / 1100 N (pKx2 1, pKx3 −0.5) | 14 / 1.0 ("not 100 % sure") | roberto-lot-kart-2016.xml, unchanged since the first commit a317e15 (2021-11-26) | origin unknown (see 2) |
| Generic car 205/60R15 (TNO / Pacejka-book sample) | PKX1 21.69 at 4000 N | RBX1 12.53, RBX2 9.53, RCX1 1.02 | the same .tir is reused in TAD_Sim and in MathWorks' "fsae190_50R10" (its header: "generic … no other parameters adjusted") | paper fit of a real car tyre; NOT an FSAE tyre |
| Motorcycle 160/70 (Sharp, Evangelou & Limebeer 2004) | pKx1 25.9 | 13.48 / 1.12 | MBS Dynamics 12:251–283, Tables I–III (via a code copy, jgengine motorcycleTire.ts) | paper fit to measured data; read second-hand |
| FSAE Hoosier R25B 16x7.5-10, 12 psi (Stackpole fit, TTC Round 8) | PKX1 55.1 at 654 N | 8.15 / 1.12 | LonghornRacingElectric simulation_toolkit .tir | measured (TTC rig) but belt surface: PDX1 2.6 |
| FSAE Hoosier 16x7.5-10 LC0 (TTC) | PKX1 38.9 at 1096 N | fit degenerate (RCX1 78) | romans14/mia .tir | measured, belt; PDX1 2.16 |
| FSAE Hoosier 18x7.5-10 R25B (TTC) | PKX1 51.2 at 1097 N | fit degenerate (RBX1 210) | romans14/mia .tir | measured, belt; PDX1 2.9 |
| Chrono "GoKart" tyre | pkx1 23.2 | 13.3 / 1.0 | wa_simulator_data GoKart_Pac02Tire.json | NOT a kart tyre: R 0.328 m, Fz0 4700 N, "from ADAMS/Car TIR" = a car tyre |
| Kart tyres (10x4.50-5, 11x7.10-5; MG, Vega, LeCont, Mojo, rental compounds) | **no data** | **no data** | searched: papers, theses, GitHub .tir / MF files | — |

- FACT: car-tyre Cκ/Fz ≈ 20–26 in these fits (car 21.7, motorcycle 25.9). Your "15–30" range holds for
  road tyres. FSAE 10" racing slicks measured on the TTC belt: **39–55**. On that surface μ is 2.2–2.9,
  and teams scale μ down for the road (a forum convention, not checked). The stiffness is not normally scaled.
  The slip ratio definition (loaded vs effective radius) affects the TTC Kx (Round-9 run guide).
- INFER: small racing slicks are STIFFER per N than road tyres, not softer. A kart slick could sit nearer
  FSAE than a car tyre. Rental bias-ply hard compounds: nothing found either way.

## 2. Where the fastest-lap kart coefficients come from

- FACT: the XML cites only eprints.soton.ac.uk/385883 (Lot & Dal Bianco, "Lap time optimisation of a
  racing go-kart", Vehicle System Dynamics 54(2), 2016). Two comments: `pKy1 … I have changed its sign`
  (front and rear) and `rCx1 … not 100% sure`. The file has had the same values since the repo's first commit. The
  model's derivation (`docs/models/lot2015-kart.m`) has no tyre values.
- INFER: the sign flip means TNO/ISO MF signs (pKy1 < 0) were copied by hand from a coefficient
  table, so the values are transcribed from the paper, not fitted by fastest-lap. The doubt about rCx1 is a reading doubt.
- FACT (abstract): "geometrical and mechanical characteristics of a real kart were measured by a lab
  test". Whether that covered the TYRES is **unknown**: the PDF is 403 on Southampton, Semantic Scholar
  and the Padova theses. Peak μx 0.9 vs μy 1.5 on the same tyre looks odd for a measurement (INFER).
  **Status: transcribed from the paper; measured, fitted or borrowed is not known.**

## 3. Why TMeasy's slope is 32–36·Fz: our scaling, not the data

- CALC: tyre.ts uses dFx0 = Dy·Bx·pCx1 = (gripG/pDx1)·Kx_fastestlap = 1.61 × 22.4 = **36·Fz at 667 N**
  (the 270cc's static rear wheel). It is 32·Fz only at Fz0 896 N.
- FACT (MF 5.2 equations): Kx = Fz·(pKx1 + pKx2·dfz)·e^(pKx3·dfz)·λKx and Bx = Kx/(Cx·Dx). Raising the
  peak (λμx, or our Dy) leaves Kx unchanged, and B drops. Brush model (Pacejka ch. 3): Cκ = 2·c_px·a²,
  which has no μ in it.
- INFER: holding B and raising D (μx 0.9 → 1.45, braking-strength.md 1) multiplies the stiffness by
  1.61. That is not MF-consistent. The fastest-lap tyre's own stiffness at 667 N is **22.4·Fz**.
- Catch (CALC): TMeasy needs dFx0 ≥ 2·FxM/sxM. With FxM 1.45·Fz and sxM 0.107, dFx0 ≥ 27·Fz. A
  physical 22·Fz therefore needs the peak κ to move out, consistently. MF with B = Kx/(C·D) puts it at 0.107 × 1.61 ≈ **0.17**;
  the brush model gives 3μFz/Cκ ≈ 0.19. No kart κ_peak data exists. This changes lock timing and the braking suite.

## 4. Combined slip: how much Cκ drops near the lateral peak

MF 5.2 (fastest-lap form): Fx = Gxα·Fx0, Gxα = cos(rCx1·atan(rBx1·tan α)) (rBx2 only matters away
from κ = 0). At κ ≈ 0, dFx/dκ = Gxα·Cκ. CALC:

| Gxα at α = | 2° | 3° | 4° | 5° | 6° | 8° |
|---|---|---|---|---|---|---|
| fastest-lap kart (14 / 1.0) | 0.90 | 0.81 | 0.72 | 0.63 | 0.56 | 0.45 |
| car 205/60R15 (12.5 / 1.02) | 0.91 | 0.83 | 0.74 | 0.66 | 0.59 | 0.48 |
| motorcycle 160/70 (13.5 / 1.12) | 0.88 | 0.77 | 0.66 | 0.56 | 0.48 | 0.35 |
| FSAE R25B TTC (8.15 / 1.12) | 0.95 | 0.90 | 0.84 | 0.77 | 0.70 | 0.58 |

Effective Cκ/Fz, 270cc rear wheel at 667 N, κ ≈ 0 (CALC):

| α | 0° | 2° | 3° | 4° | 5° | 6° | 8° |
|---|---|---|---|---|---|---|---|
| MF, fastest-lap Kx 22.4 × Gxα (MF-consistent) | 22.4 | 20.1 | 18.1 | 16.0 | 14.2 | 12.6 | 10.2 |
| our TMeasy (μ-scaled, 36 straight; Fy/Dy in brackets) | 36.1 | 28.0 (0.70) | 23.5 (0.88) | 19.3 (0.97) | 15.9 (1.00) | 13.2 | 9.9 |
| our TMeasy on the gas, κ0 = 0.03 | 22.0 | 20.4 | 18.3 | 15.9 | 13.6 | 11.9 | 9.3 |

- CALC: TMeasy's combined slope at κ = 0 equals the LATERAL secant Fy/tan α × ŝy/ŝx. So it falls with α as
  fast as the side force saturates. Our rear peaks at α ≈ 5° (fastest-lap Fy0 peak 5.1–5.9°).
- INFER: an effective Cκ/Fz ≈ 10 is reached only at α ≈ 8° (both models), i.e. a rear past its lateral peak.
  At the peak (5–6°) it is 13–16. In a pushing steady corner (rear α 2–3°, Fy/Dy 0.7–0.9) it is 18–28 (TMeasy)
  or 18–20 (MF-consistent). That fits the per-wheel experiment's ~3.2× at the spool's operating point.
  **10 is plausible for a sliding / near-peak rear, not for a steady push corner.**

## 5. Load, pressure, relaxation

- Load: fastest-lap Kx ∝ Fz^0.69 over 300–1100 N (CALC from pKx3 −0.5). The TTC fits agree (pKx3 −0.16
  to −0.71). The car sample is near-proportional. INFER: the light inner rear is stiffer PER N than the outer. With one ω,
  the spool force = harmonic mean 2·Ko·Ki/(Ko+Ki)·δ (CALC). For K ∝ Fz that is exactly Milliken's 1 − u².
  With Fz^0.7 it is 0.84 instead of 0.75 at u = 0.5, so the spool fades more slowly with lift.
- Pressure: MF 6.1 PPX1/PPX2 (car −0.35 / 0.38; TTC LC0 −0.56 / −0.44): lower pressure raises Kx (a
  longer patch), e.g. +9 % at −20 % (LC0). Kart pressures (0.6–1.0 bar): **no data**. Small radius: no
  direct data. Brush model: Cκ ∝ patch length².
- Relaxation: Pacejka's rule of thumb is σ ≈ the wheel radius (Wikipedia, quoting Pacejka). Car lateral σ is 0.12–0.45 m.
  Longitudinal kart: **no data**. INFER σκ ≈ 0.1–0.2 m → 7–13 ms at 15 m/s. That is too fast to matter for the spool.

## 6. Conclusion

- Straight-line 32–36·Fz: **not clearly unphysical.** It is above road tyres (20–26) and below FSAE slicks
  on the TTC belt (39–55). But it is **not what our source says**: fastest-lap gives 22.4 at 667 N, and the
  extra 1.61× comes from our μx 0.9 → 1.45 scaling, which MF and the brush model say should not touch the stiffness.
- Cκ/Fz ≈ 10 (effective, cornering): supported **only** for a rear at or past its lateral peak (α ≈ 7–8°).
  At typical steady-corner rear slip (2–5°), both the MF weighting and TMeasy give 14–28. So 10 is a tuned
  value that bundles something else (a pushing kart's stability, our front tyre, or unmodelled frame give).
  It is not a tyre number. I could not tell which.
- For a per-wheel rear that does not over-stiffen the spool (options, none tested):
  1. **Unscale the stiffness (best supported):** dFx0 = fastest-lap's Kx (22·Fz), not × gripG/pDx1, and let sxM
     follow (≈ 0.17). That gives 0.62× everywhere, about 2× today's 10 in a steady corner. Side effect: braking / lock behaviour.
  2. Keep TMeasy (its combined drop is already about MF's). Do not add Gxα on top: that would double-count.
  3. Use the MF 5.2 Gxα with an MF-consistent base. Same numbers as 1, but a different tyre model for the rear.
  4. Keep the analytic spool but derive axleStiffness = Kx·Gxα(α_rear) from the tyre, instead of the constant 10.
  Each one must still be judged by the braking suite. None of them reaches 10 in a push corner without tuning.

Sources: [fastest-lap](https://github.com/juanmanzanero/fastest-lap) (roberto-lot-kart-2016.xml, a317e15 / 0660208),
[Lot & Dal Bianco 2016](https://www.researchgate.net/publication/288685571_Lap_time_optimisation_of_a_racing_go-kart) (abstract only),
[LHR R25B .tir](https://github.com/LonghornRacingElectric/simulation_toolkit), [mia Hoosier .tir](https://github.com/romans14/mia),
[MathWorks generic .tir](https://github.com/mathworks/Simscape-Vehicle-Templates), [TAD_Sim TNO 205/60R15](https://github.com/Tencent/TAD_Sim),
[Chrono GoKart json](https://github.com/WisconsinAutonomous/wa_simulator_data), [jgengine motorcycleTire.ts (Sharp 2004 tables)](https://github.com/Noisemaker111/jgengine),
[TTC Round 9 run guide notes](https://uen.pressbooks.pub/range26i1/?p=797), [Relaxation length](https://en.wikipedia.org/wiki/Relaxation_length).
