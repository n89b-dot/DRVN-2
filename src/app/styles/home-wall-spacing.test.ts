import { readFileSync } from "node:fs";
import { join } from "node:path";

import postcss, { type AtRule } from "postcss";
import { describe, expect, it } from "vitest";

const css = postcss.parse(readFileSync(join(process.cwd(), "src/app/styles/06-cards-feeds.css"), "utf8"));
/** Where a rule applies: null for everywhere, a container query's own
 *  words, or "media …" for a media query (which is not everywhere). */
const whereOf = (rule: { parent?: unknown }) => {
  const at = (rule.parent as { type?: string } | undefined)?.type === "atrule" ? (rule.parent as AtRule) : null;
  return at?.name === "container" ? at.params : at?.name === "media" ? `media ${at.params}` : null;
};
const declOf = (selector: string, prop: string, container: string | null) => {
  let value: string | undefined;
  css.walkRules(selector, (rule) => {
    if (whereOf(rule) === container) rule.walkDecls(prop, (d) => void (value = d.value));
  });
  return value;
};
/** The order in the file of each declaration of `prop` on `selector`, by
 *  where it applies: two rules as specific as each other, the later wins. */
const orderOf = (selector: string, prop: string) => {
  const seen: (string | null)[] = [];
  css.walkRules(selector, (rule) => rule.walkDecls(prop, () => void seen.push(whereOf(rule))));
  return seen;
};

/** DESIGN.md, Layout: Home's wall 12px apart on a phone (its drawing's,
 *  ruled 18 Dec 2026); 20px sideways and 24px down on a wide screen. Home's phone cards allow three lines of title
 *  (round 9, 22). */
describe("the Home wall's spacing (round 9, 22)", () => {
  it("Home's sentence is its drawing's size: 30 on a phone, 44 to 66 wide", () => {
    expect(declOf(".wallhead .wallhead__said", "font-size", null)).toBe("var(--text-statement-s-30)");
    expect(declOf(".wallhead .wallhead__said", "font-size", "media (min-width: 901px)")).toBe("var(--text-statement-xl-44-66)");
    expect(orderOf(".wallhead .wallhead__said", "font-size")).toEqual([null, "media (min-width: 901px)"]);
  });
  it("12px apart on a phone", () => {
    expect(declOf(".colwall__list", "gap", null)).toBe("12px");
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
  // A phone (trial, Neil, 24 Dec 2026): the sentence takes the room its words
  // need, with no empty line kept under it, and the band stands 24 under its
  // last line (8, and the head's own 16); 20 clears the search above. Wide is
  // as Tuner's Home has it: two lines' room, and 40 to the band (24 and 16).
  it("on a phone the sentence keeps no empty room and the band stands 24 under it; 40 under two lines wide, and the wide rule comes after (so it wins)", () => {
    expect(declOf(".wallhead", "gap", null)).toBe("var(--space-4)");
    expect(declOf(".wallhead", "padding", null)).toBe("var(--space-5) 0 var(--space-2)");
    expect(declOf(".wallhead__said", "min-height", null)).toBeUndefined();
    expect(declOf(".wallhead .wallhead__said", "min-height", "media (min-width: 901px)")).toBe("2lh");
    expect(declOf(".wallhead > .wallhead__said", "margin-bottom", null)).toBe("var(--space-2)");
    expect(declOf(".wallhead > .wallhead__said", "margin-bottom", "media (min-width: 901px)")).toBe("var(--space-6)");
    expect(orderOf(".wallhead > .wallhead__said", "margin-bottom")).toEqual([null, "media (min-width: 901px)"]);
  });
});
