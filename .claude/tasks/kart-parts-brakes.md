# Kart parts, first part: the brakes (plan, 2026-12-10)

Robin 2026-12-10: "I want to start with the kart part work with all stuff to B"
(B = the whole brake part: hydraulics + pad friction from temperature and disc
speed + heating / cooling + fade). Decisions:
- Branch: CONTINUE on `feat/diagonal-jacking` (worktree `~/Projects/formulai-step-out`).
- Brake strength: FULL HYDRAULICS ("can we make a good calc for full hydraulics?").
- Start temperature: WORKING temperature at spawn / restart (like fresh tyres).
- Robin 2026-12-10: "we will have new brakes all the time, no wear atm. they will be in good working temp and then become higher from that. no warm-up of the brakes" → new pads + discs always (no wear, no glazing); start at good working temperature; the temperature can only RISE from there (heat build-up / fade over a stint); never a cold-brake phase.

Why: today's brake = `pedal × brakeDeceleration / 3.6 × m` (`Car.ts:318`, all
karts 35 km/h/s, Centralen 40) — a fixed share of the kart's weight, flat in
speed and heat. Robin: you brake hard at speed and ease off as it slows; pads
grip more as the disc slows / heats ("it has to do all with friction"); no
static values — it must come out of the parts. Background:
`torslanda-270cc-reference.md` (lock pedal flat vs speed, Stribeck test),
research reports this session (pad μ vs speed ~ +5 % at 20 vs 80 km/h; μ vs
temperature far larger; no kart data).

## The part

```
Brakes (per kart class, from its parts):
  master cylinder Ø, caliper pistons (count, Ø), pad mean radius,
  pedal lever ratio, disc (Ø, thickness, mass, material), pad compound
Driver: max foot force (pedal 1.0)
Per substep:
  clamp = pedal × footForceMax × pedalRatio × (pistonArea / masterArea)
  torque = 2 faces × μ(T, disc speed) × clamp × padRadius     → rearAxle.spinStep
  T += (torque × ω × shareIntoDisc − h(v) × A × (T − Tair) − radiation) × dt / (m × c)
```
Everything but μ and T is constant per kart class (kartConstants). μ(T) =
μ_ref × f(T) (compound curve), × g(disc speed) (Stribeck, ~+5 % at 20 vs 80).

## Steps (each: Robin verifies before the next)

- [x] 1. Research + paper calc (no code):
  - Sodi rental brake (TEKNEEX F15: master Ø19, 2 × Ø25 pistons, Ø175 vented —
    sourced, model not tied), OTK / Rotax rear brake for the Racingkart, the
    pedal lever ratio, a driver's max brake-pedal force (ergonomics studies),
    pad μ_ref + pad mean radius, Limpert's cooling constants (CHECK the book,
    the earlier values were from memory), heat partition.
  - Paper check (270cc): full pedal torque vs today (35 km/h/s → ~329 N·m at
    the axle) and vs the lock point (~0.66 pedal ≈ 220 N·m). First rough
    numbers (μ 0.4, r 75 mm, Ø19 / Ø25): 329 N·m needs ~110 bar ≈ 3.2 kN on
    the master cylinder ≈ 630 N foot force at a 5:1 pedal — plausible.
  - Per kart: the inputs, each marked sourced / estimate.
- [x] 2. Build on a COPY of the branch (not the worktree): a `brakes` part
  (`physics/brakes.ts` + per-kart values), the temperature state on Car
  (reset → working temperature), brakeLock / brakeTable / handling.braking
  through the part, reverse braking through it too. ESTIMATES marked in code.
- [x] 3. Measure vs the branch: physics-trace (the identical-at-reference
  check: what differs and why), lock pedal vs speed, Robin's ease-off stop,
  hairpin trail brake, braking suite (`--compare`), step-out suite, Torslanda
  laps, disc temperature over 10 laps (heat-up, settle, fade with repeated
  hard stops).
- [x] 4. Robin decides → onto the branch (commit as Robin, no merge). Docs:
  `.personal/CLAUDE.md` (Car Physics: brakes), `SYMBOLS.md`, `kart-parts.md`.
  GameState: brake temperature only if Robin wants agents to see it (the
  physics acts on it).

## Open questions (for Robin, when they matter)
- Fade: what pads do the Torslanda rental karts run? (OEM "red" Sodi pads?)
- Should agents see brake temperature in GameState?
- Hot brakes across a restart: keep the temperature (realistic) or reset to
  working temperature (decided: reset, like fresh tyres)?

## Results

### Step 1 (2026-12-10, research + paper calc; scratch `scratchpad/brakes/calc/paper.py`, `temp.py`)
- TEKNEEX F15 (Ø19 master, 2 × Ø25 pistons, Ø175 vented) is on Sodi's RACING karts (Furia 950, Sigma), NOT tied to a rental kart. SR5 page: "Fast Clips braking system" + "Anti Gas/Brake system: prevents the driver to accelerate and to brake at the same time" (sodikart.com/en-gb/karts/rental/sr5-30.html) — the game lets gas + brake act together today.
- Kart pad μ ≈ 0.25 (PAGID 2022 catalogue pp. 49–50, maker-measured on a kart: K1 0.23 @100–200 °C, 0.26 @350–450, 0.25 to 700; K2 0.25 → 0.30 @400–500 → 0.28). FLAT: temperature moves μ ±10 %; no big fade.
- Racingkart OTK BSD: caliper 2 × Ø34.5 (one per side), pump 2 × Ø13 pistons, disc 206 × 16 (sourced listings / Kosmic page). AiM Lonato 2008 (Birel, pressure sensor): good stops < 40 bar, rear locks > 45 bar.
- Driver foot force (seated car drivers, Mortimer 1970, HSRI HuF-6): 5th pct 592 N, median 1241 N. Kart pedal ratio: no data (2–3:1 forum, cars 4–7:1).
- Paper check 270cc (estimates: 2 × Ø25 per side, μ 0.30, pad r 72 mm, pedal 3:1): lock ≈ 51 bar ≈ 480 N foot; today's full pedal ≈ 78 bar ≈ 730 N — plausible. Racingkart locks at 28–33 bar ≈ 120–300 N foot (matches AiM's order).
- Disc temperature 270cc Torslanda (lumped, estimates; Limpert laminar h second-hand ±30 %, ×2 vented, ε 0.55–0.85, 0.9 into disc): ~99 kJ / lap; vented 0.8–1.2 kg → lap 1 peak 125–160 °C, lap 10 band 175–255 °C (solid: 310–410 °C). With PAGID-like pads μ moves ~10 % over that.
- Inferred: the heat part gives small, real variation, not the within-stop ease-off. Unknown: the SR5 / RT8 / RT10 / RSX2 brake hardware, red-pad μ, pedal ratio, kart foot force, Limpert's primary constants, real kart disc temperatures.

### Brake temperature in practice (2026-12-10, research; new brakes, start warm, heat only rises)
- Only on-track measurement found: Vroomkart 2016 (FA kart, Viterbo, IR on the rear disc + logger): rear-only braking 139–172 °C, "hasn't gone over 180 °C" (https://www.vroomkart.com/news/26869/hand-brake-yes-or-no). Matches our lumped estimate's low end.
- Kart fade / soft pedal reports trace to FAULTS (dragging brake, slipped axle, old fluid, seals), not normal heat (kartpulse forum, consistent; OTK's Zambos: "the pedal never faded"). Excluded by the new-brakes rule.
- Within one stop: no kart source for a bite change from pad heat or speed; coaching's ease-off = grip / weight transfer / rotation.
- Rental karts: no data at all.
- Verdict: normal heat moves μ ≤ ±10 % (PAGID) at 140–260 °C → too small for lap time, lock-up or feel, smaller than the hydraulic uncertainties. A temperature model is NOT worth building now (optional + small if ever).

### Decisions after step 1 (Robin 2026-12-10)
- Build the FULL part, temperature included (despite the ±10 % research verdict).
- Pedal 1.0 = the DRIVER's max foot force, the same in every kart (physically real: the Racingkart locks with a light foot). Agents' pedal meaning changes per kart → docs/agent-protocol.md.
- Sodi anti gas/brake system: on the list as its own change (rental karts: braking cuts the gas).
- Also started: the bot steering-smoothness check ("turn once").

### Step 2 spec (Robin 2026-12-10: values OK "if that's reasonable"; temperature "a little below working temp, like when you have driven some laps"; GameState: not now)
- Pedal 1.0 = foot 800 N (estimate) × pedal ratio 3 (estimate) on the master cylinder.
- Rental (270cc / 390cc / Centralen): master Ø19, caliper 2 × Ø25 PER SIDE (layout estimate; F15 values borrowed from Sodi's racing karts), pad mean radius 0.072 m, disc Ø175 vented 1.0 kg.
- Racingkart (OTK BSD): master 2 × Ø13 acting together (estimate: ≡ Ø18.4), caliper 1 × Ø34.5 per side, pad radius 0.085 m, disc 206 × 16 vented 1.3 kg.
- μ(T): PAGID K1 (maker, kart): 0.23 at 100–200 °C, 0.26 at 350–450, 0.25 at 700 (linear between, held beyond). × Stribeck on the rubbing speed (ω × pad radius): +5 % at the 20 km/h-equivalent vs 80 (estimate, centre of the 0–10 % data range).
- Disc temperature (lumped): heat in = 0.9 × brake torque × ω; out = h·A·(T − 20 °C) + ε·σ·A·(T⁴ − T_air⁴); h = 0.70·(k/D)·Re^0.55 (Limpert, second-hand ±30 %), Re = v·D/ν, k 0.026, ν 1.5e-5, × 2 vented; A = two annular faces; ε 0.7; cast iron c 480 J/kg·K.
- Start AND floor = 140 °C (the low end of the measured 139–172 °C band, Vroomkart 2016 = "warm after some laps", a little below working temp). Reset (restart / new stage / join) → 140 °C. Never below it.
- Replaces brakeDeceleration (forward slide, reverse braking, brakeLock / brakeTable / handling.braking derive from the part at 140 °C).
- Not in GameState (now).

### Step 2/3 result (2026-12-10, copy `scratchpad/candidates/brakes`, baseline `brakes-base`, outputs `brakes-out/`; not on the branch)
- Built: physics/brakes.ts (clamp, PAGID K1 μ(T), Stribeck 1 + 0.108·e^(−v/5.5 m/s) on the rubbing speed = +5 % at 20 vs 80 km/h, torque, Limpert convection + radiation, temperature step), gokarts/sodiRentalBrakes.ts, Car / kartConstants / rearAxle (lockingBrake from the full-pedal torque; brakeLock = lowest lock pedal 5 km/h → top) / SYMBOLS / 4 kart files; laptimes + sensitivity scripts. tsc clean (server + app). Wiring check: old force through the new path = bit-identical (270cc, Racingkart).
- Full pedal torque: rental 279 N·m (was 329; Centralen 282 vs 430), Racingkart 334 (was 221). brakeLock 270cc 0.654 → 0.734, 390cc 0.649 → 0.795, Centralen 0.396 → 0.574, Racingkart 0.598 → 0.398 (36 bar, AiM "locks > 45 bar" order).
- Lock pedal now falls 14 % from 80 → 20 km/h (was 9 %); a full stop at the old flat limit now locks near the END of the stop (Stribeck).
- Suites: braking 84/6/29 → 86/5/28, no worse rows; step-out counts identical. Laps ±0.04 s (270cc 60.27 flying). Hairpin +10 % trail brake: crash in both.
- Disc temperature: 270cc settles lap 4 at 158–222 °C; Racingkart 301–354 °C after 10 laps, still +2 °C / lap (measured kart disc: 139–172 °C). 10 hard stops: no runaway; hot discs LOCK at the cold limit pedal (μ rises with T).
- Flags: (1) PAGID K1 μ rises 0.23 → 0.26 (200 → 350 °C): hotter = more bite, no fade; (2) Racingkart disc too hot vs the one measurement; (3) 390cc barely locks at speed (0.944 pedal = 755 N at 80 km/h; full pedal 0.74 g).

### Decisions on the flags (Robin 2026-12-10)
1. "i want ofc with fade" → a pad μ(T) curve WITH fade (sourced curve needed; research first).
2. "yes" → find Limpert's original cooling constants; if they don't fix it, calibrate cooling to Vroomkart 2016 (139–172 °C), marked as calibrated on one measurement.
3. "no docs for this?" → no source found so far for the RT8 / RT10 (or SR5) brake hardware; the F15 values are borrowed. Targeted search offered. Robin: "either way we will use a real disk" → the 390cc gets REAL, sourced brake hardware: the RT8 / RT10's own if found, else a real catalogue kart brake (disc + caliper + master) that fits a heavy rental kart — no invented values.

### Research: fade + Limpert (2026-12-10, agent report)
- Kart pad with fade, maker data: Ferodo Kart Attack KA (organic racing), Ferodo KART catalogue 2026 p. 5 chart (https://www.ferodoracing.com/catalogues-brochures/download/4/kart-brake-pads): μ 0.39 at 50–150 °C, ~0.40 @200, 0.41–0.42 @250–300, peak ~0.43 @330–350, 0.41 @400 (chart ends; read off the image ±0.01; temperature location not stated). Ferodo KS (sintered): rises 0.49 → 0.57, no fade. No other kart maker μ–T chart found (OTK, CRG, Kartech, Birel, Sodi).
- Strong fade, lab only: Bellini et al., Materials 17 (2024) 189, Fig. 7 (pad type unknown, lab rig): 0.4 @100 → peak 0.62 @175 → ~0.2 @300–350. Verma et al. 2021 (PMC8509441): NAO drops to ~0.1 in high-speed stops; low-steel recovers within 10 stops. SAE J866 codes: "hot" μ 149–343 °C; NAO fade range 150–400 °C (SAE 2013-26-0081 abstract).
- Sodi OEM pads: SR5 manual MAN027.002 p. 30: "Racing (Origin brake pads) PC0351.032" and "Ceramics PC0351.030"; no compound or μ. Nothing for RT8 / RT10.
- Limpert: book + SAE 751014 paywalled, not checked. Secondary: solid h = 0.70 (k/D) Re^0.55 (laminar), 0.04 (k/D) Re^0.8 (Re > 2.4e5); vented vane passage (laminar, Re < 1e4) h = 1.86 (Re·Pr)^(1/3) (d_h/l)^0.33 (k/d_h) (Patil & Chavan pp. 230–231). "×2 vented" = a reading of Limpert; vents = 50–60 % of the cooling at high speed, ~1/3 at low (Zedi 2018). Limpert's vented correlation −34 % vs CFD at 100 rad/s (Atkins 2021). No measured cooling time for a small disc.

### Research: Sodi rental brake hardware (2026-12-10, agent report; PDFs in scratchpad pdfs/, rimo/, fia/)
- RT8 / RT10 / SR5 rental / RSX2: NO public master Ø, pistons, disc, pedal ratio. RT8: "self adjusting hydraulic brakes from automotive technology" (sodirentalkarts.com.au). Fast Clips = pad quick-change, no sizes.
- Rental pads (dealers): RT8 / GT4 / GT5 / RX8 rear 81.0 × 62.5 × 16.0 mm, SINTER "Typ 205 Rental" (kart-schuette.de); "SODI Leihkart" 90 × 62 × 17 mm (kartstore.at). Much bigger than racing pads (48–66 mm).
- Nearest Sodi rental-range maker data: Sodi Sport "4-piston 18 mm calliper + 16 mm pump" (sodikart.com hydraulic-brake-system-44); no disc.
- RT10 GX390 = 159 kg dry (Sodi) vs our 177.6 kg (Genk full-tank rules) — not checked, separate.
- Traps: the online SR5 manual (MAN027.002) + Itakashop SR5 rear brake (master Ø16) = the 2008 RACING SR5. TEKNEEX F15 only on racing chassis.
- Complete real systems (maker / CIK forms): IPK RBS.V3 (master Ø19, 2 × Ø28, disc 195 × 17 vented, pad 58 × 30.5); OTK BWD (2 × Ø13 master, 2 × Ø34.5, disc 180 × 13 or 206 × 16.5 vented); Sodi TEKNEEX F8-F10 rear (Ø19 master, 4 × Ø20, disc 192 / 205 × 18 vented, pad ring r ≈ 82 / 88 mm); RiMO rental (discs 210 × 6 / 210 × 8 / 160 × 4, 4-piston self-adjusting, dual master; bores NOT published).
- Robin 2026-12-10 decisions: PAD = Ferodo Kart Attack KA (organic, the only real kart pad with fade) for all karts. 390cc brake: Robin asks Sodi / Karting Genk for the RT10 part numbers; until then the borrowed values stay.
- Only sure route: ask Sodi after-sales / Karting Genk for the RT10 rear caliper + disc part numbers; or Robin browses media.sodikart.com/media/explore/251 (blocked for the agent).

### Ferodo KA result (2026-12-10, copy `brakes`, outputs `brakes-out/`; PAGID K1 results kept in `brakes-out-k1/`)
- Pad FERODO_KA (rentals + Racingkart); above 400 °C the chart's fade continued to 0.31 @700 (estimate). Cooling unchanged (× 2 vented): Limpert's vane formula needs the vent airflow speed + vane sizes — no source for a kart disc. tsc clean.
- Full pedal 270cc 474 N·m (1.43 g), Racingkart 562 (2.53 g). brakeLock 270cc 0.433 (346 N foot, 37 bar), 390cc 0.469 (375 N), Centralen 0.338, Racingkart 0.234 (188 N, 21 bar — further from AiM's "locks > 45 bar" than K1's 36). 390cc weakness gone (full stop limit 0.451).
- Lock pedal 80 → 20 km/h: 270cc 0.518 → 0.446 (−14 %), as with K1. Ease-off = best constant (2.100 s).
- Braking suite vs base 86/5/28 (= K1), 0 worse, Racingkart P6 / P7 better. Step-out counts identical. Laps: 270cc 60.25 flying, Racingkart lap 1 53.03 (K1 53.35), Centralen 69.85.
- Disc: 270cc settles 163–226 °C (lap 4); the bot's 10-lap run now crashes at 0.95 (clean at 0.94). First read as the hot pad's extra bite — WRONG: with cooling × 8 (disc ≤ 183 °C, μ +2 %) it still crashes at 0.95 → cause unknown, to find. Racingkart 294–340 °C (still too hot vs 139–172).
- Fade: only in back-to-back stops with no rest: 270cc disc 466–665 °C → no more lock at the same pedal. With 20 s of gas between stops: settles 204–269 °C, every stop after the first LOCKS at the cold limit pedal (μ rises to 340 °C).

### Cooling calibration sweep (2026-12-10, Robin "yes"; VENTED_COOLING via env COOL on the copy, `brakes-out/cool-*.txt`)
- Racingkart @0.9 Torslanda, lap 10 band: × 2 294–338 | × 3 217–274 | × 4 162–220 | × 5 140–194 | × 6 140–185 | × 8 140–176 °C (target Vroomkart 139–172). The first stop from 140 °C alone reaches ~177–189 °C at any cooling (one stop's heat ÷ the 1.3 kg disc's heat capacity) → the peak can't fall below ~177 by cooling.
- 270cc @0.94 lap 10: × 4 140–189, × 8 140–183 °C.
- Needed ~× 8 (4 × our vented estimate) — large; disc mass (1.3 kg estimate), the bot's braking and the track (Torslanda vs Viterbo) may share the blame.
- Robin 2026-12-10 "yes" to B: no single × 8 calibration; cooling stays provisional (× 4–6) until the pedal-ratio / AiM / disc research is in — part of the gap may belong to the disc mass or braking estimates.

### The 270cc bot crash at 0.95 (2026-12-10, `scripts/_crash.ts`, `_crash2.ts` on the copies)
- Where: lap 5, H2 exit (line points ~740–760), right after the bot ran wide. Every lap at H2 the bot arrives ~4 km/h over its plan and runs 0.84–0.91 m OUTSIDE its line, front-limited (front at its peak slip 4.9°, grip 1.00), rear 0.92, no lock, brake off at that point.
- Same in the OLD physics (brakes-base): 0.84–0.88 m wide every lap, survives 10 laps; new physics: 0.87–0.89 m, crashes on lap 5 (also with cooling × 8, disc 140 °C → not the hot pad).
- Verdict: not a brake fault — the bot's 0.95 setting is at the edge at H2 in both; the new brake shifts the entry by millimetres. 0.94 is clean for 10 laps.

### Research: pedal ratio, AiM, pads, foot force (2026-12-10, agent report)
- AiM original found: "On-track sessions: Brake pressure sensor" 2008 (https://support.aimshop.com/donloads/on-track-session/Lonato.pdf): Birel ICA100 2007, brake system NOT stated, sensor location not stated (channel "PressFront"). Fig. 1: best deceleration ~0.95–1.05 g at ~8–28 bar; points > 45 bar at only 0.1–0.35 g (start of stops; AiM reads it as locking, may partly be GPS lag; no wheel-speed proof). Good stops peak < 40 bar; braking fades fast under 15 bar.
- → our Racingkart locking at ~21 bar is CONSISTENT with AiM's best-deceleration band (flag 3 dissolved). New observation: AiM's ICA kart reaches ~1.0 g; our Racingkart's lock limit is ~0.7 g straight (separate grip question).
- Pedal ratio: no maker / measured value (Rotax RM1 manual: 4 rod holes, lower = more force; many karts have a 2nd lever on the master cylinder). 3:1 stays unsourced.
- OTK BSD pad (Ferodo FDB3003KA, OE): 50 × 54.4 × 9 mm; mean radius not derivable without the mounting position.
- Foot force: no kart measurement; TKART "up to ~40–50 kg" (390–490 N) seen only in a snippet, unverified (403). 800 N unsourced.
- Disc mass: nothing new → the cooling gap can't be moved onto a sourced value.

### DECISION: no brake temperature (Robin 2026-12-10)
- Robin: "we will not give temps to Agent so have brakes at a constant optimal braking window". Pad μ = Ferodo KA 0.39 (its value at the measured kart disc band 139–172 °C; Robin picked it). No disc temperature, heating, cooling or fade; no cooling calibration needed. Stribeck (+5 % at 20 vs 80 km/h) stays (friction, not heat).
- Copy `brakes` rewritten: brakes.ts = foot force, Stribeck, BrakeValues { pedalRatio, master Ø, caliper Ø, padRadius, padFriction }, FERODO_KA = 0.39, fullClampForce, stribeck, brakeTorque(pedal, clamp, brakes, ω). Removed: brakeTemperature (Car), disc Ø / inner Ø / mass / vented, cooling, radiation, temperature step, discFaceArea (kartConstants), the T / h / A / Re / k / ν / ε / σ / c symbols. sensitivity: pedalRatio, padRadiusMeters, padFriction. Temperature version kept at `scratchpad/candidates/brakes-temp-src`. tsc clean (server + app). Outputs `brakes-out-fixed/`.
- Result (no temperature): brakeLock 270cc 0.433, 390cc 0.469, Centralen 0.338, Racingkart 0.234 (= the KA run). Short-window lock pedals within 0.001 of the KA run; full-stop limit 270cc 0.436 (KA with heat 0.418: no more heat-bite inside a stop). Ease-off = best constant (2.083 s). Braking suite vs base 86/5/28, 0 worse; step-out counts identical; laps 270cc 60.25 / Racingkart 53.03 / Centralen 69.85. 10 laps: 0.94 clean (60.47–60.48), 0.95 crashes (the H2 bot-margin issue, as before). Hairpin trail +10 %: 34° spin at H1, recovered this time (lap 61.32), was a crash — same knife's edge, marginal.

### Step 4 DONE (2026-12-10): on feat/diagonal-jacking, NOT merged / pushed
- d2db722 feat(karts): build the rear brake from its parts; 5d5495b docs (.personal/CLAUDE.md brakes bullet + lock pedals + lock time 0.03–0.05 s; docs/agent-protocol.md pedal meaning + per-kart lock pedals). Committed as Robin.
- Branch physics-trace == the measured copy (byte-identical data lines); braking suite vs the old branch 86/5/28 vs 84/6/29, 0 worse; step-out counts identical. tsc server + app clean.
- Open: Robin asks Sodi / Karting Genk for the RT10 rear brake part numbers. Later: Racingkart straight braking ~0.7 g vs AiM ~1.0 g (grip, with "Racingkart ~2 g"); the H2 bot margin at 0.95; Sodi anti gas/brake (own change).
- Racingkart straight braking ~0.7 g vs AiM ~1.0 g = REAR TYRE GRIP, not the brake (full pedal 2.53 g, locks at 0.234; a stronger pad only locks sooner). The pad is already Ferodo KA in the OTK BSD shape (FDB3003KA). Goes into the "Racingkart ~2 g" grip task (Robin 2026-12-10 "alright"). AiM caveats: GPS-smoothed, channel "PressFront".
- Forum / listing search for the Sodi rental brake started (Robin "then do it"), incl. EBC FA547 / FA548.

### Forum / listing search, Sodi rental brake (2026-12-10, agent report)
- Still NO master Ø, pistons, disc or pedal ratio for RT8 / RT10 / SR5 (KartPulse, eKartingNews, FR/DE/NL/SE searches; Reddit unreachable; rentalkartparts / kartkings / kkc 429, magickart / ebay.de 403).
- NEW: TEKNEEX F15 (master Ø19, 2-piston Ø25, Ø175 vented, floating carrier, red pads) IS on a Sodi RENTAL kart: the LR6 junior (sodikart.com tekneex-f15-60 feature page + lr6-47). Our borrowed values = a real Sodi rental brake, not only racing.
- Sodi Sport (rental): 4-piston Ø18 caliper, Ø16 pump (maker).
- Rental pads: EBC FA547 (old caliper) 89.9 × 63.6 × 17.0; FA548 (new) 92.1 × 62.6 × 15.8 (search index only); Sodi ref 0501006 90 × 62 × 17. Caliper maker unknown (a "Brembo Sodi kart" pad set exists, model unknown).
- SR5 manual (ManualsLib 2258028, pp. 31–35): manual piston adjustment screw, 1 mm pad gap, DOT 4, pads PC0351.032 racing / .030 ceramic; no dimensions.
- Leads: rentalkartparts.com Sodi brakes collection (browser), a Sodi dealer's PC0351.032 parts list.
- Deeper search (2026-12-10): still no RT8 / RT10 / SR5-rental hardware. 2008 SR5 BV (racing, front + rear brakes; manual MAN019.003 on KartPulse) pads PC0351.030 = Itaka 4-piston Ø24 caliper (by part number; not today's rental). Itaka PC0311.030 master Ø16 for Sodi racing chassis. Today's rental pads (~90 × 62 × 16–17) are a different, larger caliper ("automotive technology", RT8). Nothing on YouTube / Reddit / FR / DE / IT / SE; rentalkartparts / kartkings still 429.
