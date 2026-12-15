# IronLog — design direction

Written before the code, because the order matters: the system first, screens second.

## 1. What this app actually is

Not a dashboard. It is a **training logbook**: one page per session, kept for years,
and the only thing the lifter wants in the middle of a set is the next number.
Everything below follows from that sentence.

## 2. What is wrong with the current build

- Every row has the same weight, so the eye has nowhere to land. He said it exactly:
  "fifty exercises stacked one under another, all the same weight".
- Dark cards + mint neon + rounded everything is the default look of every AI-generated
  fitness app. It reads as a template, not as a product.
- The nav has six items, which means none of them is the important one.
- Motion is decoration: things fade in because they can, not because they explain.

## 3. The reference set

Read against, not copied from:

- **Printed training journals and scoreboards** — hairlines, tabular numerals, ink on
  paper, a single stamp of colour. This is the identity.
- **Swiss timetable typography** — one strong left edge, everything on a grid, size and
  weight do the ranking work instead of boxes and shadows.
- **Things 3 / Bear / Halide** — quiet light surfaces, generous space, one accent.
- **Linear / Arc** — motion that shows cause and effect: a thing moves because you moved it.
- **Hevy / Strong** — the competition. Fast to log a set, and that is where they win. We
  keep that speed and take the look somewhere they did not go.

## 4. Principles

1. **One thing leads.** Every screen has a single largest element that answers "where am I".
2. **Ranking by type, not by chrome.** Size, weight and space separate levels. No shadows,
   no glow, no gradient, no glass.
3. **Hairlines, not cards.** A 1px rule at 30% ink separates; a floating rounded card shouts.
4. **Numbers are the hero.** Weights, reps, times and dates are set in tabular figures so
   columns line up and digits never jump.
5. **Calm until it matters.** Motion is slow and rare on browsing screens; fast and physical
   while logging, where the app is being used with one thumb and half a brain.
6. **The paper does not move.** Page-level motion is opacity and small translation only,
   never a full-screen slide that makes text swim.

## 5. Type

- **Instrument Serif** — the display voice: the session name, the date, the big number.
  Used in maybe three places per screen. This is what stops it looking like every other app.
- **Instrument Sans** — everything else: 400 body, 500 labels, 600 emphasis, 700 for buttons
  and numbers that must be read at arm's length.
- Scale (px / line): 44/44 display, 34/36 title, 22/28 heading, 17/24 body, 14/20 secondary,
  11/14 label with +0.08em tracking and uppercase.
- Numerals: `fontVariant: ["tabular-nums"]` on every number that changes.

## 6. Colour

Warm paper, black ink, one stamp.

| token | light (default) | use |
| --- | --- | --- |
| background | `#F4F1E8` | the page |
| card | `#FBFAF4` | raised paper, used rarely |
| foreground | `#16150F` | ink |
| mutedForeground | `#6E6A5C` | secondary text |
| border | `#DFD8C7` | hairlines |
| primary | `#16150F` | the ink button |
| brand | `#BE3F28` | vermilion: one accent, for "now" and nothing else |

Accent budget: at most one vermilion element per screen. If two things are red, neither is
important.

## 7. Structure

Six tabs become four: **Today, Plan, Progress, Fuel**. History lives inside Progress,
Settings behind the wordmark on Today. Nothing is removed, only re-parented, so no data or
feature is lost.

## 8. Motion

- Press: 90ms scale to 0.97, spring back. No ripple.
- Screen change: 180ms opacity + 8px rise, staggered 40ms per block, capped at 3 blocks.
- Numbers roll (old value slides up out, new slides in) when a set is saved.
- Rest timer: the bar grows from the left, one tick per second, no pulsing.
- The one flourish: saving a workout stamps the summary card — the serif date rotates in
  by 2 degrees with a 1px rule sweeping under it. Once, then it stays still.

## 9. Non-negotiables

- Saved workouts, splits, drafts and history survive untouched. No schema or storage-key
  changes.
- Nothing on a screen may be a dead end: every control does something or is not drawn.
- If a screen cannot be finished properly, it keeps the old layout and inherits the new
  type and colour rather than shipping a half-built new one.
