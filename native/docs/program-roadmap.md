# IronLog • mobile product plan

## Comparative review

Store listings and selected user comments inform these design hypotheses. They are not incidence estimates or device benchmarks.

Product | Useful pattern | IronLog design decision
---|---|---
[Hevy](https://apps.apple.com/eg/app/hevy-gym-tracker-workout-log/id1458862350)|Calendar and exercise demos|Avoid a low cap on personal routines. Keep custom moves reusable.
[Strong](https://apps.apple.com/us/app/strong-workout-tracker-gym-log/id464254577?platform=iphone&see-all=reviews)|Previous sets and quick logging|Show pending watch sync and retry without duplicating sets.
[Fitbod](https://apps.apple.com/eg/app/fitbod-workout-gym-planner/id1041517543)|Personalized workouts|Let users pin movements and exclude unavailable equipment.
[Alpha Progression](https://apps.apple.com/eg/app/alpha-progression-gym-tracker/id1462277793?platform=watch)|Adaptive set recommendations|Keep manual control and explain suggestions before applying them.
[Boostcamp](https://apps.apple.com/us/app/boostcamp-workout-tracker/id1529354455)|Program discovery|Put owned programs before templates. Keep editing discoverable.
[StrengthLog](https://apps.apple.com/us/app/strengthlog-workout-tracker/id1434229662)|Unlimited logging|Recover the last confirmed set after force close.
[JEFIT](https://apps.apple.com/us/app/jefit-workout-plan-gym-tracker/id449810000)|Large exercise database|Expose all results with combined filters and synonyms.
[MacroFactor](https://apps.apple.com/us/app/macrofactor-macro-tracker/id1553503471)|Nutrition coaching|Keep custom foods when an item is missing or a label differs.
[WHOOP](https://apps.apple.com/eg/app/whoop/id933944389?platform=watch)|Weekly journal|Localize summaries in Arabic and explain metrics.

## Current branch

Plan → create a named routine → search by muscle and equipment → choose movements → assign weekdays → save a named week. Program snapshots store routine IDs on the device for this account. They share underlying routines. Replacing or deleting a snapshot must leave history alone. Custom library entries added from this version are device-local. Equipment is inferred from names. Icons indicate categories.

Run `node native/tests/programTools.test.mjs` with Node 24. Before merging, install the locked native dependencies, typecheck, lint and test iOS and Android. Check account switching, interrupted writes, duplicate names, missing routines, reloading Train after switching schedules and deleting a snapshot during an active workout.

## Next increments and acceptance checks

1. Separate program, ordered training day and optional calendar assignment. Support repeating rotations longer than seven days, duplicate and rename, rest days, templates, quick workouts, direct exercise lookup and drag reorder. Migrate existing IDs without rewriting history. Allow distinct equipment and licensed movement visuals, instructions, alternatives and favorites.
2. Test Today, Workout, Library and Progress navigation with a persistent resume control. Offer dark, light and system themes, configurable covers, reduced motion, large text and Arabic RTL. Verify one-handed set logging and undo.
3. Preserve offline sessions through restarts and reconcile one session once across devices. Test supersets, drop sets, warmups, failure, RPE/RIR, notes, assisted weight, time, distance, substitutions and timer notifications.
4. Add comparable PR, estimated 1RM, volume and frequency views. Verify kg/lb conversion, exercise identity, progress photos, measurements, calendar and monthly summaries against fixtures.
5. Expand nutrition with regional foods, barcode correction, recipes, hydration and portable exports. Separate private data from shared templates. Test import previews and duplicate handling.
6. Gate health sync, wearable controls, lock screen timers and coaching behind opt-in. Verify permissions and revocation on devices. Let users reject recommendations and keep their manual plan.
