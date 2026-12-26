import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * DESIGN.md, "Validation": a missing or wrong field shows DRVN's own line,
 * never the browser's bubble. A form that holds a rule the browser would
 * check (`required`, an email, a pattern, a least or most) is `noValidate`,
 * which `useFieldErrors` sets, so the bubble cannot open.
 */

const SRC = join(__dirname, "..");

/** Forms left to the browser, each with the reason. Add to this only with one. */
const LEFT: Record<string, string> = {
  "app/(admin)/admin/agent/agent-admin-forms.tsx":
    "Staff only. Its amounts are drawn by the server page and handed in, so they cannot be given a line without moving them into the form.",
  "app/(admin)/admin/agent/page.tsx": "Staff only. A plain GET form on a server page, with one field.",
};

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "examples" || entry.name === "stories" ? [] : files(path);
    return /\.tsx$/.test(entry.name) && !/\.(test|stories|examples)\.tsx$/.test(entry.name) ? [path] : [];
  });
}

/** Comments say "required" in plain words; only code counts. A comment
 *  starts a line or follows a brace, so `accept="image/*"` is not one. */
const code = (source: string) => source.replace(/(^|[\s{(])\/\*[\s\S]*?\*\//gm, "$1").replace(/^\s*\/\/.*$/gm, "");

const DRAWS_A_FORM = /<form\b|<motion\.form\b|as="form"|<Form\b/;
const BROWSER_CHECKS = /\n\s*required\s*(\n|\/>|=\{true\})|\srequired\s|type="(email|url|number)"|\bpattern=|\bminLength=|\bmin=\{|\bmax=\{/;
const DRVN_CHECKS = /\bnoValidate\b|useFieldErrors\(/;

describe("no form is left to the browser's bubble", () => {
  const all = files(SRC).map((path) => ({ name: relative(SRC, path), source: code(readFileSync(path, "utf8")) }));

  it("every form with a rule the browser would check is noValidate", () => {
    const left = all
      .filter(({ source }) => DRAWS_A_FORM.test(source) && BROWSER_CHECKS.test(source) && !DRVN_CHECKS.test(source))
      .map(({ name }) => name)
      .filter((name) => !(name in LEFT));
    expect(left, "Use useFieldErrors (src/components/ui/use-field-errors.ts) on these forms").toEqual([]);
  });

  it("each form in a file is checked on its own, not the file as a whole", () => {
    // One checked form must not cover for a second one beside it. A form
    // runs from where it opens to where it closes (or, drawn by another
    // component with as="form", to the next form or the file's end), and
    // one that holds a rule says noValidate or spreads the hook's props
    // where it opens.
    const left = all
      .filter(({ name }) => !(name in LEFT))
      .flatMap(({ name, source }) => {
        const opens = [...source.matchAll(new RegExp(DRAWS_A_FORM.source, "g"))].map((match) => match.index);
        return opens
          .map((start, at) => {
            const rest = source.slice(start, opens[at + 1] ?? source.length);
            const close = rest.search(/<\/(form|motion\.form|Form)>/);
            return close < 0 ? rest : rest.slice(0, close);
          })
          .filter((form) => BROWSER_CHECKS.test(form) && !/\bnoValidate\b|\{\.\.\.\w*\.?form\}/.test(form.slice(0, 600)))
          .map(() => name);
      });
    expect(left, "A form here holds a rule the browser would check and is not noValidate").toEqual([]);
  });

  it("the list of forms left alone names only files that still need it", () => {
    for (const name of Object.keys(LEFT)) {
      const file = all.find((entry) => entry.name === name);
      expect(file, `${name} is gone: take it off the list`).toBeDefined();
      expect(DRVN_CHECKS.test(file!.source), `${name} is checked DRVN's way now: take it off the list`).toBe(false);
    }
  });

  it("nothing asks the browser to show its bubble", () => {
    const asks = all.filter(({ source }) => /\.reportValidity\(/.test(source)).map(({ name }) => name);
    expect(asks).toEqual([]);
  });
});
