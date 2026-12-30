import { describe, expect, it } from "vitest";

import { settleAt } from "./sliding-row";

describe("where a sliding row settles", () => {
  const stops = [0, 160, 320, 480];
  it("is the nearest card's start", () => {
    expect(settleAt({ scroll: 70, max: 400, stops })).toBe(0);
    expect(settleAt({ scroll: 90, max: 400, stops })).toBe(160);
  });
  it("is the very end when it is nearly there, and never past it", () => {
    expect(settleAt({ scroll: 395, max: 400, stops })).toBe(400);
    expect(settleAt({ scroll: 390, max: 400, stops })).toBe(320);
    expect(settleAt({ scroll: 385, max: 420, stops: [0, 480] })).toBe(420);
  });
});
