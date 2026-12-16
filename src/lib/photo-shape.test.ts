import { describe, expect, it } from "vitest";

import { photoShape, photoSize } from "./photo-shape";

describe("a part photo's shape on its card (Tuner 5.1)", () => {
  it("is square when the sides are equal or close to it", () => {
    expect(photoShape(1080, 1080)).toBe("square");
    expect(photoShape(2560, 2560)).toBe("square");
    // A few pixels off either way, as a crop or a resize leaves it.
    expect(photoShape(1080, 1064)).toBe("square");
    expect(photoShape(1000, 1040)).toBe("square");
  });

  it("is 4:3 for every other photo, upright ones too", () => {
    expect(photoShape(1600, 1200)).toBe("wide");
    expect(photoShape(1920, 1080)).toBe("wide");
    expect(photoShape(1200, 1600)).toBe("wide");
    // 4:5 and 5:4 are not square.
    expect(photoShape(1080, 1350)).toBe("wide");
    expect(photoShape(1350, 1080)).toBe("wide");
    expect(photoShape(1000, 1050)).toBe("wide");
  });

  it("is 4:3 when the size is not known or not sensible", () => {
    expect(photoShape()).toBe("wide");
    expect(photoShape(null, null)).toBe("wide");
    expect(photoShape(1080, null)).toBe("wide");
    expect(photoShape(0, 0)).toBe("wide");
    expect(photoShape(-5, -5)).toBe("wide");
    expect(photoShape(1080.5, 1080.5)).toBe("wide");
    expect(photoShape(30_000, 30_000)).toBe("wide");
    expect(photoShape(Number.NaN, Number.NaN)).toBe("wide");
  });
});

describe("a photo's size as the sell form sends it (Tuner 5.1)", () => {
  it("keeps both sides when both are whole numbers from 1 to 20,000", () => {
    expect(photoSize(1600, 1200)).toEqual({ width: 1600, height: 1200 });
    expect(photoSize(1, 20_000)).toEqual({ width: 1, height: 20_000 });
  });

  it("keeps neither when either is missing or odd", () => {
    expect(photoSize(1600, undefined)).toBeNull();
    expect(photoSize("1600", "1200")).toBeNull();
    expect(photoSize(1600, 0)).toBeNull();
    expect(photoSize(1600, 20_001)).toBeNull();
    expect(photoSize(1600.2, 1200)).toBeNull();
    expect(photoSize(Number.POSITIVE_INFINITY, 1200)).toBeNull();
  });
});
