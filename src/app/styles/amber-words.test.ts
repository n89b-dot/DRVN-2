import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Amber is for a small mark (an order's state dot, an alert's icon) or a
 * tint, never for words: an amber word comes out brown on the light canvas
 * (DESIGN.md, "Colour"). "4 to dispatch" was brown at the top of Sales and
 * a warn Badge's words were amber; both are ink now, the Badge on the amber
 * tint. No rule in the stylesheets gives words the warn colour, through
 * `--warn` or `--warn-text`; only a rule for an icon (`__ico`) may.
 */
const WARN_WORDS = /(^|[\s;{])color:\s*var\(--warn(-text)?\)/;

function rules(css: string): { selector: string; body: string }[] {
  // The innermost rule blocks: a selector and a body with no braces in it.
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
    selector: match[1].replace(/\/\*[\s\S]*?\*\//g, "").trim(),
    body: match[2],
  }));
}

describe("no word in the warn colour (7.1c, 7.1e)", () => {
  const dir = join(process.cwd(), "src/app/styles");
  const sheets = readdirSync(dir)
    .filter((name) => name.endsWith(".css"))
    .map((name) => ({ name, css: readFileSync(join(dir, name), "utf8") }));

  it("no stylesheet colours words with --warn or --warn-text", () => {
    const offenders = sheets.flatMap(({ name, css }) =>
      rules(css)
        .filter(({ body }) => WARN_WORDS.test(body))
        .filter(({ selector }) => !selector.split(",").every((part) => /__ico\b/.test(part)))
        .map(({ selector }) => `${name}: ${selector}`),
    );
    expect(offenders).toEqual([]);
  });

  it("a warn Badge is ink words on the amber tint", () => {
    const page = sheets.find(({ name }) => name === "03-page.css")!.css;
    const warn = rules(page).find(({ selector }) => selector === ".chip--warn");
    expect(warn?.body).toContain("background: var(--warn-tint)");
    expect(warn?.body).toContain("color: var(--ink)");
  });

  it("would catch amber words (the check itself)", () => {
    const caught = rules(".x { color: var(--warn-text); } .y__ico { color: var(--warn-text); } .z { color: var(--warn); }")
      .filter(({ body }) => WARN_WORDS.test(body))
      .filter(({ selector }) => !/__ico\b/.test(selector))
      .map(({ selector }) => selector);
    expect(caught).toEqual([".x", ".z"]);
  });
});
