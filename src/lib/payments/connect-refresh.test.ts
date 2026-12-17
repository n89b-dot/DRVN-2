import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The payout deadline's fresh read of the seller's Stripe account (Round 9,
 * review five, 6): Stripe's own "payable" counts as payable for that pass,
 * whatever was stored since, so a pass never reserves a cancellation after
 * a yes. A "not payable" answer defers to what is stored, which a newer read
 * may have written.
 */

const mocks = vi.hoisted(() => ({ applyAccountUpdate: vi.fn(), reportError: vi.fn() }));
vi.mock("./settlement", () => ({ applyAccountUpdate: mocks.applyAccountUpdate }));
vi.mock("./stripe", () => ({ stripeClient: vi.fn() }));
vi.mock("@/lib/monitoring", () => ({ reportError: mocks.reportError }));

import { sellerPayableNow } from "./connect-refresh";

function adminStoring(storedPayable: boolean) {
  const profileReads = [
    { data: { stripe_account_id: "acct_1" }, error: null },
    { data: { payouts_enabled: storedPayable }, error: null },
  ];
  return {
    from: vi.fn((table: string) => {
      const result =
        table === "orders" ? { data: { seller_id: "seller_1" }, error: null } : profileReads.shift() ?? { data: null, error: null };
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: async () => result,
      };
      return chain;
    }),
  };
}

describe("a seller Stripe says is payable is payable for that pass (Round 9, review five, 6)", () => {
  beforeEach(() => {
    mocks.applyAccountUpdate.mockReset().mockResolvedValue("committed");
  });

  it("keeps Stripe's yes even when another read stored a no meanwhile", async () => {
    const retrieve = vi.fn(async () => ({ id: "acct_1", payouts_enabled: true }) as never);
    await expect(sellerPayableNow(adminStoring(false) as never, "order_1", retrieve)).resolves.toBe(true);
  });

  it("defers a no to what is stored, which a newer read may have made a yes", async () => {
    const retrieve = vi.fn(async () => ({ id: "acct_1", payouts_enabled: false }) as never);
    await expect(sellerPayableNow(adminStoring(true) as never, "order_1", retrieve)).resolves.toBe(true);
    await expect(sellerPayableNow(adminStoring(false) as never, "order_1", retrieve)).resolves.toBe(false);
  });

  it("can't tell when Stripe doesn't answer", async () => {
    const retrieve = vi.fn(async () => {
      throw new Error("timeout");
    });
    await expect(sellerPayableNow(adminStoring(true) as never, "order_1", retrieve)).resolves.toBeNull();
  });
});
