import { describe, expect, it } from "vitest";

import { brandForFilter, foldBrand, knownSpellings, snapBrand } from "./brands";

describe("one brand, however it is typed", () => {
  it("folds capitals, accents and stray spaces away, and nothing else", () => {
    expect(foldBrand("ohlins")).toBe("ohlins");
    expect(foldBrand("ÖHLINS")).toBe("ohlins");
    expect(foldBrand(" Öhlins ")).toBe("ohlins");
    expect(foldBrand("Akrapovič")).toBe(foldBrand("akrapovic"));
    expect(foldBrand("Rays   Engineering")).toBe(foldBrand("rays engineering"));
    // Another name is another brand.
    expect(foldBrand("Ohlins Racing")).not.toBe(foldBrand("Öhlins"));
    // Only accents are folded: a raised 2 is not a 2, so "R²" stays its own brand.
    expect(foldBrand("R²")).not.toBe(foldBrand("R2"));
    expect(foldBrand("KW")).not.toBe(foldBrand("KWS"));
  });

  it("saves a typed brand in the spelling DRVN already has", () => {
    const known = ["Öhlins", "KW", "Brembo"];
    expect(snapBrand("ohlins", known)).toBe("Öhlins");
    expect(snapBrand("ÖHLINS", known)).toBe("Öhlins");
    expect(snapBrand(" Öhlins ", known)).toBe("Öhlins");
    expect(snapBrand("brembo", known)).toBe("Brembo");
  });

  it("saves a brand nobody has listed as typed, trimmed", () => {
    const known = ["Öhlins", "KW"];
    expect(snapBrand("  Ohlins Racing ", known)).toBe("Ohlins Racing");
    expect(snapBrand("Fortune Auto", known)).toBe("Fortune Auto");
    expect(snapBrand("Fortune Auto", [])).toBe("Fortune Auto");
    expect(snapBrand("   ", known)).toBe("");
  });

  it("chooses the more used spelling where two are already there", () => {
    // The list comes with the most parts first.
    expect(snapBrand("OHLINS", ["Öhlins", "Ohlins"])).toBe("Öhlins");
    expect(snapBrand("Ohlins", ["Öhlins", "Ohlins"])).toBe("Öhlins");
  });

  it("lets a seller correct the spelling only their own live listing carries", () => {
    const brands = [
      { brand: "Brembo", total: 12 },
      { brand: "bbs", total: 1 },
    ];
    // Editing the one "bbs" listing: its own spelling is not a reason to undo the correction.
    expect(snapBrand("BBS", knownSpellings(brands, "bbs"))).toBe("BBS");
    // Anybody else typing it is still given the spelling that is there.
    expect(snapBrand("BBS", knownSpellings(brands))).toBe("bbs");
    // A spelling other parts carry too still wins.
    expect(snapBrand("brembo", knownSpellings(brands, "Brembo"))).toBe("Brembo");
  });
});

describe("the Marketplace's brand filter", () => {
  it("asks for the stored spelling a typed brand folds to", () => {
    expect(brandForFilter("ohlins", ["Öhlins", "KW"])).toBe("Öhlins");
    expect(brandForFilter(" OHLINS ", ["Öhlins", "KW"])).toBe("Öhlins");
  });

  it("leaves a brand that already matches a stored spelling by its capitals alone", () => {
    // The search functions match whatever the capitals, so this finds what it found before.
    expect(brandForFilter("kw", ["Öhlins", "KW"])).toBe("kw");
    expect(brandForFilter("Ohlins", ["Öhlins", "Ohlins"])).toBe("Ohlins");
  });

  it("sends a brand nobody has listed as typed", () => {
    expect(brandForFilter("Fortune Auto", ["Öhlins"])).toBe("Fortune Auto");
    expect(brandForFilter("", ["Öhlins"])).toBe("");
  });
});
