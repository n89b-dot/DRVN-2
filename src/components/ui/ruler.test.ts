import { describe, expect, it } from "vitest";

import { rulerScrollFor, rulerScrollToShow, rulerSlideAt } from "./ruler";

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

describe("a slid Ruler: one stroke across the screen passes every choice", () => {
  // Five choices in a 390px screen: the first's middle at 60, the last's at 1000, 660px to scroll.
  const row = { first: 60, last: 1000, max: 660 };

  it("keeps the needle under the finger, and the row as far along as the finger is", () => {
    expect(rulerSlideAt({ ...row, x: 60 })).toEqual({ scroll: 0, needle: 60 });
    expect(rulerSlideAt({ ...row, x: 200 })).toEqual({ scroll: 330, needle: 200 });
    expect(rulerSlideAt({ ...row, x: 340 })).toEqual({ scroll: 660, needle: 340 });
  });

  it("stops at the first and last choices, however far the finger goes", () => {
    expect(rulerSlideAt({ ...row, x: -40 })).toEqual({ scroll: 0, needle: 60 });
    expect(rulerSlideAt({ ...row, x: 900 })).toEqual({ scroll: 660, needle: 340 });
  });

  it("with nothing to scroll only the needle moves", () => {
    expect(rulerSlideAt({ first: 60, last: 300, max: 0, x: 180 })).toEqual({ scroll: 0, needle: 180 });
  });
});
