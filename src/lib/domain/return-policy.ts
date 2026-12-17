/**
 * Return/RMA policy constants (brief §27, migration 0055). Lib-level so both
 * the commerce feature and the shipping tracking layer share one source —
 * and importable by client code (the order sheet quotes the windows).
 *
 * These are applied ONCE, when a deadline is stamped onto a return row;
 * changing them later never changes an in-flight return.
 */

/** Buyer must ship an approved return within this window. */
export const RETURN_SHIP_DAYS = 7;

/** Seller inspection window once the return delivers; silence = the agreed
 *  refund proceeds. */
export const SELLER_INSPECT_HOURS = 48;

/** Statuses where the RMA is the live resolution path — these pause the
 *  original dispute's auto-refund clock (§28) and block a second RMA. Also
 *  private.order_has_active_return in the database. */
export const ACTIVE_RETURN_STATUSES = [
  "requested",
  "approved",
  "awaiting_shipment",
  "in_transit",
  "delivered",
  "received",
  "escalated",
] as const;

/** A return is under way: while it is, the dispute is settled by the
 *  return's own refund, and no refund offer can be made or accepted. */
export function returnUnderWay(status: string | null | undefined): boolean {
  return Boolean(status && (ACTIVE_RETURN_STATUSES as readonly string[]).includes(status));
}
