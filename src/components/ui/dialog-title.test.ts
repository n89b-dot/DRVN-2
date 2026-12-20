import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A dialog's title is the largest words in it (LATER.md: "Block Sam
 * Buyer?" was drawn smaller than the line under it). DialogTitle sets it,
 * and no dialog hand-sizes its own.
 */
const ROOT = process.cwd();
const STYLES = join(ROOT, "src", "app", "styles");
const tokens = readFileSync(join(STYLES, "00-tokens-base.css"), "utf8");
const px = (name: string) => Number(tokens.match(new RegExp(`--${name}:\\s*(\\d+)px`))?.[1]);
const rule = (file: string, selector: string) =>
  readFileSync(join(STYLES, file), "utf8").match(new RegExp(`\\n\\s*${selector.replace(/[.]/g, "\\.")}\\s*\\{([^}]*)\\}`))?.[1] ?? "";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return name.endsWith(".tsx") ? [path] : [];
  });
}

describe("dialog titles", () => {
  it("are drawn larger than a dialog's hint and body text", () => {
    const size = rule("05-sheets-detail.css", ".sheet__title").match(/font-size:\s*var\(--([a-z0-9-]+)\)/)?.[1];
    expect(size, ".sheet__title names a text size").toBeTruthy();
    expect(px(size!)).toBeGreaterThan(px("text-body"));
    expect(px(size!)).toBeGreaterThan(px("text-small"));
  });

  it("every DialogPanel opens with a DialogTitle, never a SectionLabel or a hand-sized h2", () => {
    const found: string[] = [];
    for (const file of sourceFiles(join(ROOT, "src"))) {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(/<DialogPanel[^>]*>([\s\S]{0,240})/g)) {
        const head = match[1].split("\n").slice(0, 4).join("\n");
        // A small label over the title ("Account needed") is fine; a title
        // that isn't a DialogTitle is not.
        if (!head.includes("<DialogTitle") && /<SectionLabel variant="heading"|<h2 className=/.test(head)) {
          found.push(file.slice(ROOT.length + 1));
        }
      }
    }
    expect(found).toEqual([]);
  });
});
