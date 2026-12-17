import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Amber is for a small mark (an order's state dot), never for words: an
 * amber word comes out brown on the light canvas (DESIGN.md, "Colour").
 * "4 to dispatch" was brown at the top of Sales; it is ink now. No rule in
 * the stylesheets gives text the warn colour. (`--warn-text` is not covered
 * yet: a warn Badge's words still use it.)
 */
describe("no word in the warn colour (7.1c)", () => {
  it("no stylesheet sets color: var(--warn)", () => {
    const dir = join(process.cwd(), "src/app/styles");
    const offenders = readdirSync(dir)
      .filter((name) => name.endsWith(".css"))
      .flatMap((name) =>
        readFileSync(join(dir, name), "utf8")
          .split("\n")
          .map((line, index) => ({ line, at: `${name}:${index + 1}` }))
          .filter(({ line }) => /(^|[\s;{])color:\s*var\(--warn\)/.test(line))
          .map(({ at, line }) => `${at}: ${line.trim()}`),
      );
    expect(offenders).toEqual([]);
  });
});
