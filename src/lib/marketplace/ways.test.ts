import { describe, expect, it } from "vitest";

import { CATEGORIES } from "./taxonomy";
import { FRONT_TYPES, inRange, inTheme, PRICE_RANGES, priceWords, themeFilter, WAYS } from "./ways";

describe("the Marketplace's price ranges (M-1, M-3)", () => {
  it("are four, end to end, with no price outside them", () => {
    expect(PRICE_RANGES.map((range) => range.label)).toEqual(["Under $100", "$100–$500", "$500–$1,000", "Over $1,000"]);
    for (const cents of [0, 99_99, 100_00, 499_99, 999_99, 1000_01, 9_999_999_00]) {
      expect(PRICE_RANGES.some((range) => inRange(range, cents)), `${cents}`).toBe(true);
    }
    for (let i = 1; i < PRICE_RANGES.length; i++) expect(PRICE_RANGES[i].min).toBe(PRICE_RANGES[i - 1].max);
  });

  it("includes both ends, as the price filter does", () => {
    const [under, middle] = PRICE_RANGES;
    expect([inRange(under, 100_00), inRange(under, 100_01)]).toEqual([true, false]);
    expect([inRange(middle, 99_99), inRange(middle, 100_00), inRange(middle, 500_00), inRange(middle, 500_01)]).toEqual([false, true, true, false]);
  });

  it("names a chosen price: the range, or the ends typed", () => {
    expect(priceWords(undefined, undefined)).toBeNull();
    expect(priceWords("100", "500")).toBe("$100–$500");
    expect(priceWords("1000", undefined)).toBe("Over $1,000");
    expect(priceWords("1250", "2500")).toBe("$1,250–$2,500");
    expect(priceWords(undefined, "75")).toBe("Under $75");
  });
});

describe("More ways to shop (M-1)", () => {
  it("finds a theme's parts by part type or by the seller's own title", () => {
    expect(inTheme("boost", { subcategory: "turbo", title: "GTX2867R" })).toBe(true);
    expect(inTheme("boost", { subcategory: "cooling", title: "Front-mount Intercooler" })).toBe(true);
    expect(inTheme("boost", { subcategory: "cooling", title: "Aluminium radiator" })).toBe(false);
    expect(inTheme("lights", { subcategory: "exterior", title: "Taillights, pair" })).toBe(true);
    // A whole word: a bulbous thing is not a bulb.
    expect(inTheme("lights", { subcategory: "exterior", title: "Bulbous arch flares" })).toBe(false);
  });

  it("takes a title's words whole: a brake booster is not a boost part", () => {
    const boost = (title: string) => inTheme("boost", { subcategory: "pads-rotors", title });
    for (const title of ["Brake booster", "Booster seat", "Turbofan wheel covers"]) expect(boost(title), title).toBe(false);
    for (const title of ["Boost gauge", "Twin-turbo kit", "N54 twinturbo manifolds", "Turbochargers, pair", "Turbos", "Downpipes", "Blow-off valve", "Blowoff valve", "Wastegate 38mm", "Intercoolers"]) expect(boost(title), title).toBe(true);
    const lights = (title: string) => inTheme("lights", { subcategory: "engine", title });
    for (const title of ["Ported cylinder head lightweight valves", "Detail light kit"]) expect(lights(title), title).toBe(false);
    for (const title of ["Head lights", "Headlight", "Tail light, left", "Fog lights", "H7 bulbs"]) expect(lights(title), title).toBe(true);
  });

  it("asks the database for the same words, whole", () => {
    for (const key of ["boost", "lights"] as const) {
      const [type, title] = themeFilter(key).split(",title.imatch.");
      expect(type).toBe(`subcategory.eq.${key === "boost" ? "turbo" : "headlights"}`);
      // One quoted value; the word edges are round all of it, not one word.
      expect(title).toMatch(/^"\\\\m\(.*\)\\\\M"$/);
    }
  });

  it("is a fixed set of three, and every part type on the front exists once", () => {
    expect(WAYS.map((way) => way.name)).toEqual(["Under $100", "Making boost", "Brighter nights"]);
    const slugs = CATEGORIES.flatMap((category) => category.subcategories.map((sub) => sub.slug as string));
    for (const type of FRONT_TYPES) expect(slugs.filter((slug) => slug === type), type).toHaveLength(1);
  });
});
