import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * DRVN has no posts (docs/PRD.md): what a seller brings from somewhere else
 * is a listing, and they put it up, never "post" it. The import flow's words
 * say so (round 9). Comments, the `post_text` field's name and HTTP's POST
 * are not words a person reads.
 */
const FILES = [
  "src/app/(product)/sell/import/import-flow.tsx",
  "src/app/(product)/sell/import/actions.ts",
  "src/app/(product)/sell/import/page.tsx",
  "src/app/(product)/sell/page.tsx",
  "src/app/(product)/sell/sell-form.tsx",
  "src/lib/listing-import/errors.ts",
  "src/lib/listing-import/engine.ts",
];

function readable(file: string): string[] {
  const text = readFileSync(join(process.cwd(), file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
  return text
    .split("\n")
    .map((line) => line.replace(/(^|[^:])\/\/.*$/, "$1"))
    .filter((line) => /\bpost(s|ed|ing)?\b/i.test(line.replace(/post_text|\bPOST\b|postgres\w*/g, "")));
}

describe("the import flow never calls a listing a post (round 9)", () => {
  for (const file of FILES) {
    it(file, () => {
      expect(readable(file)).toEqual([]);
    });
  }
});
