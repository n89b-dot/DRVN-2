import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import postcss from "postcss";
import { describe, expect, it } from "vitest";

/**
 * Every text size comes from one list: the `--text-*` sizes in
 * 00-tokens-base.css, named for DESIGN.md's jobs (row 1.6 of
 * docs/plans/2026-12-tuner-build.md). A stylesheet rule names its size,
 * `font-size: var(--text-label)`; it never types one, `font-size: 12px`.
 * So the Tuner type pass changes a job's size in one place.
 */

const STYLES = __dirname;
const TOKENS = "00-tokens-base.css";

function sheets(): string[] {
  return readdirSync(STYLES)
    .filter((f) => f.endsWith(".css"))
    .sort();
}

/** The names on the list, from the `@theme` block. */
function textSizeNames(): Set<string> {
  const names = new Set<string>();
  postcss.parse(readFileSync(join(STYLES, TOKENS), "utf8")).walkAtRules("theme", (theme) => {
    theme.walkDecls(/^--text-/, (decl) => {
      if (!decl.prop.endsWith("--line-height")) names.add(decl.prop.slice("--text-".length));
    });
  });
  return names;
}

/** A size typed as a number: `12px`, `0.8em`, `1.2rem`, `110%`, or a clamp of them. */
const TYPED_SIZE = /(^|[\s(,])(\d*\.?\d+)(px|rem|em|pt|vw|vh|%)\b|clamp\(/;

/** What is wrong with one font declaration, or null. */
export function fontSizeProblem(prop: string, value: string, names: Set<string>): string | null {
  const v = value.replace(/\s*!important\s*$/, "").trim();
  if (prop === "font-size") {
    if (v === "inherit" || v === "100%") return null;
    const named = /^var\(--text-([\w-]+)\)$/.exec(v);
    if (!named) return `types its size: font-size: ${v}`;
    return names.has(named[1]) ? null : `names a size that is not on the list: ${v}`;
  }
  // `font` shorthand: weight, size, then "/ line-height" and the family.
  if (v === "inherit") return null;
  const size = v.split("/")[0];
  for (const m of size.matchAll(/var\(--text-([\w-]+)\)/g)) {
    if (!names.has(m[1])) return `names a size that is not on the list: ${m[0]}`;
  }
  const withoutNames = size.replace(/var\([^)]*\)/g, "");
  return TYPED_SIZE.test(withoutNames.replace(/^\s*\d{3}\b/, "")) ? `types its size: font: ${v}` : null;
}

describe("every text size comes from the shared list (Tuner 1.6)", () => {
  const names = textSizeNames();

  it("the list holds DESIGN.md's eleven jobs", () => {
    for (const job of [
      "statement-xl",
      "statement-l",
      "statement",
      "statement-s",
      "title",
      "section",
      "price",
      "body",
      "control",
      "small",
      "label",
    ]) {
      expect(names, job).toContain(job);
    }
  });

  it("no stylesheet rule types a font size", () => {
    const problems: string[] = [];
    for (const file of sheets()) {
      const root = postcss.parse(readFileSync(join(STYLES, file), "utf8"), { from: file });
      root.walkDecls(/^(font-size|font)$/, (decl) => {
        const problem = fontSizeProblem(decl.prop, decl.value, names);
        if (problem) problems.push(`${file}:${decl.source?.start?.line} ${problem}`);
      });
    }
    expect(problems, "Name the size from the --text-* list in 00-tokens-base.css").toEqual([]);
  });

  it("the check refuses typed sizes and unknown names, and passes named ones", () => {
    const list = new Set(["label", "body", "title-20-28"]);
    expect(fontSizeProblem("font-size", "12px", list)).toMatch(/types/);
    expect(fontSizeProblem("font-size", "0.8em", list)).toMatch(/types/);
    expect(fontSizeProblem("font-size", "clamp(24px, 2vw, 32px)", list)).toMatch(/types/);
    expect(fontSizeProblem("font-size", "var(--text-micro)", list)).toMatch(/not on the list/);
    expect(fontSizeProblem("font", "600 20px/1.1 var(--sans)", list)).toMatch(/types/);
    expect(fontSizeProblem("font-size", "var(--text-label) !important", list)).toBeNull();
    expect(fontSizeProblem("font-size", "inherit", list)).toBeNull();
    expect(fontSizeProblem("font", "600 var(--text-title-20-28) / 1.1 var(--sans)", list)).toBeNull();
    expect(fontSizeProblem("font", "400 var(--text-label)/1.3 var(--mono)", list)).toBeNull();
    expect(fontSizeProblem("font", "inherit", list)).toBeNull();
  });
});
