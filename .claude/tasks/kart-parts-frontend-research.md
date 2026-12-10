# Kart front end as a part: caster jacking + camber with lock (research, 2026-12-10)

Research and report only. Nothing in the repo was changed. The "calc" numbers come from a throwaway Python calc in the scratchpad
(`frontcalc/geo.py`, `frontcalc/jack.py`): exact Rodrigues rotation about the kingpin axis plus four-corner warp statics.
Hand check: hairpin, set R + frame 120 N·m/°: 2e/t_f = 0.0171 rad, compliance 1.97e-4 rad/N·m, so M = 87 N·m and the rear gets 74 N. That matches the table.

## 1. Values and sources

| Item | Value | Source | Confidence |
|---|---|---|---|
| Caster, racing (OTK Racer 401 RR) | kingpin support welded at **16.9°**; a 20-hole eccentric bush adjusts caster + camber | Semerano 2025, PoliTo MSc thesis (measured on the chassis) | measured (weld angle; the angle to the ground depends on ride height) |
| Caster, racing (Tecnokart) | adjustable 10–28°, **18° dry / 23° wet** recommended; "real caster depends on axle heights and tyres" | Tecnokart owner's manual (search snippet; PDF blocked) | maker (snippet only) |
| Caster / KPI, kart in a paper | caster **14°**, KPI **13°**, camber 0 | Mikler et al. 2019, IDETC2019-98112, Table 1 (read) | paper (an ADAMS model of a measured kart) |
| KPI, CRG | spindle **10.5° (C) / 11° (D)** "relative to 90°" = KPI | KartPulse, quoting the '23 CRG catalogue | forum |
| KPI, general | 10–12° | kartbuilding.net (in the Ackermann file) | forum |
| Caster, rental (Sodi SR5 / RT8 / RT10 / RSX2, RiMO, OTL) | **no data**. The only SR5 manual found (MAN027.002, 2008) is Sodi's RACING SR5 (Rotax / ICA tyre table). It gives eccentric OFFSETS only ("standard: 1° eccentric, high caster"), no base angle, and says "some negative camber generally improves the performances" | eccarburetors.com PDF (read) | maker, wrong model for us |
| Spindle lever s (kingpin axis → wheel centre) | **no published value**. Stub shafts are 70–125 mm long (Ø17 / Ø25), front hubs 95 mm. I estimate s ≈ 0.10–0.18 m | vendor listings (cometkartsales, kartshop) | estimate |
| Steer-induced hub travel, fastest-lap kart | `beta-steering` **±0.058 m/rad** per front wheel (left −, right +). It is applied as an antisymmetric hub offset (axle_car_6dof.hpp:133) | fastest-lap 0660208, roberto-lot-kart-2016.xml + rental-kart.xml (same β) | data file; its origin (Lot & Dal Bianco 2016) is behind Cloudflare and was not read |
| Front / rear tyre radial stiffness | **64.5 / 61.3 kN/m** (the brief's "front 61.3" is the REAR) | fastest-lap XML | data file |
| Front / rear "chassis" stiffness (in series with the tyre) | **17.7 / 60.0 kN/m** per corner | fastest-lap XML | data file (meaning: frame + axle compliance) |
| Tyre radial stiffness, Mikler | 150 / 200 kN/m | Mikler 2019 Table 1 | paper |
| Frame torsion | 120 N·m/° (one frame) | Horváth & Zelei 2024 (in step-out.md) | measured. Rental frames: **no data** |
| Front-wheel lock, rental | **no data** (ours 32° mean = inner 42 / outer 25.6 at 100 % Ackermann; SR5 wheel ±90°) | Ackermann research | estimate |
| Kart tyre camber terms (pDy3, pKy3, pVy3, pHy3, pEy4) | **none**: fastest-lap's kart file has NO camber terms, and tyre.ts uses none | XML (read) | - |
| Kart tyre camber test data | **no data found** (searched Vega / LeCont / MG, kart MF / TIR files, flat-track) | - | - |
| Camber thrust size | "≈ 1/5 of the cornering force from an equal slip angle for a BIAS-ply tyre, less for radial" | Wong, Theory of Ground Vehicles ch. 1 (Wiley excerpt, snippet) | textbook, car tyres |
| Bias vs radial | bias (stiffer sidewall) → more camber stiffness | French, citing Milliken RCVD p. 47 | textbook (kart tyres are bias) |

## 2. Geometry: γ(δ) and wheel travel Δz(δ)

Closed forms (left wheel, δ + = toward its outboard, s = lever, x₀ = wheel-centre lead ahead of the axis; Milliken ch. 19 kind):
- Camber: γ ≈ asin(sin ν · sin δ) + sin σ · cos σ · (1 − cos δ). The caster term is ODD in δ, the KPI term is EVEN (positive both ways).
- Wheel-centre drop vs the chassis: Δz ≈ −s·sin ν·sin δ + x₀·sin σ·sin δ − s·sin σ·cos σ·(1 − cos δ), plus r(1 − cos γ) at the contact.
- The odd part (caster, + KPI × lead) pushes the inner wheel DOWN and lifts the outer: this is the diagonal jacking. The even KPI part
  lifts the whole front, which heave and pitch take up. It moves no load to first order.
- Sign: both front wheels lean INTO the turn (inner +γ = top outboard = toward the centre; outer −γ = top inboard). Caster dominates. KPI
  helps the inner wheel and takes from the outer.

Calc (exact), same δ on both wheels; antisym = (Δz_out,up + Δz_in,down)/2, in mm:

| Set (ν / σ / s) | δ | γ inner | γ outer | antisym e |
|---|---|---|---|---|
| R rental est. 14° / 11° / 0.12 m | 5 / 10 / 20 / 30° | +1.2 / +2.5 / +5.3 / +8.2 | −1.2 / −2.2 / −4.1 / −5.5 | 2.5 / 4.9 / 9.6 / 13.9 |
| K OTK-like 17° / 11° / 0.12 m | 5 / 10 / 20 / 30° | +1.5 / +3.0 / +6.2 / +9.6 | −1.4 / −2.7 / −5.1 / −6.9 | 3.0 / 6.0 / 11.7 / 16.8 |
| M Mikler 14° / 13° / 0.12 m | 5 / 10 / 20 / 30° | +1.2 / +2.5 / +5.4 / +8.4 | −1.1 / −2.2 / −3.9 / −5.2 | 2.5 / 4.9 / 9.5 / 13.7 |

- e scales as s; at s = 0.18 it is 1.5×. fastest-lap's β 0.058 m/rad equals s·sin ν = 0.058, i.e. s ≈ 0.24 m at 14°. That is longer than
  the hardware suggests, so the value may be fitted.
- At our Ackermann wheel angles: hairpin (inner 20.8 / outer 15.5) γ = +5.5…+6.5 / −3.3…−4.1°; fast corner (4.2 / 3.8) ≈ ±1°;
  full lock (42 / 25.6) +12 / −5°. This agrees with the Ackermann file (+5.7 / −4.5° at 20°, approximate).
- e is ∝ sin δ within 2 % up to 30°, so **the shape of today's `jackingTransfer` (∝ sin δ / sin wheelLock) is right**. Only its size is a tuned value.

## 3. Jacking from geometry vs `jacking` 0.5 / 0.75

The warp is a series spring: M = (2e / t_f) / (1/K_f + 1/K_r + 1/K_frame), with K_f = k_f·t_f²/2 and K_r = k_r·t_r²/2; rear transfer D_r = M / t_r
(our tracks 1.05 / 1.175). Rear transfer in N (Ackermann angles):

| Case (model 0.5 / 0.75) | geometry | fastest-lap tyres + its chassis springs | FL tyres + frame 120 N·m/° | FL tyres, rigid frame | Mikler tyres + frame 120 |
|---|---|---|---|---|---|
| hairpin 17.8° (192 / 288) | R s 0.12 | 82 | 74 | 281 | 88 |
| | K s 0.12 | 98 | 88 | 337 | 106 |
| | R s 0.18 | 123 | 112 | 425 | 133 |
| | FL β 0.058 | 167 | 151 | 575 | 181 |
| full lock 32° (333 / 500) | R s 0.12 | 147 | 133 | 507 | 159 |
| | K s 0.12 | 173 | 157 | 597 | 187 |
| | FL β 0.058 | **311** | 281 | 1072 | 337 |
| fast 4° (44 / 66) | R / FL β | 18 / 37 | 16 / 33 | 62 / 127 | 20 / 40 |

- The frame dominates: 120 N·m/° is about 5× softer in warp than the tyres. The rigid-frame column is an upper bound, not a real kart.
- fastest-lap's own parameters (β + its corner springs) give 311 N at full lock = **jacking ≈ 0.47**. Plausible hardware geometry
  (s 0.12–0.18) with a 120 N·m/° frame gives 133–204 N = **≈ 0.2–0.3**.
- **Verdict: the geometry supports ≈ 0.5 at most** (only with fastest-lap's long lever). It supports **0.2–0.3** with hardware-sized levers.
  It does **not support 0.75**, which needs a frame ~3–4× stiffer than the measured one. A rental frame may be stiffer, but there is **no data**.
- Caveat: Mikler's ADAMS run shows a larger shift (inner rear 350 → 75–125 N at 15°, 40 km/h), but that includes roll from lateral g and
  cannot be separated.

## 4. Tyre camber sensitivity

**a. MF 5.2.** fastest-lap's kart tyre has **no camber terms**: γ has no effect in its data, so there is no sign question there. For reference,
the MF 5.2 terms are:
- peak: μy = (pDy1 + pDy2·dfz)(1 − pDy3·γ²);
- stiffness: Ky·(1 − pKy3·|γ|);
- shifts: SHy += pHy3·γ, SVy = Fz·(pVy1 + pVy2·dfz + (pVy3 + pVy4·dfz)·γ);
- curvature: Ey·(1 − (pEy3 + pEy4·γ)·sgn α).

Signs follow the ISO / TYDEX wheel axes: γ + = top toward the tyre's +y (left). For a LEFT wheel, vehicle camber and γ agree; for a RIGHT
wheel they are opposite. MF 5.2's SVy camber shift stays at full slide; physically it should fade (brush model, Pacejka ch. 3, from
memory, not re-read). Don't copy it as is.

**b. Literature.** Nothing for kart tyres. Car tyres (Wong): camber thrust per degree ≈ 1/5 of the slip force per degree (bias).
The usual car result is that a lean into the turn helps up to an optimum of a few degrees and costs grip past it. The optimum and the
fall-off for a 10×4.50-5 kart front tyre: **no data**. Motorcycle and camber-car data (French, optimum ~40°) does not apply.

## 5. Hairpin (30 km/h, 17.8°) vs fast corner (60 km/h, ~4°)

- Camber: hairpin inner +5.5…6.5°, outer −3.3…4.1°; fast corner ±1°. The camber effect is ~25× larger (γ²) at the hairpin, so
  **it is speed-dependent by itself**.
- Fast corner: the front is near or below its peak (4.9°). With Wong's ratio, 1° of lean ≈ 0.2° of slip, i.e. **≈ +5 % front side force at
  the same slip**. The peak does not rise. So the front gets slightly sharper at speed (step-out direction).
- Hairpin: the fronts are past the peak, so camber thrust mostly fades while sliding (brush). What remains is the peak penalty 1 − c·γ²:
  - per wheel: −0.92 %·c on the inner wheel (5.5°) and −0.33 %·c on the outer;
  - the inner wheel carries the jacking load, so it weighs more;
  - example only: c = 5 rad⁻² gives about −3.5 % front-axle peak. c is unknown for kart tyres.
- Compared with today's levers: in 6c the rear lets go by 34–40°. Lowering jacking 0.75 → 0.3 takes the hairpin's rear transfer
  288 → ~115 N, which is a much bigger change than a few % of front peak.

## 6. Verdict

Robin's hypothesis has the right SHAPE but the wrong main lever, physically:
- Geometry: both front wheels lean INTO the turn (sourced kinematics). That is the grip-helping sign up to an optimum, so camber at
  big lock is not a clear "loss".
- It becomes a few-% push only if the kart tyre's optimum is below ~3–5°. That is unknown: no kart camber data exists in what I found.
- The physically backed effect that does matter at big lock is **caster jacking, and the geometry says ours is too big**:
  - measured frame + hardware lever → 0.2–0.3;
  - fastest-lap's own β → ≈ 0.47;
  - 0.75 is not supported.
- Less jacking frees the rear less at the hairpin (push), while roll lift still frees it at speed (step-out). That matches Robin's point 7.
  This is inference, not tested.

## 7. Modelling suggestion (SUGGESTION ONLY, nothing built)

`FrontEnd` part with these inputs:
- casterDeg ν, kingpinDeg σ, spindleMeters s, spindleLeadMeters x₀ (default 0), wheelLock, ackermann share;
- frame part: warpStiffnessNmPerDeg;
- tyre part: radial stiffness front / rear;
- tyre part, optional: camberPeakLoss c, camberThrustRatio (≈ 0.2 bias, Wong).

kartConstants (once):
- warp compliance C = 1/K_f + 1/K_r + 1/K_frame;
- optional tables γ(δ) and Δz(δ) per 0.25° (Rodrigues), or the closed forms above;
- a derived `jacking` (= D_r at wheelLock ÷ static rear wheel load), to print and compare with 0.5 / 0.75.

Per substep:
- from each front wheel's own angle (already in frontWheels), e = (Δz_out,up + Δz_in,down)/2;
- then D_f = 2e / t_f / C / t_f and D_r = D_f·t_f / t_r, feeding today's `jackingTransfer` result (same API, no tuned factor);
- camber per wheel → frontKartTyre: peak × (1 − c·γ²), plus camber thrust ≈ ratio·Ky·γ that fades as the slip passes the peak.

Test order:
1. Geometry jacking alone: ν 14 / 17, s 0.12 / 0.18, frame 120 / 360 N·m/°. Check the hairpin, the T7 countersteer, overspeed, H1 / L2.
2. Camber with c = 0 / 3 / 6 / 10 as a SWEEP. c stays a tuned stand-in until kart tyre data exists, so camber doesn't remove tuning, it moves it.
3. Rental frame stiffness and rental caster are the two missing measurements. One digital caster gauge on a Torslanda kart would settle ν.

Sources: fastest-lap github.com/juanmanzanero/fastest-lap @0660208 (database/vehicles/kart/*.xml, src/core/chassis/axle_car_6dof.hpp);
[Mikler 2019](https://radar.brookes.ac.uk/radar/file/3d8f925a-d74b-4a82-9d13-645f1710b192/1/IDETC2019-98112.pdf);
[Semerano 2025 OTK thesis](https://webthesis.biblio.polito.it/34676/1/tesi.pdf);
[Sodi SR5 manual 2008](https://www.eccarburetors.com/assets/images/Sodi-Kart-SR5-Manual.pdf);
[KartPulse caster across brands](https://forums.kartpulse.com/t/comparing-caster-across-kart-brands-standard-caster-angle/6854);
[Tecnokart manual](https://www.tecnokart.com/10/files/owners_manual.pdf);
[Wong ch. 1 excerpt](https://catalogimages.wiley.com/images/db/pdf/9780470170380.excerpt.pdf);
[French, Camber car](https://www.zonagravedad.com/images/Carrilanas/Camber_Car_Design_Dynamics.pdf);
[Eng-Tips MF terms](https://eng-tips.com/threads/pacejka-coefficents-for-lateral-dynamics.348016);
[Horváth & Zelei 2024](https://real.mtak.hu/209612/1/article-p66.pdf);
[Lot & Dal Bianco 2016](https://eprints.soton.ac.uk/385883/) and [Dal Bianco thesis](https://research.unipd.it/retrieve/e14fb26f-deea-3de1-e053-1705fe0ac030/Dal_Bianco_Nicola_tesi.pdf): blocked, not read.
