import { readFileSync } from "node:fs";
import { join } from "node:path";

import postcss from "postcss";
import { describe, expect, it } from "vitest";

const read = (file: string) => postcss.parse(readFileSync(join(process.cwd(), "src/app/styles", file), "utf8"));
const declsOf = (file: string, selector: string) => {
  const out: Record<string, string> = {};
  read(file).walkRules(selector, (rule) => {
    // Unlayered only: a layered rule loses to the global ring.
    if (rule.parent?.type !== "root") return;
    rule.walkDecls((d) => void (out[d.prop] = d.value));
  });
  return out;
};

/** A suspected fault, confirmed (round 9): the card title's clamp hid its
 *  link's focus ring. The ring now goes round the whole card. */
describe("the part card title's focus ring (round 9)", () => {
  it("the title is clamped, so its link draws no ring of its own", () => {
    expect(declsOf("00-tokens-base.css", ".partcard__title a:focus-visible")).toEqual({ outline: "none" });
  });
  it("the whole card shows the ring while its title link has focus", () => {
    expect(declsOf("00-tokens-base.css", ".partcard:has(.partcard__title a:focus-visible)")).toEqual({
      outline: "2px solid var(--ink)",
      "outline-offset": "3px",
    });
  });
});
