import { describe, expect, it } from "vitest";

import type { LedgerLine } from "@/lib/payments/ledger";

import { comingNext, fromSaid } from "./payout-view";

const line = (over: Partial<LedgerLine>): LedgerLine =>
  ({ orderId: Math.random().toString(36), title: "Part", payoutCents: 100_00, state: "clearing", availableAt: null, ...over }) as LedgerLine;

describe("Payouts: the money coming next (7.2b)", () => {
  it("adds every sale clearing on the earliest day, in the reader's zone", () => {
    const next = comingNext(
      [
        line({ title: "Seats", payoutCents: 5310_00, availableAt: "2026-12-18T15:00:00Z" }),
        line({ title: "Coilovers", payoutCents: 1935_00, availableAt: "2026-12-18T20:00:00Z" }),
        line({ title: "Later", payoutCents: 1080_00, availableAt: "2026-12-20T15:00:00Z" }),
        line({ title: "Undated", payoutCents: 999_00 }),
        line({ title: "Paid", state: "paid_out", payoutCents: 6660_00 }),
      ],
      "UTC",
    );
    expect(next).toMatchObject({ kind: "dated", cents: 7245_00, count: 2, title: null, at: "2026-12-18T15:00:00Z" });
    expect(fromSaid(next!)).toBe("from 2 sales");
  });

  it("splits a day by the reader's zone, not the server's", () => {
    const lines = [line({ availableAt: "2026-12-18T23:00:00Z" }), line({ availableAt: "2026-12-19T01:00:00Z" })];
    expect(comingNext(lines, "UTC")?.count).toBe(1);
    expect(comingNext(lines, "America/Chicago")?.count).toBe(2);
  });

  it("names the part when there is one sale; says after delivery when none is dated", () => {
    const next = comingNext([line({ title: "Öhlins Road & Track coilovers", payoutCents: 1935_00 })], "UTC");
    expect(next).toMatchObject({ kind: "undated", cents: 1935_00, count: 1 });
    expect(fromSaid(next!)).toBe("from the Öhlins Road & Track coilovers");
  });

  it("puts money already cleared first, and has nothing next when all is paid out or on hold", () => {
    expect(comingNext([line({ state: "available", payoutCents: 50_00 }), line({ availableAt: "2026-12-18T15:00:00Z" })], "UTC")?.kind).toBe("cleared");
    expect(comingNext([line({ state: "paid_out" }), line({ state: "held" })], "UTC")).toBeNull();
  });
});
