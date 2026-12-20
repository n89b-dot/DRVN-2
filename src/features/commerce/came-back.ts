/** An order line's returns, as embedded on `order_items`. */
export type ItemReturns = {
  quantity: number;
  return_items: { quantity: number; returns: { status: string } | null }[];
};

/** The embed `cameBack` reads. A buyer may read their own order's returns. */
export const ITEM_RETURNS_SELECT = "return_items(quantity, returns(status))";

/**
 * Whether the buyer has sent this part back: completed returns cover all of
 * it, the count `complete_return` makes. Asked per part, because half an
 * order can come back while the order itself stays delivered.
 */
export function cameBack(item: ItemReturns): boolean {
  const back = item.return_items
    .filter((line) => line.returns?.status === "completed")
    .reduce((sum, line) => sum + line.quantity, 0);
  return back >= item.quantity;
}
