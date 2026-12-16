import { describe, expect, it } from "vitest";

import { againstAsking, liveAmountCents } from "./live-amount";

/** The offer page leads with the figure live now, never the first offer under a counter (6.4d). */
describe("liveAmountCents", () => {
  it("is the offer while it is open", () => {
    expect(liveAmountCents({ status: "open", amount_cents: 130000, counter_amount_cents: null }, [])).toBe(130000);
  });
  it("is the counter while one is live", () => {
    expect(liveAmountCents({ status: "countered", amount_cents: 130000, counter_amount_cents: 140000 }, [{ amount_cents: 130000 }])).toBe(140000);
  });
  it("is the agreed price once accepted: the last amount moved to", () => {
    // The buyer accepted the seller's counter.
    expect(
      liveAmountCents({ status: "accepted", amount_cents: 130000, counter_amount_cents: 140000 }, [
        { amount_cents: 130000 },
        { amount_cents: 140000 },
        { amount_cents: null },
      ]),
    ).toBe(140000);
    // The seller accepted the buyer's counter-back.
    expect(
      liveAmountCents({ status: "accepted", amount_cents: 135000, counter_amount_cents: 140000 }, [
        { amount_cents: 130000 },
        { amount_cents: 140000 },
        { amount_cents: 135000 },
        { amount_cents: null },
      ]),
    ).toBe(135000);
  });
  it("falls back to the offer row when the rounds can't be read", () => {
    expect(liveAmountCents({ status: "declined", amount_cents: 130000, counter_amount_cents: null }, null)).toBe(130000);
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
