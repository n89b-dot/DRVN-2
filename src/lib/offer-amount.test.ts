import { describe, expect, it } from "vitest";

import { againstAsking, liveAmountCents } from "./offer-amount";
/**
 * The offers list and the offer page lead with the same figure, the one the
 * order is priced at: the counter when one stands, else the buyer's latest
 * offer (6.4d).
 */
describe("liveAmountCents", () => {
  it("is the offer while it is open", () => {
    expect(liveAmountCents({ amount_cents: 120000, counter_amount_cents: null })).toBe(120000);
  });
  it("is the counter while one stands", () => {
    expect(liveAmountCents({ amount_cents: 120000, counter_amount_cents: 140000 })).toBe(140000);
  });
  it("is the counter the buyer accepted, the price the order is charged", () => {
    // status 'accepted' leaves both amounts as they were.
    expect(liveAmountCents({ amount_cents: 120000, counter_amount_cents: 140000 })).toBe(140000);
  });
  it("is the buyer's offer when the seller accepted it with no counter", () => {
    expect(liveAmountCents({ amount_cents: 120000, counter_amount_cents: null })).toBe(120000);
  });
  it("is the standing counter when the buyer declined it", () => {
    expect(liveAmountCents({ amount_cents: 120000, counter_amount_cents: 140000 })).toBe(140000);
  });
  it("is the buyer's counter-back, which clears the seller's counter", () => {
    // 120000 offered, 140000 countered, 130000 countered back: counter is null again.
    expect(liveAmountCents({ amount_cents: 130000, counter_amount_cents: null })).toBe(130000);
  });
});


describe("againstAsking", () => {
  it("says the gap to the asking price, signed", () => {
    expect(againstAsking(130000, 145000)).toBe("−10%");
    expect(againstAsking(150000, 145000)).toBe("+3%");
  });
  it("says nothing without a gap or an asking price", () => {
    expect(againstAsking(145000, 145000)).toBeNull();
    expect(againstAsking(145000, null)).toBeNull();
  });
});
