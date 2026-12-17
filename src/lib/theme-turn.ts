/**
 * Turning the theme over (DESIGN.md, "Movement": "A red line crosses the
 * screen with the other theme behind it"). One turn for the member's bar and
 * the admin console's rail, so the two never drift apart.
 *
 * The page's root is captured only while it turns (`html[data-turning]`,
 * 10-unlayered-motion.css): the new theme is uncovered left to right behind
 * a 2px red line. Without view transitions, or when a person has asked for
 * less movement, the theme changes at once.
 */

import { useSyncExternalStore } from "react";

/** Which theme the page is in now: the DOM is the truth, as the root layout
 *  stamps it from the cookie before first paint. */
export function isNight(): boolean {
  return document.documentElement.dataset.theme === "dark";
}

/** Every theme control on the page (the bar's, the phone menu's, Settings'
 *  and the console's) hears every change, so they never disagree. */
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Whether the page is in the dark theme, kept in step with every switch.
 *  `initialNight` is the cookie's answer, for the server's first draw. */
export function useNight(initialNight: boolean): boolean {
  return useSyncExternalStore(subscribe, isNight, () => initialNight);
}

function setNight(night: boolean) {
  const root = document.documentElement;
  if (night) root.dataset.theme = "dark";
  else delete root.dataset.theme;
  // The cookie is the only store: the root layout reads it on every page.
  document.cookie = `ls-theme=${night ? "night" : "day"}; path=/; max-age=31536000; SameSite=Lax`;
  listeners.forEach((listener) => listener());
}

/** Turn to the other theme; every switch hears it. `changed` is told too. */
export function turnTheme(changed?: () => void): void {
  const root = document.documentElement;
  const night = !isNight();
  const apply = () => {
    setNight(night);
    changed?.();
  };
  const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  if (typeof document.startViewTransition !== "function" || still || root.dataset.turning !== undefined) {
    apply();
    return;
  }
  const line = document.createElement("i");
  line.className = "turnline";
  line.setAttribute("aria-hidden", "true");
  root.dataset.turning = "";
  const done = () => {
    delete root.dataset.turning;
    line.remove();
  };
  try {
    const turn = document.startViewTransition(() => {
      apply();
      document.body.appendChild(line);
    });
    turn.finished.then(done, done);
  } catch {
    apply();
    done();
  }
}

/** Turn to the theme asked for, if the page is not in it already. */
export function chooseTheme(night: boolean): void {
  if (isNight() !== night) turnTheme();
}
