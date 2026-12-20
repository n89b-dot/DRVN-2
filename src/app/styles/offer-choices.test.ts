import { readFileSync } from "node:fs";
import { join } from "node:path";

import postcss, { type AtRule } from "postcss";
import { describe, expect, it } from "vitest";

const css = postcss.parse(readFileSync(join(process.cwd(), "src/app/styles/09-states-content.css"), "utf8"));
const flexOf = (selector: string, inPhone: boolean) => {
  let flex: string | undefined;
  css.walkRules(selector, (rule) => {
    const media = rule.parent?.type === "atrule" ? (rule.parent as AtRule).params : null;
    if ((media === "(max-width: 767px)") === inPhone) rule.walkDecls("flex", (d) => void (flex = d.value));
  });
  return flex;
};

/** An offer's choices, as drawn (round 9, C1 review): Accept the wide black
 *  button; on a phone its own row, the grey ones sharing the next. */
describe("an offer's choices", () => {
  it("Accept grows to fill the row beside Counter and Pass", () => {
    expect(flexOf(".offercard__choices > .btn--live", false)).toBe("1 1 auto");
  });
  it("on a phone Accept takes a row and the others share the next, never one alone", () => {
    expect(flexOf(".offercard__choices > .btn--live", true)).toBe("1 1 100%");
    expect(flexOf(".offercard__choices > .btn", true)).toBe("1 1 0");
  });
});
