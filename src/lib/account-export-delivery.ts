import { ORDER_COLUMN_READERS } from "./order-columns";

/** The orders columns that say who the buyer is and where they live. */
export const ORDER_DELIVERY_FIELDS = Object.entries(ORDER_COLUMN_READERS)
  .filter(([, reader]) => reader === "delivery")
  .map(([column]) => column);

/**
 * A seller's export carries a buyer's delivery details only for orders that
 * were paid, as the order page does (round 9, finding 7): a checkout the
 * buyer left, or whose payment failed, keeps them from the seller. The
 * buyer's own orders always keep them.
 */
export function withholdUnpaidDelivery<T extends Record<string, unknown>>(
  rows: T[],
  requesterId: string,
  paidOrderIds: ReadonlySet<string>
): T[] {
  return rows.map((row) => {
    if (row.seller_id !== requesterId || row.buyer_id === requesterId) return row;
    if (paidOrderIds.has(String(row.id))) return row;
    const kept: Record<string, unknown> = { ...row };
    for (const field of ORDER_DELIVERY_FIELDS) if (field in kept) kept[field] = null;
    return kept as T;
  });
}
