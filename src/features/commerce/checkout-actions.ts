"use server";

import { bindCheckoutAnalytics } from "@/lib/purchase-analytics";

import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "@/lib/revalidate";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { abuseIdentity } from "@/lib/abuse-identity";
import { addressProblem } from "@/lib/geo/address";
import { getCartIds, MAX_CART_ITEMS, removeCartIds, setCartIds } from "@/lib/cart";
import { guestCheckoutIdentity, isPlausibleEmail, setGuestReceipt } from "@/lib/guest-checkout";
import { resolveGuestBuyer, sendOrderAccessLink } from "./guest-buyer";
import { AGE_CONFIRMATION_REQUIRED, ageConfirmedIn } from "@/lib/age-confirmation";
import { recordAgeConfirmation } from "@/lib/age-confirmation-record";
import { admitGuestHolds, releaseGuestHolds } from "./guest-holds";
import { freezeOrderShipping, hashDestination, planCartFulfillment, type FulfillmentPlan } from "./checkout-shipping";
import { getPaymentProvider } from "@/lib/payments/provider";
import { sellersNotTakingPayment } from "@/lib/payments/connect";
import { getStripeCustomerId } from "@/lib/payments/customers";
import { CHARGE_OUT_OF_BOUNDS_CODE, CHECKOUT_OUT_OF_BOUNDS_MESSAGE } from "@/lib/payments/charge-bounds";
import { PAYOUTS_NOT_READY_CODE, SELLER_CANNOT_TAKE_PAYMENT_MESSAGE } from "@/lib/payments/payout-readiness";
import { RATE_LIMITS, allowAction, rateLimitMessage } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { capture } from "@/lib/analytics";
import { createClient } from "@/lib/supabase/server";
import type { Json, OrderStatus, PurchaseBeginResult, ShippingRateQuote } from "@/lib/database.types";
import { reportError } from "@/lib/monitoring";
import { cartCheckoutRequestKey, forgetCheckoutKey, rememberCheckoutKey } from "@/lib/checkout-key";
import {
  BASKET_CHANGED_MESSAGE,
  CART_ATTEMPT_COLUMNS,
  findOwnCartAttemptForOrder,
  isOrderId,
  loadCheckoutResumeForOrder,
  loadGuestCheckoutForOrder,
  loadOwnCheckoutHolds,
  orderLinesAddUp,
  readCheckoutListings,
  submittedBasket,
  type CheckoutListing,
  type LiveGuestAttempt,
} from "@/lib/checkout-data";
import type { CheckoutBreakdown, CommerceState, CheckoutOutcome, ShippingDetails } from "./action-types";
import { STILL_HELD, holdLapsed } from "@/lib/checkout-hold";
import { releaseLapsedHolds } from "@/lib/payments/reservation-expiry";
import { releaseCartCheckout } from "./checkout-release";
import { describeParts, readableListingTitles, type VisitorReader } from "./listing-titles";

const PAYMENT_SETTLED_ORDER_STATUSES = new Set([
  "paid",
  "shipped",
  "delivered",
  "completed",
  "refunded",
  "disputed",
]);

const LIVE_ORDER_STATUSES: OrderStatus[] = ["pending", "requires_action"];
const TERMINAL_ORDER_STATUSES = new Set(["payment_failed", "cancelled"]);

/** purchase_begin's refusal text for the per-buyer cap (5 unfinished). */
const UNRESOLVED_CHECKOUT_CAP_ERROR = "Too many unresolved checkouts";
/** Review finding 13: the database refuses at five or more orders waiting
 *  for payment (accepted offers included), not five checkouts, and an
 *  accepted offer's hold lasts far longer than a cart's. So no count and no
 *  time is promised. */
const UNRESOLVED_CHECKOUT_CAP_MESSAGE =
  "You have too many orders waiting for payment. Finish an order or wait for a hold to end, then try again. Nothing new was charged.";
const OWN_HOLD_MESSAGE =
  "These parts are already held for you. Finish paying from your cart or orders. Nothing new was charged.";
/** Review finding 11: an explicit checkout that can't be reopened never
 *  turns into a new one. */
const CHECKOUT_NOT_REOPENED_MESSAGE =
  "We couldn't reopen this checkout. Check your orders before trying to pay again. Nothing new was charged.";
/** Second review, finding 8: a guest's held checkout keeps the details it was
 *  started with; Start again is how they change. */
const GUEST_DETAILS_KEPT_MESSAGE =
  "This checkout is held with the details you started it with. To change them, start again. Nothing new was charged.";
const BASKET_UNREADABLE_MESSAGE =
  "We couldn't check the parts in your basket. Nothing was charged. Try again.";
const RELEASE_UNRESOLVED_MESSAGE =
  "Your earlier payment for these parts is still being confirmed, so they stay held for now. Check your orders in a few minutes before trying again. Nothing new was charged.";

/** The listings among `listingIds` that the buyer's own unfinished
 *  checkouts are holding, each with the title its order item froze (the
 *  buyer's own record, never the listing's current title: review finding 1).
 *  A failed read holds nothing (the caller falls back to its general
 *  message). */
async function ownHeldListingIds(
  admin: ReturnType<typeof createAdminClient>,
  buyerId: string,
  /** Omitted: every listing the buyer's unfinished checkouts hold. */
  listingIds?: string[]
): Promise<Map<string, string | null>> {
  const { data, error } = await admin
    .from("orders")
    .select("id, origin_offer_id, order_items(listing_id, title, listings(reserved_until))")
    .eq("buyer_id", buyerId)
    .in("status", LIVE_ORDER_STATUSES);
  if (error || !Array.isArray(data)) return new Map();
  const wanted = listingIds ? new Set(listingIds) : null;
  const held = new Map<string, string | null>();
  for (const order of data) {
    for (const item of order.order_items ?? []) {
      // As loadOwnCheckoutHolds: an accepted offer past its time holds nothing.
      const listing = Array.isArray(item.listings) ? item.listings[0] : item.listings;
      if (order.origin_offer_id && holdLapsed({ status: "reserved", reserved_until: listing?.reserved_until })) continue;
      if (item.listing_id && (!wanted || wanted.has(item.listing_id))) held.set(item.listing_id, item.title ?? null);
    }
  }
  return held;
}

/** Walk-through issue 2: where the buyer's own held cart checkout carries
 *  on — the newest one, or the one holding `listingIds` when given (every
 *  one of them, in one checkout). Resumed by its order, so it works whatever
 *  this browser holds. Review finding 11: only a checkout verified as one
 *  that can be reopened is returned, so a redirect to it never comes back
 *  here. Null when there is none. */
async function ownHeldCheckoutHref(buyerId: string, listingIds?: string[]): Promise<string | null> {
  const holds = await loadOwnCheckoutHolds(buyerId);
  if (listingIds) {
    const wanted = listingIds.map((id) => holds.get(id));
    const first = wanted[0];
    if (!first || wanted.some((hold) => hold?.kind !== "cart")) return null;
    const lookup = await loadCheckoutResumeForOrder(buyerId, first.orderId);
    if (lookup.state !== "live") return null;
    const orders = new Set(lookup.attempt.orderIds);
    return wanted.every((hold) => hold && orders.has(hold.orderId)) ? first.href : null;
  }
  // Newest first: the first cart checkout that can be reopened.
  const tried = new Set<string>();
  for (const hold of holds.values()) {
    if (hold.kind !== "cart" || tried.has(hold.orderId)) continue;
    tried.add(hold.orderId);
    const lookup = await loadCheckoutResumeForOrder(buyerId, hold.orderId);
    if (lookup.state === "live") return hold.href;
    if (lookup.state === "error") return null;
  }
  return null;
}

/**
 * Second review, finding 10: the cart a restarted checkout leaves behind: the
 * cart as it is, with the checkout's own parts added where they are missing.
 * Checked before anything is released. Over the cart's limit the restart is
 * refused, because the parts that didn't fit would be lost.
 */
function cartForRestart(cartIds: string[], admitted: string[]): { ids: string[] } | { error: string } {
  const ids = [...new Set([...cartIds, ...admitted])];
  const over = ids.length - MAX_CART_ITEMS;
  if (over <= 0) return { ids };
  return {
    error: `Starting this checkout again puts its parts back in your cart, and your cart is full. Remove ${over} part${over === 1 ? "" : "s"} from your cart first. Your checkout is still held and nothing was charged.`,
  };
}

/** A DRVN-shipped line asks for another service than the checkout froze. */
function quoteSelectionDiffers(formData: FormData, saved: Record<string, Json | undefined>): boolean {
  return Object.entries(saved).some(
    ([listingId, quoteId]) => typeof quoteId !== "string" || formData.get(`quote_${listingId}`) !== quoteId
  );
}

/** The order ids a saved attempt reserved. */
function attemptOrderIds(result: Json | null): string[] {
  return result && typeof result === "object" && !Array.isArray(result) && Array.isArray(result.orders)
    ? result.orders.flatMap((order) =>
        order && typeof order === "object" && !Array.isArray(order) && typeof order.order_id === "string"
          ? [order.order_id]
          : []
      )
    : [];
}

/** The parts a saved attempt reserved, by its orders: a part it was asked for
 *  and skipped is in none of them. Null when an order doesn't say. */
function attemptReservedIds(result: Json | null): string[] | null {
  if (!result || typeof result !== "object" || Array.isArray(result) || !Array.isArray(result.orders)) return null;
  const ids: string[] = [];
  for (const order of result.orders) {
    const listed = order && typeof order === "object" && !Array.isArray(order) ? order.listing_ids : null;
    if (!Array.isArray(listed) || !listed.length || !listed.every((id): id is string => typeof id === "string")) return null;
    ids.push(...listed);
  }
  return ids.length ? ids : null;
}

/** The shipping service an attempt was started with, by part. */
function attemptQuoteIds(context: Json | null): Record<string, Json | undefined> {
  const saved = context && typeof context === "object" && !Array.isArray(context) ? context.quoteIds : null;
  return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
}

/** What purchase_begin fingerprinted an attempt with: its basket and the
 *  shipping overrides it reserved at. Null when malformed. */
function attemptFingerprint(
  fingerprint: Json | null
): { listingIds: string[]; overrides: Record<string, number> } | null {
  if (!fingerprint || typeof fingerprint !== "object" || Array.isArray(fingerprint)) return null;
  const ids = fingerprint.ids;
  const listingIds =
    Array.isArray(ids) && ids.every((id): id is string => typeof id === "string") ? ids : null;
  const rawOverrides =
    fingerprint.shipping && typeof fingerprint.shipping === "object" && !Array.isArray(fingerprint.shipping)
      ? fingerprint.shipping
      : null;
  if (!listingIds?.length || !rawOverrides) return null;
  const overrides = Object.fromEntries(
    Object.entries(rawOverrides).filter(
      (entry): entry is [string, number] =>
        typeof entry[1] === "number" && Number.isInteger(entry[1]) && entry[1] >= 0
    )
  );
  return { listingIds, overrides };
}

const GUEST_ATTEMPT_UNREADABLE =
  "We couldn't check the checkout you started. Nothing new was charged. Try again.";
const GUEST_DELIVERY_UNRECOVERABLE =
  "Your checkout is holding these parts, but we couldn't recover its delivery details. Nothing was charged. Try again when the hold ends.";

type GuestAttempt =
  /** No attempt under this key: plan and reserve afresh. */
  | { state: "none" }
  /** Its orders are over (lapsed, failed, released), it reserved nothing, or
   *  it belongs to another buyer: start a new attempt under a new key. */
  | { state: "over" }
  /** Resume it with exactly what it was asked for, at what it reserved at.
   *  `reservedIds` are the parts its orders hold; the rest were skipped. */
  | { state: "resume"; plan: FulfillmentPlan; listingIds: string[]; reservedIds: string[] }
  | { state: "error"; error: string };

/**
 * OS-W17 follow-up: a guest's checkout, resumed after a reload with the same
 * details, replays the attempt under the same key. Fulfilment must not be
 * re-planned for it: its parts are reserved now (by this guest), so planning
 * sees no active line and produces empty shipping overrides, which
 * purchase_begin refuses against the attempt's fingerprint. The attempt's
 * own fulfilment is recovered instead: the overrides it reserved at, and for
 * the DRVN-shipped parts it reserved, the quotes it was started with (kept
 * with the attempt, so a delivery write or a freeze that was interrupted can
 * finish). Guest quotes carry no buyer, so a quote is only reused when it is
 * the one this attempt was started with, at the amount the attempt reserved,
 * and no other order has used it.
 */
async function recoverGuestAttempt(
  admin: ReturnType<typeof createAdminClient>,
  input: { idempotencyKey: string; buyerId: string; isCollection: boolean }
): Promise<GuestAttempt> {
  const { data: attempt, error } = await admin
    .from("purchase_attempts")
    .select("buyer_id, request_fingerprint, result, checkout_context")
    .eq("idempotency_key", input.idempotencyKey)
    .maybeSingle();
  if (error) {
    reportError("[checkout] guest attempt lookup failed", { error });
    return { state: "error", error: GUEST_ATTEMPT_UNREADABLE };
  }
  if (!attempt) return { state: "none" };
  if (attempt.buyer_id !== input.buyerId) return { state: "over" };
  const orderIds = attemptOrderIds(attempt.result);
  if (!orderIds.length) return { state: "over" };

  const { data: orders, error: ordersError } = await admin
    .from("orders")
    .select("id, status")
    .in("id", orderIds);
  if (ordersError || orders?.length !== orderIds.length) {
    reportError("[checkout] guest attempt orders could not be verified", { ordersError });
    return { state: "error", error: GUEST_ATTEMPT_UNREADABLE };
  }
  if (orders.every((order) => TERMINAL_ORDER_STATUSES.has(order.status))) return { state: "over" };

  const fingerprint = attemptFingerprint(attempt.request_fingerprint);
  const reservedIds = attemptReservedIds(attempt.result);
  if (!fingerprint || !reservedIds) {
    reportError("[checkout] guest attempt was malformed", { orderIds });
    return { state: "error", error: GUEST_ATTEMPT_UNREADABLE };
  }
  const quotes = new Map<string, ShippingRateQuote>();
  // Collected baskets override every line to zero and freeze no quote, and a
  // part the attempt skipped has nothing to ship.
  const quoted = input.isCollection ? [] : reservedIds.filter((id) => fingerprint.overrides[id] !== undefined);
  if (quoted.length) {
    const chosen = attemptQuoteIds(attempt.checkout_context);
    const { data: saved, error: quotesError } = await admin
      .from("shipping_rate_quotes")
      .select("*")
      .in("id", quoted.flatMap((id) => (typeof chosen[id] === "string" ? [chosen[id]] : [])));
    if (quotesError || !Array.isArray(saved)) {
      reportError("[checkout] guest attempt quotes could not be read", { quotesError });
      return { state: "error", error: GUEST_ATTEMPT_UNREADABLE };
    }
    for (const listingId of quoted) {
      const quote = saved.find(
        (candidate) =>
          candidate.id === chosen[listingId] &&
          candidate.listing_id === listingId &&
          candidate.amount_cents === fingerprint.overrides[listingId] &&
          (candidate.consumed_order_id === null || orderIds.includes(candidate.consumed_order_id))
      );
      if (!quote) {
        reportError("[checkout] guest attempt quote could not be recovered", { listingId });
        return { state: "error", error: GUEST_DELIVERY_UNRECOVERABLE };
      }
      quotes.set(listingId, quote);
    }
  }
  return {
    state: "resume",
    plan: { overrides: fingerprint.overrides, quotes },
    listingIds: fingerprint.listingIds,
    reservedIds,
  };
}

/** OS-W17 (N485): the payment step's breakdown, from what was reserved.
 *  Second review, finding 5: null unless every part of every order is read
 *  back and the figures agree. A payment is never shown beside a guess. */
async function admittedBreakdown(
  admin: ReturnType<typeof createAdminClient>,
  result: PurchaseBeginResult,
  skipped: CheckoutOutcome["skipped"]
): Promise<CheckoutBreakdown | null> {
  const { data: items, error } = await admin
    .from("order_items")
    .select("id, order_id, listing_id, title, price_cents, shipping_cents")
    .in("order_id", result.orders.map((order) => order.order_id));
  const verified =
    !error &&
    Array.isArray(items) &&
    result.orders.every((order) => {
      const lines = items.filter((item) => item.order_id === order.order_id);
      return orderLinesAddUp(order, lines) && order.listing_ids.every((id) => lines.some((line) => line.listing_id === id));
    });
  if (!verified) {
    reportError("[checkout] reserved parts could not be verified", {
      orderIds: result.orders.map((order) => order.order_id),
      error,
    });
    return null;
  }
  return {
    goodsCents: result.orders.reduce((sum, order) => sum + order.subtotal_cents, 0),
    shippingCents: result.orders.reduce((sum, order) => sum + order.shipping_cents, 0),
    skipped: skipped.length ? [describeParts(skipped.map((s) => s.title))] : undefined,
    lines: items.map((item) => ({
      id: item.listing_id ?? item.id,
      title: item.title ?? "Part",
      priceCents: item.price_cents,
    })),
  };
}

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

async function optionalUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

async function purchaseListings(
  buyerId: string,
  listingIds: string[],
  /** The visitor's own client (anonymous for a guest): every title the
   *  buyer is shown is read through it (review finding 1). */
  reader: VisitorReader,
  options: {
    idempotencyKey?: string;
    checkoutRequestKey?: string;
    checkoutContext?: Json;
    useSavedCustomer?: boolean;
    shipping?: ShippingDetails;
    /** Server-validated fulfillment plan (0053): quoted DRVN-Shipping amounts
     *  (or zeros for pickup) + the quotes to freeze onto the orders. */
    fulfillment?: FulfillmentPlan;
    /** Parts the buyer was shown that can no longer be bought (review
     *  finding 9): not reserved, and named as left out before payment. */
    excluded?: string[];
  } = {}
): Promise<CheckoutOutcome> {
  const admin = createAdminClient();
  const empty: CheckoutOutcome = { orderIds: [], purchased: [], skipped: [] };

  if (!listingIds.length) return { ...empty, error: "Nothing to buy." };

  // Titles for the receipt/skip messages — read before the claim mutates
  // state, under the buyer's own permissions (review finding 1): a part they
  // can't read (paused, or a suspended seller's) is never named, whatever
  // its title is now. Null is "an unavailable part" when shown.
  const [titles, { data: requested }] = await Promise.all([
    readableListingTitles(reader, [...listingIds, ...(options.excluded ?? [])]),
    // Which seller a part belongs to only picks the refusal message; it is
    // never shown, so it is read with the admin client.
    admin.from("listings").select("id, seller_id").in("id", listingIds),
  ]);
  const titleFor = (id: string): string | null => titles.get(id) ?? null;

  // The saved Stripe customer is read before anything is reserved: a failed
  // read throws (it must not pass for "no customer"), and failing here leaves
  // nothing to unwind.
  let customerId: string | null = null;
  if (options.useSavedCustomer) {
    try {
      customerId = await getStripeCustomerId(buyerId);
    } catch (customerError) {
      reportError("[commerce] saved customer lookup failed", { buyerId, customerError });
      return { ...empty, error: "We couldn't start that purchase. Nothing was charged — try again." };
    }
  }

  const overrides = options.fulfillment?.overrides ?? {};
  const { data, error } = await admin.rpc("purchase_begin", {
    p_buyer_id: buyerId,
    p_listing_ids: listingIds,
    p_idempotency_key: options.idempotencyKey,
    p_shipping_overrides: Object.keys(overrides).length ? overrides : null,
    p_checkout_request_key: options.checkoutRequestKey,
    p_checkout_context: options.checkoutContext,
  });

  if (error) {
    if (error.code === CHARGE_OUT_OF_BOUNDS_CODE) return { ...empty, error: CHECKOUT_OUT_OF_BOUNDS_MESSAGE };
    // purchase_begin leaves out a part whose seller can't be paid; any other
    // reservation of one is refused (20261107210000, N244).
    if (error.code === PAYOUTS_NOT_READY_CODE) return { ...empty, error: SELLER_CANNOT_TAKE_PAYMENT_MESSAGE };
    // OS-W17 (N88): purchase_begin's cap on unfinished checkouts is a
    // refusal the buyer can act on, not a failure to report.
    if (error.message?.includes(UNRESOLVED_CHECKOUT_CAP_ERROR)) {
      return { ...empty, error: UNRESOLVED_CHECKOUT_CAP_MESSAGE };
    }
    reportError("[commerce] purchase_begin failed", { buyerId, error });
    return { ...empty, error: error.message?.includes("at most") ? error.message : "We couldn't start that purchase. Nothing was charged." };
  }

  const result = data as PurchaseBeginResult;
  const skipped = [
    ...(options.excluded ?? []).map((id) => ({ listingId: id, title: titleFor(id), reason: "unavailable" })),
    ...(result.skipped ?? []).map((s) => ({
      listingId: s.listing_id,
      title: titleFor(s.listing_id),
      reason: s.reason,
    })),
  ];

  if (!result.orders?.length) {
    // OS-W17 (N85): "sold or are your own" was wrong when the buyer's own
    // unfinished checkout is what holds them.
    const heldByBuyer = skipped.length
      ? await ownHeldListingIds(admin, buyerId, skipped.map((s) => s.listingId))
      : new Set<string>();
    // Walk-through issue 1: purchase_begin leaves out a part whose seller
    // can't be paid yet; say that, not "sold".
    const sellerOf = (id: string) => requested?.find((l) => l.id === id)?.seller_id ?? null;
    const unpaidSellers =
      skipped.length && !skipped.every((s) => heldByBuyer.has(s.listingId))
        ? await sellersNotTakingPayment(skipped.flatMap((s) => sellerOf(s.listingId) ?? []))
        : new Set<string>();
    return {
      ...empty,
      skipped,
      error: skipped.length && skipped.every((s) => heldByBuyer.has(s.listingId))
        ? OWN_HOLD_MESSAGE
        : skipped.length && skipped.every((s) => unpaidSellers.has(sellerOf(s.listingId) ?? ""))
          ? SELLER_CANNOT_TAKE_PAYMENT_MESSAGE
        : skipped.length
          ? "Nothing was available — those parts have sold or are your own."
          : "Nothing purchasable in that request.",
    };
  }
  const idempotencyKey = options.idempotencyKey;
  if (!idempotencyKey) {
    return {
      ...empty,
      orderIds: result.orders.map((order) => order.order_id),
      skipped,
      error: "This checkout has no durable request key. Nothing was charged; reload checkout and try again.",
    };
  }

  const provider = getPaymentProvider();
  const orderIds: string[] = [];
  const purchased: CheckoutOutcome["purchased"] = [];
  const failures: string[] = [];

  // Authenticated cart checkout journals the validated address + quote ids in
  // purchase_begin, then freezes every local projection through a transaction
  // which can safely replay after interruption. Guests retain the legacy path
  // until they have an authenticated identity suitable for that private key.
  if (options.checkoutRequestKey) {
    for (const order of result.orders) {
      const { data: currentOrder, error: currentOrderError } = await admin
        .from("orders")
        .select("status")
        .eq("id", order.order_id)
        .eq("buyer_id", buyerId)
        .maybeSingle();
      if (currentOrderError || !currentOrder) {
        return {
          ...empty,
          orderIds: result.orders.map((candidate) => candidate.order_id),
          skipped,
          error: "Couldn't verify the saved checkout. Nothing new was charged; check your orders before retrying.",
        };
      }
      // A prior failed-provider pass may have released an earlier seller order
      // before a later finalize response was interrupted. It needs no shipping
      // repair; the same provider replay below will release any orders still
      // pending without attempting to reopen this terminal order.
      if (["payment_failed", "cancelled"].includes(currentOrder.status)) continue;
      const { data: frozen, error: freezeError } = await admin.rpc(
        "freeze_cart_checkout_shipping",
        {
          p_buyer: buyerId,
          p_idempotency_key: idempotencyKey,
          p_order: order.order_id,
        }
      );
      if (
        freezeError ||
        !frozen ||
        typeof frozen !== "object" ||
        Array.isArray(frozen) ||
        frozen.ok !== true
      ) {
        reportError("[checkout] durable shipping freeze failed", {
          buyerId,
          orderId: order.order_id,
          freezeError,
        });
        return {
          ...empty,
          orderIds: result.orders.map((candidate) => candidate.order_id),
          skipped,
          error: "Couldn't finish the saved delivery plan. Nothing was charged; retry this checkout.",
        };
      }
    }
  } else if (options.shipping) {
    // Guest checkout has no authenticated browser binding. Attach its delivery
    // details before charging; every failed write stops at this boundary.
    for (const order of result.orders) {
      const { error: shipWrite } = await admin
        .from("orders")
        .update({
          ship_name: options.shipping.name,
          ship_line1: options.shipping.line1,
          ship_line2: options.shipping.line2,
          ship_city: options.shipping.city,
          ship_postcode: options.shipping.postcode,
          ship_country: options.shipping.country,
          ship_state: options.shipping.state,
          ship_phone: options.shipping.phone,
          is_collection: options.shipping.isCollection,
        })
        .eq("id", order.order_id);
      if (shipWrite) {
        reportError("[commerce] delivery details write failed", {
          orderId: order.order_id,
          shipWrite,
        });
        // The orders are reserved (and a guest's holds bound to them), so
        // the outcome keeps them: this is not "nothing was reserved".
        return {
          ...empty,
          orderIds: result.orders.map((candidate) => candidate.order_id),
          skipped,
          error: "Couldn't confirm the delivery method for this order. Nothing was charged.",
        };
      }
    }
  }

  // Freeze the chosen DRVN-Shipping service onto each order and create the
  // pending shipment rows the seller will buy labels from (0053).
  if (!options.checkoutRequestKey && options.fulfillment?.quotes.size) {
    try {
      await freezeOrderShipping(admin, result.orders, options.fulfillment.quotes);
    } catch (freezeError) {
      reportError("[checkout] guest shipping freeze failed", {
        buyerId,
        freezeError,
      });
      return {
        ...empty,
        orderIds: result.orders.map((order) => order.order_id),
        skipped,
        error: "Couldn't finish the delivery plan. Nothing was charged; retry this checkout.",
      };
    }
  }

  // ONE payment per checkout, even for a multi-seller basket: the buyer
  // confirms a single charge for the basket total, and the webhook settles
  // every order against the same payment reference. (Splitting seller
  // proceeds is internal bookkeeping until Connect lands.)
  const allOrderIds = result.orders.map((o) => o.order_id);
  const basketTotal = result.orders.reduce((sum, o) => sum + o.total_cents, 0);
  capture(buyerId, { event: "checkout_started", props: { items: listingIds.length } });
  // One diagnostics identity for the whole basket (0039): every order carries
  // it, and the processor metadata carries the same value.
  await bindCheckoutAnalytics(allOrderIds);
  const payment = await provider.createPayment({
    orderId: allOrderIds.join(","),
    buyerId,
    sellerId: result.orders.length === 1 ? result.orders[0].seller_id : "multiple",
    totalCents: basketTotal,
    currency: result.orders[0].currency,
    idempotencyKey,
    customerId,
  });

  if (payment.status === "succeeded") {
    // Synchronous settle (stub provider): finalize every order inline.
    for (const order of result.orders) {
      const { error: finalizeError } = await admin.rpc("purchase_finalize", {
        p_order_id: order.order_id,
        p_success: true,
        p_provider: provider.name,
        p_reference: payment.reference,
      });
      if (finalizeError) {
        reportError("[commerce] purchase_finalize failed after payment", {
          orderId: order.order_id,
          finalizeError,
        });
      }
      const { data: settledOrder, error: settlementReadError } = await admin
        .from("orders")
        .select("status")
        .eq("id", order.order_id)
        .eq("buyer_id", buyerId)
        .maybeSingle();
      if (settlementReadError || !settledOrder || !PAYMENT_SETTLED_ORDER_STATUSES.has(settledOrder.status)) {
        reportError("[commerce] paid order settlement could not be verified", {
          orderId: order.order_id,
          finalizeError,
          settlementReadError,
          status: settledOrder?.status,
        });
        return {
          ...empty,
          orderIds: allOrderIds,
          skipped,
          error: "Payment was received but the order is still being reconciled. Don't pay again; check your orders shortly.",
        };
      }
      orderIds.push(order.order_id);
      purchased.push(
        ...order.listing_ids.map((id) => ({ listingId: id, title: titleFor(id) }))
      );
    }
  } else if (payment.status === "requires_action") {
    // Async settle (Stripe): orders stay pending and listings reserved; the
    // reservation window is the buyer's time to confirm. Stamp the intent on
    // the pending payment rows for reconciliation, then hand the client
    // secret to the browser — the webhook finishes the job.
    const mappedWrite = await admin.rpc("bind_cart_checkout_payment", {
      p_buyer: buyerId,
      p_idempotency_key: idempotencyKey,
      p_orders: allOrderIds,
      p_provider: provider.name,
      p_reference: payment.reference,
    });
    const mappedResult = mappedWrite.data;
    if (
      mappedWrite.error ||
      !mappedResult ||
      typeof mappedResult !== "object" ||
      Array.isArray(mappedResult) ||
      mappedResult.ok !== true ||
      mappedResult.mapped !== allOrderIds.length
    ) {
      const reconciled = await admin
        .from("payments")
        .select("order_id, provider, provider_reference")
        .in("order_id", allOrderIds);
      if (
        reconciled.error ||
        reconciled.data?.length !== allOrderIds.length ||
        reconciled.data.some((row) => row.provider !== provider.name || row.provider_reference !== payment.reference)
      ) {
        reportError("[commerce] async payment mapping could not be verified", {
          orderIds: allOrderIds,
          mappedWriteError: mappedWrite.error,
          reconciliationError: reconciled.error,
        });
        return {
          ...empty,
          orderIds: allOrderIds,
          skipped,
          error: "Payment started, but its local record is still being reconciled. Retry this checkout; don't start another payment.",
        };
      }
    }
    const breakdown = await admittedBreakdown(admin, result, skipped);
    if (!breakdown) return { ...empty, orderIds: allOrderIds, skipped, unverified: true };
    return {
      orderIds: allOrderIds,
      purchased: [],
      skipped,
      payment: { clientSecret: payment.clientSecret, orderIds: allOrderIds, amountCents: basketTotal, breakdown },
    };
  } else if (payment.status === "processing") {
    return { ...empty, orderIds: allOrderIds, skipped, error: "Your payment is processing. Check your order before trying again." };
  } else if (payment.status === "unknown") {
    return { ...empty, orderIds: allOrderIds, skipped, error: payment.reason };
  } else {
    const reason = payment.reason;
    for (const order of result.orders) {
      const { error: releaseError } = await admin.rpc("purchase_finalize", {
        p_order_id: order.order_id,
        p_success: false,
        p_provider: provider.name,
        p_failure_reason: reason,
      });
      const { data: releasedOrder, error: orderReadError } = await admin
        .from("orders")
        .select("status")
        .eq("id", order.order_id)
        .eq("buyer_id", buyerId)
        .maybeSingle();
      if (
        releaseError ||
        orderReadError ||
        !releasedOrder ||
        !["payment_failed", "cancelled"].includes(releasedOrder.status)
      ) {
        reportError("[commerce] failed payment reservation release could not be verified", {
          orderId: order.order_id,
          releaseError,
          orderReadError,
        });
        return {
          ...empty,
          orderIds: allOrderIds,
          skipped,
          error: "Payment failed, but the basket reservation is still being reconciled. Nothing was charged; retry this checkout before starting another.",
        };
      }
      skipped.push(
        ...order.listing_ids.map((id) => ({
          listingId: id,
          title: titleFor(id),
          reason: `payment failed: ${reason}`,
        }))
      );
    }
    failures.push(reason);
  }

  revalidatePath("/marketplace");
  revalidatePath("/orders");
  for (const item of [...purchased, ...skipped]) {
    revalidatePath(`/listings/${item.listingId}`);
  }

  return {
    orderIds,
    purchased,
    skipped,
    // Only report an error when *nothing* went through; a partial success is
    // reported through `skipped` so the buyer sees exactly what happened.
    error: purchased.length === 0 ? `Payment failed: ${failures[0] ?? "unknown"}` : undefined,
  };
}

function readShipping(formData: FormData): { shipping?: ShippingDetails; error?: string } {
  const isCollection = formData.get("is_collection") === "on";
  if (isCollection) {
    return {
      shipping: {
        name: String(formData.get("ship_name") ?? "").trim() || "Collection",
        line1: "",
        line2: null,
        city: "",
        postcode: "",
        country: "",
        state: null,
        phone: String(formData.get("ship_phone") ?? "").trim() || null,
        isCollection: true,
      },
    };
  }

  const name = String(formData.get("ship_name") ?? "").trim();
  const line1 = String(formData.get("ship_line1") ?? "").trim();
  const city = String(formData.get("ship_city") ?? "").trim();
  const postcode = String(formData.get("ship_postcode") ?? "").trim();
  const country = String(formData.get("ship_country") ?? "").trim();

  if (!name || !line1 || !city || !postcode || !country) {
    return { error: "Add a delivery name, address, city, ZIP code and country." };
  }
  // The address form's own rule for the state and ZIP code, held here too:
  // the page asks for them, and the server does not take its word.
  const state = String(formData.get("ship_state") ?? "").trim() || null;
  const problem = addressProblem({ country, state, postalCode: postcode });
  if (problem) return { error: problem };

  return {
    shipping: {
      name,
      line1,
      line2: String(formData.get("ship_line2") ?? "").trim() || null,
      city,
      postcode,
      country,
      state,
      phone: String(formData.get("ship_phone") ?? "").trim() || null,
      isCollection: false,
    },
  };
}

const SHIPPING_FIELDS = [
  "name", "line1", "line2", "city", "postcode", "country", "state", "phone", "isCollection",
] as const satisfies readonly (keyof ShippingDetails)[];

/** The submitted delivery details are the ones an attempt was started with
 *  (its journalled context; jsonb doesn't keep key order, so field by field). */
function sameShipping(submitted: ShippingDetails | undefined, saved: Json | undefined): boolean {
  if (!submitted || !saved || typeof saved !== "object" || Array.isArray(saved)) return false;
  return SHIPPING_FIELDS.every((field) => (saved[field] ?? null) === (submitted[field] ?? null));
}

export async function checkoutCart(
  _prev: CommerceState,
  formData: FormData
): Promise<CommerceState> {
  const { supabase: reader, user } = await optionalUser();

  const { shipping, error: shippingError } = readShipping(formData);
  if (shippingError) return { error: shippingError };
  // The checkout page always names the parts it shows; a form without them
  // isn't a cart checkout anyone was shown.
  const basket = submittedBasket(formData);
  if (!basket.ids) return { error: basket.error ?? BASKET_CHANGED_MESSAGE };
  const shown = new Set(basket.ids);

  // Second review, findings 8 and 9: a guest's held checkout is reopened by
  // one of its orders, proven by this browser's receipt. Its own parts,
  // details and key are used, whatever the cart holds now.
  let guestLive: LiveGuestAttempt | undefined;
  const guestOrder = user ? null : formData.get("guest_order");
  if (guestOrder !== null) {
    const lookup = await loadGuestCheckoutForOrder(guestOrder);
    if (lookup.state === "ended" && lookup.paid) redirect(`/order-placed?order=${guestOrder}`);
    if (lookup.state !== "live") return { error: CHECKOUT_NOT_REOPENED_MESSAGE };
    guestLive = lookup.attempt;
    if (!sameShipping(shipping, guestLive.resume.shipping) || quoteSelectionDiffers(formData, guestLive.resume.quoteIds)) {
      return { error: GUEST_DETAILS_KEPT_MESSAGE };
    }
  }

  // The rendered form owns this UUID for its whole lifetime. Keep a separate,
  // buyer-scoped digest for finding the durable purchase attempt after a
  // successful response is lost and the cart cookie has already been cleared.
  // The full payment idempotency key below still binds the address and basket.
  //
  // OS-W17 (N85): the page renders the key this browser's checkout reserved
  // under (the checkout-key cookie), so a reload resumes the same attempt.
  // When that attempt is over, or the buyer changes what they're buying or
  // where it goes, the key is rotated below and a new attempt starts.
  let rawKey = String(formData.get("idempotency_key") ?? "");
  if (user && (rawKey.length < 16 || rawKey.length > 200)) {
    return { error: "This checkout request expired. Reload checkout and try again." };
  }
  const browserIdentity = user ? `user:${user.id}` : null;
  let checkoutRequestKey = user ? cartCheckoutRequestKey(user.id, rawKey) : null;
  // OS-W17: "Finish checkout" on an order resumes by that order, because
  // another device has neither this checkout's key cookie nor its cart.
  const resumeOrderId = user && isOrderId(formData.get("order_id")) ? String(formData.get("order_id")) : null;
  let resumingByOrder = false;
  const startNewAttempt = () => {
    rawKey = randomUUID();
    checkoutRequestKey = user ? cartCheckoutRequestKey(user.id, rawKey) : null;
    resumingByOrder = false;
  };
  let cartIds: string[] | undefined;
  /** A by-order resume whose details changed: the released attempt's basket,
   *  which is all the restarted checkout may buy (never this device's other
   *  cart lines, which that checkout was not opened for). */
  let restartBasket: string[] | undefined;
  /** Cart parts left out because the buyer's own other checkout holds them:
   *  the payment step names them, so the buyer confirms knowing what this
   *  payment is for. */
  let heldOut: string[] = [];

  let replay:
    | {
        listingIds: string[];
        idempotencyKey: string;
        overrides: Record<string, number>;
        result: PurchaseBeginResult;
        context: Json;
      }
    | undefined;

  if (user && checkoutRequestKey) {
    const admin = createAdminClient();
    const { data: attempt, error: attemptError } = resumeOrderId
      ? await findOwnCartAttemptForOrder(admin, user.id, resumeOrderId)
      : await admin
          .from("purchase_attempts")
          .select(CART_ATTEMPT_COLUMNS)
          .eq("checkout_request_key", checkoutRequestKey)
          .eq("buyer_id", user.id)
          .maybeSingle();
    if (attempt && resumeOrderId) {
      // The attempt was found by its order and its buyer (ownership); it is
      // bound to its own request key, which purchase_begin checks again.
      resumingByOrder = true;
      if (attempt.checkout_request_key) checkoutRequestKey = attempt.checkout_request_key;
    }

    if (attemptError) {
      reportError("[checkout] durable request lookup failed", {
        buyerId: user.id,
        attemptError,
      });
      return { error: "We couldn't check the existing checkout. Nothing new was charged. Try again." };
    }
    // Review finding 11: "Finish checkout" on an order reopens that checkout
    // or nothing. It never becomes a fresh checkout of this device's cart.
    if (resumeOrderId && !attempt) return { error: CHECKOUT_NOT_REOPENED_MESSAGE };

    if (attempt) {
      const fingerprint = attempt.request_fingerprint;
      const result = attempt.result;
      const listingIds =
        fingerprint && typeof fingerprint === "object" && !Array.isArray(fingerprint) &&
        Array.isArray(fingerprint.ids) && fingerprint.ids.every((id) => typeof id === "string")
          ? fingerprint.ids
          : null;
      const rawOverrides =
        fingerprint && typeof fingerprint === "object" && !Array.isArray(fingerprint) &&
        fingerprint.shipping && typeof fingerprint.shipping === "object" && !Array.isArray(fingerprint.shipping)
          ? fingerprint.shipping
          : null;
      const overrides = rawOverrides
        ? Object.fromEntries(
            Object.entries(rawOverrides).filter(
              (entry): entry is [string, number] =>
                typeof entry[1] === "number" && Number.isInteger(entry[1]) && entry[1] >= 0
            )
          )
        : null;
      const purchaseResult =
        result && typeof result === "object" && !Array.isArray(result) &&
        Array.isArray(result.orders) && Array.isArray(result.skipped)
          ? (result as PurchaseBeginResult)
          : null;
      const context = attempt.checkout_context;

      if (
        !listingIds?.length ||
        !overrides ||
        !purchaseResult ||
        !context ||
        typeof context !== "object" ||
        Array.isArray(context) ||
        context.version !== 1 ||
        !context.shipping ||
        typeof context.shipping !== "object" ||
        Array.isArray(context.shipping) ||
        !context.quoteIds ||
        typeof context.quoteIds !== "object" ||
        Array.isArray(context.quoteIds)
      ) {
        reportError("[checkout] durable request was malformed", {
          buyerId: user.id,
          checkoutRequestKey,
        });
        return { error: "We found this checkout but couldn't safely resume it. Open your orders before trying again." };
      }

      const orderIds = purchaseResult.orders.map((order) => order.order_id);
      if (!orderIds.length) {
        return { error: "This checkout did not reserve an order. Reload your cart to try again." };
      }
      const { data: orders, error: ordersError } = await admin
        .from("orders")
        .select("id, status")
        .eq("buyer_id", user.id)
        .in("id", orderIds);
      if (ordersError || orders?.length !== orderIds.length) {
        reportError("[checkout] durable request order verification failed", {
          buyerId: user.id,
          checkoutRequestKey,
          ordersError,
        });
        return { error: "We found this checkout but couldn't verify every order. Open your orders before trying again." };
      }

      const placedPath = () => {
        const params = new URLSearchParams({ placed: "1" });
        return orderIds.length === 1
          ? `/orders/${orderIds[0]}?${params.toString()}`
          : `/orders?${params.toString()}`;
      };
      if (orders.every((order) => PAYMENT_SETTLED_ORDER_STATUSES.has(order.status))) {
        await forgetCheckoutKey();
        redirect(placedPath());
      }

      if (!orders.some((order) => LIVE_ORDER_STATUSES.includes(order.status))) {
        // Reopening an order that has ended is not a new checkout (finding 11).
        if (resumingByOrder) return { error: CHECKOUT_NOT_REOPENED_MESSAGE };
        // The attempt behind this key is over — lapsed, failed or released —
        // so its parts are back on sale. Replaying it would answer with the
        // dead orders; a new attempt reserves the cart afresh.
        startNewAttempt();
      } else {
        const quoteSelectionChanged = quoteSelectionDiffers(formData, context.quoteIds as Record<string, Json | undefined>);
        // Resumed by order (another device): this page never held the
        // attempt's key, so the details are compared with what the attempt
        // was started with, and its basket is the attempt's, not this
        // device's cart.
        const detailsChanged = resumingByOrder
          ? !sameShipping(shipping, context.shipping)
          : createHash("sha256")
              .update(JSON.stringify([browserIdentity, rawKey, shipping, [...listingIds].sort()]))
              .digest("hex") !== attempt.idempotency_key;
        cartIds = await getCartIds();
        const requested = new Set(listingIds);
        // Walk-through issue 2: parts added beside this live checkout are a
        // checkout of their own. They are bought on their own, and this one
        // is left exactly as it is, finished from the cart. (Removing one of
        // its parts from the cart releases it there.)
        const ownHeld = resumingByOrder ? new Set<string>() : await ownHeldListingIds(admin, user.id);
        // Review finding 10: only parts the page showed. A part added to the
        // cart since (in another tab) is never bought unseen.
        const newParts = resumingByOrder
          ? []
          : cartIds.filter((id) => !requested.has(id) && !ownHeld.has(id) && shown.has(id));

        if (newParts.length) {
          heldOut = cartIds.filter((id) => !newParts.includes(id));
          cartIds = newParts;
          startNewAttempt();
        } else if (quoteSelectionChanged || detailsChanged) {
          // "Edit address" or another service: a changed checkout can never
          // be attached to the existing payment, so the buyer's own hold is
          // released (payment cancelled first) and the checkout restarts
          // with what they asked for now.
          //
          // Restarting from another device: the restarted checkout buys the
          // released attempt's basket and nothing else — what it reserved,
          // never a part it skipped (review finding 10). Its parts are also
          // kept in this device's cart (so a restart that needs fresh rates
          // isn't lost); the cart's other lines are left exactly as they are.
          const admitted = [...new Set(purchaseResult.orders.flatMap((order) => order.listing_ids ?? []))];
          const restarted = resumingByOrder ? cartForRestart(cartIds, admitted) : null;
          if (restarted && "error" in restarted) return { error: restarted.error };
          const release = await releaseCartCheckout(admin, {
            buyerId: user.id,
            idempotencyKey: attempt.idempotency_key,
            orderIds,
          });
          if (release.outcome === "settled") {
            await forgetCheckoutKey();
            redirect(placedPath());
          }
          if (release.outcome === "unresolved") return { error: RELEASE_UNRESOLVED_MESSAGE };
          // The released parts are on sale again, and this page's basket is
          // the live cart once more (a DRVN-shipped line needs fresh rates).
          revalidatePath("/marketplace");
          revalidatePath("/checkout");
          for (const id of listingIds) revalidatePath(`/listings/${id}`);
          if (restarted) {
            restartBasket = admitted;
            await setCartIds(restarted.ids);
          }
          startNewAttempt();
        } else {
          replay = {
            listingIds,
            idempotencyKey: attempt.idempotency_key,
            overrides,
            result: purchaseResult,
            context,
          };
        }
      }
    }
  }

  const requestHeaders = await headers();
  const subject = abuseIdentity(requestHeaders, user?.id);
  if (!(await allowAction(RATE_LIMITS.checkout, subject))) return { error: rateLimitMessage(RATE_LIMITS.checkout) };
  let ids = replay?.listingIds ?? guestLive?.listingIds ?? restartBasket ?? cartIds ?? await getCartIds();
  if (user && !replay && !restartBasket && ids.length) {
    // Walk-through issue 2: a part the buyer's own live checkout holds is
    // finished there, never reserved again by this one.
    const held = await ownHeldListingIds(createAdminClient(), user.id, ids);
    if (held.size) {
      const fresh = ids.filter((id) => !held.has(id));
      if (!fresh.length) {
        const href = await ownHeldCheckoutHref(user.id, ids);
        if (href) redirect(href);
      }
      heldOut = [...held.keys()];
      ids = fresh;
    }
  }
  if (!ids.length) {
    // Back from the payment step, or "Finish checkout" on another device,
    // lands on an empty cart: carry on with the buyer's own held checkout
    // (walk-through issue 2). With none to open, say what holds the parts.
    if (user) {
      const held = await ownHeldCheckoutHref(user.id);
      if (held) redirect(held);
      if ((await ownHeldListingIds(createAdminClient(), user.id)).size) return { error: OWN_HOLD_MESSAGE };
    }
    return { error: "Your cart is empty." };
  }

  // Guest checkout: the email is the only extra thing asked for, and it's the
  // address the receipt and dispatch notices have to go to anyway. It resolves
  // to a real (passwordless, unclaimed) account, so the order is an ordinary
  // order — same RLS, same disputes, same payouts — rather than a second class
  // of record the rest of the system has to special-case.
  let buyerId = user?.id ?? null;
  let guestEmail: string | null = null;

  if (!buyerId) {
    const email = String(formData.get("email") ?? "").trim();
    if (!email) return { error: "Add an email so we can send your order confirmation." };
    if (!isPlausibleEmail(email)) return { error: "That email doesn't look right." };
    // R69-age: asked before any account is made or emailed, and checked
    // here, so a post that skips the box creates nothing.
    if (!ageConfirmedIn(formData)) return { error: AGE_CONFIRMATION_REQUIRED };

    const { buyer, error: buyerError } = await resolveGuestBuyer(email, guestLive?.buyerId);
    if (buyerError || !buyer) return { error: buyerError ?? "We couldn't set up your order." };

    buyerId = buyer.id;
    guestEmail = email;
    if (!(await recordAgeConfirmation(buyer.id, "guest_checkout"))) {
      return { error: "We couldn't start that purchase. Nothing was charged." };
    }

    // The delivery name never becomes the account's name: the order is
    // labelled "Guest buyer", and the seller of a paid order reads the name
    // with the rest of the delivery details (Round 9).
  }

  // Carried on the form so a double-submitted checkout replays the first
  // result instead of creating a second set of orders.
  const effectiveBrowserIdentity = browserIdentity ?? await guestCheckoutIdentity();
  let effectiveRawKey = rawKey || randomUUID();
  // A guest's key digests the cart as it stands, so a retry after its parts
  // were reserved (no longer eligible to anyone) still finds its attempt.
  const cartKeyIds = ids;
  const guestKeyFor = (key: string, keyIds: string[] = cartKeyIds) => createHash("sha256")
    .update(JSON.stringify([effectiveBrowserIdentity, key, shipping, [...keyIds].sort()]))
    .digest("hex");
  let idempotencyKey = replay?.idempotencyKey ?? guestLive?.idempotencyKey ?? guestKeyFor(effectiveRawKey);
  let guestResume: FulfillmentPlan | undefined;
  /** The parts a resumed guest attempt holds: the only ones to admit again. */
  let guestReserved: string[] | undefined;
  if (!user && !replay && buyerId) {
    // OS-W17 (N85): a guest's key now survives a reload too. An attempt that
    // is over (lapsed or failed) would answer with dead orders, so a new
    // attempt starts instead; a live one resumes with the fulfilment it
    // froze, never a re-plan of its now-reserved lines.
    const guestAttempt = await recoverGuestAttempt(createAdminClient(), {
      idempotencyKey,
      buyerId,
      isCollection: shipping?.isCollection ?? false,
    });
    if (guestAttempt.state === "error") return { error: guestAttempt.error };
    // It ended between the two reads: reopened or nothing, never a new one.
    if (guestLive && guestAttempt.state !== "resume") return { error: CHECKOUT_NOT_REOPENED_MESSAGE };
    if (guestAttempt.state === "over") {
      effectiveRawKey = randomUUID();
      idempotencyKey = guestKeyFor(effectiveRawKey);
    }
    if (guestAttempt.state === "resume") {
      guestResume = guestAttempt.plan;
      guestReserved = guestAttempt.reservedIds;
      // The attempt's own basket, exactly as it was asked for.
      ids = guestAttempt.listingIds;
    }
  }

  // Review finding 9: a fresh checkout buys the basket's eligible parts —
  // the same set the page's summary showed and the shipping quotes rated —
  // and only those the page showed (finding 10). A displayed part that has
  // since stopped qualifying is named as left out before payment.
  let excluded: string[] = [];
  let eligibleRows: CheckoutListing[] = [];
  if (!replay && !guestResume) {
    let eligible: CheckoutListing[];
    try {
      ({ eligible } = await readCheckoutListings(reader, ids, buyerId));
    } catch (eligibilityError) {
      reportError("[checkout] basket eligibility unreadable", { eligibilityError });
      return { error: BASKET_UNREADABLE_MESSAGE };
    }
    eligibleRows = eligible.filter((listing) => shown.has(listing.id));
    // A part another checkout is holding past its time is given back now, so
    // this one can reserve it (the jobs that do it otherwise run every few
    // minutes). Its state is then read again: that buyer may have paid.
    const lapsed = eligibleRows.filter((listing) => holdLapsed(listing)).map((listing) => listing.id);
    if (lapsed.length) {
      const { held } = await releaseLapsedHolds(createAdminClient(), { listingIds: lapsed, buyerId });
      try {
        ({ eligible } = await readCheckoutListings(reader, eligibleRows.map((listing) => listing.id), buyerId));
      } catch (eligibilityError) {
        reportError("[checkout] basket eligibility unreadable", { eligibilityError });
        return { error: BASKET_UNREADABLE_MESSAGE };
      }
      eligibleRows = eligible.filter((listing) => !held.includes(listing.id));
      if (!eligibleRows.length && held.length) return { error: `${STILL_HELD} Nothing was charged.` };
    }
    const buying = new Set(eligibleRows.map((listing) => listing.id));
    excluded = ids.filter((id) => !buying.has(id) && shown.has(id));
    if (!eligibleRows.length) {
      return { error: BASKET_CHANGED_MESSAGE };
    }
    ids = eligibleRows.map((listing) => listing.id);
    // A member's key digests the basket reserved (the restart check compares
    // it with the attempt's own fingerprint).
    if (user) idempotencyKey = guestKeyFor(effectiveRawKey, ids);
  }

  // Fulfillment plan (0053, §14/§15): pickup eligibility and DRVN-Shipping
  // amounts are validated server-side — the checkbox and the rate picker are
  // requests, not facts.
  let plan: FulfillmentPlan;
  let checkoutContext: Json | undefined;
  if (replay) {
    // The first attempt already froze its quotes and shipping destination.
    // Reuse only its database fingerprint; never re-rate a now-reserved line
    // or rewrite the already-frozen order details during recovery.
    plan = { overrides: replay.overrides, quotes: new Map() };
    checkoutContext = replay.context;
  } else if (guestResume) {
    // The same for a guest: the attempt's own overrides, and the quotes it
    // was started with (the guest freeze replays exactly, never re-rates).
    plan = guestResume;
  } else {
    const quoteIds: Record<string, string> = {};
    for (const id of ids) {
      const value = formData.get(`quote_${id}`);
      if (typeof value === "string" && value) quoteIds[id] = value;
    }
    const destinationHash = shipping
      ? hashDestination({
          line1: shipping.line1,
          city: shipping.city,
          postcode: shipping.postcode,
          country: shipping.country,
        })
      : "";
    const { plan: planned, error: planError } = await planCartFulfillment(createAdminClient(), {
      listings: eligibleRows,
      isCollection: shipping?.isCollection ?? false,
      quoteIds,
      buyerId,
      destinationHash,
    });
    if (planError || !planned) return { error: planError ?? "Couldn't verify delivery options." };
    plan = planned;
    // A guest's is kept too, so their checkout reopens with its own details
    // (second review, finding 8). It has no request key, so the member
    // recovery never finds it.
    if (shipping) {
      checkoutContext = {
        version: 1,
        shipping,
        destinationHash,
        quoteIds: Object.fromEntries(
          [...planned.quotes.entries()].map(([listingId, quote]) => [listingId, quote.id])
        ),
      };
    }
  }

  // N89 (OS-W31): a guest's holds are admitted first, atomically capped at
  // 2 live per device and per network and 1 per listing (guest_hold_admit,
  // 20261107220800). Nothing is reserved without an admission. Admissions
  // belong to this request (its idempotency key), and purchase_begin binds
  // them to its orders in the same transaction (20261108130000). A resumed
  // attempt asks only for the parts it holds: one it skipped may be another
  // guest's by now, and is no part of this checkout.
  let guestHolds = false;
  if (guestEmail) {
    const admitted = await admitGuestHolds(createAdminClient(), {
      device: effectiveBrowserIdentity,
      network: subject,
      listingIds: guestReserved ?? ids,
      buyerId,
      request: idempotencyKey,
    });
    if ("error" in admitted) return { error: admitted.error };
    guestHolds = true;
  }

  // The visitor's own client, read before any guest account was resolved: a
  // guest stays anonymous for every title they are shown.
  const outcome = await purchaseListings(buyerId, ids, reader, {
    useSavedCustomer: Boolean(user),
    idempotencyKey,
    checkoutRequestKey: checkoutRequestKey ?? undefined,
    checkoutContext,
    shipping: replay ? undefined : shipping,
    fulfillment: plan,
    excluded,
  });

  // Nothing reserved: give back this request's own unbound admissions (a
  // no-op once purchase_begin has committed, which settles them itself).
  // Bound admissions, and other requests' admissions, are never touched.
  if (guestHolds && !outcome.orderIds.length) await releaseGuestHolds(createAdminClient(), idempotencyKey);

  // Whatever happens next — an inline confirmation or a Stripe redirect — the
  // guest has no session, so this browser needs a receipt saying which orders
  // are its own. Order ids only, HMAC-signed: it can never be widened into
  // "read this account".
  if (guestEmail && outcome.orderIds.length) {
    await setGuestReceipt(outcome.orderIds);
  }

  // Clear only what was actually bought — the old code emptied the whole cart
  // regardless, losing items that were never purchased.
  if (outcome.purchased.length) {
    await removeCartIds(outcome.purchased.map((p) => p.listingId));
  }

  // A by-order restart that reserved its replacement: from here on the
  // replacement is the checkout to recover, whatever happens next. Its key is
  // remembered and the page moves to its order, so a reload or a retry
  // resumes the pending replacement instead of the released order (whose
  // parts the replacement now holds). A payment-step failure (a shipping
  // freeze, a reconciliation) says so on that page.
  const replacementOrderId = restartBasket && !outcome.purchased.length ? outcome.orderIds[0] : undefined;
  if (replacementOrderId) {
    await rememberCheckoutKey(effectiveRawKey);
    const params = new URLSearchParams({ order: replacementOrderId });
    if (!outcome.payment) params.set("resume", "incomplete");
    redirect(`/checkout?${params.toString()}`);
  }

  // Second review, finding 5: the parts are held but the payment can't be
  // shown for what it is. That same checkout is reopened, to be read again.
  if (outcome.unverified) {
    if (!resumingByOrder) await rememberCheckoutKey(effectiveRawKey);
    const params = new URLSearchParams({ [user ? "order" : "guestOrder"]: outcome.orderIds[0], resume: "incomplete" });
    redirect(`/checkout?${params.toString()}`);
  }

  // Async processor: hand the client secret back so the form can swap to the
  // Payment Element confirmation step. The cart stays intact until the money
  // is actually confirmed (the return route clears it).
  if (outcome.payment) {
    // OS-W17 (N85): the basket is reserved under this key; a reload renders
    // it back and resumes this payment instead of starting a second one.
    // A checkout resumed by its order has no key on this device (the page
    // keeps resuming it by order), so nothing is remembered for it. (A
    // restarted one was handled above.)
    if (!resumingByOrder) await rememberCheckoutKey(effectiveRawKey);
    if (user && heldOut.length && outcome.payment.breakdown) {
      // Review finding 1: only parts the buyer's own live checkout really
      // holds are named, by the title their order item froze. A cart line
      // the earlier checkout skipped (paused since, say) is in no order and
      // is not described as held; a live listing title is never read here.
      const held = await ownHeldListingIds(createAdminClient(), user.id, heldOut);
      const titles = heldOut.filter((id) => held.has(id)).map((id) => held.get(id) ?? null);
      if (titles.length) {
        return { payment: { ...outcome.payment, breakdown: { ...outcome.payment.breakdown, held: [describeParts(titles)] } } };
      }
    }
    return { payment: outcome.payment };
  }

  // Walk-through issue 2: every part is held by the buyer's own unfinished
  // checkout. That checkout is the one to carry on with, by its order.
  if (user && outcome.error === OWN_HOLD_MESSAGE && !outcome.orderIds.length) {
    const held = await ownHeldCheckoutHref(user.id, ids);
    if (held) redirect(held);
  }

  if (!outcome.purchased.length) {
    // Orders that exist without a settled outcome (processing, or a payment
    // still being reconciled) are retried under the same key. A key whose
    // attempt has ended is rotated on the next submit, so it can stay.
    if (outcome.orderIds.length && !resumingByOrder) await rememberCheckoutKey(effectiveRawKey);
    return { error: outcome.error ?? "Nothing could be purchased." };
  }
  await forgetCheckoutKey();

  const params = new URLSearchParams({ placed: "1" });
  if (outcome.skipped.length) {
    params.set(
      "skipped",
      describeParts(outcome.skipped.map((s) => s.title)).slice(0, 300)
    );
  }

  // A guest has no session, so /orders would bounce them to /login the moment
  // their money went through. They get the public confirmation instead, plus
  // an emailed link that signs them in and doubles as the account claim.
  if (guestEmail) {
    params.set("order", outcome.orderIds[0]);
    await sendOrderAccessLink(
      guestEmail,
      outcome.orderIds.length === 1 ? `/orders/${outcome.orderIds[0]}` : "/orders"
    );
    redirect(`/order-placed?${params.toString()}`);
  }

  if (outcome.orderIds.length === 1) {
    redirect(`/orders/${outcome.orderIds[0]}?${params.toString()}`);
  }
  redirect(`/orders?${params.toString()}`);
}

/**
 * Second review, finding 8: a guest's "Start again". Lets their held checkout
 * go (its payment cancelled first, under the same rule as "Let it go"), keeps
 * its parts in the cart, and goes back there to check out afresh.
 */
export async function startGuestCheckoutAgain(orderId: string): Promise<CommerceState> {
  const { user } = await optionalUser();
  if (user) return { error: CHECKOUT_NOT_REOPENED_MESSAGE };
  const lookup = await loadGuestCheckoutForOrder(orderId);
  if (lookup.state === "ended") redirect(lookup.paid ? `/order-placed?order=${orderId}` : "/cart");
  if (lookup.state !== "live") return { error: CHECKOUT_NOT_REOPENED_MESSAGE };
  const { buyerId, idempotencyKey, orderIds, listingIds } = lookup.attempt;
  const restarted = cartForRestart(await getCartIds(), listingIds);
  if ("error" in restarted) return { error: restarted.error };
  const release = await releaseCartCheckout(createAdminClient(), { buyerId, idempotencyKey, orderIds });
  if (release.outcome === "settled") redirect(`/order-placed?order=${orderId}`);
  if (release.outcome === "unresolved") return { error: RELEASE_UNRESOLVED_MESSAGE };
  await setCartIds(restarted.ids);
  await forgetCheckoutKey();
  revalidatePath("/marketplace");
  for (const id of listingIds) revalidatePath(`/listings/${id}`);
  redirect("/cart");
}

export async function completeReservedOrder(
  _prev: CommerceState,
  formData: FormData
): Promise<CommerceState> {
  const { user } = await requireUser();
  const admin = createAdminClient();

  const orderId = String(formData.get("order_id") ?? "");
  if (!orderId) return { error: "Missing order." };

  const { data: order, error: orderReadError } = await admin
    .from("orders")
    .select("id, buyer_id, seller_id, status, total_cents, currency, origin_offer_id")
    .eq("id", orderId)
    .maybeSingle();

  if (orderReadError) return { error: "We couldn't load this order. Try again." };
  if (!order) return { error: "Order not found." };
  if (order.buyer_id !== user.id) return { error: "That isn't your order." };
  if (!order.origin_offer_id) return { error: "This checkout link is no longer valid." };
  // A successful request can reach the browser after its response was lost.
  // Return the durable state without asking the provider to create again.
  if (["paid", "shipped", "delivered", "completed"].includes(order.status)) {
    redirect(`/orders/${orderId}`);
  }
  if (order.status !== "pending") {
    return {
      // A lapsed 24-hour hold ends as payment_failed (finish_reservation_expiry),
      // not cancelled. Review finding 14: either way its hold ended; whether
      // the part is on sale again is not this offer's to say.
      error:
        order.status === "cancelled"
          ? "This offer lapsed and its hold ended."
          : order.status === "payment_failed"
            ? "This offer's checkout ended without payment, and its hold ended."
            : "This order has already been settled.",
    };
  }

  const { shipping, error: shippingError } = readShipping(formData);
  if (shippingError) return { error: shippingError };

  // The database freezes this snapshot in the same lock which re-checks the
  // accepted offer and reservation. A lost response can replay the exact
  // address; a changed address cannot be attached to an existing payment.
  const { data: frozenOrder, error: shippingWriteError } = await admin.rpc(
    "freeze_accepted_offer_checkout",
    { p_order: orderId, p_actor: user.id, p_shipping: shipping as unknown as Json }
  );
  if (shippingWriteError) {
    // Collecting takes shipping off; an offer that only reached the minimum
    // charge with shipping can't then be paid by card.
    if (shippingWriteError.code === CHARGE_OUT_OF_BOUNDS_CODE) {
      return { error: "Without shipping this order comes to less than $0.50, which a card can't be charged. Choose delivery instead." };
    }
    reportError("[commerce] accepted-offer delivery write failed", { orderId, shippingWriteError });
    return { error: "Delivery details could not be confirmed. Check this order before trying again." };
  }
  const freezeResult = frozenOrder as { ok?: boolean; reason?: string; total_cents?: number } | null;
  if (!freezeResult?.ok) {
    const { data: currentOrder } = await admin
      .from("orders")
      .select("status")
      .eq("id", orderId)
      .maybeSingle();
    if (currentOrder && ["paid", "shipped", "delivered", "completed"].includes(currentOrder.status)) {
      redirect(`/orders/${orderId}`);
    }
    return { error: freezeResult?.reason ?? "This order changed before checkout. Check the order before trying again." };
  }
  // The freeze prices the order for the buyer's choice (a collected order
  // charges no shipping), so the amount read before it may be stale. The
  // payment is for what the freeze returned, never the earlier read.
  const totalCents = freezeResult.total_cents;
  if (typeof totalCents !== "number" || !Number.isInteger(totalCents) || totalCents <= 0) {
    reportError("[commerce] accepted-offer freeze returned no total", { orderId });
    return { error: "This order changed before checkout. Check the order before trying again." };
  }

  // A failed read throws rather than passing for "no saved customer". Nothing
  // has been sent to the provider yet, so the buyer can simply retry.
  let customerId: string | null;
  try {
    customerId = await getStripeCustomerId(user.id);
  } catch (customerError) {
    reportError("[commerce] saved customer lookup failed", { orderId, customerError });
    return { error: "We couldn't start the payment. Nothing was charged — try again." };
  }

  const provider = getPaymentProvider();
  // Diagnostics identity (0039) — offer-completion orders get one too.
  await bindCheckoutAnalytics([orderId]);
  const payment = await provider.createPayment({
    orderId,
    buyerId: user.id,
    sellerId: order.seller_id ?? "",
    totalCents,
    currency: order.currency,
    idempotencyKey: `order:${orderId}`,
    customerId,
  });

  // Async processor: the buyer confirms in the browser; the webhook settles.
  if (payment.status === "requires_action") {
    const { data: stampedPayment, error: paymentWriteError } = await admin
      .from("payments")
      .update({ provider: provider.name, provider_reference: payment.reference })
      .eq("order_id", orderId)
      .select("id")
      .maybeSingle();
    if (paymentWriteError || !stampedPayment) {
      reportError("[commerce] accepted-offer payment reference write failed", {
        orderId,
        paymentWriteError,
      });
      return { error: "Payment setup is being reconciled. Check this order before trying again." };
    }
    return { payment: { clientSecret: payment.clientSecret, orderIds: [orderId], amountCents: totalCents } };
  }

  if (payment.status === "processing") return { error: "Your payment is processing. Check this order before trying again." };
  if (payment.status === "unknown") return { error: payment.reason };

  const { data: result, error: finalizeError } = await admin.rpc("purchase_finalize", {
    p_order_id: orderId,
    p_success: payment.status === "succeeded",
    p_provider: provider.name,
    p_reference: payment.status === "succeeded" ? payment.reference : null,
    p_failure_reason: payment.status === "failed" ? payment.reason : null,
  });

  revalidatePath("/orders");
  revalidatePath(`/orders/${orderId}`);

  if (finalizeError) {
    reportError("[commerce] accepted-offer finalize failed", { orderId, finalizeError });
    if (payment.status === "succeeded") {
      const { data: currentOrder } = await admin
        .from("orders")
        .select("status")
        .eq("id", orderId)
        .maybeSingle();
      if (currentOrder && ["paid", "shipped", "delivered", "completed"].includes(currentOrder.status)) {
        redirect(`/orders/${orderId}`);
      }
      return { error: "Payment was received and this order is being reconciled. Don't pay again." };
    }
    return { error: "Payment failed, but the reservation could not be released yet. Check this order before trying again." };
  }

  if (payment.status !== "succeeded") {
    return { error: `Payment failed: ${payment.status === "failed" ? payment.reason : "unknown"}` };
  }
  // purchase_finalize refuses anything already settled, so a replayed submit
  // reports the truth rather than pretending to charge twice.
  if (result && typeof result === "object" && "applied" in result && result.applied === false) {
    redirect(`/orders/${orderId}`);
  }
  redirect(`/orders/${orderId}?placed=1`);
}
