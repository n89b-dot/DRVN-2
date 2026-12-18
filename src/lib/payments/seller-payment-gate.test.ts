import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Walk-through issue 1: a live part whose seller can't be paid looked
 * buyable until checkout. `sellersNotTakingPayment` is the one read the part
 * page, the cart and add to cart use, and it gives the database's answer
 * (`private.seller_can_take_payment`).
 */

const state = vi.hoisted(() => ({
  provider: "stripe",
  rows: [] as Record<string, unknown>[],
  error: null as { message: string } | null,
  report: vi.fn(),
}));

vi.mock("./provider", () => ({ getPaymentProvider: () => ({ name: state.provider }) }));
vi.mock("./stripe", () => ({ stripeClient: () => ({}) }));
vi.mock("@/lib/monitoring", () => ({ reportError: state.report }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        in: async () => ({ data: state.error ? null : state.rows, error: state.error }),
      }),
    }),
  }),
}));

import { sellersNotTakingPayment } from "./connect";

const seller = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  stripe_account_id: "acct",
  payouts_enabled: false,
  payout_details_submitted: false,
  payout_restricted_at: null,
  ...over,
});

beforeEach(() => {
  state.provider = "stripe";
  state.rows = [];
  state.error = null;
  state.report.mockReset();
});

describe("sellers a buyer can't pay yet (walk-through issue 1)", () => {
  it("names a seller with no payout setup, a restricted one and one with no profile row", async () => {
    state.rows = [
      seller("none", { stripe_account_id: null }),
      seller("unsent"),
      seller("restricted", { payout_details_submitted: true, payout_restricted_at: "2026-12-01T00:00:00Z" }),
      seller("verifying", { payout_details_submitted: true }),
      seller("enabled", { payouts_enabled: true }),
    ];
    const blocked = await sellersNotTakingPayment(["none", "unsent", "restricted", "verifying", "enabled", "missing"]);
    expect([...blocked].sort()).toEqual(["missing", "none", "restricted", "unsent"]);
  });

  it("has no gate with the stub provider", async () => {
    state.provider = "stub";
    state.rows = [seller("none", { stripe_account_id: null })];
    expect((await sellersNotTakingPayment(["none"])).size).toBe(0);
  });

  it("a failed read is reported and blocks nothing (checkout still refuses in the database)", async () => {
    state.error = { message: "down" };
    expect((await sellersNotTakingPayment(["a"])).size).toBe(0);
    expect(state.report).toHaveBeenCalled();
  });
});
