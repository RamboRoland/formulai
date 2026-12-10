# Ackermann / front scrub at large lock: research (2026-12-10)

Research and report only. No scripts were run and nothing in the repo was changed. The
numbers marked "calc" come from our own geometry (L 1.07, front track 1.05), worked out by hand.

## 1. Values and sources

| Item | Value | Source | Confidence |
|---|---|---|---|
| Ackermann % on any kart (racing or rental) | **no data**: no maker, setup guide or forum post gives a % or a measured inner/outer angle | searched OTK, CRG, KartPulse, kartbuilding, Sodi | - |
| How kart Ackermann is adjusted | spindle has 2 tie-rod holes, "inside hole increases Ackerman"; OTK: one stub-axle option, the column's hole spacing sets it (38/50 std, 45/55 "special") | CRG/SSC setup manual 2005 (nhka.net PDF); Angri Racing kart-setup; KartPulse "Steering shaft holes and ackermann"; Karting1 forum; vendor text | manual = good; vendor/forum = forum |
| What Ackermann does on a kart (per the setup guides) | "Adding Ackerman makes the kart steer more positively and lift the inside rear tire at an increasing rate as steering is added... decreasing Ackerman: steers more slowly, more steering is needed" | CRG/SSC manual; Angri (same wording) | manual (qualitative only) |
| Zero-Ackermann extreme | heim straight behind the kingpin = "zero ackermann, tires exactly parallel" | KartPulse, Jim Maier | forum |
| Static toe, racing | 0-3 mm out total (dry), "rarely more than 2 mm each side"; "toe in not normally used"; aim for zero toe with the driver seated | CRG/SSC manual; Angri | manual |
| Static toe, rental | **no data** | - | - |
| Toe change with lock beyond Ackermann | **no data** for karts | - | - |
| Caster, racing | ~14-20° typical (estimate); homebuilt plans 20-25° | kartbuilding.net (homebuilt); my estimate for chassis | forum / estimate |
| KPI | 10-12° (the article calls it "camber") | kartbuilding.net | forum |
| Camber change with lock | outer front gains NEGATIVE, inner POSITIVE (caster); more caster = more front bite + inner rear lifts sooner | Angri; TKART "camber and caster" | guide (qualitative) |
| Camber at 20° lock, caster 15°, KPI 10° | outer ≈ −5.1 + 0.6 ≈ −4.5°, inner ≈ +5.7° (Δγ ≈ sin caster · sin δ, KPI adds (1−cos δ)·sin KPI) | calc, small-angle approx | estimate |
| Rental steering-wheel lock | SR5 assembly check: wheel turns "a quarter of a turn right and left" → supports steeringLock 90° | Sodi SR5 assembly manual (assets.kartpulse.com PDF) | maker (assembly check, not a spec) |
| Rental front-wheel lock angles | **no data** for SR5 / RT8 / RT10 / RSX2. The comment "inner 35-40, outer 25-30" in Hyrkart270cc.ts has no source. Sodi sells a steering-stop accessory but gives no angle | sodikart.com | - |
| Our wheelLock 32° mean at 100 % Ackermann | inner 42.0°, outer 25.6° (calc) → the outer is in the commented range, the inner is above it | calc | - |
| Parallel vs Ackermann, cars | parallel/anti is common in racing (high-g slip angles); parallel is worse at low speed / tight turns | Wikipedia; BYU SAE Baja report; Veneri & Massaro 2020 VSD (paper behind a 403, only the abstract read) | paper (not read in full) |
| Rental hairpin push | push is put down to hard tyres + too much entry speed + too much lock ("adding steering just asks more of the front"). **No one blames the steering geometry** | KartPulse "Hairpin turn in low hp kart"; kartclass.com; Rennlist | forum / coach |

## 2. Geometry at our hairpin (calc, mean 17.8°)
- At 100 % Ackermann (as now): R = 3.34 m, inner 20.8°, outer 15.5° (5.3° apart).
- At 0 % (parallel): both wheels at 17.8°, so the inner steers 3.0° less and the outer 2.3° more than at 100 %.
- How the difference grows: inner − outer ≈ (t/L)·δ². That is 0.43° at 5° mean lock and 5.3° at 17.8°. So the
  scrub grows roughly with lock², and big lock only happens at low speed. **The speed dependence comes on its own.**
- The SIGN is the problem. Our front tyre peaks near 4.9° (83 % at 13°, 69 % at 20°, about −2 %/° there). At large lock
  both front wheels are past the peak. Going parallel then means the inner wheel +6 % and the outer −4.6 %. Both carry
  half the axle in our model, so the net change is about +0.7 %: **no push, a little more front force.** Partial Ackermann
  only weakens the front if the OUTER wheel carries clearly more load than the inner (caster's diagonal jacking +
  load sensitivity). Our model doesn't have that: per-wheel front loads are not in the grip. Below the peak (smaller lock,
  higher speed), parallel steering raises the loaded outer wheel's slip, so the front gets STRONGER and the kart oversteers.
- Toe-fight drag: the two side forces point different ways, which costs speed (scrub). It barely changes the lateral balance.

## 3. Large-lock behaviour: what the sources support
- The kart guides tie steering geometry to the REAR. Ackermann and caster jack the chassis, so the inner rear lifts and the
  spool lets go. Less Ackermann or less caster means less lift: "more steering is needed to corner" (a push).
  So the guides back "less geometry effect → push" through the LIFT, not through scrub.
- Rental push in hairpins: forums and coaches blame hard tyres, entry speed and over-steering. Rental karts are heavy,
  stiff and have little power, so little lift, and the spool scrubs the rear. That points to the rear axle, not the front.

## 4. Robin's speed-dependent target (push at ~30 km/h full lock, step-out from too much lock at speed)
- Partial Ackermann gives the speed dependence (scrub ∝ δ², and big δ only at low speed). But in our model it pushes the
  wrong way, or not at all (section 2). **It cannot be the mechanism on its own.**
- The likely mechanism in our model: inner-rear lift from two sources.
  - Roll lift ∝ lateral g ∝ v²/R. It is large at speed: rear frees, step-out.
  - Caster jacking ∝ sin δ (`jacking` 0.5 for the rentals, an estimate tuned to tests). It is largest at full lock and low
    speed, so it frees the rear exactly where Robin expects a push.
  - Lowering rental jacking leaves the spool moment on at slow, big-lock corners (push). Roll lift still frees the rear at
    speed (step-out). That matches Robin's target and the guides' "less jacking → more steering needed → push".
    Suggestion only, not tested.
- A second candidate (suggestion): per-wheel front loads with the diagonal jacking (outer front loaded) + front load
  sensitivity. That lowers the front axle's peak at big lock. Only with it does partial Ackermann gain a real effect.

## 5. Modelling suggestion (if Robin wants to test it anyway)
- `frontWheels(δ, L, t, A, toe)`: δ_w = (1 − A)·δ + A·δ_w,full (A = 1 is today, 0 = parallel, < 0 = anti), then static
  toe-out: each wheel steered outwards by τ (left −τ, right +τ in + = right).
- τ: 1.5 mm per side on a ~254 mm rental front tyre (10x4.50-5) ≈ 0.34°. Test τ = 0, 0.2°, 0.4°.
- A test range: 1.0, 0.75, 0.5, 0.25, 0, −0.25. Run the H1/L2 straights (A doesn't move them at δ = 0; toe does, a little)
  + the 30 km/h hairpin + a 50-60 km/h step-out case.
- Expected (my estimate): with equal front wheel loads, the hairpin barely changes (< 1 % front force). That would
  show this model has no scrub-push effect, before anyone adopts it.

## 6. Verdict
**Not supported as the cause.** Nothing I found publishes a kart's Ackermann % or rental wheel angles. Rental push is put
down to tyres, speed and lift, not to front scrub. In our model, partial Ackermann at large lock is roughly neutral
(both front tyres past the peak, equal loads). It only bites if per-wheel front loads are added. The physically backed
lever for Robin's speed-dependent behaviour is the inner-rear lift balance (jacking ∝ sin δ vs roll ∝ lateral g), with
rental jacking likely too high. That is an estimate, and it should be the next test, not partial Ackermann.

Sources: CRG/SSC setup manual https://nhka.net/wp-content/uploads/2018/02/crg-setup-guide.pdf ;
https://www.angriracing.com/kart-setup ; https://forums.kartpulse.com/t/steering-shaft-holes-and-ackermann/2712 ;
https://forums.kartpulse.com/t/otk-shaft-ackman-points/15579 ; http://www.karting1.co.uk/forum/viewtopic.php?t=19314 ;
https://blog.kartbuilding.net/2007/07/12/steering-geometry-and-setup-for-go-karts/ ;
https://tkart.it/en/toolbox/camber-and-caster/ ; https://tkart.it/en/magazine/expert-advice/effects-caster-adjustments-kart ;
https://assets.kartpulse.com/original/1X/5013b99a606ce46f57cd66811d809a57a0587354.pdf (SR5 assembly) ;
https://www.sodikart.com/zh-tw/karts/compare/43/37/41 ; https://forums.kartpulse.com/t/hairpin-turn-in-low-hp-kart/4341 ;
https://kartclass.com/blogs/news/fixing-understeer ; https://en.wikipedia.org/wiki/Ackermann_steering_geometry ;
https://scholarsarchive.byu.edu/cgi/viewcontent.cgi?article=1063&context=studentpub_uht ;
https://research.unipd.it/handle/11577/3334433 (Veneri & Massaro 2020, abstract only).
