# Anti gas/brake on the rental karts (plan, 2026-12-10)

Robin 2026-12-10 picked this next (from the kart-parts-brakes list).

## Source
Sodi feature page "Anti gas brake system — Safety"
(https://www.sodikart.com/en-gb/karts/features/safety/anti-gas-brake-system-19.html):
"This Anti Gas/Brake system prevents the driver to accelerate and to brake at
the same time" (also: prevents overheating of pads + clutch, less wear).
Listed on LR6, SR4, SR5, RT10, SR6, Sport, RSX2, X2Drive, LRX2, 2Drive
(SR5, RT10, RSX2 pages checked). Mechanism, threshold and release NOT stated.

Our karts: Hyrkart270cc = SR5, Hyrkart390cc = RT10 / RT8 (RT10 listed),
HyrkartCentralen = RSX2 → all three rentals. Racingkart125cc: no (gas and
brake act together, as now).

## Today
`Car.ts`: gas (`controls.forward`) and brake act together on every kart
(slide: axleDrive + brakeTorque on the axle; longitudinal: drivePush +
reverseBrake). Docs say so (.personal/CLAUDE.md drivetrain, agent-protocol).

## Plan (each step: Robin verifies)
1. Decide (Robin): threshold (any brake vs a small dead band), what the HUD
   GAS bar / incident logs show (the foot vs what reached the engine).
2. Copy of the branch: `antiGasBrake: boolean` per kart (rentals true); in
   `applyControls` the engine gets gas 0 while the brake is on (forward +
   reverse paths) — the throttle closed, so lift-off / regen act as with the
   gas up. Controls themselves untouched (agents' input stays as sent).
3. Measure vs the branch: physics-trace (Racingkart byte-identical; rentals
   identical where gas and brake never overlap), braking suite --compare,
   step-out suite, Torslanda laps (the bot presses both at times?), keyboard
   aid tables.
4. Robin decides → branch (commit as Robin, no merge) + docs
   (.personal/CLAUDE.md drivetrain "Gas and brake act together",
   docs/agent-protocol.md).

## Decisions (Robin 2026-12-10)
- Threshold: ANY brake > 0 cuts the gas fully.
- Display: the GAS bar / incident logs show what the foot presses (controls as sent); only the physics ignores it.

## Result (2026-12-10, copy `candidates/agb` vs `agb-base` = branch 5d5495b; outputs `agb-out/`)
- Built: `Car.antiGasBrake?` + `Car.pedals()` (brake > 0 on an antiGasBrake kart → gas AND reverse 0 to the engine; controls untouched), used in slide + longitudinal; Hyrkart270cc (SR5), Hyrkart390cc (RT10), HyrkartCentralen (RSX2) = true. tsc clean.
- physics-trace: Racingkart byte-identical; rentals identical until the first scenario that presses gas + brake together (slalom) — as intended.
- Braking suite 86/5/28 = 86/5/28, 0 worse; only H4 (turn-in with brake 0.2 + gas 0.3) changed, still PASS (Centralen slip 1° → 4°, 270cc / 390cc 4° → 5°). Step-out suite identical. Torslanda laps identical (270cc 60.25, Racingkart 53.03, Centralen 69.85) — the lap bot doesn't overlap gas and brake.

## Step 4 DONE (2026-12-10): on feat/diagonal-jacking (904e9cf 9b97570 — feat + docs), committed as Robin, NOT merged / pushed. Branch trace == copy; braking 86/5/28 = before, 0 worse; step-out identical; tsc server + app clean.
