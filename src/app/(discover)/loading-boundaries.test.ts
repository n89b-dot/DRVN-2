import { existsSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * On the way to a part from another group (Home, Saved, Garage are in
 * `(product)`), the first loading frame drawn is the outermost one the
 * navigation newly enters. Only the part's own frame carries the photo's
 * name, so any frame above it would leave the card's photo nothing to grow
 * into: the page's own fade runs and the photo does not (round 9). This
 * fails on the tree that had `(discover)/loading.tsx`. It proves which frame
 * can be drawn first, not the drawing itself: that needs a production build,
 * and `e2e/movement.spec.ts` checks it there.
 */
const app = join(process.cwd(), "src/app");
const group = join(app, "(discover)");

function pages(dir: string): string[] {
  const found: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) found.push(...pages(path));
    else if (name === "page.tsx") found.push(dir);
  }
  return found;
}

describe("the loading frames on the way to a part (round 9)", () => {
  it("nothing above the part's own frame can be drawn first", () => {
    const above = [app, group, join(group, "listings")].filter((dir) => existsSync(join(dir, "loading.tsx")));
    expect(above.map((dir) => relative(app, dir) || "app")).toEqual([]);
    expect(existsSync(join(group, "listings/[id]/loading.tsx")), "the part's own frame").toBe(true);
  });

  it("every page in the group has a frame of its own", () => {
    const without = pages(group).filter((dir) => {
      for (let at = dir; at !== group; at = join(at, "..")) if (existsSync(join(at, "loading.tsx"))) return false;
      return true;
    });
    expect(without.map((dir) => relative(group, dir))).toEqual([]);
  });
});
