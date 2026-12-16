import { describe, expect, it } from "vitest";

import { orderTop, type OrderTopInput } from "./order-top";

const NOW = Date.parse("2026-12-16T12:00:00Z");
const DAY = 86_400_000;
const iso = (days: number) => new Date(NOW + days * DAY).toISOString();

function input(order: Partial<OrderTopInput["order"]>, rest: Partial<Omit<OrderTopInput, "order">> = {}): OrderTopInput {
  return {
    order: {
      status: "paid",
      is_collection: false,
      tracking_number: null,
      pickup_ready_at: null,
      dispatch_by: null,
      deliver_by: null,
      available_by: null,
      dispute_escalated_at: null,
      refunded_cents: 0,
      refunded_at: null,
      ...order,
    },
    isSeller: false,
    nowMs: NOW,
    confirmingPayment: false,
    canFinishCheckout: false,
    canDispatch: false,
    hasLabel: false,
    notReceivedOpen: false,
    notReceivedOpensAt: null,
    notReceivedClosesAt: null,
    sellerResponseDueBy: null,
    liveOffer: false,
    paymentRefundedCents: null,
    ...rest,
  };
}

describe("the top of an order (7.1c)", () => {
  it("gives the seller of a paid order Mark dispatched, with the days left to dispatch", () => {
    const top = orderTop(input({ dispatch_by: iso(2) }, { isSeller: true, canDispatch: true }));
    expect(top.lead).toBe("Dispatch it");
    expect(top.action).toBe("dispatch");
    expect(top.when).toEqual({ value: 2, unit: "days", label: "left to dispatch" });
  });

  it("points the seller at the label first when DRVN Shipping is in play", () => {
    expect(orderTop(input({}, { isSeller: true, canDispatch: true, hasLabel: true })).action).toBe("dispatch_jump");
  });

  it("gives the buyer of a shipped order Mark as received and the protection note", () => {
    const top = orderTop(input({ status: "shipped", tracking_number: "1Z", deliver_by: iso(6) }));
    expect(top).toMatchObject({ lead: "In transit", rest: "confirm when it arrives", action: "received", note: "receipt" });
    expect(top.when?.value).toBe(6);
  });

  it("gives a late buyer Report it never arrived, counting down to when that closes", () => {
    const top = orderTop(
      input({ deliver_by: iso(-1) }, { notReceivedOpen: true, notReceivedOpensAt: new Date(NOW - DAY), notReceivedClosesAt: new Date(NOW + 29 * DAY) }),
    );
    expect(top).toMatchObject({ lead: "It's late.", action: "report_not_received", note: "not_received_open" });
    expect(top.when).toEqual({ value: 29, unit: "days", label: "left to report it never arrived" });
  });

  it("only says when a buyer can report it, before the latest delivery date", () => {
    const top = orderTop(input({ deliver_by: iso(3) }, { notReceivedOpensAt: new Date(NOW + 3 * DAY) }));
    expect(top.action).toBeUndefined();
    expect(top.note).toBe("not_received_before");
  });

  it("gives the seller in a dispute Offer a refund, until one stands", () => {
    const due = new Date(NOW + 3 * DAY);
    expect(orderTop(input({ status: "disputed" }, { isSeller: true, sellerResponseDueBy: due })).action).toBe("offer_refund");
    expect(orderTop(input({ status: "disputed" }, { isSeller: true, sellerResponseDueBy: due, liveOffer: true })).action).toBeUndefined();
  });

  it("gives the buyer in a dispute no black button: the case is answered in its tile", () => {
    expect(orderTop(input({ status: "disputed" })).action).toBeUndefined();
  });

  it("says a refund with its amount and date, and the bank's wait to the buyer", () => {
    const top = orderTop(input({ status: "refunded", refunded_cents: 15200, refunded_at: "2026-12-12T10:00:00Z" }));
    expect(top.lead).toBe("Refunded.");
    expect(top.rest).toMatch(/^\$152(\.00)? was sent back on /);
    expect(top.note).toBe("refunded_bank");
    expect(top.action).toBeUndefined();
  });

  it("leaves out what a refund doesn't know", () => {
    expect(orderTop(input({ status: "refunded" })).rest).toBeUndefined();
  });

  it("gives a collection's seller Mark ready, then the handover in place", () => {
    expect(orderTop(input({ is_collection: true, available_by: iso(3) }, { isSeller: true })).action).toBe("ready_pickup");
    expect(orderTop(input({ is_collection: true, pickup_ready_at: iso(-1) }, { isSeller: true })).body).toBe("redeem_pickup");
  });

  it("gives a collection's buyer the pass once it is ready", () => {
    expect(orderTop(input({ is_collection: true, pickup_ready_at: iso(-1) })).body).toBe("pickup_pass");
  });

  it("gives an unpaid checkout Finish checkout, and a confirming one nothing to press", () => {
    expect(orderTop(input({ status: "pending" }, { canFinishCheckout: true })).action).toBe("finish_checkout");
    expect(orderTop(input({ status: "pending" }, { confirmingPayment: true }))).toEqual({ lead: "Confirming your payment", note: "confirming" });
  });

  it("drops the figure once the date has passed", () => {
    expect(orderTop(input({ dispatch_by: iso(-1) }, { isSeller: true, canDispatch: true })).when).toBeUndefined();
  });
});
