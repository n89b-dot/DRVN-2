import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * DESIGN.md: when a person has asked their device for less movement, every
 * movement is a plain cut. CSS movement is cut by one rule in
 * `10-unlayered-motion.css`; these tests hold that rule and that the
 * movement patterns' keyframes are all drawn by CSS, where it reaches.
 */

const DIR = join(process.cwd(), "src/app/styles");
const motion = readFileSync(join(DIR, "10-unlayered-motion.css"), "utf8");
const all = readdirSync(DIR)
  .filter((name) => name.endsWith(".css"))
  .map((name) => readFileSync(join(DIR, name), "utf8"))
  .join("\n");

describe("reduce motion cuts every CSS movement (DESIGN.md, Movement)", () => {
  it("has the one rule: every animation and transition, on every element, ends at once", () => {
    const block = motion.slice(motion.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(block).toMatch(/\*,\s*::before,\s*::after\s*\{/);
    for (const line of [
      "animation-duration: 0.01ms !important",
      "animation-delay: 0s !important",
      "transition-duration: 0.01ms !important",
      "transition-delay: 0s !important",
    ]) {
      expect(block).toContain(line);
    }
  });

  // Give's mark, Say, Unfold, Tick and Send: each is a CSS animation, so the
  // rule above makes it a cut. It still ends, so Said hears its end and lets
  // the old words go.
  it.each(["mark-on", "said-arrive", "said-leave", "unfold-down", "deal", "tick-draw", "send-lift", "develop", "turn-to"])(
    "%s is a keyframe the stylesheet draws",
    (name) => {
      expect(motion).toContain(`@keyframes ${name} {`);
      expect(all).toMatch(new RegExp(`animation:\\s*${name}\\b`));
    },
  );

  // The rule above makes every change a 0.01ms transition, and a transition
  // holds its starting value until the next frame. The chosen piece is 0 by 0
  // and hidden before it is placed, so it must not transition until it is
  // live: for that frame its row, which has given up its own black, would
  // show light words on the light ground (CI run 52809778353).
  it("the chosen piece is placed without a transition, and only a live piece moves", () => {
    const rule = (selector: string) => {
      const at = all.indexOf(`  ${selector} {`);
      expect(at, selector).toBeGreaterThan(-1);
      return all.slice(at, all.indexOf("}", at));
    };
    expect(rule(".chosen-piece")).toMatch(/\n\s*transition: none;/);
    expect(rule(".chosen-piece.is-live")).toMatch(/transition:\s*transform var\(--t-slide\)/);
    // Nothing unlayered gives the piece a transition back.
    expect(motion).not.toMatch(/\.chosen-piece[^{]*\{[^}]*transition(?!-duration|-delay)/);
  });

  // Give on rows and toggles, Roll and the Stepper's tick are transitions.
  it.each([
    [".convrow", "scale var(--t-press-back)"],
    [".step__n::after", "clip-path var(--t-tick)"],
  ])("%s moves by a transition", (selector, transition) => {
    const at = all.indexOf(`${selector} {`);
    expect(at).toBeGreaterThan(-1);
    expect(all.slice(at, all.indexOf("}", at))).toContain(transition);
  });
});
