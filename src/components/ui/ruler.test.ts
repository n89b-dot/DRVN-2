import { describe, expect, it } from "vitest";

import { rulerScrollFor, rulerScrollToShow } from "./ruler";

describe("the Ruler keeps the chosen choice in view (Tuner 3.4)", () => {
  const row = { view: 300, scrollWidth: 1000, inset: 8 };

  it("centres a choice that fits", () => {
    expect(rulerScrollFor({ ...row, start: 500, width: 100 })).toBe(400);
  });

  it("does not scroll past either end", () => {
    expect(rulerScrollFor({ ...row, start: 10, width: 100 })).toBe(0);
    expect(rulerScrollFor({ ...row, start: 950, width: 40 })).toBe(700);
  });

  it("lines up the start of a choice wider than the row, keeping the needle in view", () => {
    expect(rulerScrollFor({ ...row, start: 200, width: 400 })).toBe(192);
    // So wide its centre would fall out of view: the needle wins over the start.
    expect(rulerScrollFor({ ...row, start: 100, width: 800 })).toBe(224);
  });

  it("brings a focused choice in whole, ring room included, with the least movement", () => {
    expect(rulerScrollToShow({ ...row, scrollLeft: 0, start: 250, width: 100 })).toBe(58);
    expect(rulerScrollToShow({ ...row, scrollLeft: 400, start: 380, width: 100 })).toBe(372);
    expect(rulerScrollToShow({ ...row, scrollLeft: 100, start: 150, width: 100 })).toBe(100);
  });
});
