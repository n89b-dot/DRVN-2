import { readFileSync } from "node:fs";
import { join } from "node:path";

import postcss, { type AtRule } from "postcss";
import { describe, expect, it } from "vitest";

const css = postcss.parse(readFileSync(join(process.cwd(), "src/app/styles/06-cards-feeds.css"), "utf8"));
const declOf = (selector: string, prop: string, container: string | null) => {
  let value: string | undefined;
  css.walkRules(selector, (rule) => {
    const at = rule.parent?.type === "atrule" ? (rule.parent as AtRule) : null;
    const where = at?.name === "container" ? at.params : null;
    if (where === container) rule.walkDecls(prop, (d) => void (value = d.value));
  });
  return value;
};

/** DESIGN.md, Layout: cards 8px apart on a phone; 20px sideways and 24px
 *  down on a wide screen. Home's phone cards allow three lines of title
 *  (round 9, 22). */
describe("the Home wall's spacing (round 9, 22)", () => {
  it("8px apart on a phone", () => {
    expect(declOf(".colwall__list", "gap", null)).toBe("8px");
  });
  it("24px down and 20px across from three columns", () => {
    expect(declOf(".colwall__list", "gap", "colwall (min-width: 560px)")).toBe("24px 20px");
  });
  it("a phone's Home card takes up to three lines of title", () => {
    expect(declOf(".partcard--home .partcard__title", "-webkit-line-clamp", "colwall (max-width: 559px)")).toBe("3");
  });

  it("Home's card: 12 under the text, the text 16 in from the edge, the title at weight 500 (Tuner's wall tile)", () => {
    expect(declOf(".partcard--home", "padding-bottom", null)).toBe("var(--space-3)");
    expect(declOf(".partcard--home .partcard__body", "padding", null)).toBe("var(--space-2) var(--space-2) 0");
    expect(declOf(".partcard--home .partcard__title", "font-weight", null)).toBe("500");
  });
  it("the sentence stands 48 above the band on a phone", () => {
    expect(declOf(".wallhead > .wallhead__said", "margin-bottom", null)).toBe("var(--space-8)");
  });
});
