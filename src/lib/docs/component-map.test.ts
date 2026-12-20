import { existsSync, readFileSync, writeFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { collectUses, MAP_PATH, renderComponentMap, routeOf, WAITING_FOR_PAGE, WAITING_FOR_PAGE_MOST } from "./component-map";

/**
 * `docs/component-map.md` is generated from the registry and from the real
 * imports in `src`. It fails when it is stale (regenerate with
 * `npm run docs:components`) and when a shared component is used by
 * nothing: a component no page reaches is removed, not kept for later.
 */
describe("the component map (Tuner 1.5)", () => {
  const uses = collectUses();

  it("docs/component-map.md is up to date (regenerate with `npm run docs:components`)", () => {
    const expected = renderComponentMap(uses);
    if (process.env.UPDATE_DOCS) {
      writeFileSync(MAP_PATH, expected);
      return;
    }
    expect(existsSync(MAP_PATH), "docs/component-map.md is missing: run `npm run docs:components`").toBe(true);
    expect(readFileSync(MAP_PATH, "utf8"), "docs/component-map.md is stale: run `npm run docs:components`").toBe(
      expected,
    );
  });

  it("every shared component is used by a page, another component or shared code", () => {
    const unused = uses
      .filter((u) => u.entry.layer !== "feature")
      .filter((u) => u.usedByComponents.length + u.usedByPages.length + u.usedByOther.length === 0)
      .map((u) => u.entry.name)
      .filter((name) => !(name in WAITING_FOR_PAGE));
    expect(unused, "Use it, or remove it with its registry entry and example").toEqual([]);
  });

  it("the list of components waiting for their page only shrinks", () => {
    const names = Object.keys(WAITING_FOR_PAGE);
    expect(names.length, "WAITING_FOR_PAGE only shrinks: lower WAITING_FOR_PAGE_MOST, never raise it").toBeLessThanOrEqual(
      WAITING_FOR_PAGE_MOST,
    );
    expect(WAITING_FOR_PAGE_MOST, "the most it may hold, set when Tuner 3.4 added it").toBeLessThanOrEqual(5);
    const byName = new Map(uses.map((u) => [u.entry.name, u]));
    for (const name of names) {
      const u = byName.get(name);
      expect(u, `${name} is waiting for its page but is not in the registry`).toBeDefined();
      const used = u!.usedByComponents.length + u!.usedByPages.length + u!.usedByOther.length;
      expect(used, `${name} is used now: take it off WAITING_FOR_PAGE and lower WAITING_FOR_PAGE_MOST`).toBe(0);
    }
  });

  it("'Used by components' is the exact reverse of 'Built from'", () => {
    const byName = new Map(uses.map((u) => [u.entry.name, u]));
    const mismatches: string[] = [];
    for (const u of uses) {
      for (const part of u.builtFrom) {
        if (!byName.get(part)?.usedByComponents.includes(u.entry.name))
          mismatches.push(`${u.entry.name} is built from ${part}, but ${part} is not used by it`);
      }
      for (const owner of u.usedByComponents) {
        if (!byName.get(owner)?.builtFrom.includes(u.entry.name))
          mismatches.push(`${u.entry.name} is used by ${owner}, but ${owner} is not built from it`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it("reads a route from a file path", () => {
    expect(routeOf("src/app/(product)/garage/[id]/edit/mods-editor.tsx")).toBe("/garage/[id]/edit");
    expect(routeOf("src/app/page.tsx")).toBe("/");
    expect(routeOf("src/app/(admin)/admin/_components/admin-nav.tsx")).toBe("/admin");
    expect(routeOf("src/app/(product)/layout.tsx")).toBe("(product) frame");
    expect(routeOf("src/app/(product)/garage/layout.tsx")).toBe("/garage frame");
    expect(routeOf("src/app/layout.tsx")).toBe("root frame");
    expect(routeOf("src/components/ui/button.tsx")).toBeNull();
  });
});
