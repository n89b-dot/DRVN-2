import { describe, expect, it } from "vitest";

import type { OrderStatus } from "@/lib/database.types";

import {
  finishCheckoutHref,
  isRawStatus,
  isLate,
  isStateGroup,
  nextAction,
  nextActionIsYours,
  RAW_STATUSES,
  STATE_GROUPS,
  type NextActionInput,
} from "./next-action";

const order = (
  status: OrderStatus,
  overrides: Partial<{
    is_collection: boolean;
    tracking_number: string | null;
    pickup_ready_at: string | null;
  }> = {},
) => ({
  status,
  is_collection: false,
  tracking_number: null,
  pickup_ready_at: null,
  ...overrides,
});

const NOW = Date.parse("2026-12-16T12:00:00Z");

describe("order state groups", () => {
  it("covers every raw status exactly once", () => {
    const grouped = Object.values(STATE_GROUPS).flat();
    expect([...grouped].sort()).toEqual([...RAW_STATUSES].sort());
    expect(new Set(grouped).size).toBe(grouped.length);
  });

  it("validates group and raw-status parameters", () => {
    expect(isStateGroup("active")).toBe(true);
    expect(isStateGroup("everything")).toBe(false);
    expect(isRawStatus("shipped")).toBe(true);
    expect(isRawStatus("shipping")).toBe(false);
    expect(isRawStatus(undefined)).toBe(false);
  });
});

describe("nextAction", () => {
  it("tells a seller a paid order needs dispatch", () => {
    expect(nextAction(order("paid"), true, NOW)).toBe("Dispatch required");
  });

  it("walks both parties through the pickup handshake (0054)", () => {
    // Before the seller readies it, the ball is in their court.
    expect(nextAction(order("paid", { is_collection: true }), true, NOW)).toBe(
      "Mark it ready for pickup",
    );
    expect(nextAction(order("paid", { is_collection: true }), false, NOW)).toBe(
      "Waiting on the seller to prepare pickup",
    );
    // Once ready, the handoff needs the Pickup Pass from the buyer's side.
    const ready = order("paid", { is_collection: true, pickup_ready_at: "2026-08-29T00:00:00Z" });
    expect(nextAction(ready, true, NOW)).toBe("At handoff, scan the buyer's Pickup Pass");
    expect(nextAction(ready, false, NOW)).toBe("Ready — show your Pickup Pass at handoff");
  });

  it("tells a buyer the same order is waiting on the seller", () => {
    expect(nextAction(order("paid"), false, NOW)).toBe("Waiting on dispatch");
  });

  it("asks a buyer to confirm a shipped order", () => {
    expect(nextAction(order("shipped"), false, NOW)).toMatch(/confirm when it arrives/);
    expect(nextAction(order("shipped"), true, NOW)).toMatch(/waiting on delivery/);
  });

  it("says nothing on settled orders — there is no next move", () => {
    for (const status of ["completed", "cancelled", "refunded", "payment_failed"] as const) {
      expect(nextAction(order(status), true, NOW)).toBeNull();
      expect(nextAction(order(status), false, NOW)).toBeNull();
    }
  });

  it("never gives both sides the same instruction on a live order", () => {
    for (const status of ["pending", "requires_action", "paid", "shipped", "delivered", "disputed"] as const) {
      expect(nextAction(order(status), true, NOW)).not.toBe(nextAction(order(status), false, NOW));
    }
  });
});

describe("finishCheckoutHref", () => {
  it("N87: a pending cart order finishes in the cart checkout, not the offer page that refuses it", () => {
    expect(finishCheckoutHref({ id: "order-1", origin_offer_id: null })).toMatch(/^\/checkout(\?|$)/);
  });

  it("a cart order's Finish checkout carries the order, so another device can resume it", () => {
    expect(finishCheckoutHref({ id: "order-1", origin_offer_id: null })).toBe("/checkout?order=order-1");
  });

  it("an accepted offer still finishes on its own checkout page", () => {
    expect(finishCheckoutHref({ id: "order-1", origin_offer_id: "offer-1" })).toBe("/orders/order-1/checkout");
  });
});

describe("whose move the next thing is, and late (7.1b)", () => {
  it("is yours exactly when the next action asks something of you", () => {
    expect(nextActionIsYours(order("pending"), false, NOW)).toBe(true); // Finish checkout
    expect(nextActionIsYours(order("pending"), true, NOW)).toBe(false); // Waiting on the buyer to pay
    expect(nextActionIsYours(order("paid"), true, NOW)).toBe(true); // Dispatch required
    expect(nextActionIsYours(order("paid"), false, NOW)).toBe(false); // Waiting on dispatch
    expect(nextActionIsYours(order("paid", { is_collection: true }), true, NOW)).toBe(true); // Mark it ready
    expect(nextActionIsYours(order("paid", { is_collection: true }), false, NOW)).toBe(false); // Waiting on the seller
    expect(nextActionIsYours(order("paid", { is_collection: true, pickup_ready_at: "2026-12-16T10:00:00Z" }), false, NOW)).toBe(true);
    expect(nextActionIsYours(order("shipped"), false, NOW)).toBe(true); // confirm when it arrives
    expect(nextActionIsYours(order("shipped"), true, NOW)).toBe(false); // waiting on delivery
    expect(nextActionIsYours(order("delivered"), false, NOW)).toBe(true); // rate the trade
    expect(nextActionIsYours(order("delivered"), true, NOW)).toBe(false); // payout clearing
    expect(nextActionIsYours(order("disputed"), true, NOW)).toBe(true); // Respond to the dispute
    expect(nextActionIsYours(order("disputed"), false, NOW)).toBe(false); // Dispute open
  });

  it("is late only when paid or on its way past its date", () => {
    const now = new Date("2026-12-16T12:00:00Z").getTime();
    const late = (status: OrderStatus, extra: Partial<{ is_collection: boolean; deliver_by: string | null; available_by: string | null }> = {}) =>
      isLate({ status, is_collection: false, deliver_by: "2026-12-15T00:00:00Z", available_by: null, ...extra }, now);
    expect(late("paid")).toBe(true);
    expect(late("shipped")).toBe(true);
    expect(late("delivered")).toBe(false);
    expect(late("disputed")).toBe(false);
    expect(late("shipped", { deliver_by: "2026-12-17T00:00:00Z" })).toBe(false);
    expect(late("shipped", { deliver_by: null })).toBe(false);
    expect(late("paid", { is_collection: true, available_by: "2026-12-14T00:00:00Z" })).toBe(true);
    expect(late("paid", { is_collection: true, available_by: null })).toBe(false);
  });
});

describe("a disputed row says whose move it is (7.1c review)", () => {
  const disputed = (over: Partial<NextActionInput> = {}): NextActionInput => ({
    status: "disputed",
    is_collection: false,
    tracking_number: null,
    ...over,
  });
  const offer = { refund_offer_cents: 5000, refund_offered_at: "2026-12-15T12:00:00Z", refund_offer_expires_at: "2026-12-17T12:00:00Z" };

  it("open: the seller responds, the buyer waits", () => {
    expect(nextAction(disputed(), true, NOW)).toBe("Respond to the dispute");
    expect(nextActionIsYours(disputed(), true, NOW)).toBe(true);
    expect(nextActionIsYours(disputed(), false, NOW)).toBe(false);
  });

  it("an offer standing: the buyer's move, in the same words as the top", () => {
    expect(nextAction(disputed(offer), false, NOW)).toBe("The seller offered $50");
    expect(nextActionIsYours(disputed(offer), false, NOW)).toBe(true);
    expect(nextAction(disputed(offer), true, NOW)).toBe("You offered $50 — waiting on the buyer");
    expect(nextActionIsYours(disputed(offer), true, NOW)).toBe(false);
  });

  it("an accepted offer being refunded is nobody's move and is never offered again", () => {
    const claimed = disputed({ ...offer, refund_offered_at: null });
    expect(nextAction(claimed, false, NOW)).toBe("The $50 refund is being made");
    expect(nextAction(claimed, true, NOW)).toBe("The $50 refund is being made");
    expect(nextActionIsYours(claimed, false, NOW)).toBe(false);
    expect(nextActionIsYours(claimed, true, NOW)).toBe(false);
  });

  it("an expired offer is no offer", () => {
    const expired = disputed({ ...offer, refund_offer_expires_at: "2026-12-16T00:00:00Z" });
    expect(nextAction(expired, true, NOW)).toBe("Respond to the dispute");
  });

  it("escalated: DRVN support is deciding, nobody's move on either side", () => {
    const escalated = disputed({ ...offer, dispute_escalated_at: "2026-12-15T00:00:00Z" });
    expect(nextAction(escalated, true, NOW)).toBe("DRVN support is deciding");
    expect(nextAction(escalated, false, NOW)).toBe("DRVN support is deciding");
    expect(nextActionIsYours(escalated, true, NOW)).toBe(false);
    expect(nextActionIsYours(escalated, false, NOW)).toBe(false);
  });
});
