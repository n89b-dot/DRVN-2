import { describe, expect, it } from "vitest";

import { partsTitle, sellerReturnState, shopReturnState } from "./order-parts";

// Review of the Tuner build, item 8: with the order's items unread the page
// said "0 parts", and the return policy and the request-return form vanished.

describe("an order whose parts couldn't be read", () => {
  it("never says 0 parts", () => {
    expect(partsTitle(null, true)).toBeNull();
    expect(partsTitle([], true)).toBeNull();
    expect(partsTitle([{ title: "Intercooler" }], false)).toBe("Intercooler");
    expect(partsTitle([{ title: "A" }, { title: "B" }], false)).toBe("2 parts");
  });

  it("says the return policy isn't known rather than presenting none", () => {
    const now = Date.parse("2026-12-17T12:00:00Z");
    expect(shopReturnState({ unread: true, applies: true, deadline: null, nowMs: now })).toBe("unknown");
    expect(shopReturnState({ unread: false, applies: true, deadline: null, nowMs: now })).toBe("none");
    expect(shopReturnState({ unread: false, applies: true, deadline: new Date(now + 1000), nowMs: now })).toBe("open");
    expect(shopReturnState({ unread: false, applies: true, deadline: new Date(now - 1000), nowMs: now })).toBe("none");
    expect(shopReturnState({ unread: true, applies: false, deadline: null, nowMs: now })).toBe("none");
  });
});

describe("asking for the part back while the order's refunds are unknown (Round 9)", () => {
  it("offers the return only when no refund is on its way, and says so when that couldn't be checked", () => {
    expect(sellerReturnState([])).toBe("form");
    expect(sellerReturnState(["admin:1"])).toBe("refunding");
    expect(sellerReturnState(null)).toBe("unknown");
  });
});
