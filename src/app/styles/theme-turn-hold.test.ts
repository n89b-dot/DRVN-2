import { readFileSync } from "node:fs";
import { join } from "node:path";

import postcss from "postcss";
import { describe, expect, it } from "vitest";

/** Seen in the theme-turn pictures (round 9): halfway across, controls on the
 *  new side were still fading their own colours. While the theme turns, no
 *  colour eases, so the side behind the red line is already finished. */
describe("the theme turn holds every transition while it runs (round 9)", () => {
  it("html[data-turning] turns transitions off on everything, before and after included", () => {
    const css = postcss.parse(readFileSync(join(process.cwd(), "src/app/styles/10-unlayered-motion.css"), "utf8"));
    let found: { selectors: string[]; value: string; important: boolean; layered: boolean } | null = null;
    css.walkRules((rule) => {
      if (!rule.selectors.some((sel) => sel.trim() === "html[data-turning] *")) return;
      rule.walkDecls("transition", (d) => {
        found = { selectors: rule.selectors.map((sel) => sel.trim()), value: d.value, important: d.important, layered: rule.parent?.type !== "root" };
      });
    });
    expect(found).toEqual({
      selectors: ["html[data-turning] *", "html[data-turning] *::before", "html[data-turning] *::after"],
      value: "none",
      // It has to beat every component's own transition, layered or not.
      important: true,
      layered: false,
    });
  });
});
