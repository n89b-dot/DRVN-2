import { createHash } from "node:crypto";

import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  profileWrite: vi.fn(),
  auth: vi.fn(),
  orderRead: vi.fn(),
  freeze: vi.fn(),
  finalize: vi.fn(),
  paymentWrite: vi.fn(),
  createPayment: vi.fn(),
  redirect: vi.fn(),
  bindAnalytics: vi.fn(),
  reportError: vi.fn(),
  cartIds: vi.fn(),
  attemptRead: vi.fn(),
  attemptEq: vi.fn(),
  replayOrdersRead: vi.fn(),
  cartRemove: vi.fn(),
  purchaseBegin: vi.fn(),
  cartFreeze: vi.fn(),
  listingRead: vi.fn(),
  visibleRead: vi.fn(),
  plan: vi.fn(),
  paymentMapWrite: vi.fn(),
  paymentMapRead: vi.fn(),
  bindPayment: vi.fn(),
  guestAdmit: vi.fn(),
  guestBind: vi.fn(),
  guestRelease: vi.fn(),
  release: vi.fn(),
  rememberKey: vi.fn(),
  forgetKey: vi.fn(),
  itemsRead: vi.fn(),
  guestIdentity: vi.fn(),
  guestBuyer: vi.fn(),
  recordAge: vi.fn(),
  setCart: vi.fn(),
  shipWrite: vi.fn(),
  quotesRead: vi.fn(),
  unpaid: vi.fn(),
  holds: vi.fn(),
  eligible: vi.fn(),
  releaseLapsed: vi.fn(),
  resumeForOrder: vi.fn(),
  guestForOrder: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("@/lib/abuse-identity", () => ({ abuseIdentity: vi.fn().mockReturnValue("network:203.0.113.9") }));
vi.mock("@/lib/cart", () => ({ getCartIds: mocks.cartIds, removeCartIds: mocks.cartRemove, setCartIds: mocks.setCart, MAX_CART_ITEMS: 50 }));
vi.mock("@/lib/guest-checkout", () => ({
  guestCheckoutIdentity: mocks.guestIdentity,
  isPlausibleEmail: vi.fn(() => true),
  setGuestReceipt: vi.fn(),
}));
vi.mock("./guest-buyer", () => ({ resolveGuestBuyer: mocks.guestBuyer, sendOrderAccessLink: vi.fn() }));
vi.mock("@/lib/checkout-key", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/checkout-key")>()),
  rememberCheckoutKey: mocks.rememberKey,
  forgetCheckoutKey: mocks.forgetKey,
}));
vi.mock("@/lib/checkout-data", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/checkout-data")>()),
  loadOwnCheckoutHolds: mocks.holds,
  readCheckoutListings: mocks.eligible,
  loadCheckoutResumeForOrder: mocks.resumeForOrder,
  loadGuestCheckoutForOrder: mocks.guestForOrder,
}));
vi.mock("./checkout-release", () => ({ releaseCartCheckout: mocks.release }));
vi.mock("@/lib/payments/reservation-expiry", () => ({ releaseLapsedHolds: mocks.releaseLapsed }));
vi.mock("@/lib/age-confirmation-record", () => ({ recordAgeConfirmation: mocks.recordAge }));
vi.mock("./checkout-shipping", () => ({
  freezeOrderShipping: vi.fn(),
  hashDestination: vi.fn().mockReturnValue("destination-hash"),
  planCartFulfillment: mocks.plan,
}));
vi.mock("@/lib/payments/provider", () => ({
  getPaymentProvider: () => ({ name: "stripe", createPayment: mocks.createPayment }),
}));
vi.mock("@/lib/payments/connect", () => ({ sellersNotTakingPayment: mocks.unpaid }));
vi.mock("@/lib/payments/customers", () => ({ getStripeCustomerId: vi.fn().mockResolvedValue("cus_buyer") }));
vi.mock("@/lib/rate-limit", () => ({ RATE_LIMITS: {}, allowAction: vi.fn().mockResolvedValue(true), rateLimitMessage: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ capture: vi.fn() }));
vi.mock("@/lib/purchase-analytics", () => ({ bindCheckoutAnalytics: mocks.bindAnalytics }));
vi.mock("@/lib/monitoring", () => ({ reportError: mocks.reportError }));
// The visitor's own client: the titles a buyer is shown are read through it.
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => {
    const visible = { select: () => visible, in: mocks.visibleRead };
    return { auth: { getUser: mocks.auth }, from: () => visible };
  },
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => {
    const attemptQuery = {
      select: () => attemptQuery,
      eq: (...args: unknown[]) => {
        mocks.attemptEq(...args);
        return attemptQuery;
      },
      not: (...args: unknown[]) => {
        mocks.attemptEq("not", ...args);
        return attemptQuery;
      },
      contains: (...args: unknown[]) => {
        mocks.attemptEq("contains", ...args);
        return attemptQuery;
      },
      maybeSingle: mocks.attemptRead,
    };
    const orderQuery = {
      select: () => orderQuery,
      eq: () => orderQuery,
      in: mocks.replayOrdersRead,
      maybeSingle: mocks.orderRead,
      update: () => ({
        // Awaited directly by the guest delivery write; chained by the rest.
        eq: () => Object.assign(Promise.resolve().then(() => mocks.shipWrite()), {
          select: () => ({ maybeSingle: mocks.paymentWrite }),
        }),
      }),
    };
    const listingQuery = {
      select: () => listingQuery,
      in: mocks.listingRead,
    };
    const paymentQuery = {
      select: () => ({ in: mocks.paymentMapRead }),
      update: () => ({
        in: () => ({ select: mocks.paymentMapWrite }),
        eq: () => ({ select: () => ({ maybeSingle: mocks.paymentWrite }) }),
      }),
    };
    return {
      rpc: (name: string, args?: unknown) => {
        if (name === "freeze_accepted_offer_checkout") return mocks.freeze(args);
        if (name === "freeze_cart_checkout_shipping") return mocks.cartFreeze(args);
        if (name === "purchase_begin") return mocks.purchaseBegin(args);
        if (name === "bind_cart_checkout_payment") return mocks.bindPayment(args);
        if (name === "guest_hold_admit") return mocks.guestAdmit(args);
        if (name === "guest_hold_bind") return mocks.guestBind(args);
        if (name === "guest_hold_release") return mocks.guestRelease(args);
        return mocks.finalize(args);
      },
      from: (table: string) => {
        if (table === "purchase_attempts") return attemptQuery;
        if (table === "listings") return listingQuery;
        if (table === "payments") return paymentQuery;
        if (table === "order_items") return { select: () => ({ in: mocks.itemsRead }) };
        if (table === "shipping_rate_quotes") return { select: () => ({ in: mocks.quotesRead }) };
        if (table === "profiles") {
          return {
            update: (values: unknown) => {
              mocks.profileWrite(values);
              return { eq: () => ({ is: async () => ({ error: null }) }) };
            },
          };
        }
        return orderQuery;
      },
    };
  },
}));

import { checkoutCart, completeReservedOrder, startGuestCheckoutAgain } from "./checkout-actions";
import { getStripeCustomerId } from "@/lib/payments/customers";
import { guestCheckoutIdentity, isPlausibleEmail, setGuestReceipt } from "@/lib/guest-checkout";
import { resolveGuestBuyer } from "./guest-buyer";
import { freezeOrderShipping } from "./checkout-shipping";
import { GUEST_HOLD_LIMIT_MESSAGE, GUEST_HOLD_TAKEN_MESSAGE } from "./guest-holds";
import { cartCheckoutRequestKey } from "@/lib/checkout-key";

const pendingOfferOrder = {
  id: "order-1",
  buyer_id: "buyer-1",
  seller_id: "seller-1",
  status: "pending",
  total_cents: 5500,
  currency: "USD",
  origin_offer_id: "offer-1",
};

function checkoutForm(includeAddress = true) {
  const form = new FormData();
  form.set("order_id", "order-1");
  if (includeAddress) {
    form.set("ship_name", "Buyer One");
    form.set("ship_line1", "10 Main Street");
    form.set("ship_city", "Detroit");
    form.set("ship_state", "MI");
    form.set("ship_postcode", "48201");
    form.set("ship_country", "US");
  }
  return form;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.recordAge.mockResolvedValue(true);
  mocks.auth.mockResolvedValue({ data: { user: { id: "buyer-1" } } });
  mocks.orderRead.mockResolvedValue({ data: pendingOfferOrder, error: null });
  mocks.freeze.mockResolvedValue({ data: { ok: true, applied: true, total_cents: 5500 }, error: null });
  mocks.finalize.mockResolvedValue({ data: { applied: true }, error: null });
  mocks.paymentWrite.mockResolvedValue({ data: { id: "payment-1" }, error: null });
  mocks.createPayment.mockResolvedValue({ status: "requires_action", reference: "pi_1", clientSecret: "secret" });
  mocks.bindAnalytics.mockResolvedValue(undefined);
  mocks.cartIds.mockResolvedValue([]);
  mocks.attemptRead.mockResolvedValue({ data: null, error: null });
  mocks.replayOrdersRead.mockResolvedValue({ data: [], error: null });
  mocks.cartRemove.mockResolvedValue(undefined);
  mocks.purchaseBegin.mockResolvedValue({
    data: {
      orders: [{
        order_id: "order-1",
        seller_id: "seller-1",
        currency: "USD",
        subtotal_cents: 5000,
        shipping_cents: 500,
        platform_fee_cents: 550,
        total_cents: 5500,
        listing_ids: ["55555555-5555-4555-8555-0000000000a1"],
      }],
      skipped: [],
    },
    error: null,
  });
  mocks.cartFreeze.mockResolvedValue({ data: { ok: true, replayed: false }, error: null });
  mocks.listingRead.mockResolvedValue({ data: [{ id: "55555555-5555-4555-8555-0000000000a1", title: "Intercooler" }], error: null });
  // By default the buyer can read what the admin client can.
  mocks.visibleRead.mockImplementation((...args: unknown[]) => mocks.listingRead(...args));
  mocks.plan.mockResolvedValue({ plan: { overrides: {}, quotes: new Map() } });
  mocks.paymentMapWrite.mockResolvedValue({
    data: [{ order_id: "order-1", provider: "stripe", provider_reference: "pi_1" }],
    error: null,
  });
  mocks.paymentMapRead.mockResolvedValue({
    data: [{ order_id: "order-1", provider: "stripe", provider_reference: "pi_1" }],
    error: null,
  });
  mocks.bindPayment.mockResolvedValue({ data: { ok: true, mapped: 1 }, error: null });
  mocks.guestAdmit.mockResolvedValue({ data: ["hold-1"], error: null });
  mocks.guestBind.mockResolvedValue({ data: 1, error: null });
  mocks.guestRelease.mockResolvedValue({ data: 1, error: null });
  mocks.redirect.mockImplementation((path: string) => { throw new Error(`redirect:${path}`); });
  mocks.release.mockResolvedValue({ outcome: "released" });
  mocks.rememberKey.mockResolvedValue(undefined);
  mocks.forgetKey.mockResolvedValue(undefined);
  // The order items purchase_begin wrote, one per part of what it answered.
  mocks.itemsRead.mockImplementation(async (_column: string, orderIds: string[]) => {
    const begun = await mocks.purchaseBegin.mock.results.at(-1)?.value;
    const orders = (begun?.data?.orders ?? []) as { order_id: string; subtotal_cents: number; shipping_cents: number; listing_ids: string[] }[];
    return {
      data: orders.filter((order) => orderIds.includes(order.order_id)).map((order) => ({
        id: `item-${order.order_id}`, order_id: order.order_id, listing_id: order.listing_ids[0], title: "Intercooler",
        price_cents: order.subtotal_cents, shipping_cents: order.shipping_cents,
      })),
      error: null,
    };
  });
  mocks.guestIdentity.mockResolvedValue("guest:browser-1");
  mocks.guestBuyer.mockResolvedValue({ buyer: { id: "guest-1", created: false } });
  mocks.setCart.mockResolvedValue(undefined);
  mocks.shipWrite.mockResolvedValue({ error: null });
  mocks.quotesRead.mockResolvedValue({ data: [], error: null });
  mocks.unpaid.mockResolvedValue(new Set());
  mocks.holds.mockResolvedValue(new Map());
  // By default every requested part can be bought (review finding 9).
  mocks.eligible.mockImplementation(async (_reader: unknown, ids: string[]) => ({
    eligible: ids.map((id) => eligiblePart(id)),
    unavailable: [],
  }));
  mocks.resumeForOrder.mockImplementation(async (_buyer: string, orderId: string) => ({
    state: "live",
    attempt: { orderIds: [orderId], resume: { shipping: {}, quoteIds: {} } },
  }));
});

/** A part the basket read says can be bought. */
function eligiblePart(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id, title: id, price_cents: 5000, shipping_cents: 500, allows_collection: false, shipping_mode: "flat",
    currency: "USD", status: "active", seller_id: "seller-1", weight_oz: null, length_in: null, width_in: null, height_in: null,
    ...overrides,
  };
}

/** A typed hold, as loadOwnCheckoutHolds now gives one (review finding 12). */
function cartHold(orderId: string, title: string | null = null) {
  return { kind: "cart", orderId, href: `/checkout?order=${orderId}`, title, reservedUntil: null };
}

/** The parts a checkout page showed, as its form carries them. */
const PAGE_PARTS = ["55555555-5555-4555-8555-0000000000a1", "55555555-5555-4555-8555-0000000000a2"];

function cartCheckoutForm(line1 = "10 Main Street", basket = PAGE_PARTS) {
  const form = new FormData();
  for (const id of basket) form.append("basket_id", id);
  form.set("idempotency_key", "33333333-3333-4333-8333-333333333333");
  form.set("ship_name", "Buyer One");
  form.set("ship_line1", line1);
  form.set("ship_city", "Detroit");
  form.set("ship_state", "MI");
  form.set("ship_postcode", "48201");
  form.set("ship_country", "US");
  return form;
}

function durableCartAttempt(line1 = "10 Main Street", quoteId?: string) {
  const form = cartCheckoutForm(line1);
  if (quoteId) form.set("quote_55555555-5555-4555-8555-0000000000a1", quoteId);
  const shipping = {
    name: "Buyer One",
    line1,
    line2: null,
    city: "Detroit",
    postcode: "48201",
    country: "US",
    state: "MI",
    phone: null,
    isCollection: false,
  };
  return {
    form,
    attempt: {
      idempotency_key: createHash("sha256")
        .update(JSON.stringify(["user:buyer-1", "33333333-3333-4333-8333-333333333333", shipping, ["55555555-5555-4555-8555-0000000000a1"]]))
        .digest("hex"),
      request_fingerprint: { ids: ["55555555-5555-4555-8555-0000000000a1"], shipping: {} },
      checkout_context: {
        version: 1,
        shipping,
        destinationHash: "destination-hash",
        quoteIds: quoteId ? { "55555555-5555-4555-8555-0000000000a1": quoteId } : {},
      },
      result: {
        orders: [{
          order_id: "order-1",
          seller_id: "seller-1",
          currency: "USD",
          subtotal_cents: 5000,
          shipping_cents: 500,
          platform_fee_cents: 550,
          total_cents: 5500,
          listing_ids: ["55555555-5555-4555-8555-0000000000a1"],
        }],
        skipped: [],
      },
    },
  };
}

it("recovers the authenticated buyer's exact paid checkout before reading an empty cart", async () => {
  const { form, attempt } = durableCartAttempt();
  mocks.attemptRead.mockResolvedValue({ data: attempt, error: null });
  mocks.replayOrdersRead.mockResolvedValue({ data: [{ id: "order-1", status: "paid" }], error: null });

  await expect(checkoutCart({}, form)).rejects.toThrow("redirect:/orders/order-1?placed=1");

  const requestKey = createHash("sha256")
    .update(JSON.stringify(["cart-checkout:v1", "user:buyer-1", "33333333-3333-4333-8333-333333333333"]))
    .digest("hex");
  expect(mocks.attemptEq).toHaveBeenCalledWith("checkout_request_key", requestKey);
  expect(mocks.attemptEq).toHaveBeenCalledWith("buyer_id", "buyer-1");
  expect(mocks.cartIds).not.toHaveBeenCalled();
  expect(mocks.createPayment).not.toHaveBeenCalled();
});

// OS-W17 — checkout resume and reservations. The form carries the key the
// page rendered from the checkout-key cookie; these cover what the server
// does with an existing attempt under that key.
const FORM_KEY = "33333333-3333-4333-8333-333333333333";

it("N85: resumes the same reserved attempt after a reload instead of reporting nothing available", async () => {
  const { form, attempt } = durableCartAttempt();
  mocks.attemptRead.mockResolvedValue({ data: attempt, error: null });
  mocks.replayOrdersRead.mockResolvedValue({ data: [{ id: "order-1", status: "pending" }], error: null });
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);

  const result = await checkoutCart({}, form);

  expect(mocks.release).not.toHaveBeenCalled();
  expect(mocks.purchaseBegin).toHaveBeenCalledWith(expect.objectContaining({
    p_idempotency_key: attempt.idempotency_key,
    p_checkout_context: attempt.checkout_context,
  }));
  expect(mocks.createPayment).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: attempt.idempotency_key }));
  expect(result.payment?.clientSecret).toBe("secret");
  expect(mocks.rememberKey).toHaveBeenCalledWith(FORM_KEY);
});

it("N86: Edit address releases the buyer's own hold and restarts the checkout for the new address", async () => {
  const original = durableCartAttempt();
  mocks.attemptRead.mockResolvedValue({ data: original.attempt, error: null });
  mocks.replayOrdersRead.mockResolvedValue({ data: [{ id: "order-1", status: "pending" }], error: null });
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);

  const result = await checkoutCart({}, cartCheckoutForm("99 Changed Street"));

  expect(mocks.release).toHaveBeenCalledWith(expect.anything(), {
    buyerId: "buyer-1",
    idempotencyKey: original.attempt.idempotency_key,
    orderIds: ["order-1"],
  });
  // A new attempt: neither the old payment key nor the old browser binding.
  const begun = mocks.purchaseBegin.mock.calls[0][0] as Record<string, unknown>;
  expect(begun.p_idempotency_key).not.toBe(original.attempt.idempotency_key);
  expect(begun.p_checkout_request_key).not.toBe(cartCheckoutRequestKey("buyer-1", FORM_KEY));
  expect(begun.p_checkout_context).toEqual(expect.objectContaining({
    shipping: expect.objectContaining({ line1: "99 Changed Street" }),
  }));
  expect(mocks.release.mock.invocationCallOrder[0]).toBeLessThan(mocks.purchaseBegin.mock.invocationCallOrder[0]);
  expect(result.payment?.clientSecret).toBe("secret");
  // The cookie now names the new attempt, so a reload resumes that one.
  const remembered = mocks.rememberKey.mock.calls[0][0];
  expect(remembered).not.toBe(FORM_KEY);
  expect(cartCheckoutRequestKey("buyer-1", remembered)).toBe(begun.p_checkout_request_key);
});

it("N86: a different shipping service releases and restarts rather than refusing", async () => {
  const original = durableCartAttempt("10 Main Street", "quote-original");
  mocks.attemptRead.mockResolvedValue({ data: original.attempt, error: null });
  mocks.replayOrdersRead.mockResolvedValue({ data: [{ id: "order-1", status: "pending" }], error: null });
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);

  const result = await checkoutCart({}, durableCartAttempt("10 Main Street", "quote-changed").form);

  expect(mocks.release).toHaveBeenCalledTimes(1);
  expect(mocks.purchaseBegin).toHaveBeenCalledWith(expect.objectContaining({
    p_idempotency_key: expect.not.stringMatching(original.attempt.idempotency_key),
  }));
  expect(result.payment).toBeDefined();
});

// Walk-through issue 2: a cart with new parts beside a live checkout is two
// things. Continue checks out the new parts on their own; the held checkout
// is left exactly as it is (finished from the cart), and its parts are never
// reserved again.
it("walk-through issue 2: new parts beside the buyer's held checkout check out on their own, leaving the hold alone", async () => {
  const { form, attempt } = durableCartAttempt();
  mocks.attemptRead.mockResolvedValue({ data: attempt, error: null });
  mocks.replayOrdersRead.mockResolvedValue({
    data: [{ id: "order-1", status: "pending", order_items: [{ listing_id: "55555555-5555-4555-8555-0000000000a1" }] }],
    error: null,
  });
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1", "55555555-5555-4555-8555-0000000000a2"]);

  await checkoutCart({}, form);

  expect(mocks.release).not.toHaveBeenCalled();
  const begun = mocks.purchaseBegin.mock.calls[0][0] as Record<string, unknown>;
  expect(begun.p_listing_ids).toEqual(["55555555-5555-4555-8555-0000000000a2"]);
  expect(begun.p_idempotency_key).not.toBe(attempt.idempotency_key);
});

// A page submitted while it still listed the held part (b): the payment is
// for what was reserved and nothing else, and the step the buyer confirms on
// shows exactly that set and amount, saying the held part isn't in it.
// Nothing is charged until the buyer confirms on that step.
it("walk-through issue 2: a stale page's checkout pays for the new parts only, and the step it is confirmed on says so", async () => {
  const { form, attempt } = durableCartAttempt();
  mocks.attemptRead.mockResolvedValue({ data: attempt, error: null });
  mocks.replayOrdersRead.mockResolvedValue({
    data: [{ id: "order-1", status: "pending", order_items: [{ listing_id: "55555555-5555-4555-8555-0000000000a1", title: "Intercooler" }] }],
    error: null,
  });
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1", "55555555-5555-4555-8555-0000000000a2"]);
  mocks.purchaseBegin.mockResolvedValue({
    data: {
      orders: [{
        order_id: "order-2", seller_id: "seller-1", currency: "USD",
        subtotal_cents: 8000, shipping_cents: 700, platform_fee_cents: 870, total_cents: 8700,
        listing_ids: ["55555555-5555-4555-8555-0000000000a2"],
      }],
      skipped: [],
    },
    error: null,
  });
  mocks.itemsRead.mockResolvedValue({ data: [{ id: "item-2", order_id: "order-2", listing_id: "55555555-5555-4555-8555-0000000000a2", title: "Downpipe", price_cents: 8000, shipping_cents: 700 }], error: null });
  mocks.listingRead.mockResolvedValue({ data: [{ id: "55555555-5555-4555-8555-0000000000a1", title: "Intercooler" }], error: null });

  const result = await checkoutCart({}, form);

  expect(mocks.createPayment).toHaveBeenCalledTimes(1);
  expect(mocks.createPayment).toHaveBeenCalledWith(expect.objectContaining({ totalCents: 8700 }));
  expect(result.payment).toEqual(expect.objectContaining({
    amountCents: 8700,
    breakdown: expect.objectContaining({
      goodsCents: 8000,
      shippingCents: 700,
      lines: [{ id: "55555555-5555-4555-8555-0000000000a2", title: "Downpipe", priceCents: 8000 }],
      held: ["Intercooler"],
    }),
  }));
});

it("walk-through issue 2: a part the buyer's own checkout holds is never reserved again by a cart checkout", async () => {
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1", "55555555-5555-4555-8555-0000000000a2"]);
  mocks.replayOrdersRead.mockResolvedValue({
    data: [{ id: "order-9", status: "pending", order_items: [{ listing_id: "55555555-5555-4555-8555-0000000000a1" }] }],
    error: null,
  });

  await checkoutCart({}, cartCheckoutForm());

  expect(mocks.release).not.toHaveBeenCalled();
  expect(mocks.purchaseBegin).toHaveBeenCalledWith(expect.objectContaining({ p_listing_ids: ["55555555-5555-4555-8555-0000000000a2"] }));
});

it("N86: keeps the hold and starts nothing when the earlier payment can't be resolved", async () => {
  const original = durableCartAttempt();
  mocks.attemptRead.mockResolvedValue({ data: original.attempt, error: null });
  mocks.replayOrdersRead.mockResolvedValue({ data: [{ id: "order-1", status: "pending" }], error: null });
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);
  mocks.release.mockResolvedValue({ outcome: "unresolved" });

  const result = await checkoutCart({}, cartCheckoutForm("99 Changed Street"));

  expect(result.error).toContain("still being confirmed");
  expect(mocks.purchaseBegin).not.toHaveBeenCalled();
  expect(mocks.createPayment).not.toHaveBeenCalled();
});

it("N86: shows the order, not a second payment, when the released checkout had in fact been paid", async () => {
  const original = durableCartAttempt();
  mocks.attemptRead.mockResolvedValue({ data: original.attempt, error: null });
  mocks.replayOrdersRead.mockResolvedValue({ data: [{ id: "order-1", status: "pending" }], error: null });
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);
  mocks.release.mockResolvedValue({ outcome: "settled" });

  await expect(checkoutCart({}, cartCheckoutForm("99 Changed Street"))).rejects.toThrow("redirect:/orders/order-1?placed=1");

  expect(mocks.forgetKey).toHaveBeenCalled();
  expect(mocks.purchaseBegin).not.toHaveBeenCalled();
  expect(mocks.createPayment).not.toHaveBeenCalled();
});

it("N85: starts a new attempt when the remembered one has lapsed", async () => {
  const { form, attempt } = durableCartAttempt();
  mocks.attemptRead.mockResolvedValue({ data: attempt, error: null });
  mocks.replayOrdersRead.mockResolvedValue({ data: [{ id: "order-1", status: "payment_failed" }], error: null });
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);

  const result = await checkoutCart({}, form);

  expect(mocks.release).not.toHaveBeenCalled();
  expect(mocks.purchaseBegin).toHaveBeenCalledWith(expect.objectContaining({
    p_idempotency_key: expect.not.stringMatching(attempt.idempotency_key),
  }));
  expect(result.payment).toBeDefined();
});

it("N85: a guest's lapsed attempt is not replayed either", async () => {
  mocks.auth.mockResolvedValue({ data: { user: null } });
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);
  mocks.attemptRead.mockResolvedValue({ data: { result: { orders: [{ order_id: "order-1" }], skipped: [] } }, error: null });
  mocks.replayOrdersRead.mockResolvedValue({ data: [{ id: "order-1", status: "payment_failed" }], error: null });
  const form = cartCheckoutForm();
  form.set("email", "guest@example.test");
  form.set("age_confirmed", "yes");
  const shipping = { name: "Buyer One", line1: "10 Main Street", line2: null, city: "Detroit", postcode: "48201", country: "US", state: "MI", phone: null, isCollection: false };
  const lapsedKey = createHash("sha256")
    .update(JSON.stringify(["guest:browser-1", FORM_KEY, shipping, ["55555555-5555-4555-8555-0000000000a1"]]))
    .digest("hex");

  await checkoutCart({}, form);

  expect(mocks.attemptEq).toHaveBeenCalledWith("idempotency_key", lapsedKey);
  const begun = mocks.purchaseBegin.mock.calls[0][0] as Record<string, unknown>;
  expect(begun.p_buyer_id).toBe("guest-1");
  expect(begun.p_idempotency_key).not.toBe(lapsedKey);
});

it("N85: says the buyer's own checkout holds the parts, not that they sold", async () => {
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);
  mocks.purchaseBegin.mockResolvedValue({
    data: { orders: [], skipped: [{ listing_id: "55555555-5555-4555-8555-0000000000a1", reason: "unavailable" }] },
    error: null,
  });
  mocks.replayOrdersRead.mockResolvedValue({
    data: [{ id: "order-9", order_items: [{ listing_id: "55555555-5555-4555-8555-0000000000a1" }] }],
    error: null,
  });

  const result = await checkoutCart({}, cartCheckoutForm());

  expect(result.error).toContain("These parts are already held for you");
  expect(result.error).not.toContain("sold");
  expect(mocks.createPayment).not.toHaveBeenCalled();
});

it("walk-through issue 1: a part whose seller can't be paid yet is refused in the product's words", async () => {
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);
  mocks.listingRead.mockResolvedValue({ data: [{ id: "55555555-5555-4555-8555-0000000000a1", title: "Intercooler", seller_id: "seller-unpaid" }], error: null });
  mocks.purchaseBegin.mockResolvedValue({
    data: { orders: [], skipped: [{ listing_id: "55555555-5555-4555-8555-0000000000a1", reason: "unavailable" }] },
    error: null,
  });
  mocks.unpaid.mockResolvedValue(new Set(["seller-unpaid"]));

  const result = await checkoutCart({}, cartCheckoutForm());

  expect(mocks.unpaid).toHaveBeenCalledWith(["seller-unpaid"]);
  expect(result.error).toContain("can't take payment yet");
  expect(result.error).not.toContain("sold");
  expect(mocks.createPayment).not.toHaveBeenCalled();
});

it("N87: an empty cart on another device says the buyer's own checkout holds the parts", async () => {
  mocks.cartIds.mockResolvedValue([]);
  mocks.replayOrdersRead.mockResolvedValue({
    data: [{ id: "order-9", order_items: [{ listing_id: "55555555-5555-4555-8555-0000000000a1" }] }],
    error: null,
  });

  const result = await checkoutCart({}, cartCheckoutForm());

  expect(result.error).toContain("These parts are already held for you");
  // Walk-through issue 2: a hold ends when the money job next runs after
  // its 15 minutes, so the words don't promise 15 exactly.
  expect(result.error).not.toMatch(/half an hour/);
  expect(mocks.purchaseBegin).not.toHaveBeenCalled();
});

// Walk-through issue 2: Back from the payment step, then Continue again on a
// checkout page that didn't know the checkout. The buyer carries on with
// their own held checkout, resumed by its order, instead of being refused.
it("walk-through issue 2: an empty cart while the buyer's own checkout holds the parts opens that checkout", async () => {
  mocks.cartIds.mockResolvedValue([]);
  mocks.holds.mockResolvedValue(new Map([["55555555-5555-4555-8555-0000000000a1", cartHold("11111111-1111-4111-8111-111111111111")]]));

  await expect(checkoutCart({}, cartCheckoutForm())).rejects.toThrow(
    "redirect:/checkout?order=11111111-1111-4111-8111-111111111111"
  );
  expect(mocks.purchaseBegin).not.toHaveBeenCalled();
});

it("walk-through issue 2: a cart whose parts the buyer's own checkout holds opens that checkout, not a refusal", async () => {
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);
  mocks.purchaseBegin.mockResolvedValue({
    data: { orders: [], skipped: [{ listing_id: "55555555-5555-4555-8555-0000000000a1", reason: "unavailable" }] },
    error: null,
  });
  mocks.replayOrdersRead.mockResolvedValue({
    data: [{ id: "order-9", order_items: [{ listing_id: "55555555-5555-4555-8555-0000000000a1" }] }],
    error: null,
  });
  mocks.holds.mockResolvedValue(new Map([["55555555-5555-4555-8555-0000000000a1", cartHold("11111111-1111-4111-8111-111111111111")]]));

  await expect(checkoutCart({}, cartCheckoutForm())).rejects.toThrow(
    "redirect:/checkout?order=11111111-1111-4111-8111-111111111111"
  );
  expect(mocks.createPayment).not.toHaveBeenCalled();
});

// Review finding 13: the database counts orders waiting for payment
// (accepted offers included), not checkouts, and an accepted offer's hold
// lasts a day: the refusal promises no count and no time.
it("N88, review finding 13: unfinished-order refusal makes no checkout count or duration promise", async () => {
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);
  mocks.purchaseBegin.mockResolvedValue({ data: null, error: { code: "P0001", message: "Too many unresolved checkouts" } });

  const result = await checkoutCart({}, cartCheckoutForm());

  expect(result.error).toBe(
    "You have too many orders waiting for payment. Finish an order or wait for a hold to end, then try again. Nothing new was charged."
  );
  expect(result.error).not.toMatch(/\d|minute|hour|checkouts/);
  expect(mocks.reportError).not.toHaveBeenCalled();
  expect(mocks.createPayment).not.toHaveBeenCalled();
});

it("N485: the payment step's breakdown is what the server reserved, not the page-load cart", async () => {
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1", "55555555-5555-4555-8555-0000000000a2"]);
  mocks.listingRead.mockResolvedValue({
    data: [{ id: "55555555-5555-4555-8555-0000000000a1", title: "Intercooler" }, { id: "55555555-5555-4555-8555-0000000000a2", title: "Downpipe" }],
    error: null,
  });
  // 55555555-5555-4555-8555-0000000000a2 sold meanwhile and 55555555-5555-4555-8555-0000000000a1's price rose to $50 since the page loaded.
  mocks.purchaseBegin.mockResolvedValue({
    data: {
      orders: [{
        order_id: "order-1", seller_id: "seller-1", currency: "USD",
        subtotal_cents: 5000, shipping_cents: 500, platform_fee_cents: 550, total_cents: 5500,
        listing_ids: ["55555555-5555-4555-8555-0000000000a1"],
      }],
      skipped: [{ listing_id: "55555555-5555-4555-8555-0000000000a2", reason: "unavailable" }],
    },
    error: null,
  });
  mocks.itemsRead.mockResolvedValue({ data: [{ id: "item-1", order_id: "order-1", listing_id: "55555555-5555-4555-8555-0000000000a1", title: "Intercooler", price_cents: 5000, shipping_cents: 500 }], error: null });

  const result = await checkoutCart({}, cartCheckoutForm());

  expect(result.payment).toEqual(expect.objectContaining({
    amountCents: 5500,
    breakdown: {
      goodsCents: 5000,
      shippingCents: 500,
      lines: [{ id: "55555555-5555-4555-8555-0000000000a1", title: "Intercooler", priceCents: 5000 }],
      skipped: ["Downpipe"],
    },
  }));
});

// Review finding 1: the seller paused a cart part and changed its title. The
// buyer's own read can't see it; only the admin client can.
it("review finding 1: does not disclose the changed title of a paused skipped listing", async () => {
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1", "55555555-5555-4555-8555-0000000000a2"]);
  mocks.listingRead.mockResolvedValue({
    data: [{ id: "55555555-5555-4555-8555-0000000000a1", title: "Intercooler" }, { id: "55555555-5555-4555-8555-0000000000a2", title: "Secret new title" }],
    error: null,
  });
  mocks.visibleRead.mockResolvedValue({ data: [{ id: "55555555-5555-4555-8555-0000000000a1", title: "Intercooler" }], error: null });
  mocks.purchaseBegin.mockResolvedValue({
    data: {
      orders: [{
        order_id: "order-1", seller_id: "seller-1", currency: "USD",
        subtotal_cents: 5000, shipping_cents: 500, platform_fee_cents: 550, total_cents: 5500,
        listing_ids: ["55555555-5555-4555-8555-0000000000a1"],
      }],
      skipped: [{ listing_id: "55555555-5555-4555-8555-0000000000a2", reason: "unavailable" }],
    },
    error: null,
  });
  mocks.itemsRead.mockResolvedValue({ data: [{ id: "item-1", order_id: "order-1", listing_id: "55555555-5555-4555-8555-0000000000a1", title: "Intercooler", price_cents: 5000, shipping_cents: 500 }], error: null });

  const result = await checkoutCart({}, cartCheckoutForm());

  expect(result.payment?.breakdown?.skipped).toEqual(["An unavailable part"]);
  expect(JSON.stringify(result)).not.toContain("Secret new title");
});

it("review finding 1: a paused skipped part is never named on the placed-order page either", async () => {
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1", "55555555-5555-4555-8555-0000000000a2"]);
  mocks.listingRead.mockResolvedValue({
    data: [{ id: "55555555-5555-4555-8555-0000000000a1", title: "Intercooler" }, { id: "55555555-5555-4555-8555-0000000000a2", title: "Secret new title" }],
    error: null,
  });
  mocks.visibleRead.mockResolvedValue({ data: [{ id: "55555555-5555-4555-8555-0000000000a1", title: "Intercooler" }], error: null });
  mocks.purchaseBegin.mockResolvedValue({
    data: {
      orders: [{
        order_id: "order-1", seller_id: "seller-1", currency: "USD",
        subtotal_cents: 5000, shipping_cents: 500, platform_fee_cents: 550, total_cents: 5500,
        listing_ids: ["55555555-5555-4555-8555-0000000000a1"],
      }],
      skipped: [{ listing_id: "55555555-5555-4555-8555-0000000000a2", reason: "unavailable" }],
    },
    error: null,
  });
  mocks.createPayment.mockResolvedValue({ status: "succeeded", reference: "pi_succeeded" });
  mocks.orderRead.mockResolvedValue({ data: { status: "paid" }, error: null });

  await expect(checkoutCart({}, cartCheckoutForm())).rejects.toThrow(
    "redirect:/orders/order-1?placed=1&skipped=An+unavailable+part"
  );
});

it("review finding 1: does not describe a skipped listing as held without an order item", async () => {
  // The earlier checkout was asked for 55555555-5555-4555-8555-0000000000a1 but skipped it (paused), so
  // no order item holds it. 55555555-5555-4555-8555-0000000000a2 is new beside that checkout.
  const { form, attempt } = durableCartAttempt();
  mocks.attemptRead.mockResolvedValue({ data: attempt, error: null });
  mocks.replayOrdersRead.mockResolvedValue({
    data: [{ id: "order-1", status: "pending", order_items: [] }],
    error: null,
  });
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1", "55555555-5555-4555-8555-0000000000a2"]);
  mocks.listingRead.mockResolvedValue({
    data: [{ id: "55555555-5555-4555-8555-0000000000a1", title: "Secret new title" }, { id: "55555555-5555-4555-8555-0000000000a2", title: "Downpipe" }],
    error: null,
  });
  mocks.visibleRead.mockResolvedValue({ data: [{ id: "55555555-5555-4555-8555-0000000000a2", title: "Downpipe" }], error: null });
  mocks.purchaseBegin.mockResolvedValue({
    data: {
      orders: [{
        order_id: "order-2", seller_id: "seller-1", currency: "USD",
        subtotal_cents: 8000, shipping_cents: 700, platform_fee_cents: 870, total_cents: 8700,
        listing_ids: ["55555555-5555-4555-8555-0000000000a2"],
      }],
      skipped: [],
    },
    error: null,
  });
  mocks.itemsRead.mockResolvedValue({ data: [{ id: "item-2", order_id: "order-2", listing_id: "55555555-5555-4555-8555-0000000000a2", title: "Downpipe", price_cents: 8000, shipping_cents: 700 }], error: null });

  const result = await checkoutCart({}, form);

  expect(result.payment?.breakdown?.held).toBeUndefined();
  expect(JSON.stringify(result)).not.toContain("Secret new title");
});

it("review finding 1: uses the held order snapshot after a listing title changes", async () => {
  const { form, attempt } = durableCartAttempt();
  mocks.attemptRead.mockResolvedValue({ data: attempt, error: null });
  mocks.replayOrdersRead.mockResolvedValue({
    data: [{ id: "order-1", status: "pending", order_items: [{ listing_id: "55555555-5555-4555-8555-0000000000a1", title: "Intercooler" }] }],
    error: null,
  });
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1", "55555555-5555-4555-8555-0000000000a2"]);
  // The seller renamed the reserved part since it was held.
  mocks.listingRead.mockResolvedValue({
    data: [{ id: "55555555-5555-4555-8555-0000000000a1", title: "Renamed since" }, { id: "55555555-5555-4555-8555-0000000000a2", title: "Downpipe" }],
    error: null,
  });
  mocks.purchaseBegin.mockResolvedValue({
    data: {
      orders: [{
        order_id: "order-2", seller_id: "seller-1", currency: "USD",
        subtotal_cents: 8000, shipping_cents: 700, platform_fee_cents: 870, total_cents: 8700,
        listing_ids: ["55555555-5555-4555-8555-0000000000a2"],
      }],
      skipped: [],
    },
    error: null,
  });
  mocks.itemsRead.mockResolvedValue({ data: [{ id: "item-2", order_id: "order-2", listing_id: "55555555-5555-4555-8555-0000000000a2", title: "Downpipe", price_cents: 8000, shipping_cents: 700 }], error: null });

  const result = await checkoutCart({}, form);

  expect(result.payment?.breakdown?.held).toEqual(["Intercooler"]);
  expect(JSON.stringify(result)).not.toContain("Renamed since");
});

it("journals and freezes authenticated delivery before crossing the provider boundary", async () => {
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);
  mocks.createPayment.mockResolvedValue({ status: "requires_action", reference: "pi_1", clientSecret: "secret" });

  const result = await checkoutCart({}, cartCheckoutForm());

  expect(mocks.purchaseBegin).toHaveBeenCalledWith(expect.objectContaining({
    p_checkout_request_key: expect.any(String),
    p_checkout_context: expect.objectContaining({
      version: 1,
      shipping: expect.objectContaining({ line1: "10 Main Street" }),
      quoteIds: {},
    }),
  }));
  expect(mocks.cartFreeze).toHaveBeenCalledWith(expect.objectContaining({
    p_buyer: "buyer-1",
    p_order: "order-1",
    p_idempotency_key: expect.any(String),
  }));
  expect(result.payment?.clientSecret).toBe("secret");
});

it("does not expose payment confirmation when the local provider mapping is unverified", async () => {
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);
  mocks.createPayment.mockResolvedValue({ status: "requires_action", reference: "pi_1", clientSecret: "secret" });
  mocks.bindPayment.mockResolvedValue({ data: null, error: { message: "response lost" } });
  mocks.paymentMapRead.mockResolvedValue({ data: [], error: null });

  const result = await checkoutCart({}, cartCheckoutForm());

  expect(result.payment).toBeUndefined();
  expect(result.error).toContain("reconciled");
  expect(mocks.cartRemove).not.toHaveBeenCalled();
});

it("does not clear the cart or claim placement until inline settlement is verified", async () => {
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);
  mocks.createPayment.mockResolvedValue({ status: "succeeded", reference: "pi_succeeded" });
  mocks.finalize.mockResolvedValue({ data: null, error: { message: "response lost" } });
  mocks.orderRead.mockResolvedValue({ data: { status: "pending" }, error: null });

  const result = await checkoutCart({}, cartCheckoutForm());

  expect(result.error).toContain("Don't pay again");
  expect(mocks.cartRemove).not.toHaveBeenCalled();
  expect(mocks.redirect).not.toHaveBeenCalled();
});

it("adopts an inline settlement whose RPC response was lost", async () => {
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);
  mocks.createPayment.mockResolvedValue({ status: "succeeded", reference: "pi_succeeded" });
  mocks.finalize.mockResolvedValue({ data: null, error: { message: "response lost" } });
  mocks.orderRead.mockResolvedValue({ data: { status: "paid" }, error: null });

  await expect(checkoutCart({}, cartCheckoutForm())).rejects.toThrow("redirect:/orders/order-1?placed=1");

  expect(mocks.cartRemove).toHaveBeenCalledWith(["55555555-5555-4555-8555-0000000000a1"]);
});

it("reports reconciliation when a failed payment reservation release is unverified", async () => {
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);
  mocks.createPayment.mockResolvedValue({ status: "failed", reason: "card declined" });
  mocks.finalize.mockResolvedValue({ data: null, error: { message: "release response lost" } });
  mocks.orderRead
    .mockResolvedValueOnce({ data: { status: "pending" }, error: null })
    .mockResolvedValueOnce({ data: { status: "pending" }, error: null });

  const result = await checkoutCart({}, cartCheckoutForm());

  expect(result.error).toContain("reservation is still being reconciled");
  expect(mocks.cartRemove).not.toHaveBeenCalled();
});

it("reports payment failure only after the reservation release is verified", async () => {
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);
  mocks.createPayment.mockResolvedValue({ status: "failed", reason: "card declined" });
  mocks.orderRead
    .mockResolvedValueOnce({ data: { status: "pending" }, error: null })
    .mockResolvedValueOnce({ data: { status: "payment_failed" }, error: null });

  const result = await checkoutCart({}, cartCheckoutForm());

  expect(result.error).toContain("Payment failed");
  expect(result.error).not.toContain("reconciled");
  expect(mocks.cartRemove).not.toHaveBeenCalled();
});

it("refuses the accepted-offer payment route for an ordinary pending order", async () => {
  mocks.orderRead.mockResolvedValue({ data: { ...pendingOfferOrder, origin_offer_id: null }, error: null });
  const result = await completeReservedOrder({}, checkoutForm());
  expect(result.error).toContain("checkout link");
  expect(mocks.freeze).not.toHaveBeenCalled();
  expect(mocks.createPayment).not.toHaveBeenCalled();
});

it("turns a lost successful response into a truthful order redirect without another provider call", async () => {
  mocks.orderRead.mockResolvedValue({ data: { ...pendingOfferOrder, status: "paid" }, error: null });
  await expect(completeReservedOrder({}, checkoutForm(false))).rejects.toThrow("redirect:/orders/order-1");
  expect(mocks.createPayment).not.toHaveBeenCalled();
});

it("does not cross the provider boundary when the immutable shipping freeze fails", async () => {
  mocks.freeze.mockResolvedValue({ data: null, error: { message: "snapshot changed" } });
  const result = await completeReservedOrder({}, checkoutForm());
  expect(result.error).toContain("Check this order");
  expect(result.error).not.toContain("Nothing was charged");
  expect(mocks.createPayment).not.toHaveBeenCalled();
});

it("charges a collected accepted offer the total the freeze priced, without shipping", async () => {
  // The order was read at 5500 (goods + flat shipping); collecting takes the
  // 500 of shipping off inside the freeze.
  mocks.freeze.mockResolvedValue({ data: { ok: true, applied: true, total_cents: 5000 }, error: null });
  mocks.createPayment.mockResolvedValue({ status: "requires_action", reference: "pi_1", clientSecret: "secret_1" });
  mocks.paymentWrite.mockResolvedValue({ data: { id: "pay-1" }, error: null });
  const form = checkoutForm(false);
  form.set("is_collection", "on");
  form.set("ship_name", "Buyer One");
  const result = await completeReservedOrder({}, form);
  expect(mocks.freeze).toHaveBeenCalledWith(
    expect.objectContaining({ p_shipping: expect.objectContaining({ isCollection: true }) })
  );
  expect(mocks.createPayment).toHaveBeenCalledWith(expect.objectContaining({ totalCents: 5000 }));
  expect(result.payment?.amountCents).toBe(5000);
});

it("says why a collected offer below the card minimum can't be paid", async () => {
  mocks.freeze.mockResolvedValue({ data: null, error: { code: "22003", message: "out of bounds" } });
  const result = await completeReservedOrder({}, checkoutForm());
  expect(result.error).toContain("less than $0.50");
  expect(mocks.createPayment).not.toHaveBeenCalled();
});

it("passes on the freeze's reason when pickup isn't offered", async () => {
  mocks.freeze.mockResolvedValue({
    data: { ok: false, applied: false, reason: "Local pickup isn't offered for this part — choose delivery instead." },
    error: null,
  });
  mocks.orderRead
    .mockResolvedValueOnce({ data: pendingOfferOrder, error: null })
    .mockResolvedValueOnce({ data: { status: "pending" }, error: null });
  const result = await completeReservedOrder({}, checkoutForm());
  expect(result.error).toContain("Local pickup isn't offered");
  expect(mocks.createPayment).not.toHaveBeenCalled();
});

it("never charges a total the freeze didn't confirm", async () => {
  mocks.freeze.mockResolvedValue({ data: { ok: true, applied: true }, error: null });
  const result = await completeReservedOrder({}, checkoutForm());
  expect(result.error).toContain("Check the order");
  expect(mocks.createPayment).not.toHaveBeenCalled();
});

it("withholds a client secret when its local payment mapping cannot be verified", async () => {
  mocks.paymentWrite.mockResolvedValue({ data: null, error: { message: "write lost" } });
  const result = await completeReservedOrder({}, checkoutForm());
  expect(result.payment).toBeUndefined();
  expect(result.error).toContain("reconciled");
});

it("does not claim placement when local settlement fails after provider success", async () => {
  mocks.createPayment.mockResolvedValue({ status: "succeeded", reference: "pi_succeeded" });
  mocks.finalize.mockResolvedValue({ data: null, error: { message: "database unavailable" } });
  mocks.orderRead
    .mockResolvedValueOnce({ data: pendingOfferOrder, error: null })
    .mockResolvedValueOnce({ data: { status: "pending" }, error: null });
  const result = await completeReservedOrder({}, checkoutForm());
  expect(result.error).toContain("Don't pay again");
  expect(mocks.redirect).not.toHaveBeenCalled();
});

it("recognizes settlement that committed before its RPC response was lost", async () => {
  mocks.createPayment.mockResolvedValue({ status: "succeeded", reference: "pi_succeeded" });
  mocks.finalize.mockResolvedValue({ data: null, error: { message: "response lost" } });
  mocks.orderRead
    .mockResolvedValueOnce({ data: pendingOfferOrder, error: null })
    .mockResolvedValueOnce({ data: { status: "paid" }, error: null });
  await expect(completeReservedOrder({}, checkoutForm())).rejects.toThrow("redirect:/orders/order-1");
  expect(mocks.redirect).toHaveBeenCalledWith("/orders/order-1");
});

it("says why a basket outside the card-charge bounds was refused, before anything is reserved", async () => {
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);
  mocks.purchaseBegin.mockResolvedValue({ data: null, error: { code: "22003", message: "out of bounds" } });

  const result = await checkoutCart({}, cartCheckoutForm());

  expect(result.error).toContain("between $0.50 and $999,999.99");
  expect(mocks.createPayment).not.toHaveBeenCalled();
  expect(mocks.reportError).not.toHaveBeenCalled();
});

it("says so when the database refuses a seller whose payouts are off (N244)", async () => {
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);
  mocks.purchaseBegin.mockResolvedValue({ data: null, error: { code: "LS001", message: "This seller can't take payment yet" } });

  const result = await checkoutCart({}, cartCheckoutForm());

  expect(result.error).toMatch(/payouts aren't set up. Nothing was charged/);
  expect(mocks.createPayment).not.toHaveBeenCalled();
  expect(mocks.reportError).not.toHaveBeenCalled();
});

it("reserves nothing when the saved Stripe customer can't be read", async () => {
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);
  vi.mocked(getStripeCustomerId).mockRejectedValueOnce(new Error("Stripe customer lookup failed"));

  const result = await checkoutCart({}, cartCheckoutForm());

  expect(result.error).toContain("Nothing was charged");
  expect(mocks.purchaseBegin).not.toHaveBeenCalled();
  expect(mocks.createPayment).not.toHaveBeenCalled();
});

// OS-W31: guest checkout opens with the beta gone, so its holds are capped
// (N89) and its DRVN Shipping path must work for a quote with no buyer.
function asGuest() {
  mocks.auth.mockResolvedValue({ data: { user: null } });
  vi.mocked(guestCheckoutIdentity).mockResolvedValue("guest:device-1");
  vi.mocked(isPlausibleEmail).mockReturnValue(true);
  vi.mocked(resolveGuestBuyer).mockResolvedValue({ buyer: { id: "guest-buyer-1", created: false } } as never);
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);
}

function guestForm() {
  const form = cartCheckoutForm();
  form.set("email", "guest@example.com");
  form.set("quote_55555555-5555-4555-8555-0000000000a1", "quote-guest");
  form.set("age_confirmed", "yes");
  return form;
}

const buyerlessQuote = { id: "quote-guest", listing_id: "55555555-5555-4555-8555-0000000000a1", buyer_id: null, amount_cents: 500 };

it("guest DRVN Shipping: a buyer-less quote freezes through the guest path, never the signed-in buyer-matched freeze", async () => {
  asGuest();
  mocks.plan.mockResolvedValue({ plan: { overrides: { "55555555-5555-4555-8555-0000000000a1": 500 }, quotes: new Map([["55555555-5555-4555-8555-0000000000a1", buyerlessQuote]]) } });

  const result = await checkoutCart({}, guestForm());

  expect(mocks.plan).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
    buyerId: "guest-buyer-1",
    quoteIds: { "55555555-5555-4555-8555-0000000000a1": "quote-guest" },
  }));
  expect(mocks.purchaseBegin).toHaveBeenCalledWith(expect.objectContaining({ p_checkout_request_key: undefined }));
  expect(mocks.cartFreeze).not.toHaveBeenCalled();
  expect(vi.mocked(freezeOrderShipping)).toHaveBeenCalledWith(
    expect.anything(),
    expect.arrayContaining([expect.objectContaining({ order_id: "order-1" })]),
    new Map([["55555555-5555-4555-8555-0000000000a1", buyerlessQuote]]),
  );
  expect(result.payment?.clientSecret).toBe("secret");
});

it("never gives a new guest account the delivery name (Round 9, A2 1)", async () => {
  asGuest();
  vi.mocked(resolveGuestBuyer).mockResolvedValue({ buyer: { id: "guest-buyer-1", created: true } } as never);
  const form = guestForm();
  form.set("ship_name", "Jane Delivery");

  await checkoutCart({}, form);

  expect(mocks.profileWrite).not.toHaveBeenCalled();
});

it("admits a guest's holds for this request before reserving anything, keyed by one-way digests of device and network", async () => {
  asGuest();

  await checkoutCart({}, guestForm());

  const admit = mocks.guestAdmit.mock.calls[0][0] as Record<string, unknown>;
  const begun = mocks.purchaseBegin.mock.calls[0][0] as Record<string, unknown>;
  expect(admit).toMatchObject({ p_listing_ids: ["55555555-5555-4555-8555-0000000000a1"], p_buyer: "guest-buyer-1" });
  // The admission belongs to this request: purchase_begin binds it under the
  // same key, in its own transaction (20261108130000).
  expect(admit.p_request).toBe(begun.p_idempotency_key);
  expect(admit.p_device).toMatch(/^[0-9a-f]{64}$/);
  expect(admit.p_network).toMatch(/^[0-9a-f]{64}$/);
  expect(JSON.stringify(admit)).not.toContain("device-1");
  expect(JSON.stringify(admit)).not.toContain("203.0.113.9");
  expect(mocks.guestAdmit.mock.invocationCallOrder[0]).toBeLessThan(mocks.purchaseBegin.mock.invocationCallOrder[0]);
  expect(mocks.guestBind).not.toHaveBeenCalled();
  expect(mocks.guestRelease).not.toHaveBeenCalled();
});

it("refuses a guest over the hold cap (GH429) or on a part another guest holds (GH409) before reserving or charging", async () => {
  asGuest();
  mocks.guestAdmit.mockResolvedValueOnce({ data: null, error: { code: "GH429", message: "cap" } });
  expect(await checkoutCart({}, guestForm())).toEqual({ error: GUEST_HOLD_LIMIT_MESSAGE });
  mocks.guestAdmit.mockResolvedValueOnce({ data: null, error: { code: "GH409", message: "taken" } });
  expect(await checkoutCart({}, guestForm())).toEqual({ error: GUEST_HOLD_TAKEN_MESSAGE });
  expect(mocks.purchaseBegin).not.toHaveBeenCalled();
  expect(mocks.createPayment).not.toHaveBeenCalled();
});

it("gives back only this request's own admissions when nothing was reserved", async () => {
  asGuest();
  mocks.purchaseBegin.mockResolvedValue({ data: null, error: { code: "XX000", message: "purchase_begin failed" } });

  await checkoutCart({}, guestForm());

  const admit = mocks.guestAdmit.mock.calls[0][0] as Record<string, unknown>;
  expect(mocks.guestRelease).toHaveBeenCalledWith({ p_request: admit.p_request });
  expect(JSON.stringify(mocks.guestRelease.mock.calls)).not.toContain("hold-1");
  expect(mocks.guestBind).not.toHaveBeenCalled();
});

// Codex review of #126 (P2): after purchase_begin reserved the order, a
// failed delivery-address write is not "nothing reserved". The admissions
// stay bound to the pending order and the guest keeps the receipt for it.
it("a failed guest delivery write after reserving keeps the reservation: no admission is released", async () => {
  asGuest();
  mocks.shipWrite.mockResolvedValue({ error: { message: "write failed" } });

  const result = await checkoutCart({}, guestForm());

  expect(result.error).toContain("Couldn't confirm the delivery method");
  expect(mocks.guestRelease).not.toHaveBeenCalled();
  expect(vi.mocked(setGuestReceipt)).toHaveBeenCalledWith(["order-1"]);
  expect(mocks.createPayment).not.toHaveBeenCalled();
});

it("never admits guest holds for a signed-in buyer", async () => {
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);
  await checkoutCart({}, cartCheckoutForm());
  expect(mocks.guestAdmit).not.toHaveBeenCalled();
});

// R69-age: a guest confirms 18+ before any account is made or emailed.
it("guest checkout refuses a post without the 18+ box and creates no account", async () => {
  mocks.auth.mockResolvedValue({ data: { user: null } });
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);
  const form = cartCheckoutForm();
  form.set("email", "guest@drvn.test");

  await expect(checkoutCart({}, form)).resolves.toEqual({ error: "Confirm you're 18 or over to continue." });
  expect(mocks.guestBuyer).not.toHaveBeenCalled();
  expect(mocks.recordAge).not.toHaveBeenCalled();
  expect(mocks.purchaseBegin).not.toHaveBeenCalled();
});

it("guest checkout records the 18+ confirmation against the guest account before the order", async () => {
  mocks.auth.mockResolvedValue({ data: { user: null } });
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);
  mocks.guestBuyer.mockResolvedValue({ buyer: { id: "guest-1", created: false } });
  mocks.recordAge.mockResolvedValue(false);
  const form = cartCheckoutForm();
  form.set("email", "guest@drvn.test");
  form.set("age_confirmed", "yes");

  await expect(checkoutCart({}, form)).resolves.toEqual({ error: "We couldn't start that purchase. Nothing was charged." });
  expect(mocks.recordAge).toHaveBeenCalledWith("guest-1", "guest_checkout");
  expect(mocks.purchaseBegin).not.toHaveBeenCalled();
});

// OS-W17 follow-up (GPT P2): a guest's DRVN-shipped checkout resumes after a
// reload with the same address. Its parts are reserved by the guest now, so a
// fresh plan has no active line and gives empty overrides, which
// purchase_begin refuses against the attempt's fingerprint.
it("guest DRVN checkout resumes after a reload: replays the frozen fulfilment, never a re-plan of reserved lines", async () => {
  asGuest();
  const shipping = { name: "Buyer One", line1: "10 Main Street", line2: null, city: "Detroit", postcode: "48201", country: "US", state: "MI", phone: null, isCollection: false };
  const guestKey = createHash("sha256")
    .update(JSON.stringify(["guest:device-1", FORM_KEY, shipping, ["55555555-5555-4555-8555-0000000000a1"]]))
    .digest("hex");
  mocks.attemptRead.mockResolvedValue({
    data: {
      buyer_id: "guest-buyer-1",
      request_fingerprint: { ids: ["55555555-5555-4555-8555-0000000000a1"], shipping: { "55555555-5555-4555-8555-0000000000a1": 500 } },
      result: { orders: [{ order_id: "order-1", seller_id: "seller-1", currency: "USD", subtotal_cents: 5000, shipping_cents: 500, platform_fee_cents: 550, total_cents: 5500, listing_ids: ["55555555-5555-4555-8555-0000000000a1"] }], skipped: [] },
      checkout_context: { version: 1, shipping, destinationHash: "destination-hash", quoteIds: { "55555555-5555-4555-8555-0000000000a1": "quote-guest" } },
    },
    error: null,
  });
  mocks.replayOrdersRead.mockResolvedValue({ data: [{ id: "order-1", status: "pending" }], error: null });
  // What planning would say now: the guest's own reservation isn't active.
  mocks.plan.mockResolvedValue({ plan: { overrides: {}, quotes: new Map() } });
  const frozenQuote = { ...buyerlessQuote, consumed_order_id: "order-1" };
  mocks.quotesRead.mockResolvedValue({ data: [frozenQuote], error: null });
  // A reload renders no rate picker for reserved lines, so no quote id is posted.
  const form = cartCheckoutForm();
  form.set("email", "guest@example.com");
  form.set("age_confirmed", "yes");

  const result = await checkoutCart({}, form);

  expect(mocks.attemptEq).toHaveBeenCalledWith("idempotency_key", guestKey);
  expect(mocks.plan).not.toHaveBeenCalled();
  expect(mocks.purchaseBegin).toHaveBeenCalledWith(expect.objectContaining({
    p_buyer_id: "guest-buyer-1",
    p_idempotency_key: guestKey,
    p_shipping_overrides: { "55555555-5555-4555-8555-0000000000a1": 500 },
  }));
  expect(vi.mocked(freezeOrderShipping)).toHaveBeenCalledWith(
    expect.anything(),
    expect.arrayContaining([expect.objectContaining({ order_id: "order-1" })]),
    new Map([["55555555-5555-4555-8555-0000000000a1", frozenQuote]]),
  );
  expect(mocks.createPayment).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: guestKey }));
  expect(result.payment?.clientSecret).toBe("secret");
  expect(mocks.rememberKey).toHaveBeenCalledWith(FORM_KEY);
});

it.each([
  // A quote at another amount is not the one this attempt reserved at.
  ["at another amount", { consumed_order_id: "order-1", amount_cents: 900 }],
  ["another order has used", { consumed_order_id: "order-of-someone-else" }],
  ["the attempt wasn't started with", { id: "another-quote", consumed_order_id: "order-1" }],
])("guest resume fails closed, charging nothing, when its DRVN quote is one %s", async (_, differs) => {
  asGuest();
  mocks.attemptRead.mockResolvedValue({
    data: {
      buyer_id: "guest-buyer-1",
      request_fingerprint: { ids: ["55555555-5555-4555-8555-0000000000a1"], shipping: { "55555555-5555-4555-8555-0000000000a1": 500 } },
      result: { orders: [{ order_id: "order-1", listing_ids: ["55555555-5555-4555-8555-0000000000a1"] }], skipped: [] },
      checkout_context: { version: 1, quoteIds: { "55555555-5555-4555-8555-0000000000a1": "quote-guest" } },
    },
    error: null,
  });
  mocks.replayOrdersRead.mockResolvedValue({ data: [{ id: "order-1", status: "pending" }], error: null });
  mocks.quotesRead.mockResolvedValue({ data: [{ ...buyerlessQuote, ...differs }], error: null });
  const form = cartCheckoutForm();
  form.set("email", "guest@example.com");
  form.set("age_confirmed", "yes");

  const result = await checkoutCart({}, form);

  expect(result.error).toContain("we couldn't recover its delivery details. Nothing was charged");
  expect(mocks.purchaseBegin).not.toHaveBeenCalled();
  expect(mocks.createPayment).not.toHaveBeenCalled();
});

/** The attempt purchase_begin keeps for what it was just called with. */
function savedAttempt(result: unknown) {
  const begun = mocks.purchaseBegin.mock.calls.at(-1)![0] as Record<string, unknown>;
  return {
    data: {
      buyer_id: begun.p_buyer_id,
      idempotency_key: begun.p_idempotency_key,
      checkout_request_key: begun.p_checkout_request_key ?? null,
      request_fingerprint: { ids: begun.p_listing_ids, shipping: begun.p_shipping_overrides ?? {} },
      checkout_context: begun.p_checkout_context,
      result,
    },
    error: null,
  };
}

// Third review, finding 5: the order is reserved, then a write fails.
it.each([
  ["the delivery details weren't written, so its quote is still unused", () => mocks.shipWrite.mockResolvedValueOnce({ error: { message: "write failed" } }), null],
  ["the delivery plan stopped before its quote was used", () => vi.mocked(freezeOrderShipping).mockRejectedValueOnce(new Error("lost")), null],
  ["the delivery plan stopped after its quote was used", () => vi.mocked(freezeOrderShipping).mockRejectedValueOnce(new Error("lost")), "order-1"],
])("third review finding 5: a guest's retry finishes the held order when %s", async (_, fail, consumed) => {
  asGuest();
  const quotes = new Map([[PAGE_PARTS[0], buyerlessQuote]]);
  mocks.plan.mockResolvedValue({ plan: { overrides: { [PAGE_PARTS[0]]: 500 }, quotes } });
  fail();
  expect((await checkoutCart({}, guestForm())).error).toContain("Nothing was charged");
  expect(mocks.createPayment).not.toHaveBeenCalled();

  mocks.attemptRead.mockResolvedValue(savedAttempt((await mocks.purchaseBegin.mock.results[0].value).data));
  mocks.replayOrdersRead.mockResolvedValue({ data: [{ id: "order-1", status: "pending" }], error: null });
  const stored = { ...buyerlessQuote, consumed_order_id: consumed };
  mocks.quotesRead.mockImplementation(async (column: string, ids: string[]) => ({ data: column === "id" && ids.includes(stored.id) ? [stored] : [], error: null }));
  mocks.shipWrite.mockClear();

  const result = await checkoutCart({}, guestForm());

  expect(result.payment?.clientSecret).toBe("secret");
  expect(mocks.plan).toHaveBeenCalledTimes(1);
  expect(mocks.purchaseBegin.mock.calls[1]).toEqual(mocks.purchaseBegin.mock.calls[0].map((args) => ({ ...(args as object), p_checkout_context: undefined })));
  // Both writes are made again, with the service that was chosen.
  expect(mocks.shipWrite).toHaveBeenCalledTimes(1);
  expect(vi.mocked(freezeOrderShipping)).toHaveBeenLastCalledWith(
    expect.anything(), [expect.objectContaining({ order_id: "order-1" })], new Map([[PAGE_PARTS[0], stored]]),
  );
});

// Third review, finding 4: asked for a DRVN-shipped part and a flat-rate one;
// the first was gone by the time anything was reserved.
it("third review finding 4: a guest's retry ignores the rated part its checkout skipped, for its quote and for its hold", async () => {
  asGuest();
  const [skippedPart, heldPart] = PAGE_PARTS;
  mocks.cartIds.mockResolvedValue(PAGE_PARTS);
  mocks.plan.mockResolvedValue({ plan: { overrides: { [skippedPart]: 500 }, quotes: new Map([[skippedPart, buyerlessQuote]]) } });
  const begun = {
    orders: [{ order_id: "order-1", seller_id: "seller-1", currency: "USD", subtotal_cents: 5000, shipping_cents: 500, platform_fee_cents: 550, total_cents: 5500, listing_ids: [heldPart] }],
    skipped: [{ listing_id: skippedPart, reason: "unavailable" }],
  };
  mocks.purchaseBegin.mockResolvedValue({ data: begun, error: null });
  await checkoutCart({}, guestForm());
  mocks.attemptRead.mockResolvedValue(savedAttempt(begun));
  mocks.replayOrdersRead.mockResolvedValue({ data: [{ id: "order-1", status: "pending" }], error: null });
  // Its quote is gone, as it would be once it expires.
  mocks.quotesRead.mockResolvedValue({ data: [], error: null });

  const result = await checkoutCart({}, guestForm());

  expect(result.payment?.breakdown?.lines.map((line) => line.id)).toEqual([heldPart]);
  // Another guest may be buying the skipped part by now: it isn't asked for.
  expect(mocks.guestAdmit.mock.calls[0][0]).toMatchObject({ p_listing_ids: PAGE_PARTS });
  expect(mocks.guestAdmit.mock.calls[1][0]).toMatchObject({ p_listing_ids: [heldPart] });
  // purchase_begin still sees the request it recorded, word for word.
  expect(mocks.purchaseBegin.mock.calls[1][0]).toMatchObject({ p_listing_ids: PAGE_PARTS, p_shipping_overrides: { [skippedPart]: 500 } });
});

// OS-W17 follow-up (GPT P2): "Finish checkout" on another device. /checkout
// there has neither the original key nor the cart, so the form carries the
// order and the server resumes the attempt that reserved it.
const ORDER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_DEVICE_KEY = "44444444-4444-4444-8444-444444444444";

function attemptFromOtherDevice(line1 = "10 Main Street") {
  const { attempt } = durableCartAttempt();
  const shipping = { ...attempt.checkout_context.shipping };
  return {
    ...attempt,
    // Started under the first device's key, which this device never saw.
    idempotency_key: createHash("sha256")
      .update(JSON.stringify(["user:buyer-1", OTHER_DEVICE_KEY, { ...shipping, line1 }, ["55555555-5555-4555-8555-0000000000a1"]]))
      .digest("hex"),
    checkout_request_key: cartCheckoutRequestKey("buyer-1", OTHER_DEVICE_KEY),
    checkout_context: { ...attempt.checkout_context, shipping: { ...shipping, line1 } },
    result: { ...attempt.result, orders: [{ ...attempt.result.orders[0], order_id: ORDER_ID }] },
  };
}

it("Finish checkout on another device resumes that order's basket and payment after checking it is the buyer's", async () => {
  const attempt = attemptFromOtherDevice();
  mocks.attemptRead.mockResolvedValue({ data: attempt, error: null });
  mocks.replayOrdersRead.mockResolvedValue({ data: [{ id: ORDER_ID, status: "pending" }], error: null });
  mocks.cartIds.mockResolvedValue([]); // this device's cart is empty
  const form = cartCheckoutForm(); // this page's own fresh key
  form.set("order_id", ORDER_ID);

  const result = await checkoutCart({}, form);

  expect(mocks.attemptEq).toHaveBeenCalledWith("buyer_id", "buyer-1");
  expect(mocks.attemptEq).toHaveBeenCalledWith("contains", "result", { orders: [{ order_id: ORDER_ID }] });
  expect(mocks.release).not.toHaveBeenCalled();
  expect(mocks.purchaseBegin).toHaveBeenCalledWith(expect.objectContaining({
    p_listing_ids: ["55555555-5555-4555-8555-0000000000a1"],
    p_idempotency_key: attempt.idempotency_key,
    p_checkout_request_key: attempt.checkout_request_key,
    p_checkout_context: attempt.checkout_context,
  }));
  expect(mocks.createPayment).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: attempt.idempotency_key }));
  expect(result.payment?.clientSecret).toBe("secret");
  expect(result.error).toBeUndefined();
  // This device's random key never named the attempt; it isn't remembered.
  expect(mocks.rememberKey).not.toHaveBeenCalled();
});

it("Finish checkout on another device with a new address releases and restarts the same basket there", async () => {
  mocks.attemptRead.mockResolvedValue({ data: attemptFromOtherDevice(), error: null });
  mocks.replayOrdersRead.mockResolvedValue({ data: [{ id: ORDER_ID, status: "pending" }], error: null });
  mocks.cartIds.mockResolvedValue([]);
  const form = cartCheckoutForm("22 New Road");
  form.set("order_id", ORDER_ID);

  // The restarted basket resumes by its own order, so the page shows it.
  await expect(checkoutCart({}, form)).rejects.toThrow("redirect:/checkout?order=order-1");

  expect(mocks.release).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
    buyerId: "buyer-1",
    orderIds: [ORDER_ID],
  }));
  expect(mocks.setCart).toHaveBeenCalledWith(["55555555-5555-4555-8555-0000000000a1"]);
  const begun = mocks.purchaseBegin.mock.calls[0][0] as Record<string, unknown>;
  expect(begun.p_listing_ids).toEqual(["55555555-5555-4555-8555-0000000000a1"]);
  expect(begun.p_checkout_context).toMatchObject({ shipping: { line1: "22 New Road" } });
  expect(mocks.createPayment).toHaveBeenCalled();
  // The replacement's own key is remembered on this device (never the page's).
  expect(mocks.rememberKey).toHaveBeenCalledTimes(1);
  expect(mocks.rememberKey).not.toHaveBeenCalledWith(FORM_KEY);
});

// Codex fix-check of #152 (P2): the restart reserved its replacement, then
// the shipping freeze failed. The replacement is what a reload or a retry
// must recover, not the released order A.
it("a restart whose freeze fails after reserving the replacement keeps that replacement recoverable", async () => {
  mocks.attemptRead.mockResolvedValue({ data: attemptFromOtherDevice(), error: null });
  mocks.replayOrdersRead.mockResolvedValue({ data: [{ id: ORDER_ID, status: "pending" }], error: null });
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000ab"]);
  mocks.cartFreeze.mockResolvedValue({ data: null, error: { message: "freeze failed" } });
  const form = cartCheckoutForm("22 New Road");
  form.set("order_id", ORDER_ID);

  // The page moves to the replacement's order and says it didn't reach payment.
  await expect(checkoutCart({}, form)).rejects.toThrow("redirect:/checkout?order=order-1&resume=incomplete");

  const begun = mocks.purchaseBegin.mock.calls[0][0] as Record<string, unknown>;
  expect(begun.p_listing_ids).toEqual(["55555555-5555-4555-8555-0000000000a1"]);
  expect(mocks.createPayment).not.toHaveBeenCalled();
  // The replacement's key is remembered, so the cookie path finds it too.
  expect(mocks.rememberKey).toHaveBeenCalledTimes(1);
  const remembered = mocks.rememberKey.mock.calls[0][0] as string;
  expect(remembered).not.toBe(FORM_KEY);
  expect(cartCheckoutRequestKey("buyer-1", remembered)).toBe(begun.p_checkout_request_key);
});

// Codex fix-check of #141 (P2): device B's cart holds an unrelated part. The
// restart of order A after an address change buys A's basket only.
it("restarting order A on another device never adds that device's unrelated cart lines to the payment", async () => {
  mocks.attemptRead.mockResolvedValue({ data: attemptFromOtherDevice(), error: null });
  mocks.replayOrdersRead.mockResolvedValue({ data: [{ id: ORDER_ID, status: "pending" }], error: null });
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000ab"]); // unrelated part B on this device
  const form = cartCheckoutForm("22 New Road");
  form.set("order_id", ORDER_ID);

  await expect(checkoutCart({}, form)).rejects.toThrow("redirect:/checkout?order=");

  const begun = mocks.purchaseBegin.mock.calls[0][0] as Record<string, unknown>;
  expect(begun.p_listing_ids).toEqual(["55555555-5555-4555-8555-0000000000a1"]);
  expect(JSON.stringify(begun)).not.toContain("55555555-5555-4555-8555-0000000000ab");
  expect(mocks.createPayment).toHaveBeenCalledWith(expect.objectContaining({ totalCents: 5500 }));
  // B stays in the cart, untouched; A is added after it.
  expect(mocks.setCart).toHaveBeenCalledWith(["55555555-5555-4555-8555-0000000000ab", "55555555-5555-4555-8555-0000000000a1"]);
  expect(mocks.cartRemove).not.toHaveBeenCalled();
});

it("a Finish checkout order the buyer doesn't own resumes nothing", async () => {
  mocks.attemptRead.mockResolvedValue({ data: null, error: null });
  mocks.cartIds.mockResolvedValue([]);
  const form = cartCheckoutForm();
  form.set("order_id", ORDER_ID);

  const result = await checkoutCart({}, form);

  expect(mocks.attemptEq).toHaveBeenCalledWith("buyer_id", "buyer-1");
  expect(mocks.purchaseBegin).not.toHaveBeenCalled();
  expect(mocks.createPayment).not.toHaveBeenCalled();
  expect(result.error).toBeDefined();
});

// Review finding 9: one basket for the summary, the plan and the reservation.
// A DRVN-shipped part whose seller lost payouts is out of the summary, so the
// page asked for no quote for it; it must not block the flat-rate part.
it("review finding 9: checks out the flat-rate part when an excluded DRVN seller has no quote", async () => {
  // The summary left the DRVN part out, so the form names the other alone.
  const form = cartCheckoutForm(undefined, ["22222222-2222-4222-8222-000000000002"]);
  mocks.cartIds.mockResolvedValue(["22222222-2222-4222-8222-000000000001", "22222222-2222-4222-8222-000000000002"]);
  mocks.eligible.mockResolvedValue({
    eligible: [eligiblePart("22222222-2222-4222-8222-000000000002")],
    unavailable: [{ id: "22222222-2222-4222-8222-000000000001", title: "An unavailable part" }],
  });

  await checkoutCart({}, form);

  const planned = mocks.plan.mock.calls[0][1] as { listings: { id: string }[] };
  expect(planned.listings.map((listing) => listing.id)).toEqual(["22222222-2222-4222-8222-000000000002"]);
  expect(mocks.purchaseBegin).toHaveBeenCalledWith(expect.objectContaining({
    p_listing_ids: ["22222222-2222-4222-8222-000000000002"],
  }));
});

it("review finding 9: a basket whose eligibility can't be read reserves nothing", async () => {
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);
  mocks.eligible.mockRejectedValue(new Error("payouts read failed"));

  const result = await checkoutCart({}, cartCheckoutForm());

  expect(result.error).toBe("We couldn't check the parts in your basket. Nothing was charged. Try again.");
  expect(mocks.plan).not.toHaveBeenCalled();
  expect(mocks.purchaseBegin).not.toHaveBeenCalled();
});

const SHOWN = "22222222-2222-4222-8222-000000000001";
const ADDED_SINCE = "22222222-2222-4222-8222-000000000003";

it("review finding 10: a changed cart cannot add an unseen line to a submitted basket", async () => {
  // The page showed one part; another tab added a second before submitting.
  mocks.cartIds.mockResolvedValue([SHOWN, ADDED_SINCE]);
  const form = cartCheckoutForm(undefined, [SHOWN]);

  await checkoutCart({}, form);

  expect(mocks.purchaseBegin).toHaveBeenCalledWith(expect.objectContaining({ p_listing_ids: [SHOWN] }));
  expect(mocks.cartRemove).not.toHaveBeenCalledWith(expect.arrayContaining([ADDED_SINCE]));
});

it("review finding 10: a shown part that stopped qualifying is named as left out before payment", async () => {
  const other = "22222222-2222-4222-8222-000000000002";
  mocks.cartIds.mockResolvedValue([SHOWN, other]);
  mocks.eligible.mockResolvedValue({ eligible: [eligiblePart(SHOWN)], unavailable: [{ id: other, title: "An unavailable part" }] });
  mocks.visibleRead.mockResolvedValue({ data: [{ id: SHOWN, title: "Intercooler" }, { id: other, title: "Downpipe" }], error: null });
  const form = cartCheckoutForm(undefined, [SHOWN, other]);

  const result = await checkoutCart({}, form);

  expect(mocks.purchaseBegin).toHaveBeenCalledWith(expect.objectContaining({ p_listing_ids: [SHOWN] }));
  expect(result.payment?.breakdown?.skipped).toEqual(["Downpipe"]);
});

it("review finding 10: a basket the page didn't show refuses, reserving nothing", async () => {
  mocks.cartIds.mockResolvedValue([SHOWN]);
  mocks.eligible.mockResolvedValue({ eligible: [], unavailable: [{ id: SHOWN, title: "An unavailable part" }] });
  const form = cartCheckoutForm(undefined, [SHOWN]);

  const result = await checkoutCart({}, form);

  expect(result.error).toBe("Your basket changed since this page loaded. Review your cart, then check out again. Nothing was charged.");
  expect(mocks.purchaseBegin).not.toHaveBeenCalled();
});

it("review finding 10: a malformed basket is refused before anything is read", async () => {
  const form = cartCheckoutForm();
  form.append("basket_id", "not-a-part");
  const result = await checkoutCart({}, form);
  expect(result.error).toContain("Your basket changed");
  expect(mocks.attemptRead).not.toHaveBeenCalled();
  expect(mocks.purchaseBegin).not.toHaveBeenCalled();
});

it("review finding 10: a restart buys what the checkout reserved, never a part it skipped", async () => {
  const attempt = attemptFromOtherDevice();
  // Asked for two parts; the second was skipped (paused) then.
  attempt.request_fingerprint = { ...attempt.request_fingerprint, ids: ["55555555-5555-4555-8555-0000000000a1", "55555555-5555-4555-8555-0000000000a2"] };
  mocks.attemptRead.mockResolvedValue({ data: attempt, error: null });
  mocks.replayOrdersRead.mockResolvedValue({ data: [{ id: ORDER_ID, status: "pending" }], error: null });
  mocks.cartIds.mockResolvedValue([]);
  const form = cartCheckoutForm("22 New Road");
  form.set("order_id", ORDER_ID);

  await expect(checkoutCart({}, form)).rejects.toThrow("redirect:/checkout?order=");

  const begun = mocks.purchaseBegin.mock.calls[0][0] as Record<string, unknown>;
  expect(begun.p_listing_ids).toEqual(["55555555-5555-4555-8555-0000000000a1"]);
  expect(mocks.setCart).toHaveBeenCalledWith(["55555555-5555-4555-8555-0000000000a1"]);
});

it("review finding 10: a guest retry after reservation still finds its attempt and buys its own basket", async () => {
  asGuest();
  const shipping = { name: "Buyer One", line1: "10 Main Street", line2: null, city: "Detroit", postcode: "48201", country: "US", state: "MI", phone: null, isCollection: false };
  // The cart still lists both parts; only the first was reserved.
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1", "55555555-5555-4555-8555-0000000000a2"]);
  const guestKey = createHash("sha256")
    .update(JSON.stringify(["guest:device-1", FORM_KEY, shipping, ["55555555-5555-4555-8555-0000000000a1", "55555555-5555-4555-8555-0000000000a2"]]))
    .digest("hex");
  mocks.attemptRead.mockResolvedValue({
    data: {
      buyer_id: "guest-buyer-1",
      request_fingerprint: { ids: ["55555555-5555-4555-8555-0000000000a1"], shipping: {} },
      result: { orders: [{ order_id: "order-1", seller_id: "seller-1", currency: "USD", subtotal_cents: 5000, shipping_cents: 500, platform_fee_cents: 550, total_cents: 5500, listing_ids: ["55555555-5555-4555-8555-0000000000a1"] }], skipped: [] },
    },
    error: null,
  });
  mocks.replayOrdersRead.mockResolvedValue({ data: [{ id: "order-1", status: "pending" }], error: null });
  // Now reserved, neither part is "eligible" to anyone: the retry must not ask.
  mocks.eligible.mockResolvedValue({ eligible: [], unavailable: [] });
  const form = cartCheckoutForm();
  form.set("email", "guest@example.com");
  form.set("age_confirmed", "yes");

  await checkoutCart({}, form);

  expect(mocks.attemptEq).toHaveBeenCalledWith("idempotency_key", guestKey);
  expect(mocks.eligible).not.toHaveBeenCalled();
  expect(mocks.purchaseBegin).toHaveBeenCalledWith(expect.objectContaining({
    p_listing_ids: ["55555555-5555-4555-8555-0000000000a1"],
    p_idempotency_key: guestKey,
  }));
});

// Review finding 11: "Finish checkout" on an order reopens it or nothing.
it("review finding 11: a missing explicit attempt sends no purchase_begin call, even with a cart", async () => {
  mocks.attemptRead.mockResolvedValue({ data: null, error: null });
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);
  const form = cartCheckoutForm();
  form.set("order_id", ORDER_ID);

  const result = await checkoutCart({}, form);

  expect(result.error).toBe("We couldn't reopen this checkout. Check your orders before trying to pay again. Nothing new was charged.");
  expect(mocks.purchaseBegin).not.toHaveBeenCalled();
});

it("review finding 11: an explicit checkout that has ended is not turned into a new one", async () => {
  mocks.attemptRead.mockResolvedValue({ data: attemptFromOtherDevice(), error: null });
  mocks.replayOrdersRead.mockResolvedValue({ data: [{ id: ORDER_ID, status: "payment_failed" }], error: null });
  mocks.cartIds.mockResolvedValue(["55555555-5555-4555-8555-0000000000a1"]);
  const form = cartCheckoutForm();
  form.set("order_id", ORDER_ID);

  const result = await checkoutCart({}, form);

  expect(result.error).toContain("We couldn't reopen this checkout");
  expect(mocks.purchaseBegin).not.toHaveBeenCalled();
});

it("review finding 11: a held checkout that can't be reopened is never redirected to", async () => {
  mocks.cartIds.mockResolvedValue([]);
  mocks.holds.mockResolvedValue(new Map([["55555555-5555-4555-8555-0000000000a1", cartHold(ORDER_ID)]]));
  mocks.resumeForOrder.mockResolvedValue({ state: "missing" });
  mocks.replayOrdersRead.mockResolvedValue({
    data: [{ id: ORDER_ID, status: "pending", order_items: [{ listing_id: "55555555-5555-4555-8555-0000000000a1", title: "Intercooler" }] }],
    error: null,
  });

  const result = await checkoutCart({}, cartCheckoutForm());

  expect(mocks.redirect).not.toHaveBeenCalled();
  expect(result.error).toContain("These parts are already held for you");
});

it("second review finding 6: a form that names no parts is refused, reserving nothing", async () => {
  mocks.cartIds.mockResolvedValue([SHOWN]);
  const result = await checkoutCart({}, cartCheckoutForm(undefined, []));
  expect(result.error).toContain("Your basket changed");
  expect(mocks.attemptRead).not.toHaveBeenCalled();
  expect(mocks.purchaseBegin).not.toHaveBeenCalled();
});

// Second review finding 10: the cart cookie keeps 50 parts. Putting the
// released checkout's parts in front of a full cart dropped the last ones.
const PART_A = "55555555-5555-4555-8555-0000000000a1";
const unrelated = (count: number) =>
  Array.from({ length: count }, (_, i) => `66666666-6666-4666-8666-${String(i).padStart(12, "0")}`);

/** Order A, opened on a device whose cart is `cart`, sent with a new address. */
function restartOn(cart: string[], line1 = "22 New Road") {
  mocks.attemptRead.mockResolvedValue({ data: attemptFromOtherDevice(), error: null });
  mocks.replayOrdersRead.mockResolvedValue({ data: [{ id: ORDER_ID, status: "pending" }], error: null });
  mocks.cartIds.mockResolvedValue(cart);
  const form = cartCheckoutForm(line1, [PART_A]);
  form.set("order_id", ORDER_ID);
  return checkoutCart({}, form);
}

it("second review finding 10: a full device cart refuses an address restart before releasing the original checkout", async () => {
  const result = await restartOn(unrelated(50));

  expect(result.error).toBe(
    "Starting this checkout again puts its parts back in your cart, and your cart is full. Remove 1 part from your cart first. Your checkout is still held and nothing was charged."
  );
  expect(mocks.release).not.toHaveBeenCalled();
  expect(mocks.setCart).not.toHaveBeenCalled();
  expect(mocks.purchaseBegin).not.toHaveBeenCalled();
  expect(mocks.createPayment).not.toHaveBeenCalled();
});

it("second review finding 10: a restart that fits keeps every line of the cart, in its order", async () => {
  const beside = unrelated(49);
  await expect(restartOn(beside)).rejects.toThrow("redirect:/checkout?order=");
  expect(mocks.setCart).toHaveBeenLastCalledWith([...beside, PART_A]);

  const including = [...beside.slice(0, 20), PART_A, ...beside.slice(20)];
  await expect(restartOn(including)).rejects.toThrow("redirect:/checkout?order=");
  expect(mocks.setCart).toHaveBeenLastCalledWith(including);
  for (const [begun] of mocks.purchaseBegin.mock.calls) expect(begun.p_listing_ids).toEqual([PART_A]);
});

it("second review finding 10: an unchanged checkout still resumes beside a full cart", async () => {
  const result = await restartOn(unrelated(50), "10 Main Street");
  expect(result.payment?.clientSecret).toBe("secret");
  expect(mocks.release).not.toHaveBeenCalled();
  expect(mocks.setCart).not.toHaveBeenCalled();
});

// Second review finding 5: the payment step describes what was reserved, or
// isn't offered at all.
it("second review finding 5: no payment is offered when the reserved parts can't all be read back, and the link it goes to finishes that checkout", async () => {
  const orderIds = ["11111111-1111-4111-8111-1111111111a1", "11111111-1111-4111-8111-1111111111a2"];
  const begun = {
    orders: orderIds.map((order_id, i) => ({
      order_id, seller_id: `seller-${i + 1}`, currency: "USD", subtotal_cents: 5000, shipping_cents: 500,
      platform_fee_cents: 550, total_cents: 5500, listing_ids: [PAGE_PARTS[i]],
    })),
    skipped: [],
  };
  const row = (i: number, price = 5000) => ({
    id: `item-${i}`, order_id: orderIds[i], listing_id: PAGE_PARTS[i], title: `Part ${i + 1}`, price_cents: price, shipping_cents: 500,
  });
  mocks.purchaseBegin.mockResolvedValue({ data: begun, error: null });
  mocks.bindPayment.mockResolvedValue({ data: { ok: true, mapped: 2 }, error: null });
  let opened = "";
  for (const items of [
    { data: null, error: { message: "read failed" } },
    // One seller's part is missing, then a part at a price nobody reserved.
    { data: [row(0)], error: null },
    { data: [row(0), row(1, 4000)], error: null },
  ]) {
    mocks.cartIds.mockResolvedValue(PAGE_PARTS);
    mocks.itemsRead.mockResolvedValueOnce(items);
    opened = await checkoutCart({}, cartCheckoutForm()).then(() => "no redirect", (error: Error) => error.message);
    expect(opened).toBe(`redirect:/checkout?order=${orderIds[0]}&resume=incomplete`);
  }

  // That address, opened: the page's own loader finds the same attempt.
  const order = new URL(opened.replace("redirect:", ""), "https://drvn.test").searchParams.get("order");
  mocks.attemptRead.mockResolvedValue(savedAttempt(begun));
  mocks.replayOrdersRead.mockResolvedValue({ data: orderIds.map((id) => ({ id, status: "pending", origin_offer_id: null })), error: null });
  const { loadCheckoutResumeForOrder } = await vi.importActual<typeof import("@/lib/checkout-data")>("@/lib/checkout-data");
  expect(await loadCheckoutResumeForOrder("buyer-1", order)).toMatchObject({
    state: "live", attempt: { orderIds, listingIds: PAGE_PARTS, resume: { shipping: { line1: "10 Main Street" } } },
  });

  // And its Continue, now the parts can be read: the original payment.
  mocks.itemsRead.mockResolvedValue({ data: [row(0), row(1)], error: null });
  const form = cartCheckoutForm();
  form.set("idempotency_key", OTHER_DEVICE_KEY);
  form.set("order_id", order!);
  const result = await checkoutCart({}, form);
  expect(result.payment?.orderIds).toEqual(orderIds);
  expect(result.payment?.breakdown?.lines.map((line) => line.title)).toEqual(["Part 1", "Part 2"]);
  const keys = mocks.createPayment.mock.calls.map(([payment]) => (payment as { idempotencyKey: string }).idempotencyKey);
  expect(keys.at(-1)).toBe(keys.at(-2));
});

// Second review findings 8 and 9: a guest's held checkout, by its order.
const GUEST_SHIPPING = { name: "Collection", line1: "", line2: null, city: "", postcode: "", country: "", state: null, phone: null, isCollection: true };

function guestPickup() {
  asGuest();
  // Another part is in the cart now; the held checkout is for PART_A.
  mocks.cartIds.mockResolvedValue(unrelated(1));
  mocks.guestForOrder.mockResolvedValue({
    state: "live",
    attempt: { buyerId: "guest-buyer-1", idempotencyKey: "guest-key", orderIds: [ORDER_ID], listingIds: [PART_A], resume: { shipping: GUEST_SHIPPING, quoteIds: {} } },
  });
  mocks.attemptRead.mockResolvedValue({
    data: { buyer_id: "guest-buyer-1", request_fingerprint: { ids: [PART_A], shipping: { [PART_A]: 0 } }, result: { orders: [{ order_id: ORDER_ID, listing_ids: [PART_A] }] } },
    error: null,
  });
  mocks.replayOrdersRead.mockResolvedValue({ data: [{ id: ORDER_ID, status: "pending" }], error: null });
  const form = new FormData();
  form.append("basket_id", PART_A);
  form.set("guest_order", ORDER_ID);
  form.set("email", "guest@example.com");
  form.set("age_confirmed", "yes");
  form.set("is_collection", "on");
  form.set("ship_name", "Collection");
  return form;
}

it("second review findings 8 and 9: a guest's held pickup is paid for as it was, whatever the cart holds now", async () => {
  const result = await checkoutCart({}, guestPickup());

  expect(vi.mocked(resolveGuestBuyer)).toHaveBeenCalledWith("guest@example.com", "guest-buyer-1");
  expect(mocks.purchaseBegin).toHaveBeenCalledWith(expect.objectContaining({
    p_listing_ids: [PART_A], p_idempotency_key: "guest-key", p_shipping_overrides: { [PART_A]: 0 },
  }));
  expect(mocks.createPayment).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: "guest-key" }));
  expect(mocks.plan).not.toHaveBeenCalled();
  expect(result.payment?.clientSecret).toBe("secret");
});

it("second review finding 8: a guest's held pickup can't be turned into a delivery, and stays as it was", async () => {
  const form = guestPickup();
  form.delete("is_collection");
  for (const [field, value] of cartCheckoutForm().entries()) if (field.startsWith("ship_")) form.set(field, value);

  const result = await checkoutCart({}, form);

  expect(result.error).toContain("To change them, start again");
  expect(mocks.purchaseBegin).not.toHaveBeenCalled();
  expect(mocks.shipWrite).not.toHaveBeenCalled();
  expect(mocks.release).not.toHaveBeenCalled();
  expect(mocks.createPayment).not.toHaveBeenCalled();
});

it("second review finding 9: without a receipt for it, a guest's checkout link starts nothing", async () => {
  const form = guestPickup();
  for (const state of ["missing", "ended", "error"] as const) {
    mocks.guestForOrder.mockResolvedValue({ state });
    expect((await checkoutCart({}, form)).error).toContain("We couldn't reopen this checkout");
  }
  expect(mocks.guestBuyer).not.toHaveBeenCalled();
  expect(mocks.purchaseBegin).not.toHaveBeenCalled();
});

it("second review finding 8: a new guest checkout keeps the details it was started with", async () => {
  asGuest();
  await checkoutCart({}, guestForm());
  expect(mocks.purchaseBegin).toHaveBeenCalledWith(expect.objectContaining({
    p_checkout_request_key: undefined,
    p_checkout_context: expect.objectContaining({ version: 1, shipping: expect.objectContaining({ line1: "10 Main Street" }) }),
  }));
});

it("second review finding 8: Start again lets the guest's checkout go and keeps its parts in the cart", async () => {
  guestPickup();
  await expect(startGuestCheckoutAgain(ORDER_ID)).rejects.toThrow("redirect:/cart");
  expect(mocks.release).toHaveBeenCalledWith(expect.anything(), { buyerId: "guest-buyer-1", idempotencyKey: "guest-key", orderIds: [ORDER_ID] });
  expect(mocks.setCart).toHaveBeenCalledWith([...unrelated(1), PART_A]);
});

it("second review finding 8: Start again changes nothing with a full cart or an unresolved payment", async () => {
  guestPickup();
  mocks.cartIds.mockResolvedValue(unrelated(50));
  expect((await startGuestCheckoutAgain(ORDER_ID)).error).toContain("your cart is full");
  expect(mocks.release).not.toHaveBeenCalled();

  mocks.cartIds.mockResolvedValue([]);
  mocks.release.mockResolvedValue({ outcome: "unresolved" });
  expect((await startGuestCheckoutAgain(ORDER_ID)).error).toContain("still being confirmed");
  expect(mocks.setCart).not.toHaveBeenCalled();
});

const LAPSED = { status: "reserved", reserved_until: "2020-01-01T00:00:00Z" };
const STILL_CHECKING = "We're still checking whether an earlier buyer paid for this. Try again in a few minutes.";

it("a part another checkout held past its time is given back, read again, then reserved", async () => {
  mocks.cartIds.mockResolvedValue([SHOWN]);
  mocks.eligible.mockResolvedValueOnce({ eligible: [eligiblePart(SHOWN, LAPSED)], unavailable: [] });
  mocks.releaseLapsed.mockResolvedValue({ held: [] });

  const result = await checkoutCart({}, cartCheckoutForm(undefined, [SHOWN]));

  expect(result.error).toBeUndefined();
  expect(mocks.releaseLapsed).toHaveBeenCalledWith(expect.anything(), { listingIds: [SHOWN], buyerId: "buyer-1" });
  expect(mocks.eligible).toHaveBeenCalledTimes(2);
  expect(mocks.releaseLapsed.mock.invocationCallOrder[0]).toBeLessThan(mocks.purchaseBegin.mock.invocationCallOrder[0]);
  expect(mocks.purchaseBegin).toHaveBeenCalledWith(expect.objectContaining({ p_listing_ids: [SHOWN] }));
});

it("a checkout with nothing held past its time releases nothing", async () => {
  mocks.cartIds.mockResolvedValue([SHOWN]);
  await checkoutCart({}, cartCheckoutForm(undefined, [SHOWN]));
  expect(mocks.releaseLapsed).not.toHaveBeenCalled();
  expect(mocks.eligible).toHaveBeenCalledTimes(1);
});

it("a part whose earlier payment is still settling isn't reserved, and the buyer is told why", async () => {
  mocks.cartIds.mockResolvedValue([SHOWN]);
  mocks.eligible.mockResolvedValue({ eligible: [eligiblePart(SHOWN, LAPSED)], unavailable: [] });
  mocks.releaseLapsed.mockResolvedValue({ held: [SHOWN] });

  const result = await checkoutCart({}, cartCheckoutForm(undefined, [SHOWN]));

  expect(result.error).toBe(`${STILL_CHECKING} Nothing was charged.`);
  expect(mocks.purchaseBegin).not.toHaveBeenCalled();
});

it("in a basket of two, only the one still held is left out, and it is named", async () => {
  const other = "22222222-2222-4222-8222-000000000002";
  mocks.cartIds.mockResolvedValue([SHOWN, other]);
  mocks.eligible.mockResolvedValue({ eligible: [eligiblePart(SHOWN), eligiblePart(other, LAPSED)], unavailable: [] });
  mocks.releaseLapsed.mockResolvedValue({ held: [other] });
  mocks.visibleRead.mockResolvedValue({ data: [{ id: SHOWN, title: "Intercooler" }, { id: other, title: "Downpipe" }], error: null });

  const result = await checkoutCart({}, cartCheckoutForm(undefined, [SHOWN, other]));

  expect(mocks.purchaseBegin).toHaveBeenCalledWith(expect.objectContaining({ p_listing_ids: [SHOWN] }));
  expect(result.payment?.breakdown?.skipped).toEqual(["Downpipe"]);
});

it("a part the first buyer paid for in time is sold to them, not taken", async () => {
  mocks.cartIds.mockResolvedValue([SHOWN]);
  mocks.eligible
    .mockResolvedValueOnce({ eligible: [eligiblePart(SHOWN, LAPSED)], unavailable: [] })
    .mockResolvedValueOnce({ eligible: [], unavailable: [{ id: SHOWN, title: "Intercooler" }] });
  mocks.releaseLapsed.mockResolvedValue({ held: [] });

  const result = await checkoutCart({}, cartCheckoutForm(undefined, [SHOWN]));

  expect(result.error).toContain("Your basket changed");
  expect(mocks.purchaseBegin).not.toHaveBeenCalled();
});

// One address form: the checkout holds a delivery address to the rule the
// form shows (src/lib/geo/address.ts), and does not take the page's word.
it("one address rule: a US delivery address with no state is refused, and nothing is reserved", async () => {
  mocks.cartIds.mockResolvedValue([SHOWN]);
  const form = cartCheckoutForm(undefined, [SHOWN]);
  form.delete("ship_state");

  const result = await checkoutCart({}, form);

  expect(result.error).toBe("State is required for an address in this country.");
  expect(mocks.purchaseBegin).not.toHaveBeenCalled();
});

it("one address rule: a delivery address in a country with no states is not asked for one", async () => {
  mocks.cartIds.mockResolvedValue([SHOWN]);
  const form = cartCheckoutForm(undefined, [SHOWN]);
  form.delete("ship_state");
  form.set("ship_country", "GB");
  form.set("ship_postcode", "M1 3HE");

  const result = await checkoutCart({}, form);

  expect(result.error ?? "").not.toContain("State is required");
});
