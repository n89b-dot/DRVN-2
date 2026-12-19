import { describe, expect, it } from "vitest";

import { partBuyState } from "./buy-state";

describe("what the part page says about buying it", () => {
  it("walk-through issue 1: a live part whose seller can't be paid yet says so and offers no buying", () => {
    const state = partBuyState({ status: "active", isOwn: false, sellerCanTakePayment: false });
    expect(state.buyable).toBe(false);
    expect(state.badge).toBe("Not for sale yet");
    expect(state.note).toContain("can't be bought yet");
    expect(state.note).toContain("payouts");
  });

  it("a live part whose seller can be paid is buyable, with nothing to say", () => {
    expect(partBuyState({ status: "active", isOwn: false, sellerCanTakePayment: true })).toEqual({
      buyable: true,
      badge: null,
      tone: "live",
      note: null,
    });
  });

  it("the seller's own live part says so whatever their payout setup", () => {
    const state = partBuyState({ status: "active", isOwn: true, sellerCanTakePayment: false });
    expect(state.badge).toBe("Your listing · Live");
    expect(state.buyable).toBe(false);
  });

  it("walk-through issue 2: a part the viewer's own checkout holds is theirs to finish, not someone else's", () => {
    const state = partBuyState({ status: "reserved", isOwn: false, sellerCanTakePayment: true, ownHoldHref: "/checkout?order=o1" });
    expect(state.badge).toBe("In your checkout");
    expect(state.tone).toBe("warn");
    expect(state.note).toContain("Your checkout is holding this");
    expect(state.note).not.toContain("Someone");
    expect(state.finishHref).toBe("/checkout?order=o1");
  });

  it("review finding 12: a part the viewer's accepted offer holds says so, never 'your checkout'", () => {
    const state = partBuyState({
      status: "reserved", isOwn: false, sellerCanTakePayment: true, ownHoldHref: "/orders/o1/checkout", ownHoldIsOffer: true,
    });
    expect(state.badge).toBe("Your offer was accepted");
    expect(state.note).toBe("Your accepted offer is holding this. Finish paying to keep it.");
    expect(state.finishHref).toBe("/orders/o1/checkout");
  });

  it("a part another buyer is paying for still says so", () => {
    const state = partBuyState({ status: "reserved", isOwn: false, sellerCanTakePayment: true });
    expect(state.badge).toBe("Reserved");
    // Review finding 14: reserved, with no promise it comes back on sale.
    expect(state.note).toBe("The part is reserved while another buyer pays.");
    expect(state.note).not.toMatch(/on sale/);
    // Walk-through issue 2: reserved, with no promised minute.
    expect(state.note).not.toMatch(/minute|\d/);
    expect(state.finishHref).toBeUndefined();
  });

  it("a sold part says Sold", () => {
    expect(partBuyState({ status: "sold", isOwn: false, sellerCanTakePayment: true }).badge).toBe("Sold");
  });
});
