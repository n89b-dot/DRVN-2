import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), "utf8");

/** M-1 (Neil, 24 Dec 2026): with nothing chosen the Marketplace draws no
 *  title and no line of copy. It starts with its search. */
describe("the Marketplace's top (M-1)", () => {
  const src = read("src/features/marketplace/page-content.tsx");

  it("keeps its name as the page's one level-one heading, not drawn", () => {
    expect(src).toContain('<h1 className="sr-only">Marketplace</h1>');
    expect(src).not.toMatch(/<Statement size="page">Marketplace<\/Statement>/);
  });

  it("says nothing about buyer protection: the front door, the part's page and the order pages do", () => {
    expect(src).not.toMatch(/Every order is covered/);
    expect(src).not.toMatch(/href="\/protection"/);
    expect(read("src/app/page.tsx")).toMatch(/every order is covered by <TextLink href="\/protection">buyer protection<\/TextLink>/);
    expect(read("src/app/(discover)/listings/[id]/page.tsx")).toContain('<TileHead label="Buyer protection" />');
  });

  it("puts the phone's search first, where Home's is, and under a category's title otherwise", () => {
    expect(src).toContain('searchClassName={category ? "mt-4" : "mt-1"}');
  });

  it("draws no line of copy signed out either: no \"No account needed to buy\" over the parts", () => {
    expect(src).not.toMatch(/No account needed to buy/);
    expect(src).not.toMatch(/Payment held until it arrives/);
    expect(src).not.toContain("PageSub");
  });

  it("is a 256px column of categories and filters with the parts beside it, cards down to 192px (M-15)", () => {
    expect(src).toContain("min-[1024px]:grid-cols-[256px_minmax(0,1fr)]");
    expect(read("src/features/marketplace/results.tsx")).toMatch(/<PartGrid label="Parts for sale" dense=\{!store\}/);
    const css = read("src/app/styles/06-cards-feeds.css");
    // Only where the column is beside it: a tablet keeps the 224px card.
    expect(css).toMatch(/@media \(min-width: 1024px\) \{\s*@container partgrid \(min-width: 640px\) \{\s*\.partgrid--dense \.partgrid__list \{\s*grid-template-columns: repeat\(auto-fill, minmax\(192px, 1fr\)\);/);
  });
});
