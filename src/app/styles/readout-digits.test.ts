import { readFileSync } from "node:fs";
import { join } from "node:path";

import postcss from "postcss";
import { describe, expect, it } from "vitest";

const css = postcss.parse(readFileSync(join(process.cwd(), "src/app/styles/09-states-content.css"), "utf8"));
const em = (value: string | undefined) => (value?.endsWith("em") ? Number.parseFloat(value) : 0);

/** The Readout's digits keep their ink (round 9, C1 review): no 0 loses its right edge. */
describe("a Readout digit's window", () => {
  it("reaches past the tightest letter spacing on the right, and gives it back", () => {
    const decls: Record<string, string> = {};
    css.walkRules(".readout__d", (rule) => rule.walkDecls((d) => void (decls[d.prop] = d.value)));
    const tokens = readFileSync(join(process.cwd(), "src/app/styles/00-tokens-base.css"), "utf8");
    const tightest = Math.max(...[...tokens.matchAll(/--text-readout-[\w-]+--letter-spacing:\s*(-?[\d.]+)em/g)].map((m) => -Number(m[1])));
    expect(tightest).toBeGreaterThan(0);
    // The box is a figure's advance less the letter spacing; the window must show the rest.
    expect(em(decls["padding-right"])).toBeGreaterThan(tightest);
    expect(em(decls["margin-right"])).toBe(-em(decls["padding-right"]));
  });
});
