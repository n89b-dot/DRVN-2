import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), "utf8");

/** M-1 (Neil, 29 Dec 2026): with nothing chosen the Marketplace is a shop
 *  front; a category or a search is a list under one row of controls. */
describe("the Marketplace's pages (M-1)", () => {
  const src = read("src/features/marketplace/page-content.tsx");
  const front = read("src/features/marketplace/front.tsx");

  it("keeps its name as the front's one level-one heading, not drawn", () => {
    expect(src).toContain('<h1 className="sr-only">Marketplace</h1>');
    expect(src).not.toMatch(/<Statement[^>]*>Marketplace<\/Statement>/);
  });

  it("starts a phone with the field that suggests (N-2), on the front and on a list", () => {
    expect(src.match(/<PhoneSearch filters=\{filters\} \/>/g)).toHaveLength(2);
    const field = read("src/features/marketplace/phone-search.tsx");
    expect(field).toMatch(/<SuggestingSearchField[\s\S]*?endpoint="\/api\/search\/suggest"/);
  });

  it("runs the car and its notes, categories, part types, more ways, then the newest parts", () => {
    const order = ["<FrontCarCard", "Shop by category", "Shop by part type", "More ways to shop", "<JustListed"].map((mark) => front.indexOf(mark));
    expect(order.every((at) => at > 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("titles a list with its category's name, or All parts, and nothing more", () => {
    expect(src).toContain('{category?.label ?? "All parts"}');
  });

  it("draws no line about buying without an account", () => {
    for (const code of [src, front, read("src/features/marketplace/front-notes.ts")]) expect(code).not.toMatch(/No account needed to buy/);
  });

  it("has no column beside the parts, and cards down to 192px (M-15)", () => {
    expect(src).not.toMatch(/grid-cols-\[/);
    expect(read("src/app/styles/06-cards-feeds.css")).toMatch(/@media \(min-width: 1024px\) \{\s*@container partgrid \(min-width: 640px\) \{\s*\.partgrid--dense \.partgrid__list \{\s*grid-template-columns: repeat\(auto-fill, minmax\(192px, 1fr\)\);/);
  });
});
