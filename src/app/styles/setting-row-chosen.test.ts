import { readFileSync } from "node:fs";
import { join } from "node:path";

import postcss from "postcss";
import { describe, expect, it } from "vitest";

/** Settings: the destination open beside the list is chosen, drawn black, not
 *  the grey of a hover (round 9, 24). */
describe("the chosen settings row", () => {
  const css = postcss.parse(readFileSync(join(process.cwd(), "src/app/styles/04-actions-rows.css"), "utf8"));
  const decls = (selector: string) => {
    const out: Record<string, string> = {};
    css.walkRules((rule) => {
      if (rule.selectors.includes(selector)) {
        rule.walkDecls((d) => {
          out[d.prop] = d.value;
        });
      }
    });
    return out;
  };

  it("is black with light words, as where you are is drawn", () => {
    expect(decls(".settingrow.is-on")).toMatchObject({ background: "var(--ink)", color: "var(--on-ink)" });
  });

  it("is never drawn the hover's grey", () => {
    css.walkRules((rule) => {
      if (rule.selectors.some((s) => s.includes("settingrow") && s.includes(".is-on") && !s.includes(":not(.is-on)"))) {
        rule.walkDecls("background", (d) => expect(d.value, rule.selector).not.toBe("var(--canvas-2)"));
      }
    });
    expect(Object.keys(decls("a.settingrow:hover:not(.is-on)"))).toContain("background");
  });
});
