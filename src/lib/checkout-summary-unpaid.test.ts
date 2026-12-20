import { beforeEach, expect, it, vi } from "vitest";

/**
 * Walk-through issue 1: the checkout page's basket (`loadCartSummary`) leaves
 * out a part whose seller can't be paid yet, as the cart does, so the form
 * never offers to buy it.
 */

const mocks = vi.hoisted(() => ({ unpaid: vi.fn(), listings: [] as Record<string, unknown>[] }));

function builder(rows: () => unknown[]) {
  const query: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "order"]) query[method] = () => query;
  query.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
    Promise.resolve({ data: rows(), error: null }).then(resolve, reject);
  return query;
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => builder(() => (table === "listings" ? mocks.listings : [])),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/cart", () => ({ getCartIds: async () => ["a", "b"] }));
vi.mock("@/lib/guest-checkout", () => ({ readGuestReceipts: async () => [], readGuestReceiptForOrder: async () => null }));
vi.mock("@/lib/payments/connect", () => ({ sellersNotTakingPayment: mocks.unpaid }));

import { loadCartSummary } from "./checkout-data";

const part = (id: string, seller: string) => ({
  id,
  title: `Part ${id}`,
  price_cents: 1000,
  shipping_cents: 0,
  allows_collection: false,
  shipping_mode: "flat",
  currency: "USD",
  status: "active",
  seller_id: seller,
});

beforeEach(() => {
  mocks.listings = [part("a", "paid-seller"), part("b", "unpaid-seller")];
  mocks.unpaid.mockResolvedValue(new Set(["unpaid-seller"]));
});

it("walk-through issue 1: a part whose seller can't be paid yet is not in the checkout's lines or total", async () => {
  const summary = await loadCartSummary("buyer-1");
  expect(summary.lines.map((line) => line.id)).toEqual(["a"]);
  expect(summary.goodsCents).toBe(1000);
  expect(summary.sellerCount).toBe(1);
  expect(summary.unavailable.map((line) => line.id)).toContain("b");
});

// Walk-through issue 2 (a): a cart holding a part the buyer's own checkout
// holds, plus a new one. The checkout page's summary is the new part alone,
// so the form shows the set and total the action will reserve.
it("walk-through issue 2: a part held by the buyer's other checkout is not in this checkout's lines or total", async () => {
  mocks.listings = [{ ...part("a", "paid-seller"), status: "reserved" }, part("b", "paid-seller")];
  mocks.unpaid.mockResolvedValue(new Set());
  const summary = await loadCartSummary("buyer-1");
  expect(summary.lines.map((line) => line.id)).toEqual(["b"]);
  expect(summary.goodsCents).toBe(1000);
  expect(summary.totalCents).toBe(1000);
});
