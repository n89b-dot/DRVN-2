import { describe, expect, it } from "vitest";

import { orderTop, returnRefundNote, returnStateWord, type OrderTopInput } from "./order-top";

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
      total_cents: 5000,
      refunded_cents: 0,
      refunded_at: null,
      refund_cause: null,
      refund_offer_cents: null,
      refund_offered_at: null,
      refund_offer_expires_at: null,
      ...order,
    },
    zone: null,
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
    activeReturn: null,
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
    expect(top).toMatchObject({ lead: "In transit.", rest: "Confirm when it arrives", action: "received", note: "receipt" });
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

describe("a ready collection keeps the way to report it never arrived (7.1c review)", () => {
  const ready = { is_collection: true, pickup_ready_at: iso(-3), available_by: iso(-2) };

  it("while the window is open: the pass, and Report it never arrived in grey with the days left", () => {
    const top = orderTop(
      input(ready, { notReceivedOpen: true, notReceivedOpensAt: new Date(NOW - 2 * DAY), notReceivedClosesAt: new Date(NOW + 28 * DAY) }),
    );
    expect(top).toMatchObject({ lead: "Show your Pickup Pass", body: "pickup_pass", quiet: ["report_not_received"], note: "not_received_open" });
    expect(top.action).toBeUndefined();
    expect(top.when).toEqual({ value: 28, unit: "days", label: "left to report it never arrived" });
  });

  it("before it opens: the pass, and the note saying when it can be reported", () => {
    const top = orderTop(input({ ...ready, available_by: iso(2) }, { notReceivedOpensAt: new Date(NOW + 2 * DAY), notReceivedClosesAt: new Date(NOW + 32 * DAY) }));
    expect(top).toMatchObject({ body: "pickup_pass", note: "not_received_before" });
    expect(top.quiet).toBeUndefined();
  });

  it("after it closes: the pass, and the closed note", () => {
    const top = orderTop(input(ready, { notReceivedOpensAt: new Date(NOW - 40 * DAY), notReceivedClosesAt: new Date(NOW - 10 * DAY) }));
    expect(top).toMatchObject({ body: "pickup_pass", note: "not_received_closed" });
    expect(top.quiet).toBeUndefined();
  });
});

describe("a dispute's top says whose move it is (7.1c review)", () => {
  const offer = { status: "disputed" as const, refund_offer_cents: 5000, refund_offered_at: iso(-1), refund_offer_expires_at: iso(1) };

  it("an offer standing: the buyer is told the amount and when it ends, with Accept black", () => {
    const top = orderTop(input(offer, { liveOffer: true }));
    expect(top.lead).toBe("The seller offered $50.");
    expect(top.rest).toMatch(/^The offer ends /);
    // A day and a clock time ("Dec 18, 10:43 PM"): no seconds, no year.
    expect(top.rest).not.toMatch(/\d:\d\d:\d\d/);
    expect(top.rest).not.toMatch(/\d{4}/);
    expect(top.action).toBe("accept_refund");
    expect(top.when).toEqual({ value: 1, unit: "day", label: "left to accept" });
  });

  it("an offer standing: the seller is told what they offered, waiting on the buyer, nothing black", () => {
    const top = orderTop(input(offer, { isSeller: true, liveOffer: true }));
    expect(top).toMatchObject({ lead: "You offered $50.", rest: "Waiting on the buyer" });
    expect(top.action).toBeUndefined();
    expect(top.quiet).toBeUndefined();
  });

  it("an accepted offer being refunded (no time, amount set) is never offered again: both sides read that it's being made", () => {
    const claimed = { ...offer, refund_offered_at: null };
    const buyer = orderTop(input(claimed));
    expect(buyer).toMatchObject({ lead: "Your $50 refund is being made.", rest: "It completes on its own" });
    expect(buyer.action).toBeUndefined();
    expect(buyer.quiet).toBeUndefined();
    const seller = orderTop(input(claimed, { isSeller: true }));
    expect(seller).toMatchObject({ lead: "The buyer accepted your $50 refund.", rest: "It's being made" });
    expect(seller.action).toBeUndefined();
  });

  it("an expired offer is no offer: the seller is asked to respond again", () => {
    const top = orderTop(input({ ...offer, refund_offer_expires_at: iso(-1) }, { isSeller: true }));
    expect(top).toMatchObject({ lead: "Respond to the dispute", action: "offer_refund" });
  });

  it("escalated: both sides read DRVN support is deciding, nothing black, the seller's offer grey", () => {
    const escalated = { status: "disputed" as const, dispute_escalated_at: iso(-1) };
    const buyer = orderTop(input(escalated));
    expect(buyer).toMatchObject({ lead: "DRVN support is deciding." });
    expect(buyer.action).toBeUndefined();
    const seller = orderTop(input(escalated, { isSeller: true }));
    expect(seller).toMatchObject({ lead: "DRVN support is deciding.", quiet: ["offer_refund"] });
    expect(seller.action).toBeUndefined();
  });

  it("an accepted offer being refunded wins over escalated: no seller offer, nothing to accept (Round 9, 4)", () => {
    const accepted = { status: "disputed" as const, dispute_escalated_at: iso(-1), refund_offer_cents: 2000, refund_offered_at: null };
    const seller = orderTop(input(accepted, { isSeller: true }));
    expect(seller.lead).toBe("The buyer accepted your $20 refund.");
    expect(seller.action).toBeUndefined();
    expect(seller.quiet).toBeUndefined();
    expect(orderTop(input(accepted)).lead).toBe("Your $20 refund is being made.");
  });

  it("escalated wins over a standing offer: the buyer's Accept is grey", () => {
    const top = orderTop(input({ ...offer, dispute_escalated_at: iso(-1) }, { liveOffer: true }));
    expect(top).toMatchObject({ lead: "DRVN support is deciding.", quiet: ["accept_refund"] });
    expect(top.action).toBeUndefined();
  });

  it("a return under way names its own next step and whose it is, links to it, and nothing is black", () => {
    const ret = { status: "awaiting_shipment", ship_by: iso(5), seller_respond_by: null };
    const buyer = orderTop(input({ status: "disputed" }, { activeReturn: ret }));
    expect(buyer.lead).toBe("Send the part back");
    expect(buyer.rest).toMatch(/^by /);
    expect(buyer.when).toEqual({ value: 5, unit: "days", label: "left" });
    expect(buyer.quiet).toEqual(["return_jump"]);
    expect(buyer.action).toBeUndefined();
    const seller = orderTop(input({ status: "disputed" }, { isSeller: true, activeReturn: ret }));
    expect(seller.lead).toBe("Return agreed.");
    expect(seller.rest).toMatch(/^Waiting on the buyer to send it back/);
    expect(seller.when).toBeUndefined();
    // No refund offer while the part is on its way back (Round 9, 3): the
    // return's own refund settles the case.
    expect(seller.quiet).toEqual(["return_jump"]);
    expect(seller.action).toBeUndefined();
  });

  it("a returned part waiting to be checked is the seller's move", () => {
    const ret = { status: "delivered", ship_by: null, seller_respond_by: iso(2) };
    expect(orderTop(input({ status: "disputed" }, { isSeller: true, activeReturn: ret }))).toMatchObject({
      lead: "Check the returned part",
      when: { value: 2, unit: "days", label: "left" },
    });
    expect(orderTop(input({ status: "disputed" }, { activeReturn: ret })).lead).toBe("The part is back with the seller.");
  });

  it("goes escalated, then return, then offer", () => {
    const ret = { status: "in_transit", ship_by: null, seller_respond_by: null };
    expect(orderTop(input({ ...offer, dispute_escalated_at: iso(-1) }, { liveOffer: true, activeReturn: ret })).lead).toBe("DRVN support is deciding.");
    const returning = orderTop(input(offer, { liveOffer: true, activeReturn: ret }));
    expect(returning.lead).toBe("The part is on its way back.");
    // An offer made before the return can't be accepted while it runs.
    expect(returning.quiet).toEqual(["return_jump"]);
  });
});


describe("the top reads as sentences (7.1c review)", () => {
  it("ends the black part with a full stop when the grey is its own sentence", () => {
    expect(orderTop(input({ status: "shipped", tracking_number: null }))).toMatchObject({ lead: "On its way.", rest: "Confirm when it arrives" });
    expect(orderTop(input({ status: "shipped" }, { isSeller: true }))).toMatchObject({ lead: "In transit.", rest: "Waiting on delivery" });
    expect(orderTop(input({ status: "delivered" }))).toMatchObject({ lead: "Delivered.", rest: "Rate the trade" });
    expect(orderTop(input({ status: "delivered" }, { isSeller: true }))).toMatchObject({ lead: "Delivered.", rest: "Payout clearing" });
  });

  it("leaves one sentence whole", () => {
    expect(orderTop(input({ dispatch_by: iso(2) }, { isSeller: true, canDispatch: true }))).toMatchObject({ lead: "Dispatch it", rest: expect.stringMatching(/^by /) });
    expect(orderTop(input({ is_collection: true, available_by: iso(2) }, { isSeller: true }))).toMatchObject({ lead: "Mark it ready", rest: expect.stringMatching(/^for pickup by /) });
    expect(orderTop(input({ is_collection: true, pickup_ready_at: iso(-1) }))).toMatchObject({ lead: "Show your Pickup Pass", rest: "at handoff" });
  });

  it("never leaves a dash in the sentence", () => {
    for (const status of ["pending", "requires_action", "paid", "shipped", "delivered", "disputed", "refunded", "completed"] as const) {
      for (const isSeller of [false, true]) {
        const top = orderTop(input({ status, is_collection: status === "paid" && isSeller, tracking_number: "1Z" }, { isSeller }));
        expect(`${top.lead} ${top.rest ?? ""}`).not.toContain(" — ");
      }
    }
  });
});

describe("a return's state in words (7.1d)", () => {
  it("gives every state its own words, starting with a capital", () => {
    const states = ["requested", "approved", "awaiting_shipment", "in_transit", "delivered", "received", "completed", "rejected", "expired", "cancelled", "escalated"];
    for (const state of states) {
      const word = returnStateWord(state);
      expect(word).toMatch(/^[A-Z]/);
      expect(word).not.toContain("_");
    }
    expect(returnStateWord("awaiting_shipment")).toBe("To be sent back");
    expect(returnStateWord("escalated")).toBe("With DRVN support");
  });
});

describe("the top says a day as the app does (7.1d)", () => {
  it("says \"Dec 18\", never \"12/18/2026\"", () => {
    const tops = [
      orderTop(input({ dispatch_by: iso(2) }, { isSeller: true, canDispatch: true })),
      orderTop(input({ is_collection: true, available_by: iso(2) }, { isSeller: true })),
      orderTop(input({ deliver_by: iso(-1) }, { notReceivedOpen: true, notReceivedOpensAt: new Date(NOW - DAY), notReceivedClosesAt: new Date(NOW + 29 * DAY) })),
      orderTop(input({ status: "refunded", refunded_cents: 5000, refunded_at: iso(-1) })),
      orderTop(input({ status: "disputed" }, { activeReturn: { status: "approved", ship_by: iso(5), seller_respond_by: null } })),
    ];
    for (const top of tops) {
      expect(top.rest).toBeTruthy();
      expect(top.rest).not.toMatch(/\d+\/\d+\/\d+/);
      expect(top.rest).toMatch(/[A-Z][a-z]{2} \d{1,2}/);
    }
  });
});

describe("dates and deadlines are the reader's (review of #342)", () => {
  // 2:30 in the morning of Dec 19 in UTC is still the evening of Dec 18 in New York.
  const late = "2026-12-19T02:30:00Z";
  const offer = { status: "disputed" as const, refund_offer_cents: 5000, refund_offered_at: iso(-1), refund_offer_expires_at: late };

  it("an offer's end is the reader's own time, on the reader's own day", () => {
    expect(orderTop(input(offer, { liveOffer: true, zone: "America/New_York" })).rest).toBe("The offer ends Dec 18, 9:30 PM");
  });

  it("with the zone not known, the time is UTC's and says so", () => {
    expect(orderTop(input(offer, { liveOffer: true, zone: null })).rest).toBe("The offer ends Dec 19, 2:30 AM UTC");
  });

  it("a day alone is the reader's day, and needs no label", () => {
    const dispatch = { dispatch_by: late };
    const rest = (zone: string | null) => orderTop(input(dispatch, { isSeller: true, canDispatch: true, zone })).rest;
    expect(rest("America/New_York")).toMatch(/^by Dec 18(, 2026)?$/);
    expect(rest(null)).toMatch(/^by Dec 19(, 2026)?$/);
  });
});

// Walk-through issue 6: a refunded order still said "Agreed refund $50 —
// moves once the part is back with the seller".
describe("a return's refund says where it stands (walk-through issue 6)", () => {
  const ret = (status: string, deduction = 0) => ({ status, refund_amount_cents: 5000, label_deduction_cents: deduction });

  it("a completed return says it was refunded", () => {
    expect(returnRefundNote(ret("completed"))).toBe("Refunded $50.");
    expect(returnRefundNote(ret("completed", 800))).toBe("Refunded $50 − $8 return postage.");
  });

  it("before the part is back, the refund waits for it", () => {
    for (const status of ["approved", "awaiting_shipment", "in_transit"]) {
      expect(returnRefundNote(ret(status))).toBe("Agreed refund $50 — moves once the part is back with the seller.");
    }
  });

  it("with the part back, it waits for the seller's check", () => {
    expect(returnRefundNote(ret("delivered"))).toBe("Agreed refund $50 — moves once the seller has checked the part.");
  });

  it("review finding 15: once the seller has confirmed it, only the refund is pending", () => {
    expect(returnRefundNote(ret("received"))).toBe("Agreed refund $50 — the return was confirmed and the refund is pending.");
    expect(returnStateWord("received")).toBe("Refund pending");
  });

  it("with DRVN support, it waits for their decision", () => {
    expect(returnRefundNote(ret("escalated"))).toBe("Agreed refund $50 — DRVN support decides.");
  });

  it("a return that ended without one says nothing of a refund", () => {
    for (const status of ["rejected", "expired", "cancelled", "requested"]) expect(returnRefundNote(ret(status))).toBeNull();
    expect(returnRefundNote({ status: "approved", refund_amount_cents: null, label_deduction_cents: 0 })).toBeNull();
  });
});

// Walk-through issue 3: a checkout the buyer walked away from was never
// paid; it did not fail, and there is no one to message. Review finding 14:
// it says only what the checkout did, never that a part is back on sale.
describe("a checkout that was never paid (review finding 14)", () => {
  it("tells both sides the checkout ended and its hold was released", () => {
    for (const isSeller of [false, true]) {
      const top = orderTop(input({ status: "payment_failed" }, { isSeller }));
      expect(top.lead).toBe("Checkout ended.");
      expect(top.rest).toBe("The hold was released.");
      expect(`${top.lead} ${top.rest}`).not.toMatch(/fail|on sale|nothing was charged/i);
      expect(top.unpaid).toBe(true);
    }
  });
});

// Review finding 3: a payment taken after its checkout had ended is returned
// to the buyer. The page said "Nothing was charged" beside a real charge.
describe("a payment that arrived after checkout ended (review finding 3)", () => {
  const late = { status: "payment_failed" as const, refund_cause: "late_capture", total_cents: 5000 };

  it("while it is being returned, the buyer is told so and not to pay again", () => {
    const top = orderTop(input({ ...late, refunded_cents: 0 }));
    expect(top.lead).toBe("Your payment arrived after checkout ended.");
    expect(top.rest).toBe("We're returning it. You don't need to pay again.");
    expect(top.action).toBeUndefined();
  });

  it("once returned, the buyer is told it was refunded", () => {
    const top = orderTop(input({ ...late, refunded_cents: 5000 }));
    expect(top.lead).toBe("Payment refunded.");
    expect(top.rest).toBe("Your payment arrived after checkout ended and was returned.");
    expect(top.note).toBe("refunded_bank");
  });

  it("a refund the provider took back reads as pending again: the money decides, not the cause", () => {
    expect(orderTop(input({ ...late, refunded_cents: 2000 })).lead).toBe("Your payment arrived after checkout ended.");
  });

  it("the seller, who never had the sale, has nothing to dispatch or pay out", () => {
    for (const refunded_cents of [0, 5000]) {
      const top = orderTop(input({ ...late, refunded_cents }, { isSeller: true }));
      expect(top.lead).toBe("Checkout ended.");
      expect(top.rest).toBe("There is nothing to dispatch or pay out.");
      expect(top.action).toBeUndefined();
    }
  });

  it("a cancelled checkout's late payment reads the same", () => {
    expect(orderTop(input({ ...late, status: "cancelled", refunded_cents: 5000 })).lead).toBe("Payment refunded.");
  });

  it("an ended checkout with no recorded late payment never claims nothing was charged", () => {
    const top = orderTop(input({ status: "payment_failed", refund_cause: null }));
    expect(`${top.lead} ${top.rest}`).not.toMatch(/nothing was charged/i);
  });
});

// Review finding 4: a refund's words follow why it was refunded, as DRVN
// recorded it; a reason a seller typed never picks them.
describe("a refunded order's words follow the recorded cause (review finding 4)", () => {
  const refunded = { status: "refunded" as const, refunded_cents: 5000, refunded_at: iso(-1) };

  it("a card dispute the bank decided: the bank returned it, nothing is on its way from DRVN", () => {
    const buyer = orderTop(input({ ...refunded, refund_cause: "card_dispute_lost" }));
    expect(buyer.lead).toBe("Your bank returned your payment.");
    expect(buyer.note).toBeUndefined();
    expect(orderTop(input({ ...refunded, refund_cause: "card_dispute_lost" }, { isSeller: true })).lead).toBe("The buyer's bank took the payment back.");
  });

  it("the payout deadline: cancelled, the refund on its way", () => {
    const buyer = orderTop(input({ ...refunded, refund_cause: "payout_deadline" }));
    expect(`${buyer.lead} ${buyer.rest}`).toBe("Order cancelled. Your refund is on its way");
    expect(orderTop(input({ ...refunded, refund_cause: "payout_deadline" }, { isSeller: true })).rest).toBe("Your payouts weren't set up in time");
  });

  it("a seller's cancellation, a return or anything else: an ordinary refund", () => {
    for (const refund_cause of ["seller_cancel", "return", "other", null]) {
      expect(orderTop(input({ ...refunded, refund_cause })).lead).toBe("Refunded.");
    }
  });
});

// Review finding 15: the seller confirmed the returned part; the refund is
// with the card provider, or waiting to be tried again. The page told the
// seller to check the part again, with no form to do it.
describe("a confirmed return waits only for its refund (review finding 15)", () => {
  const received = { status: "received", ship_by: null, seller_respond_by: iso(1) };

  it("tells both sides the return was confirmed, with nothing to do and no countdown", () => {
    const seller = orderTop(input({ status: "disputed" }, { isSeller: true, activeReturn: received }));
    expect(seller.lead).toBe("Return confirmed.");
    expect(seller.rest).toBe("We're processing the buyer's refund. You don't need to check the part again");
    expect(seller.when).toBeUndefined();
    expect(seller.action).toBeUndefined();
    expect(seller.quiet ?? []).not.toContain("offer_refund");
    const buyer = orderTop(input({ status: "disputed" }, { activeReturn: received }));
    expect(buyer.lead).toBe("Return confirmed.");
    expect(buyer.rest).toBe("We're processing your refund");
    expect(buyer.quiet ?? []).not.toContain("accept_refund");
  });

  it("a part back with the seller but not yet checked still asks the seller to check it", () => {
    const seller = orderTop(input({ status: "disputed" }, { isSeller: true, activeReturn: { ...received, status: "delivered" } }));
    expect(seller.lead).toBe("Check the returned part");
    expect(seller.when).toBeDefined();
  });
});
