import { NextResponse, type NextRequest } from "next/server";

import { removeCartIds } from "@/lib/cart";
import { forgetCheckoutKey } from "@/lib/checkout-key";
import { readGuestReceiptForOrder } from "@/lib/guest-checkout";
import { getPaymentProvider } from "@/lib/payments/provider";
import { sameOrders } from "@/lib/same-orders";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

import { CART_ERROR } from "../cart-errors";

/**
 * Stripe's return_url after the buyer confirms. Verifies the intent's status
 * server-side (never trusting the redirect params), clears the bought items
 * from the cart, and lands on the order. The webhook remains the settlement
 * authority — if it hasn't arrived yet the order page simply shows the order
 * still pending, and refreshing after the webhook shows it paid.
 *
 * Works for guests as well as members. A guest has no session, so the orders
 * they may act on are the ones of a single signed checkout receipt instead of
 * `auth.uid()` — and they land on the public confirmation rather than
 * /orders, which would bounce them to /login the moment they'd paid.
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const intentId = request.nextUrl.searchParams.get("payment_intent");
  const orderIds = (request.nextUrl.searchParams.get("orders") ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  // Second review, finding 9: one checkout's receipt, for exactly the orders
  // this payment is for. Never a mix of two checkouts this browser started.
  const receipt = user || !orderIds.length ? null : await readGuestReceiptForOrder(orderIds[0]);

  if (!user && !receipt) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  if (!intentId || !orderIds.length) {
    return NextResponse.redirect(new URL("/cart", request.url));
  }

  // Only act on the caller's own orders, whatever the query string claims.
  // For a member that's buyer_id; for a guest it's the HMAC-signed cookie this
  // browser was given when it started the checkout.
  const admin = createAdminClient();
  const { data: orders } = await admin
    .from("orders")
    .select("id, buyer_id, status, total_cents, currency")
    .in("id", orderIds);
  const guestOwns = receipt !== null && sameOrders(receipt, orderIds);
  const ownOrderIds = (orders ?? [])
    .filter((o) => (user ? o.buyer_id === user.id : guestOwns))
    .map((o) => o.id);
  if (!ownOrderIds.length) {
    return NextResponse.redirect(new URL("/cart", request.url));
  }

  const { data: payments, error: paymentError } = await admin.from("payments")
    .select("order_id, provider_reference, amount_cents, currency").in("order_id", ownOrderIds);
  if (paymentError || payments?.length !== ownOrderIds.length || payments.some((payment) => {
    const order = orders?.find((order) => order.id === payment.order_id);
    return payment.provider_reference !== intentId || !order || payment.amount_cents !== order.total_cents || payment.currency !== order.currency;
  })) return NextResponse.redirect(new URL(`/cart?error=${CART_ERROR.paymentUnverified}`, request.url));
  const providerStatus = await getPaymentProvider().getStatus(intentId);
  const locallySettled = orders?.filter((order) => ownOrderIds.includes(order.id)).every((order) => ["paid", "shipped", "delivered", "completed", "disputed", "refunded"].includes(order.status));
  const status = providerStatus === "succeeded" && !locallySettled ? "requires_action" : providerStatus;

  // Stripe has the money: clear exactly what was bought from the cookie cart,
  // even when the webhook hasn't settled the order locally yet — the buyer
  // has paid, so those parts must not sit in their cart.
  if (providerStatus === "succeeded") {
    const { data: items } = await admin
      .from("order_items")
      .select("listing_id")
      .in("order_id", ownOrderIds);
    const listingIds = (items ?? [])
      .map((i) => i.listing_id)
      .filter((id): id is string => Boolean(id));
    if (listingIds.length) await removeCartIds(listingIds);
    // OS-W17: this checkout is paid; the next one gets a key of its own.
    await forgetCheckoutKey();
  }

  if (status === "succeeded") {
    if (!user) return NextResponse.redirect(new URL(`/order-placed?placed=1&order=${ownOrderIds[0]}`, request.url));
    const dest =
      ownOrderIds.length === 1 ? `/orders/${ownOrderIds[0]}?placed=1` : "/orders?view=purchases&placed=1";
    return NextResponse.redirect(new URL(dest, request.url));
  }

  if (["requires_action", "processing", "requires_payment_method", "requires_confirmation", "requires_capture", "unknown"].includes(status)) {
    // Still settling (or the buyer abandoned 3DS). Show the pending order —
    // the webhook or the reservation sweeper will resolve it either way.
    if (!user) return NextResponse.redirect(new URL(`/order-placed?processing=1&order=${ownOrderIds[0]}`, request.url));
    const dest =
      ownOrderIds.length === 1 ? `/orders/${ownOrderIds[0]}?processing=1` : "/orders?view=purchases&processing=1";
    return NextResponse.redirect(new URL(dest, request.url));
  }

  return NextResponse.redirect(new URL(`/cart?error=${CART_ERROR.paymentFailed}`, request.url));
}
