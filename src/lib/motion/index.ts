/**
 * DRVN movement — the single source of the movement values (DESIGN.md,
 * "Movement"), mirrored by the CSS values in `00-tokens-base.css`
 * (`--t-*`, `--press-scale*`, `--leave-scale`, `--rise-*`, `--ease-settle`,
 * `--ease-spring`, `--ease-fade`). `motion.test.ts` checks they agree.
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
  /** Choose: the × grows in after the word. CSS `--t-grow`. */
  grow: 0.32,
  /** Choose: a category's shape turns its own way. CSS `--t-choose`. */
  choose: 0.42,
  /** Unfold: a chosen pill's own row opens. CSS `--t-unfold`. */
  unfold: 0.42,
  /** Unfold: its pills are dealt out. CSS `--t-deal`. */
  deal: 0.48,
  /** ... the first after the row starts opening. CSS `--t-deal-start`. */
  dealStart: 0.05,
  /** ... one after another. CSS `--t-deal-step`. */
  dealStep: 0.028,
  /** Unfold: the turn arrow draws itself. CSS `--t-trace`. */
  trace: 0.3,
  /** Appear beside: Clear springs in. CSS `--t-appear`. */
  appear: 0.42,
  /** Say: a statement's new words fade up. CSS `--t-say`. */
  say: 0.36,
  /** ... as the old ones fade out, sooner. CSS `--t-say-leave`. */
  sayLeave: 0.2,
  /** Close: an ending's marks turn into place. CSS `--t-close`. */
  close: 0.72,
  /** ... one after another. CSS `--t-close-step`. */
  closeStep: 0.05,
  /** Narrow: what goes shrinks and fades. CSS `--t-leave`. */
  leave: 0.18,
  /** Narrow: what stays glides in a wave down the screen, at most this long. CSS `--t-wave`. */
  wave: 0.07,
  /** Narrow: new parts rise after what stays has started. CSS `--t-rise-start`. */
  riseStart: 0.09,
  /** ... one after another. CSS `--t-rise-step`. */
  riseStep: 0.03,
  /** Narrow, Home's wall: what stays glides and the wall's height eases. CSS `--t-wall`. */
  wall: 0.46,
  /** ... from 901px wide. CSS `--t-wall-wide`. */
  wallWide: 0.56,
  /** Narrow, Home's wall: a new part fades in as it rises. CSS `--t-rise-fade`. */
  riseFade: 0.3,
  /** Arrive: a page's first screen comes in. CSS `--t-arrive`. */
  arrive: 0.52,
  /** ... one row after another. CSS `--t-arrive-step`. */
  arriveStep: 0.04,
  /** Tick: a tick draws itself. CSS `--t-tick`. */
  tick: 0.3,
  /** Send: a new message of mine joins the thread. CSS `--t-send`. */
  send: 0.36,
  /** Develop: the large photo at a page's head comes up as it lands. CSS `--t-develop`. */
  develop: 0.9,
  /** Swing, the band: the chosen car's photo grows and comes into colour. CSS `--t-swell`. */
  swell: 0.56,
  /** ... as it nears the needle, after the last one has started back. CSS `--t-swell-start`. */
  swellStart: 0.08,
  /** Turn to: the chosen tab's panel rises. CSS `--t-turn-to`. */
  turnTo: 0.42,
  /** Older names, until phase 3 gives each piece its Tuner movement. */
  fast: 0.14,
  standard: 0.26,
  move: 0.58,
} as const;

/** How far a press gives. CSS `--press-scale`. */
export const pressScale = 0.96;

/** How far each kind of thing gives under a press (DESIGN.md, Give). */
export const pressScales = {
  /** A pill or a button. CSS `--press-scale`. */
  pill: pressScale,
  /** A round icon button. CSS `--press-scale-icon`. */
  icon: 0.88,
  /** A row, a card or a list item. CSS `--press-scale-row`. */
  row: 0.985,
  /** A part's photo. CSS `--press-scale-photo`. */
  photo: 0.975,
} as const;

/** What goes when a list narrows shrinks to this. CSS `--leave-scale`. */
export const leaveScale = 0.94;

/** Arrive: at most this many steps, however many rows a page has. */
export const arriveMost = 6;

/** Narrow, Home's wall: new parts in view all rise, at most this many steps apart. */
export const wallRiseMost = 12;

/** Narrow, Home's wall: how long its glide takes at this width, in ms
 *  (`--t-wall`, `--t-wall-wide` from 901px, as the drawing's). */
export function wallGlideMs(): number {
  const wide = typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(min-width: 901px)").matches;
  return (wide ? durations.wallWide : durations.wall) * 1000;
}

/* ------------------------------------------------------------------ */
/* Curves                                                              */
/* ------------------------------------------------------------------ */

/** Colour and opacity: a plain curve. CSS `--ease-fade`. */
export const ease = [0.2, 0.8, 0.2, 1] as const;

/** A photo growing where it stands, and what moves with it. CSS `--ease-swell`. */
export const easeSwell = [0.4, 0, 0.2, 1] as const;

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
  /** The band: the row and the needle keep the photo's own pace. A curve, not a spring. */
  swell: { duration: durations.swell, ease: easeSwell } satisfies Transition,
  /** A press springing back. */
  pressBack,
  /** Older names, until phase 3: small things spring, larger things settle. */
  snappy: pressBack,
  responsive: spring,
  spatial: settle,
  gentle: settle,
} as const;

/* ------------------------------------------------------------------ */
/* Distances — how far things travel (px), on the 4 pixel grid.        */
/* ------------------------------------------------------------------ */

export const distances = {
  /** A surface settling as it leaves. */
  micro: 4,
  /** Say, Send, Arrive. CSS `--rise-s`. */
  small: 8,
  /** Unfold: a dealt pill. CSS `--rise-m`. */
  medium: 12,
  /** Close; a band's words from the side. CSS `--rise-l`. */
  large: 16,
  /** Narrow: a new part. CSS `--rise-xl`. */
  xlarge: 24,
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
