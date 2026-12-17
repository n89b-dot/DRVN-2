import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/marketplace/results", () => ({ MarketplaceResults: () => null }));
vi.mock("@/lib/store/query", () => ({ fetchStorePage: vi.fn() }));

const { storeEmpty, storeHeading } = await import("./store-panel");

/** Each store tab says what it holds and what its emptiness means (round 9, 10). */
describe("a store tab's heading and empty words", () => {
  it("an empty Sold tab says nothing has sold, never that nothing is for sale", () => {
    for (const owner of [true, false]) {
      expect(storeEmpty("sold", owner).title).toBe("Nothing sold yet");
      expect(storeEmpty("sold", owner).title).not.toMatch(/for sale/);
    }
  });

  it("the owner's All counts what isn't live as well, and doesn't call it for sale or sold", () => {
    expect(storeHeading("all", 7, true)).toBe("7 parts: for sale, sold and not live");
    expect(storeHeading("all", 7, false)).toBe("7 parts, for sale and sold");
  });

  it("each tab has its own words", () => {
    const titles = (["active", "sold", "hidden", "all"] as const).map((tab) => storeEmpty(tab, true).title);
    expect(new Set(titles).size).toBe(4);
  });
});
