# Hyrkart390cc — Karting Genk's "Pro kart" (Sodi RT10 / RT8, Honda GX390)

Status: DONE 2026-12-09 — checked against a real Genk GP qualifying lap (below). Worktree ~/Projects/formulai-kart-390cc, branch
feat/kart-390cc, NOT committed. Baseline to compare with:
`.claude/tasks/torslanda-270cc-reference.md`.

## Facts (research 2026-12-09, sources)
- Venue: kartinggenk.be/en/karts-and-circuit — Pro kart "Sodikart RT8, 4-stroke 390cc,
  90 km/h, adjustable pedals, 55 karts"; the photo there (2024) and the 2025 6H / 10H
  pages say **Sodi RT10 390cc** (RT8 until ~2023; same size and tyres, +3 kg).
- Pro track 1360 m, 8.5–12 m wide, 12 turns, clockwise; Fun track 550 m (270cc RT8,
  60 km/h); "Button circuit" = Fun + part of Pro (length unknown).
- Weight: **177.6 kg with a full tank** (Genk Reglement 6H / 10H v2023); kart + driver
  ≥ 262.6 kg in endurance (ballast). Sodi dry: RT10 GX390 159 kg, RT8 GX390 156 kg.
- Size 1865 × 1350 mm; tyres Ø262 front / Ø291 rear (Sodi drawings); Genk: "slicks provided".
- GX390 (Honda Japan sheet 2022): 8.7 kW net @ 3600, 26.5 Nm @ ~2650; curve read off the
  chart 24.8 / 26.1 / 26.4 / 26.1 / 24.9 / 23.4 / 22.6 Nm @ 2000 / 2250 / 2500 / 3000 /
  3250 / 3500 / 3600 rpm (±0.2).
- Drive: chain from the crankshaft, Sodi factory listings RT8 / RT10 GX390 **14/44**
  (12–15/44 seen) → 90 km/h ≈ 5160 rpm (de-governed; governed → ~63 km/h).
- Real laps, Pro track, 390 rental: fast amateurs **1:10.0–1:11.5** (1:09.984 6H 2024,
  D-RMLsUb4hE; 1:10.045, 5BceU8ak_go; 1:10.353 hotlap, PWZL0pHJDz4; 1:11.170, 54WlryqyTys;
  1:11.542, lFgASsSvVAU). Rotax pole 54.0, KZ record 50.603.
- Unknown: Genk's sprockets, GX390 above 3600 rpm, clutch, wheelbase / tracks, tyre brand,
  rear-only brakes (likely).

## Done (uncommitted)
- `server/src/game/cars/gokarts/Hyrkart390cc.ts`: values above; the rest copied from the
  verified 270cc (gripG 1.45 + data front tyre, wheelbase 1.07, CoG, lift, brakes, CdA, Crr).
- Registered: Session.chooseCar, CAR_CLASSES (server + App), SinglePlayerView,
  brakingSuite (KARTS, SHORT, GS_LIMITS 0.9 / 1.65, TB speeds 88→50; a kart missing in the
  old --src is shown "(not in this source)", not counted), sensitivity, physicsTrace (skips a
  kart the source doesn't have).
- **270cc full tank** (Robin: every kart as driven, full tank / batteries): weight 150 →
  153 (Sodi SR5 dry) + 4.5 (6.1 L) = 157.5 kg → Torslanda bot 59.83 → 60.23 s (setting 0.95);
  grip NOT re-tuned (within the driver-weight uncertainty) — Robin to confirm.
- Checks: physics trace Centralen / Racingkart identical to main (the steering-rate pass;
  the instant-steering pass only differs in grid positions — a 390cc is built in between);
  braking suite vs main 0 worse, 0 g-alarms; 390cc: 22 PASS / 7 FAIL (the brake-tap P2–P10,
  as the 270cc on main) / 16 INFO / 7 ALLOWED.
- 390cc numbers: 252.6 kg; 0–60 10.5 s, 0–80 17.1 s, top 89.5 km/h; steady max 1.42 g;
  Torslanda GP bot 58.67 s (setting 0.93; 0.95 crashed).

## Genk check (2026-12-09)
- Track: Robin's "Karting Genk" / GP (Space, fetched 2026-12-09): racing line 1278 m,
  centreline 1315 m (venue: Pro track 1360 m).
- Real lap: youtube.com/watch?v=mwIqFoYoYtI (Karting4U, 2024-03-15, "first dry training
  during Super Sunday", Sodi rental, on-screen GPS timer): lap 10 **1:11.182** (the
  driver's PB, "a little bit held up"), laps 1:11.2–1:13.6; timer resets at video 11:02.76.
  Robin's apex timestamps (read from 10:59, 3.00 s early — the overlay timer) + 3 s:
  apex 1 6.86 s / 44 km/h, 2 11.38 / 56, 5 22.74 / 50, 6 33.14 / 49, 10 44.26 / 47,
  11 53.02 / 55, 12 56.50 / 62, 13 63.86 / 55, finish 71.18. Overlay corner speeds
  1–6: 44.8 / 50.4 / 55.1 / 48.1 / 55.4 / 56.4 km/h.
- Bot (lineBot, setting 0.95): 7.3 / 11.4 / 23.0 / 33.2 / 44.4 / 53.0 / 56.5 / 64.1 s,
  lap **71.70 s**: every apex within 0.0–0.4 s of the real lap; T1 51 vs 44 km/h (the
  bot's 0.4 s loss is before apex 1). Fastest clean: **70.93 s** at 0.98 (0.99+ crash)
  vs real best 69.98–70.35 → the same ~1 s gap as the 270cc at Torslanda (line: no
  kerbs, no lap-time optimisation). Max 84 km/h on the straight (video speedo: 84).
- No tuning: the 270cc's gripG 1.45 + data front tyre + estimates carried over and hold
  on a second track / engine / weight — also a check of the 270cc's estimates.
- Full gas: 0–60 10.5 s, 0–80 17.1 s, top 89.5 km/h; 270cc full tank 0–60 11.7 s.

## Left (with Robin's OK each step)
1. Sessions in the Space need Hyrkart390cc in their `cars` (Robin, session editor); the Genk
   track's expectedLapTimes need the key (save in the editor) before `npm run laptimes`.
