import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compile } from "@tailwindcss/node";
import { describe, expect, it } from "vitest";

/**
 * One typeface (DESIGN.md, "Type"). Tailwind's base styles give `code`,
 * `kbd`, `pre` and `samp` its mono family, and with no mono of our own that
 * is the browser's typewriter stack. This builds the real stylesheet, as
 * the app does, and reads what those elements get.
 */
describe("one typeface", () => {
  it("code, kbd, pre and samp are drawn in Inter Tight, not a typewriter face", async () => {
    const base = join(process.cwd(), "src", "app");
    const compiler = await compile(readFileSync(join(base, "globals.css"), "utf8"), {
      base,
      onDependency() {},
    });
    const css = compiler.build([]);

    const rule = css.match(/code,\s*kbd,\s*samp,\s*pre\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(rule, "Tailwind's base rule for code, kbd, samp and pre").toContain("var(--default-mono-font-family");

    const declared = [...css.matchAll(/--default-mono-font-family:\s*([^;]+);/g)].map((m) => m[1].trim());
    expect(declared, "--default-mono-font-family, as the built stylesheet declares it").toEqual(["var(--font-sans)"]);
  }, 60_000);
});
