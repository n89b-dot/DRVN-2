import { beforeEach, expect, it, vi } from "vitest";

/**
 * OS-W17 follow-up: "Finish checkout" from the cart resumes a signed-in
 * buyer's held cart checkout by its order, so it works on any device; the
 * page only resumes an order that is the buyer's own, live cart checkout.
 */

const mocks = vi.hoisted(() => ({
  orders: vi.fn(),
  attempt: vi.fn(),
  filters: [] as unknown[][],
  guestOrders: vi.fn(),
}));

function builder(result: () => unknown, single?: () => unknown) {
  const query: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "is", "not", "contains", "order"]) {
    query[method] = (...args: unknown[]) => {
      mocks.filters.push([method, ...args]);
      return query;
    };
  }
  query.maybeSingle = single;
  query.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
    Promise.resolve(result()).then(resolve, reject);
  return query;
}

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) =>
      table === "purchase_attempts" ? builder(() => null, mocks.attempt) : builder(mocks.orders),
  }),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/cart", () => ({ getCartIds: vi.fn(), MAX_CART_ITEMS: 50 }));
vi.mock("@/lib/guest-checkout", () => ({
  readGuestReceipts: mocks.guestOrders,
  readGuestReceiptForOrder: async (id: string) =>
    ((await mocks.guestOrders()) as string[][]).find((ids) => ids.includes(id)) ?? null,
}));

vi.mock("@/lib/payments/connect", () => ({ sellersNotTakingPayment: async () => new Set() }));

import { loadCheckoutResumeForOrder, loadInFlightCheckout, loadOwnCheckoutHolds, readCheckoutListings } from "./checkout-data";

const ORDER = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.filters.length = 0;
  mocks.guestOrders.mockResolvedValue([]);
});

it("a signed-in buyer's held cart part finishes by its order; an accepted offer on its own page (review finding 12)", async () => {
  mocks.orders.mockReturnValue({
    data: [
      { id: ORDER, origin_offer_id: null, order_items: [{ listing_id: "listing-1", title: "Intercooler", listings: { reserved_until: "2026-12-18T10:30:00Z" } }] },
      { id: "order-offer", origin_offer_id: "offer-1", order_items: [{ listing_id: "listing-2", title: "Downpipe", listings: [{ reserved_until: "2999-12-19T10:00:00Z" }] }] },
    ],
    error: null,
  });

  const holds = await loadOwnCheckoutHolds("buyer-1");

  expect(holds.get("listing-1")).toEqual({
    kind: "cart", orderId: ORDER, href: `/checkout?order=${ORDER}`, title: "Intercooler", reservedUntil: "2026-12-18T10:30:00Z",
  });
  expect(holds.get("listing-2")).toEqual({
    kind: "offer", orderId: "order-offer", href: "/orders/order-offer/checkout", title: "Downpipe", reservedUntil: "2999-12-19T10:00:00Z",
  });
});

it("second review finding 9: a guest's held part is finished by its own order, not whatever is in the cart", async () => {
  mocks.guestOrders.mockResolvedValue([[ORDER]]);
  mocks.orders.mockReturnValue({
    data: [{ id: ORDER, origin_offer_id: null, order_items: [{ listing_id: "listing-1" }] }],
    error: null,
  });

  const hold = (await loadOwnCheckoutHolds(null)).get("listing-1");
  expect(hold?.href).toBe(`/checkout?guestOrder=${ORDER}`);
  expect(hold?.kind).toBe("cart");
  expect(hold?.reservedUntil).toBeNull();
});

const CONTEXT = {
  version: 1,
  shipping: { name: "Buyer One", line1: "10 Main Street", city: "Detroit", postcode: "48201", country: "US", isCollection: false },
  quoteIds: { "listing-1": "quote-1" },
};

it("resumes an order only through the buyer's own bound cart checkout, with its live orders and details", async () => {
  mocks.attempt.mockResolvedValue({
    data: { checkout_context: CONTEXT, result: { orders: [{ order_id: ORDER, listing_ids: ["listing-1"] }], skipped: [] } },
    error: null,
  });
  mocks.orders.mockReturnValue({ data: [{ id: ORDER, status: "pending", origin_offer_id: null }], error: null });

  const resumed = await loadCheckoutResumeForOrder("buyer-1", ORDER);

  expect(mocks.filters).toContainEqual(["eq", "buyer_id", "buyer-1"]);
  expect(mocks.filters).toContainEqual(["not", "checkout_request_key", "is", null]);
  expect(mocks.filters).toContainEqual(["contains", "result", { orders: [{ order_id: ORDER }] }]);
  expect(resumed).toEqual({
    state: "live",
    attempt: {
      orderIds: [ORDER],
      listingIds: ["listing-1"],
      resume: expect.objectContaining({
        shipping: expect.objectContaining({ line1: "10 Main Street" }),
        quoteIds: { "listing-1": "quote-1" },
      }),
    },
  });
});

it("review finding 11: a guest, a malformed order id or a foreign order finds no attempt, and says so", async () => {
  expect(await loadCheckoutResumeForOrder(null, ORDER)).toEqual({ state: "missing" });
  expect(await loadCheckoutResumeForOrder("buyer-1", "not-an-order")).toEqual({ state: "missing" });
  expect(mocks.attempt).not.toHaveBeenCalled();

  // Another buyer's order: the attempt lookup is the buyer's own, so none.
  mocks.attempt.mockResolvedValue({ data: null, error: null });
  expect(await loadCheckoutResumeForOrder("buyer-1", ORDER)).toEqual({ state: "missing" });
});

it("review finding 11: an attempt whose orders are all over has ended; a failed read is an error, not missing", async () => {
  mocks.attempt.mockResolvedValue({ data: { checkout_context: CONTEXT, result: { orders: [{ order_id: ORDER }] } }, error: null });
  mocks.orders.mockReturnValue({ data: [{ id: ORDER, status: "payment_failed", origin_offer_id: null }], error: null });
  expect(await loadCheckoutResumeForOrder("buyer-1", ORDER)).toEqual({ state: "ended" });

  mocks.attempt.mockResolvedValue({ data: null, error: { message: "down" } });
  expect(await loadCheckoutResumeForOrder("buyer-1", ORDER)).toEqual({ state: "error" });
});

it("review finding 11: a malformed or partly live attempt is never resumed", async () => {
  const second = "22222222-2222-4222-8222-222222222222";
  // Malformed context.
  mocks.attempt.mockResolvedValue({ data: { checkout_context: { version: 2 }, result: { orders: [{ order_id: ORDER }] } }, error: null });
  expect(await loadCheckoutResumeForOrder("buyer-1", ORDER)).toEqual({ state: "error" });

  // One order paid for, one still pending: not safe to resume as a whole.
  mocks.attempt.mockResolvedValue({
    data: { checkout_context: CONTEXT, result: { orders: [{ order_id: ORDER }, { order_id: second }] } },
    error: null,
  });
  mocks.orders.mockReturnValue({
    data: [{ id: ORDER, status: "pending", origin_offer_id: null }, { id: second, status: "paid", origin_offer_id: null }],
    error: null,
  });
  expect(await loadCheckoutResumeForOrder("buyer-1", ORDER)).toEqual({ state: "error" });

  // An order the buyer can't read back (another buyer's) is an error too.
  mocks.orders.mockReturnValue({ data: [{ id: ORDER, status: "pending", origin_offer_id: null }], error: null });
  expect(await loadCheckoutResumeForOrder("buyer-1", ORDER)).toEqual({ state: "error" });
});

it("review finding 10: an in-flight checkout's basket is one attempt's orders, all of them or nothing", async () => {
  const second = "22222222-2222-4222-8222-222222222222";
  // Only one of the attempt's two orders is still live: no basket shown.
  mocks.orders.mockReturnValue({ data: [{ id: ORDER, subtotal_cents: 100, shipping_cents: 0, total_cents: 100, platform_fee_cents: 0, seller_id: "s" }], error: null });
  expect(await loadInFlightCheckout("buyer-1", [ORDER, second])).toBeNull();
  expect(mocks.filters).toContainEqual(["in", "id", [ORDER, second]]);
  expect(mocks.filters).toContainEqual(["is", "origin_offer_id", null]);

  // A guest's orders must all be on this browser's receipt.
  mocks.guestOrders.mockResolvedValue([[ORDER]]);
  expect(await loadInFlightCheckout(null, [ORDER, second])).toBeNull();
  expect(await loadInFlightCheckout("buyer-1", [])).toBeNull();
});

it("past their time, a cart checkout is still the buyer's to finish and an accepted offer is over", async () => {
  mocks.orders.mockReturnValue({
    data: [
      { id: ORDER, origin_offer_id: null, order_items: [{ listing_id: "listing-1", title: "Intercooler", listings: { reserved_until: "2020-01-01T00:00:00Z" } }] },
      { id: "order-offer", origin_offer_id: "offer-1", order_items: [{ listing_id: "listing-2", title: "Downpipe", listings: { reserved_until: "2020-01-01T00:00:00Z" } }] },
    ],
    error: null,
  });
  expect([...(await loadOwnCheckoutHolds("buyer-1")).keys()]).toEqual(["listing-1"]);

  const rows = ["listing-1", "listing-2", "listing-3", "listing-4"].map((id) => ({
    id, title: id, seller_id: "seller", status: "reserved", reserved_until: id === "listing-4" ? "2999-01-01T00:00:00Z" : "2020-01-01T00:00:00Z",
  }));
  const reader = { from: () => ({ select: () => ({ in: async () => ({ data: rows, error: null }) }) }) } as never;
  const read = await readCheckoutListings(reader, rows.map((row) => row.id), "buyer-1");
  // Their own checkout's part and one still held are not a new checkout's.
  expect(read.eligible.map((part) => part.id)).toEqual(["listing-2", "listing-3"]);
  expect(read.unavailable.map((part) => part.id)).toEqual(["listing-1", "listing-4"]);
});
