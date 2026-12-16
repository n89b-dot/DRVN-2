# Motion — the DRVN motion language

> **Being replaced (15 Dec 2026).** The design system is now [`DESIGN.md`](../../DESIGN.md) (Tuner). This page describes screens that have not moved to it yet. Where the two disagree, `DESIGN.md` wins.

> HTML twin: `/docs/motion`. Source of truth for values:
> `src/lib/motion/index.ts` (Motion for React) and the `--spring` / `--t-*`
> tokens in `src/app/styles/00-tokens-base.css` (CSS). The two systems share one timing
> vocabulary — this page is the contract between them.

## 1. Philosophy

DRVN sells physical objects with histories. Motion exists to make objects,
state changes, hierarchy, provenance and navigation easier to understand —
never to decorate. Every animation should communicate at least one of:
hierarchy, continuity, causality, state, location, relationship, direct
manipulation, or progress. If it communicates none of them, it does not ship.

**Personality:** precise, mechanical, responsive, controlled, slightly
inertial. The interface should feel like well-engineered machinery — a
torque wrench clicking home, not a toy bouncing. Which means: no exaggerated
overshoot, no playful rubberiness, no gratuitous scaling, no constant
ambient movement, and nothing that slows a frequent workflow.

## 2. Architecture — one language, two renderers

```
DRVN Motion Language        (src/lib/motion — tokens, springs, recipes)
        ↓
Motion for React            primary behavioral engine
        ↓                   presence, layout, gestures, orchestration
Components / interactions / spatial transitions

CSS                         retained where it is simpler
                            hover color, focus rings, ambient loading,
                            pseudo-element decoration
```

**Motion for React owns** animation that represents application behavior:
entrance/exit (mount/unmount), dialog and sheet presence, expand/collapse,
list insertion/removal, layout reflow, staggered orchestration, gesture
feedback, spring settling, interruptible motion.

**CSS keeps** cosmetic transitions with no state machine behind them:
text/background/border hover, focus-visible rings, the skeleton shimmer,
pulsing live dots, tooltip reveals, the `.is-in` draw cascade
(`.dimline-h`, `.live-word` underline, gsheet dimension spines). A CSS
transition is not a second design system when it uses the same `--t-*` /
`--spring` vocabulary.

The app-level policy is `MotionPolicy` (mounted once in the root layout):
with reduce motion on, every Motion animation is a plain cut, without
per-component wiring.

## 3. Timing

DESIGN.md, "Movement". Small things spring; large things settle without
bouncing; what leaves goes first and fast, what arrives comes after.

| Value | CSS | Motion | Used for |
| --- | --- | --- | --- |
| press | `--t-press` 80ms, `--press-scale` 0.96 | `durations.press`, `pressScale` | a press going down |
| press back | `--t-press-back` 180ms | `durations.pressBack` | a press springing back |
| fade out | `--t-fade-out` 140ms | `durations.fadeOut` | what leaves |
| fade | `--t-fade` 260ms | `durations.fade` | a whole cross-fade |
| slide | `--t-slide` 520ms | `durations.slide` | the chosen piece sliding to its place |
| settle | `--t-settle` 580ms | `durations.settle` | large things settling |
| roll | `--t-roll` 640ms | `durations.roll` | digits rolling |
| settle curve | `--ease-settle` | `springs.settle` (bounce 0) | large things |
| spring curve | `--ease-spring` (about 4% past) | `springs.spring` (bounce 0.3) | small things |
| fade curve | `--ease-fade` `cubic-bezier(0.2, 0.8, 0.2, 1)` | `ease` | colour and opacity |

The older names (`--t-fast`, `--t-standard`, `--t-move`, `--spring`;
`durations.fast/standard/move`, `springs.snappy/responsive/spatial/gentle`)
point at these until phase 3 gives each piece its Tuner movement.

## 4. Changing page

The root `template.tsx` and each page group's wrap the page in `PageFade`: the page
that leaves is drawn as a picture that fades out in 140ms over the page that
has arrived, which is live from its first frame, and the bar,
rail and menu stay still. The browser's view transitions draw it. Only the
leaving page is captured, so a tap during the fade lands on the new page's
bar or rail; React shows the new page's own content when the fade ends.
Back and forward don't fade.

## 5. Distance

Travel stays short — motion suggests mechanism, not travel:
micro ~2px · small ~6px · medium ~12px · large ~24px
(`distances` in `src/lib/motion`). Reveals rise 12px; dialogs 16px;
bottom sheets 24px; microfeedback 2–6px.

## 6. Recipes

Shared variants in `src/lib/motion` — spread these, never re-type numbers:

- `reveal` — the Rv scroll reveal (rise + fade, `move` timing, optional
  per-index delay via `custom`).
- `surface` — dialog/popover-scale surfaces appearing in place.
- `listItem` — insertion/removal in lists.
- `expand` — height-auto disclosure (offer counter composer, ledger detail
  rows, the sell-form publish checklist).
- `press` — `whileTap` to 96% in 80ms, springing back in 180ms.
- `stagger(step)` — orchestration helper; default 70ms per index, capped in
  long lists.

One-off transition values in feature code are animation debt. If a value
recurs, promote it here.

## 7. Reduced motion

DESIGN.md: when a person has asked their device for less movement, every
movement is a plain cut.

- `MotionPolicy` stops Motion's transform and layout movement and skips
  every Motion animation, fades included; they still finish, so code that
  waits for an animation's end still hears it.
- The stylesheet (`10-unlayered-motion.css`) cuts every CSS transition and
  animation to 0.01ms and turns off the page fade.
- `Rv` and `BuildEvolution` render settled immediately under reduce — no
  hidden frame, with a timing failsafe so content can never stay at
  `opacity: 0` if an observer never fires.
- Information keeps moving: countdowns tick, progress updates, loading
  states communicate — reduced motion removes decoration, never data.

## 8. When to use which

**Motion for React:** something mounts/unmounts, changes place or size, or
several elements need coordination. Dialog/BottomSheet presence, ResultNote,
Toast, expand/collapse, staggered reveals, gesture feedback.

**CSS:** a hover/focus/active style with no application state behind it, or
an infinite ambient effect (skeleton shimmer, live-dot pulse). No new client
boundary just to tint a link.

**Don't animate:** page-level navigation by default; frequent workflows
where motion adds latency (rapid filtering, typing); server-driven status
repaints with no client state change (e.g. `OrderPipeline` renders a new
page — nothing "changes" on screen); normal scrolling and reading.

## 9. Where motion ships today

- `Rv` (every pagehead/tile reveal) — Motion-driven, `is-in` cascade kept
  for the CSS draw effects.
- `Dialog` — real enter *and exit* via `AnimatePresence` (offer dialog,
  confirm dialogs, lightbox, auth intent).
- `BottomSheet` — spring rise/settle on the always-mounted panel (its
  children must stay in the parent form, so no `AnimatePresence`).
- `Toast`, `ResultNote` — feedback presence.
- `CardEngagement`, `SaveButton`, `FollowButton` — press + state pop.
- Offer counter composer, listings-ledger detail rows, sell-form publish
  checklist — `expand` disclosures.
- Checkout address ↔ payment review — crossfaded step swap.
- `BuildEvolution` — the provenance strip draws its rule (`draw` timing)
  and settles milestones oldest → newest.
- Pickup Pass / shipping-label success — action payoffs settle in.
