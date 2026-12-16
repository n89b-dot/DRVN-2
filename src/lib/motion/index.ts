/**
 * DRVN movement — the single source of the movement values (DESIGN.md,
 * "Movement"), mirrored by the CSS values in `00-tokens-base.css`
 * (`--t-press`, `--t-fade`, `--t-slide`, `--t-settle`, `--t-roll`,
 * `--ease-settle`, `--ease-spring`, `--ease-fade`).
 *
 * Motion for React (`motion/react`) owns movement with behaviour (presence,
 * layout, gestures); CSS keeps simple changes of colour and opacity. Both use
 * these numbers.
 *
 * - You press something: it gives to 96% in 80ms and springs back in 180ms.
 * - Small things spring (about 4% past, then back). Large things settle
 *   without bouncing.
 * - What leaves goes first and fast; what arrives comes after.
 * - With "reduce motion" on, every movement is a plain cut (MotionPolicy for
 *   Motion, the stylesheet for CSS).
 *
 * Pure configuration (no components, no "use client"), so it can be imported
 * anywhere without creating a client boundary.
 */

import type { Transition, Variants } from "motion/react";

/* ------------------------------------------------------------------ */
/* Times — seconds, for Motion. Mirror the CSS `--t-*` values.         */
/* ------------------------------------------------------------------ */

export const durations = {
  /** A press going down. CSS `--t-press`. */
  press: 0.08,
  /** A press springing back. CSS `--t-press-back`. */
  pressBack: 0.18,
  /** What leaves: first and fast. CSS `--t-fade-out`. */
  fadeOut: 0.14,
  /** A whole cross-fade; what arrives comes after what leaves. CSS `--t-fade`. */
  fade: 0.26,
  /** The chosen piece sliding to its place. CSS `--t-slide`. */
  slide: 0.52,
  /** Large things settling. CSS `--t-settle`. */
  settle: 0.58,
  /** Digits rolling to a new figure. CSS `--t-roll`. */
  roll: 0.64,
  /** Each column of a rolling figure starts this long after the one to its right. CSS `--t-roll-step`. */
  rollStep: 0.045,
  /** Older names, until phase 3 gives each piece its Tuner movement. */
  fast: 0.14,
  standard: 0.26,
  move: 0.58,
  draw: 0.65,
} as const;

/** How far a press gives. CSS `--press-scale`. */
export const pressScale = 0.96;

/* ------------------------------------------------------------------ */
/* Curves                                                              */
/* ------------------------------------------------------------------ */

/** Colour and opacity: a plain curve. CSS `--ease-fade`. */
export const ease = [0.2, 0.8, 0.2, 1] as const;

/* ------------------------------------------------------------------ */
/* Springs — physical movement for things that change place or size.   */
/* `bounce: 0` settles; `bounce: 0.3` goes about 4% past and back,      */
/* the same as the CSS `--ease-spring` curve.                          */
/* ------------------------------------------------------------------ */

const settle = { type: "spring", duration: durations.settle, bounce: 0 } satisfies Transition;
const spring = { type: "spring", duration: durations.slide, bounce: 0.3 } satisfies Transition;
const pressBack = { type: "spring", duration: durations.pressBack, bounce: 0.3 } satisfies Transition;

export const springs = {
  /** Large things: sheets, dialogs, a list making room. No bounce. */
  settle,
  /** Small things: the chosen piece, a toggle, a chip. A little past and back. */
  spring,
  /** A press springing back. */
  pressBack,
  /** Older names, until phase 3: small things spring, larger things settle. */
  snappy: pressBack,
  responsive: spring,
  spatial: settle,
  gentle: settle,
} as const;

/* ------------------------------------------------------------------ */
/* Distances — conceptual travel ranges (px). Keep travel short.       */
/* ------------------------------------------------------------------ */

export const distances = {
  micro: 2,
  small: 6,
  medium: 12,
  large: 24,
} as const;

/* ------------------------------------------------------------------ */
/* Transitions — duration-based presets for non-spatial properties.    */
/* ------------------------------------------------------------------ */

export const transitions = {
  /** What leaves: first and fast. */
  fadeOut: { duration: durations.fadeOut, ease } satisfies Transition,
  /** What arrives, after what leaves has gone. */
  fadeIn: { duration: durations.fade - durations.fadeOut, ease, delay: durations.fadeOut } satisfies Transition,
  /** Older names, until phase 3. */
  fast: { duration: durations.fast, ease } satisfies Transition,
  standard: { duration: durations.standard, ease } satisfies Transition,
  move: { duration: durations.move, ease } satisfies Transition,
  draw: { duration: durations.draw, ease } satisfies Transition,
} as const;

/* ------------------------------------------------------------------ */
/* Recipes — the shared variant vocabulary. Spread into motion.*       */
/* elements; do not re-type these numbers in feature code.             */
/* ------------------------------------------------------------------ */

/**
 * Surface presence — dialogs, sheets, popover-scale surfaces appearing in
 * place. Short rise + fade; springs handle the transform, `fast` the opacity.
 */
export const surface: Variants = {
  hidden: { opacity: 0, y: distances.small, transition: transitions.fast },
  visible: {
    opacity: 1,
    y: 0,
    transition: { ...springs.responsive, opacity: transitions.fast },
  },
  exit: { opacity: 0, y: distances.micro, transition: transitions.fast },
};

/**
 * List item presence — insertion/removal in feeds, results, notifications.
 * Pair with `layout` on siblings so neighbors reflow instead of teleporting.
 */
export const listItem: Variants = {
  hidden: { opacity: 0, y: distances.small },
  visible: {
    opacity: 1,
    y: 0,
    transition: { ...springs.responsive, opacity: transitions.standard },
  },
  exit: {
    opacity: 0,
    scale: 0.98,
    transition: transitions.fast,
  },
};

/**
 * Reveal-on-scroll — the Rv contract: rise ~12px with the spring curve.
 * Matches the retired `.rv → .is-in` CSS so existing pages read identically.
 * Dynamic: pass the entry delay (seconds) through `custom`.
 */
export const reveal: Variants = {
  hidden: { opacity: 0, y: distances.medium, scale: 0.985 },
  visible: (delay: number = 0) => ({
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { ...transitions.move, delay, opacity: { ...transitions.move, ease: "easeOut", delay } },
  }),
};

/** Expand/collapse for disclosure regions driven by Motion height animation. */
export const expand: Variants = {
  collapsed: { height: 0, opacity: 0, transition: transitions.standard },
  expanded: {
    height: "auto",
    opacity: 1,
    transition: { ...springs.spatial, opacity: transitions.standard },
  },
};

/** A press: gives to 96% and springs back (DESIGN.md, "Movement"). */
export const press = {
  whileTap: { scale: pressScale, transition: { duration: durations.press, ease } },
  transition: springs.pressBack,
} as const;

/**
 * Stagger helper — orchestrate children without hand-timing delays.
 * Usage: `transition={{ ...stagger(0.07) }}` on a `visible` parent variant.
 */
export function stagger(step = 0.07, delayChildren = 0) {
  return { staggerChildren: step, delayChildren } as const;
}
