/**
 * Paying an unpaid order: the one link and the one wording, wherever the
 * button appears (Orders, the order's page, the offer's page, the cart, the
 * part's page and a conversation).
 */

/** What every button and row that pays an unpaid order says. */
export const FINISH_CHECKOUT = "Finish checkout";

/**
 * OS-W17 (N87): where "Finish checkout" on a pending order goes. An accepted
 * offer is paid on its own page; a cart order resumes the cart checkout. The
 * offer page refuses a cart order ("This checkout link is no longer valid"),
 * so nothing links there by hand.
 *
 * A cart order carries its id: on another device /checkout has neither the
 * checkout's key cookie nor its cart, so it resumes the attempt that
 * reserved this order (after checking it is the buyer's) instead of
 * refusing because the buyer's own checkout already holds these parts. A
 * guest's is opened by this browser's receipt for it (`guestOrder`).
 */
export function finishCheckoutHref(
  order: { id: string; origin_offer_id: string | null },
  buyer: "member" | "guest" = "member",
): string {
  if (order.origin_offer_id) return `/orders/${order.id}/checkout`;
  return `/checkout?${buyer === "guest" ? "guestOrder" : "order"}=${encodeURIComponent(order.id)}`;
}
