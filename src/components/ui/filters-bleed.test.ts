import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A scrolling filter row (FilterGroup `scroll`) reaches the page's edge on a
 * phone with negative side margins and the same padding back, so its first
 * chip lines up with the page. A class that zeroes its side margins (`!m-0`,
 * `mx-…`) keeps the padding and starts the chips a gutter further in: /offers
 * did that. Zero the top and bottom only (`!my-0`).
 */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [path] : [];
  });
}

describe("scrolling filter rows line up with the page (7.1b)", () => {
  it("never lose their side margins to a class", () => {
    const offenders = ["src/app", "src/features"].flatMap((root) =>
      sources(join(process.cwd(), root)).flatMap((file) =>
        [...readFileSync(file, "utf8").matchAll(/<FilterGroup\b[^>]*>/g)]
          .map((match) => match[0])
          .filter((tag) => /\bscroll\b/.test(tag))
          .filter((tag) => /className="(?:[^"]*\s)?!?-?(?:m|mx|ml|mr)-/.test(tag))
          .map((tag) => `${file.slice(process.cwd().length + 1)}: ${tag}`),
      ),
    );
    expect(offenders).toEqual([]);
  });
});
