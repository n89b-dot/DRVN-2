import { readFileSync } from "node:fs";
import { join } from "node:path";

import postcss from "postcss";
import { describe, expect, it } from "vitest";

const read = (file: string) => postcss.parse(readFileSync(join(process.cwd(), "src/app/styles", file), "utf8"));
const cards = read("06-cards-feeds.css");
const motion = read("10-unlayered-motion.css");

const rulesFor = (selector: RegExp) => {
  const found: { selector: string; decls: Record<string, string> }[] = [];
  cards.walkRules((rule) => {
    if (!selector.test(rule.selector)) return;
    const decls: Record<string, string> = {};
    rule.walkDecls((d) => void (decls[d.prop] = d.value));
    found.push({ selector: rule.selector, decls });
  });
  return found;
};

/** Unfold (DESIGN.md): a dealt row's pills, and only its pills. */
describe("the deal (Astra 8)", () => {
  it("an arrow and the chosen piece take no turn: only pills are dealt, and only pills are counted", () => {
    const animated = rulesFor(/^\.filters--deal > /).filter((rule) => rule.decls.animation);
    expect(animated.map((rule) => rule.selector)).toEqual([".filters--deal > .fbtn"]);
    const counted = rulesFor(/^\.filters--deal > .*nth-child/).map((rule) => rule.selector);
    expect(counted.length).toBeGreaterThan(0);
    for (const selector of counted) expect(selector).toMatch(/nth-child\([^)]* of \.fbtn\)/);
  });

  it("the first pill starts at 50ms and every later one 28ms after, by their named times", () => {
    const [deal] = rulesFor(/^\.filters--deal > \.fbtn$/);
    expect(deal.decls["animation-delay"]).toBe("calc(var(--t-deal-start) + var(--deal-at, 0) * var(--t-deal-step))");
    const tokens = readFileSync(join(process.cwd(), "src/app/styles/00-tokens-base.css"), "utf8");
    expect(tokens).toMatch(/--t-deal-start: 50ms;/);
    expect(tokens).toMatch(/--t-deal-step: 28ms;/);
  });

  it("each pill comes from the side of what opened the row, 12px above", () => {
    let from = "";
    motion.walkAtRules("keyframes", (at) => {
      if (at.params === "deal") at.walkDecls("translate", (d) => void (from = d.value));
    });
    expect(from).toBe("var(--deal-x, 0px) calc(-1 * var(--space-3))");
  });
});

/** Home's movement takes its times from the tokens. */
describe("Home's movement recipes use their named times", () => {
  it("the sentence, the arrow and the deal name their times", () => {
    const text = readFileSync(join(process.cwd(), "src/app/styles/06-cards-feeds.css"), "utf8");
    expect(text).toMatch(/wallhead-leave var\(--t-say-leave\)/);
    expect(text).toMatch(/wallhead-arrive var\(--t-say\)/);
    expect(text).toMatch(/trace var\(--t-trace\) var\(--ease-fade\) var\(--t-trace-start\)/);
  });
});
