import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * A name given with `aria-label` only reaches a screen reader when the
 * element has a role. On a plain `div` or `span` it is dropped: a filter row
 * labelled "Filter by status" is read as nothing, and a count badge labelled
 * "3 waiting" is read as "3". Give the element its role (`group`, `region`,
 * `img` for a badge or dot) or put the words in the text.
 *
 * Tests find things by role and name (Tuner 1.7), so a name that never
 * reaches the page cannot be found either.
 */

const ROOT = resolve(__dirname, "..", "..");
const SRC = join(ROOT, "src");

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return tsxFiles(path);
    return name.endsWith(".tsx") && !name.endsWith(".test.tsx") ? [path] : [];
  });
}

/** Opening tags of generic elements, attributes may hold `{…}` expressions. */
const GENERIC_TAG = /<(div|span|p|b|i|em|strong)\b((?:[^<>{}]|\{(?:[^{}]|\{[^{}]*\})*\})*)>/g;

export function namesWithoutRole(source: string): number[] {
  const lines: number[] = [];
  for (const match of source.matchAll(GENERIC_TAG)) {
    const attrs = match[2];
    // A spread (`{...attributes}` from a drag library) may carry the role.
    if (/\saria-label=/.test(attrs) && !/\srole=/.test(attrs) && !/\{\s*\.\.\./.test(attrs)) {
      lines.push(source.slice(0, match.index).split("\n").length);
    }
  }
  return lines;
}

describe("an aria-label is only given where it is read (Tuner 1.7)", () => {
  it("no div or span carries an aria-label without a role", () => {
    const problems = tsxFiles(SRC).flatMap((file) =>
      namesWithoutRole(readFileSync(file, "utf8")).map((line) => `${relative(ROOT, file)}:${line}`),
    );
    expect(problems, "Give the element a role (group, region, img) or put the words in its text").toEqual([]);
  });

  it("the check finds a bare label and leaves a labelled role alone", () => {
    const sample = [
      '<div className="filters" aria-label="Filter by status">',
      '<span className="n" aria-label={`${badge} waiting`}>',
      '<div role="group" aria-label="Filter by status">',
      '<section aria-label="Needs attention">',
      '<span className="dot" />',
      '<div ref={setNodeRef} aria-label={label} {...attributes}>',
    ].join("\n");
    expect(namesWithoutRole(sample)).toEqual([1, 2]);
  });
});
