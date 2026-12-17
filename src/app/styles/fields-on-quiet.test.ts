import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const css = (file: string) => readFileSync(join(__dirname, file), "utf8");

/** A field and a quiet block are the same grey (--canvas-2), so a field on
 *  one vanished (the return tile's Carrier and Tracking number). On a quiet
 *  block it is drawn white, as the grey buttons there are, and its hover and
 *  focus still draw over that. */
describe("fields on a grey (quiet) block are drawn white (7.1d)", () => {
  it("a plain field, before its hover and focus", () => {
    const forms = css("08-forms.css");
    const at = forms.indexOf(".tile--deep .ctl {");
    expect(at).toBeGreaterThan(-1);
    expect(forms.slice(at, forms.indexOf("}", at))).toContain("background-color: var(--raised)");
    expect(at).toBeLessThan(forms.indexOf(".ctl:hover:not(:disabled, :focus)"));
    expect(at).toBeLessThan(forms.indexOf(".ctl:focus,"));
  });

  it("a field with a prefix ($), before its focus", () => {
    const states = css("09-states-content.css");
    const at = states.indexOf(".tile--deep .ctl__prefix {");
    expect(at).toBeGreaterThan(-1);
    expect(states.slice(at, states.indexOf("}", at))).toContain("background: var(--raised)");
    expect(at).toBeLessThan(states.indexOf(".ctl__prefix:focus-within {"));
  });

  it("an empty checkbox, before its hover", () => {
    const forms = css("08-forms.css");
    const at = forms.indexOf(".tile--deep input.sq:not(:checked) {");
    expect(at).toBeGreaterThan(-1);
    expect(at).toBeLessThan(forms.indexOf("input.sq:hover:not(:disabled, :checked)"));
  });
});
