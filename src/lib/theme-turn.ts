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

/** Which theme the page is in now: the DOM is the truth, as the root layout
 *  stamps it from the cookie before first paint. */
export function isNight(): boolean {
  return document.documentElement.dataset.theme === "dark";
}

function setNight(night: boolean) {
  const root = document.documentElement;
  if (night) root.dataset.theme = "dark";
  else delete root.dataset.theme;
  document.cookie = `ls-theme=${night ? "night" : "day"}; path=/; max-age=31536000; SameSite=Lax`;
}

/** Turn to the other theme, then tell `changed` (the switch's own state). */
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
