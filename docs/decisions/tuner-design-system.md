# Decision: Tuner is DRVN's design system

**Status: decided 15 December 2026 (Neil).** The design is described in
[`../../DESIGN.md`](../../DESIGN.md). The drawing it comes from is the Tuner mockup, which is kept on Neil's Mac and is not in the repo.
Neil approved `DESIGN.md` and [`../PRD.md`](../PRD.md) the same day, and asked for the plan to be built through to the end.

## Rulings of 15 December 2026

| Subject | Ruling |
|---|---|
| Typeface, accent, light theme, "no pills" | Tuner replaces them. |
| Hard design rules | The 4 and 8 pixel grid is the only one carried over. The rest were defaults, not laws. |
| Launch | Tuner is built now. DRVN launches when Neil says it is ready. |
| The PRD | A new one is written, in place of a document with continuous amendments. |
| Home | Shows what Tuner shows, on a phone and on a wide screen. |
| Sideways scrolling on a phone | Allowed, where it suits the design. No rule against it. |
| Part card | No small photo of the car. |
| Order states | Muted green, amber and blue, on words and small marks. |
| Garage and Profile | Take Tuner's layout, with words in place of large figures. |
| Admin | Looks like the rest of Tuner, with its pages as they are. |
| Phone bar | Icons only, as Tuner draws it. |
| Component names in the code | Kept. This is not a renaming project. |
| Components | If a component exists, it is used. A new one is added to the system first. A check enforces it. |
| `/docs/components` | Always shows every component. |
| Storybook | Left as it is for now. Neil will come back to it. |
| Movement | Wanted across the app. The old "never bounces" rule is gone. |
| Design documents | A proper `DESIGN.md`, and a map of every component and what uses it. |

## What it ends

- December PRD section 3 (typeface, accent and light theme unchanged), and its non-goals
  "New accent colour. New typeface. Horizontal content shelves."
- The look described in `docs/site/design-system.md`, `rules.md`, `typography.md`, `brand.md`,
  `material.md` and `motion.md`, and in `design-mockups/livesheet/design.md`. They describe
  pages that have not moved yet and are rewritten or deleted in the plan's last phase.

## What it does not change

Rulings about what DRVN does stand: members are followed, not cars; no one-tap alert button;
a fit is claimed only when the seller listed the car; no posting, comments or feed.
