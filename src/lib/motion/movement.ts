import { LESS_MOVEMENT_QUERY, lessMovement } from "./less-movement";

/**
 * Who owns movement drawn with the Web Animations API (`element.animate`),
 * so it always ends: finished, cancelled, superseded, unmounted, or cut
 * short when the person asks for less movement while it runs (DESIGN.md:
 * then every movement is a plain cut). What rests on the page is already
 * the end of each movement, so ending one early shows the right result.
 *
 * - `createMovement()` is one movement's lifetime (a list narrowing): every
 *   animation, timer and listener it starts is owned, and `stop()` ends them
 *   all, each one's clean-up run once (a leaving copy is removed).
 * - `playLoose()` is a single animation with no lifetime of its own (a
 *   heading's slide): it is ended only by the less-movement setting.
 *
 * Neither ever touches an animation it did not start.
 */
export type Movement = {
  /** Owns a clean-up: run once, when the movement stops or when released. */
  own: (cleanup: () => void) => () => void;
  /** Plays an animation the movement owns; `done` runs once however it ends. */
  play: (element: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions, done?: () => void) => void;
  /** Ends everything it owns, at once. */
  stop: () => void;
  readonly stopped: boolean;
};

export function createMovement(): Movement {
  const cleanups = new Set<() => void>();
  let stopped = false;

  function own(cleanup: () => void) {
    let live = true;
    const release = () => {
      if (!live) return;
      live = false;
      cleanups.delete(release);
      cleanup();
    };
    if (stopped) release();
    else cleanups.add(release);
    return release;
  }

  function play(element: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions, done: () => void = () => {}) {
    if (stopped || lessMovement() || typeof element.animate !== "function") {
      done();
      return;
    }
    const animation = element.animate(frames, options) as Animation | undefined;
    if (!animation) {
      done();
      return;
    }
    const release = own(() => {
      animation.onfinish = null;
      animation.oncancel = null;
      animation.cancel();
      done();
    });
    animation.onfinish = release;
    animation.oncancel = release;
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    for (const release of [...cleanups]) release();
  }

  const movement: Movement = {
    own,
    play,
    stop,
    get stopped() {
      return stopped;
    },
  };

  // Less movement asked for while it runs: it ends at once.
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    const media = window.matchMedia(LESS_MOVEMENT_QUERY);
    const changed = () => {
      if (media.matches) stop();
    };
    media.addEventListener?.("change", changed);
    own(() => media.removeEventListener?.("change", changed));
  }
  return movement;
}

/** Single animations with no lifetime of their own, ended by less movement. */
const loose = new Set<Animation>();
let listening = false;

export function playLoose(element: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions): void {
  if (lessMovement() || typeof element.animate !== "function") return;
  const animation = element.animate(frames, options);
  if (!animation) return;
  loose.add(animation);
  const gone = () => loose.delete(animation);
  animation.addEventListener?.("finish", gone);
  animation.addEventListener?.("cancel", gone);
  if (!listening && typeof window.matchMedia === "function") {
    listening = true;
    window.matchMedia(LESS_MOVEMENT_QUERY).addEventListener?.("change", (event) => {
      if (!event.matches) return;
      for (const each of [...loose]) each.cancel();
    });
  }
}
