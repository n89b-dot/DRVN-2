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

describe("asking for the part back: the page shows the action's own rule (Round 9, A2 16)", () => {
  it("offers the return only when the database would open it, and says so when that couldn't be checked", () => {
    expect(sellerReturnState("form")).toBe("form");
    expect(sellerReturnState("refunding")).toBe("refunding");
    expect(sellerReturnState(null)).toBe("unknown");
  });

  it("offers nothing on a case with no part to send back, or nothing left to refund", () => {
    expect(sellerReturnState("not_sent")).toBe("none");
    expect(sellerReturnState("nothing_left")).toBe("none");
    expect(sellerReturnState("not_disputed")).toBe("none");
  });
});
