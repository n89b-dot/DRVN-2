import { describe, expect, it } from "vitest";

import { FINISH_CHECKOUT, finishCheckoutHref } from "./finish-checkout";

describe("paying an unpaid order has one link and one wording", () => {
  it("N87: a pending cart order finishes in the cart checkout, not the offer page that refuses it", () => {
    expect(finishCheckoutHref({ id: "order-1", origin_offer_id: null })).toMatch(/^\/checkout(\?|$)/);
  });

  it("a cart order's link carries the order, so another device can resume it", () => {
    expect(finishCheckoutHref({ id: "order-1", origin_offer_id: null })).toBe("/checkout?order=order-1");
  });

  it("a guest's cart order is opened by this browser's receipt for it", () => {
    expect(finishCheckoutHref({ id: "order-1", origin_offer_id: null }, "guest")).toBe("/checkout?guestOrder=order-1");
  });

  it("an accepted offer still finishes on its own checkout page", () => {
    expect(finishCheckoutHref({ id: "order-1", origin_offer_id: "offer-1" })).toBe("/orders/order-1/checkout");
    expect(finishCheckoutHref({ id: "order-1", origin_offer_id: "offer-1" }, "guest")).toBe("/orders/order-1/checkout");
  });

  it("says Finish checkout", () => {
    expect(FINISH_CHECKOUT).toBe("Finish checkout");
  });
});
