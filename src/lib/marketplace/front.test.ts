import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { frontGaps, pickPhoto, SHELF, type PoolPart } from "./front";
import { FRONT_TYPES, PRICE_RANGES, WAYS } from "./ways";

const part = (id: string, price: number, subcategory = "wheels"): PoolPart => ({ id, title: id, price_cents: price, category: "wheels-tires", subcategory });

describe("what the front asks for past its newest parts (M-1)", () => {
  it("asks nothing when the newest parts are all of them", () => {
    expect(frontGaps([part("a", 100)], true)).toEqual({ ranges: [], types: [], ways: [] });
  });

  it("asks only for the ranges and part types they leave out, and each card's lowest price", () => {
    const pool = [...Array.from({ length: SHELF }, (_, i) => part(`cheap${i}`, 50_00)), part("seat", 700_00, "seats")];
    const gaps = frontGaps(pool, false);
    expect(gaps.ranges.map((range) => range.label)).toEqual(PRICE_RANGES.slice(1).map((range) => range.label));
    expect(gaps.types.map((type) => type.slug)).toEqual(FRONT_TYPES.filter((slug) => slug !== "seats"));
    expect(gaps.ways).toEqual(WAYS);
  });
});

describe("the photo on a card (M-1)", () => {
  const photos = new Map([["b", "/b.jpg"], ["c", "/c.jpg"]]);

  it("is the first part's with one, and never one a card already shows while there is another", () => {
    const shown = new Set<string>();
    const parts = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect([pickPhoto(parts, photos, shown), pickPhoto(parts, photos, shown), pickPhoto(parts, photos, shown)]).toEqual(["/b.jpg", "/c.jpg", "/b.jpg"]);
    expect(pickPhoto([{ id: "a" }], photos, shown)).toBeNull();
  });
});
