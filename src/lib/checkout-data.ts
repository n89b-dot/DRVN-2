import type { ShippingDetails } from "@/features/commerce/action-types";
import type { Json } from "@/lib/database.types";
import { getCartIds, MAX_CART_ITEMS } from "@/lib/cart";
import { cartCheckoutRequestKey } from "@/lib/checkout-key";
import { holdLapsed, statusNow } from "@/lib/checkout-hold";
import { readGuestReceiptForOrder, readGuestReceipts } from "@/lib/guest-checkout";
import { sellersNotTakingPayment } from "@/lib/payments/connect";
import { platformFeeCents } from "@/lib/payments/fee";
import { sameOrders } from "@/lib/same-orders";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Shared cart summary loader — the cart page (P20) and the checkout page
 * (P21) render the same lines and totals, so they read from one place and
 * cannot drift apart.
 */
export type CartLine = {
  id: string;
  title: string;
  priceCents: number;
  shippingCents: number;
  sellerId: string;
  sellerName: string;
  coverUrl: string | null;
  allowsCollection: boolean;
};

export type CartSummary = {
  lines: CartLine[];
  unavailable: { id: string; title: string }[];
  goodsCents: number;
  shippingCents: number;
  totalCents: number;
  feeCents: number;
  sellerCount: number;
  allowsCollection: boolean;
  /** Some buyable lines allow collection and some don't — the checkout's one
   *  is_collection flag can't represent both, so the option gets dropped for
   *  the whole basket. Surfaced so that isn't silent. */
  mixedFulfilment: boolean;
  /** DRVN-Shipping lines (0053): rated at checkout, so their shipping isn't
   *  in shippingCents until the buyer picks a service. */
  drvnLines: { id: string; title: string }[];
};

/**
 * The basket of a checkout that is *already paying*.
 *
 * Submitting the shipping step calls `purchase_begin`, which flips each
 * listing active → reserved to claim it. A server action re-renders the route
 * it ran on, so the checkout page immediately re-read a cart whose lines were
 * no longer `active` — saw nothing buyable, and redirected to /cart with the
 * Payment Element half-rendered and the money in flight. For a guest it was
 * worse: RLS hides reserved listings from anon, so their own basket read as
 * deleted.
 *
 * The orders are the truth once they exist, so this reads them back. Scoped
 * strictly: a signed-in buyer sees their own pending orders, a guest sees only
 * the ones named in their HMAC-signed checkout receipt.
 */
export async function loadInFlightCheckout(
  userId: string | null,
  /** Review finding 10: exactly one checkout attempt's orders. Its basket
   *  and totals are those orders' and nothing else's, so two unfinished
   *  checkouts are never added together. A member's must be theirs; a
   *  guest's must be exactly one of this browser's signed receipts. */
  onlyOrderIds: string[],
  /** The parts that checkout reserved: each must be read back. */
  listingIds: string[] = []
): Promise<CartSummary | null> {
  const wanted = [...new Set(onlyOrderIds)];
  if (!wanted.length) return null;
  if (!userId) {
    if (!sameOrders((await readGuestReceiptForOrder(wanted[0])) ?? [], wanted)) return null;
  }

  const admin = createAdminClient({ signPhotos: true }); // N455: shows listing photos
  // Cart orders only: an accepted offer's pending order is finished on its
  // own page (/orders/<id>/checkout), never folded into a cart checkout.
  let query = admin
    .from("orders")
    .select("id, subtotal_cents, shipping_cents, total_cents, platform_fee_cents, seller_id")
    .in("id", wanted)
    .in("status", ["pending", "requires_action"])
    .is("origin_offer_id", null);
  if (userId) query = query.eq("buyer_id", userId);

  const { data: orders, error: ordersError } = await query;
  // Every order of the attempt, or none of it: a part-read attempt would
  // show a basket and total that isn't the one being paid for.
  if (ordersError || orders?.length !== wanted.length) return null;

  const { data: items, error: itemsError } = await admin
    .from("order_items")
    .select("id, order_id, listing_id, title, price_cents, shipping_cents")
    .in("order_id", orders.map((o) => o.id));
  if (itemsError || !items?.length) return null;
  // Second review, finding 5: a basket with a line missing isn't the one
  // being paid for.
  if (!orders.every((order) => orderLinesAddUp(order, items.filter((item) => item.order_id === order.id)))) return null;
  if (!listingIds.every((id) => items.some((item) => item.listing_id === id))) return null;

  const itemListingIds = (items ?? [])
    .map((i) => i.listing_id)
    .filter((id): id is string => Boolean(id));
  const [{ data: images }, { data: sellers }] = await Promise.all([
    itemListingIds.length
      ? admin
          .from("listing_images")
          .select("listing_id, url, position")
          .in("listing_id", itemListingIds)
          .order("position")
      : Promise.resolve({ data: [] }),
    admin
      .from("profiles")
      .select("id, display_name, username")
      .in("id", [...new Set(orders.map((o) => o.seller_id).filter((id): id is string => Boolean(id)))]),
  ]);

  const cover = new Map<string, string>();
  for (const img of images ?? []) {
    if (!cover.has(img.listing_id)) cover.set(img.listing_id, img.url);
  }
  const sellerFor = (orderId: string) => {
    const sellerId = orders.find((o) => o.id === orderId)?.seller_id ?? null;
    const seller = (sellers ?? []).find((s) => s.id === sellerId);
    return {
      id: sellerId ?? "",
      name: seller?.display_name ?? (seller?.username ? `@${seller.username}` : "Seller"),
    };
  };

  const goodsCents = orders.reduce((sum, o) => sum + o.subtotal_cents, 0);
  const shippingCents = orders.reduce((sum, o) => sum + o.shipping_cents, 0);

  return {
    lines: items.map((item) => {
      const seller = sellerFor(item.order_id);
      return {
        id: item.listing_id ?? item.id,
        title: item.title ?? "Part",
        priceCents: item.price_cents,
        shippingCents: item.shipping_cents ?? 0,
        sellerId: seller.id,
        sellerName: seller.name,
        coverUrl: item.listing_id ? (cover.get(item.listing_id) ?? null) : null,
        // Fulfilment was already decided when the order was created.
        allowsCollection: false,
      };
    }),
    unavailable: [],
    goodsCents,
    shippingCents,
    totalCents: orders.reduce((sum, o) => sum + o.total_cents, 0),
    // These orders exist, so the fee is no longer an estimate — read the
    // figure purchase_begin actually charged rather than recomputing it.
    feeCents: orders.reduce((sum, o) => sum + (o.platform_fee_cents ?? 0), 0),
    sellerCount: new Set(orders.map((o) => o.seller_id)).size,
    allowsCollection: false,
    mixedFulfilment: false,
    // In-flight orders were already rated; their shipping is in the totals.
    drvnLines: [],
  };
}

/** An order's lines come to the order's own figures. */
export function orderLinesAddUp(
  order: { subtotal_cents: number; shipping_cents: number; total_cents: number },
  lines: { price_cents: number; shipping_cents: number | null }[]
): boolean {
  return (
    lines.length > 0 &&
    lines.reduce((sum, line) => sum + line.price_cents, 0) === order.subtotal_cents &&
    lines.reduce((sum, line) => sum + (line.shipping_cents ?? 0), 0) === order.shipping_cents &&
    order.subtotal_cents + order.shipping_cents === order.total_cents
  );
}

/**
 * OS-W17 (N85): what a buyer's in-flight checkout was started
 * with, so a reload can show the same delivery details and resume the same
 * payment with one press. Null when there's nothing live to resume.
 */
export type CheckoutResume = {
  shipping: ShippingDetails;
  /** listing id → the server-held shipping quote the attempt froze. */
  quoteIds: Record<string, string>;
};

/** One live cart checkout attempt: its orders, and what it was started with. */
export type LiveCartAttempt = {
  orderIds: string[];
  /** The parts those orders reserved. */
  listingIds: string[];
  resume: CheckoutResume;
};

/** A guest's live checkout, proven by this browser's receipt for it. */
export type LiveGuestAttempt = LiveCartAttempt & { buyerId: string; idempotencyKey: string };

/**
 * Review finding 11: what looking up a checkout attempt found. `missing`: no
 * attempt (nothing to resume). `ended`: every order of it is over (`paid`:
 * because all of them were paid). `error`: a failed read, a malformed attempt, or one that is part live and part
 * over — nothing safe to resume, and nothing to redirect to either.
 */
export type AttemptLookup<Attempt = LiveCartAttempt> =
  | { state: "live"; attempt: Attempt }
  | { state: "missing" }
  | { state: "ended"; paid?: true }
  | { state: "error" };

/** The signed-in buyer's checkout this browser started (its remembered key). */
export async function loadCheckoutResume(userId: string | null, rawKey: string | null): Promise<AttemptLookup> {
  if (!userId || !rawKey) return { state: "missing" };
  const admin = createAdminClient();
  const { data: attempt, error } = await admin
    .from("purchase_attempts")
    .select("checkout_context, result")
    .eq("checkout_request_key", cartCheckoutRequestKey(userId, rawKey))
    .eq("buyer_id", userId)
    .maybeSingle();
  if (error) return { state: "error" };
  if (!attempt) return { state: "missing" };
  return liveResume(admin, userId, attempt);
}

const ORDER_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** An order id as a URL or form carries it (anything else is ignored). */
export function isOrderId(value: unknown): value is string {
  return typeof value === "string" && ORDER_ID_PATTERN.test(value);
}

/** The columns a cart checkout attempt is resumed from. */
export const CART_ATTEMPT_COLUMNS =
  "idempotency_key, request_fingerprint, result, checkout_context, checkout_request_key" as const;

/**
 * OS-W17: the signed-in buyer's own cart checkout attempt that reserved
 * `orderId`. "Finish checkout" on an order carries the order, because another
 * device has neither the checkout-key cookie nor the cart. Ownership is the
 * attempt's buyer; only a cart checkout (one bound to a request key) is
 * found, so an accepted offer's order never resumes here.
 */
export async function findOwnCartAttemptForOrder(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  orderId: string
) {
  return admin
    .from("purchase_attempts")
    .select(CART_ATTEMPT_COLUMNS)
    .eq("buyer_id", userId)
    .not("checkout_request_key", "is", null)
    .contains("result", { orders: [{ order_id: orderId }] })
    .maybeSingle();
}

/** OS-W17: what "Finish checkout" on `orderId` resumes on this device — its
 *  attempt's live orders and the details it was started with. Null when the
 *  order isn't the buyer's, isn't a cart checkout, or is no longer live. */
export async function loadCheckoutResumeForOrder(userId: string | null, orderId: string | null): Promise<AttemptLookup> {
  if (!userId || !isOrderId(orderId)) return { state: "missing" };
  const admin = createAdminClient();
  const { data: attempt, error } = await findOwnCartAttemptForOrder(admin, userId, orderId);
  if (error) return { state: "error" };
  if (!attempt) return { state: "missing" };
  return liveResume(admin, userId, attempt);
}

/**
 * Second review, findings 8 and 9: the guest checkout `orderId` belongs to.
 * This browser's signed receipt is checked before anything is read, and the
 * attempt must be the receipt's whole checkout: the same orders, one buyer,
 * all live, none an accepted offer. The order id only selects.
 */
export async function loadGuestCheckoutForOrder(orderId: unknown): Promise<AttemptLookup<LiveGuestAttempt>> {
  if (!isOrderId(orderId)) return { state: "missing" };
  const receipt = await readGuestReceiptForOrder(orderId);
  if (!receipt) return { state: "missing" };
  const admin = createAdminClient();
  const { data: order, error: orderError } = await admin.from("orders").select("buyer_id").eq("id", orderId).maybeSingle();
  if (orderError) return { state: "error" };
  if (!order?.buyer_id) return { state: "missing" };
  const { data: attempt, error } = await admin
    .from("purchase_attempts")
    .select("idempotency_key, result, checkout_context")
    .eq("buyer_id", order.buyer_id)
    // A member's checkout has a request key, and is reopened signed in.
    .is("checkout_request_key", null)
    .contains("result", { orders: [{ order_id: orderId }] })
    .maybeSingle();
  if (error) return { state: "error" };
  if (!attempt) return { state: "missing" };
  const lookup = await liveResume(admin, order.buyer_id, attempt);
  if (lookup.state !== "live") return lookup;
  if (!sameOrders(lookup.attempt.orderIds, receipt)) return { state: "error" };
  return {
    state: "live",
    attempt: { ...lookup.attempt, buyerId: order.buyer_id, idempotencyKey: attempt.idempotency_key },
  };
}

const LIVE_ORDER_STATUSES = ["pending", "requires_action"];
const UNPAID_ENDINGS = ["payment_failed", "cancelled"];

async function liveResume(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  attempt: { checkout_context: Json | null; result: Json }
): Promise<AttemptLookup> {
  const context = attempt.checkout_context;
  if (!context || typeof context !== "object" || Array.isArray(context) || context.version !== 1) return { state: "error" };
  const shipping = context.shipping;
  const quotes = context.quoteIds;
  if (!shipping || typeof shipping !== "object" || Array.isArray(shipping)) return { state: "error" };
  if (!quotes || typeof quotes !== "object" || Array.isArray(quotes)) return { state: "error" };
  const text = (value: unknown) => (typeof value === "string" ? value : null);
  const resumeShipping: ShippingDetails = {
    name: text(shipping.name) ?? "",
    line1: text(shipping.line1) ?? "",
    line2: text(shipping.line2),
    city: text(shipping.city) ?? "",
    postcode: text(shipping.postcode) ?? "",
    country: text(shipping.country) ?? "",
    state: text(shipping.state),
    phone: text(shipping.phone),
    isCollection: shipping.isCollection === true,
  };
  const quoteIds = Object.fromEntries(
    Object.entries(quotes).filter((entry): entry is [string, string] => typeof entry[1] === "string")
  );

  const result = attempt.result;
  const reserved =
    result && typeof result === "object" && !Array.isArray(result) && Array.isArray(result.orders)
      ? result.orders.flatMap((order) =>
          order && typeof order === "object" && !Array.isArray(order) && typeof order.order_id === "string"
            ? [{ orderId: order.order_id, listingIds: Array.isArray(order.listing_ids) ? order.listing_ids : [] }]
            : []
        )
      : [];
  const orderIds = reserved.map((order) => order.orderId);
  const listingIds = reserved.flatMap((order) => order.listingIds).filter((id): id is string => typeof id === "string");
  const ids = [...new Set(orderIds)];
  if (!ids.length || ids.length !== orderIds.length) return { state: "error" };
  // Review finding 10: the whole attempt, checked together. Every order must
  // be the buyer's own cart order; all live resumes it, all over has ended,
  // anything else is not safe to resume.
  const { data: orders, error } = await admin
    .from("orders")
    .select("id, status, origin_offer_id")
    .eq("buyer_id", userId)
    .in("id", ids);
  if (error || !Array.isArray(orders) || orders.length !== ids.length) return { state: "error" };
  if (orders.some((order) => order.origin_offer_id !== null)) return { state: "error" };
  const live = orders.filter((order) => LIVE_ORDER_STATUSES.includes(order.status));
  if (!live.length) {
    return orders.some((order) => UNPAID_ENDINGS.includes(order.status)) ? { state: "ended" } : { state: "ended", paid: true };
  }
  if (live.length !== ids.length) return { state: "error" };
  return { state: "live", attempt: { orderIds: ids, listingIds, resume: { shipping: resumeShipping, quoteIds } } };
}

/**
 * Review finding 12: a part the buyer's own unfinished order holds. A `cart`
 * hold is a cart checkout (finished at checkout, or let go); an `offer` hold
 * is an accepted offer — a separate agreement, finished on its own page and
 * never released by the cart.
 */
export type CheckoutHold = {
  kind: "cart" | "offer";
  orderId: string;
  /** Where it is finished. */
  href: string;
  /** The title its order item froze (the buyer's own record). */
  title: string | null;
  /** When the hold on the part ends, when the database says (N97). */
  reservedUntil: string | null;
};

/**
 * OS-W17 (N85): the listings the buyer's own unfinished checkouts hold, so
 * the cart can say "your checkout is holding this" instead of "someone else
 * has this reserved". Maps listing id → the hold, newest order first.
 */
export async function loadOwnCheckoutHolds(userId: string | null): Promise<Map<string, CheckoutHold>> {
  const guestOrderIds = userId ? [] : (await readGuestReceipts()).flat();
  const holds = new Map<string, CheckoutHold>();
  if (!userId && !guestOrderIds.length) return holds;

  const admin = createAdminClient();
  let query = admin
    .from("orders")
    .select("id, origin_offer_id, order_items(listing_id, title, listings(reserved_until))")
    .in("status", ["pending", "requires_action"]);
  query = userId ? query.eq("buyer_id", userId) : query.in("id", guestOrderIds);
  // Newest first: the checkout a come-back resumes is the latest one.
  const { data, error } = await query.order("created_at", { ascending: false });
  if (error || !data) return holds;
  for (const order of data) {
    const kind = order.origin_offer_id ? "offer" : "cart";
    // A cart checkout is finished by its order, so the link opens that one
    // whatever else is in the cart. A member's works on any device; a
    // guest's, only with this browser's receipt for it.
    const href = kind === "offer"
      ? `/orders/${order.id}/checkout`
      : userId
        ? `/checkout?order=${order.id}`
        : `/checkout?guestOrder=${order.id}`;
    for (const item of order.order_items ?? []) {
      if (!item.listing_id || holds.has(item.listing_id)) continue;
      const listing = Array.isArray(item.listings) ? item.listings[0] : item.listings;
      // An accepted offer's checkout is refused once its hold is past its end
      // (freeze_accepted_offer_checkout), so it holds nothing for them. A
      // cart checkout can still be finished until the part is given back.
      if (kind === "offer" && holdLapsed({ status: "reserved", reserved_until: listing?.reserved_until })) continue;
      holds.set(item.listing_id, {
        kind,
        orderId: order.id,
        href,
        title: item.title ?? null,
        reservedUntil: listing?.reserved_until ?? null,
      });
    }
  }
  return holds;
}

/** A listing row as checkout reads it under the buyer's own permissions. */
const CHECKOUT_LISTING_COLUMNS =
  "id, title, price_cents, shipping_cents, allows_collection, shipping_mode, currency, status, reserved_until, seller_id, weight_oz, length_in, width_in, height_in" as const;

/**
 * Review finding 9: the one definition of what a checkout can buy, used by
 * the checkout page's summary, the shipping quotes, the fulfilment plan and
 * the reservation. A part is eligible when the buyer can read it, it is
 * active (or held by a checkout past its time, which `releaseLapsedHolds` gives
 * back before it is reserved), it isn't their own, and its seller can take payment. Read with the
 * visitor's own client (review finding 1). A failed read throws: checkout
 * stops rather than guess (the database checks again when it reserves).
 */
export async function readCheckoutListings(
  reader: Awaited<ReturnType<typeof createClient>>,
  ids: string[],
  buyerId: string | null
) {
  const requested = [...new Set(ids)];
  if (!requested.length) return { eligible: [], unavailable: [] as { id: string; title: string }[] };
  const { data, error } = await reader.from("listings").select(CHECKOUT_LISTING_COLUMNS).in("id", requested);
  if (error) throw new Error("Could not read the checkout's parts");
  const rows = new Map((data ?? []).map((listing) => [listing.id, listing]));
  // Their own cart checkout, though past its time, is still finished as itself.
  const ownHolds = (data ?? []).some((listing) => holdLapsed(listing)) ? await loadOwnCheckoutHolds(buyerId) : null;
  const live = (data ?? []).filter(
    (listing) => statusNow(listing) === "active" && listing.seller_id !== buyerId && !ownHolds?.has(listing.id)
  );
  const unpaid = await sellersNotTakingPayment(live.map((listing) => listing.seller_id), { strict: true });
  const eligible = requested.flatMap((id) => {
    const listing = rows.get(id);
    return listing && live.includes(listing) && !unpaid.has(listing.seller_id) ? [listing] : [];
  });
  const included = new Set(eligible.map((listing) => listing.id));
  return {
    eligible,
    // Never "deleted": an unreadable listing may only be paused (finding 1).
    unavailable: requested
      .filter((id) => !included.has(id))
      .map((id) => ({ id, title: rows.get(id)?.title ?? "An unavailable part" })),
  };
}

/** Review finding 10: what was shown is not what can be bought now. */
export const BASKET_CHANGED_MESSAGE =
  "Your basket changed since this page loaded. Review your cart, then check out again. Nothing was charged.";

/**
 * Review finding 10: the parts the checkout page showed, as its form carries
 * them. The one reading of them, for the shipping rates and the reservation
 * alike (second review, finding 6). Null when the form carries none. An id
 * here proves nothing: callers keep only those in the visitor's own cart.
 */
export function submittedBasket(formData: FormData): { ids: string[] | null; error?: string } {
  const raw = formData.getAll("basket_id");
  if (!raw.length) return { ids: null };
  const ids = raw.map(String);
  if (ids.length > MAX_CART_ITEMS || new Set(ids).size !== ids.length || !ids.every(isOrderId)) {
    return { ids: null, error: BASKET_CHANGED_MESSAGE };
  }
  return { ids };
}

export type CheckoutListing = Awaited<ReturnType<typeof readCheckoutListings>>["eligible"][number];

/**
 * The basket a fresh checkout buys: the cart's eligible parts
 * (`readCheckoutListings`). Throws when eligibility can't be read.
 */
export async function loadCartSummary(buyerId: string | null): Promise<CartSummary> {
  const ids = await getCartIds();
  const supabase = await createClient();
  return summarizeBasket(supabase, await readCheckoutListings(supabase, ids, buyerId));
}

/** The lines and totals of parts already read as eligible. */
export async function summarizeBasket(
  supabase: Awaited<ReturnType<typeof createClient>>,
  { eligible: active, unavailable }: Awaited<ReturnType<typeof readCheckoutListings>>
): Promise<CartSummary> {
  const listingIds = active.map((l) => l.id);
  const sellerIds = [...new Set(active.map((l) => l.seller_id))];

  const [{ data: sellers }, { data: images }] = await Promise.all([
    sellerIds.length
      ? supabase.from("profiles").select("id, display_name, username").in("id", sellerIds)
      : Promise.resolve({ data: [] }),
    listingIds.length
      ? supabase
          .from("listing_images")
          .select("listing_id, url, position")
          .in("listing_id", listingIds)
          .order("position")
      : Promise.resolve({ data: [] }),
  ]);

  const sellerName = (id: string) => {
    const seller = (sellers ?? []).find((s) => s.id === id);
    return seller?.display_name ?? (seller?.username ? `@${seller.username}` : "Seller");
  };
  const cover = new Map<string, string>();
  for (const img of images ?? []) {
    if (!cover.has(img.listing_id)) cover.set(img.listing_id, img.url);
  }

  const goodsCents = active.reduce((sum, l) => sum + l.price_cents, 0);
  const shippingCents = active.reduce((sum, l) => sum + (l.shipping_cents ?? 0), 0);
  const collectionCapable = active.filter((l) => l.allows_collection).length;

  return {
    lines: active.map((l) => ({
      id: l.id,
      title: l.title,
      priceCents: l.price_cents,
      shippingCents: l.shipping_cents ?? 0,
      sellerId: l.seller_id,
      sellerName: sellerName(l.seller_id),
      coverUrl: cover.get(l.id) ?? null,
      allowsCollection: l.allows_collection,
    })),
    unavailable,
    goodsCents,
    shippingCents,
    totalCents: goodsCents + shippingCents,
    // Fee basis is goods + buyer-paid shipping (0050) — the estimate must
    // match what purchase_begin will charge.
    feeCents: platformFeeCents(goodsCents + shippingCents),
    sellerCount: sellerIds.length,
    allowsCollection: active.length > 0 && active.every((l) => l.allows_collection),
    mixedFulfilment: collectionCapable > 0 && collectionCapable < active.length,
    drvnLines: active
      .filter((l) => l.shipping_mode === "drvn")
      .map((l) => ({ id: l.id, title: l.title })),
  };
}
