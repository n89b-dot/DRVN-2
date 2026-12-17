import { describe, expect, it } from "vitest";

import { soldFacts } from "./sold-facts";

const NOW = new Date("2026-12-16T12:00:00Z");

describe("a sold listing's line on Edit a listing", () => {
  it("a sale on DRVN: when, for how much, and the order", () => {
    expect(soldFacts({ read: true, sale: { orderId: "abcdef12-3456", at: "2026-12-03T15:00:00Z", cents: 130000 }, soldAt: null }, "UTC", NOW)).toBe(
      "Sold Dec 3 for $1,300 · order ABCDEF12",
    );
  });
  it("the orders were read and none bought it: sold off DRVN", () => {
    expect(soldFacts({ read: true, sale: null, soldAt: "2026-12-03T15:00:00Z" }, "UTC", NOW)).toBe("Sold off DRVN");
  });
  it("the orders couldn't be read: never says off DRVN, only Sold and the listing's own date", () => {
    expect(soldFacts({ read: false, sale: null, soldAt: "2026-12-03T15:00:00Z" }, "UTC", NOW)).toBe("Sold Dec 3");
    expect(soldFacts({ read: false, sale: null, soldAt: null }, "UTC", NOW)).toBe("Sold");
  });
});
