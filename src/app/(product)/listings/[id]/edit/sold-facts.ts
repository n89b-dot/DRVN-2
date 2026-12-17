import { dayIn } from "@/lib/format";
import { formatPrice } from "@/lib/payments/fee";

/**
 * The line under a sold listing on Edit a listing. "Sold off DRVN" only
 * when the orders were read and none bought it; when they couldn't be
 * read, only what the listing itself knows: "Sold", with its date if it
 * has one.
 */
export function soldFacts(
  sold: { read: boolean; sale: { orderId: string; at: string; cents: number } | null; soldAt: string | null },
  timeZone: string | null,
  now?: Date,
): string {
  if (sold.sale) {
    return `Sold ${dayIn(sold.sale.at, timeZone, now)} for ${formatPrice(sold.sale.cents)} · order ${sold.sale.orderId.slice(0, 8).toUpperCase()}`;
  }
  if (sold.read) return "Sold off DRVN";
  return sold.soldAt ? `Sold ${dayIn(sold.soldAt, timeZone, now)}` : "Sold";
}

/**
 * The date beside "Sold" in the head, said once on the page: none when the
 * row already gives one (an order's date, or the listing's own when the
 * orders couldn't be read), the listing's own sold date when it sold off
 * DRVN.
 */
export function soldHeadDate(
  sold: { read: boolean; sale: { orderId: string; at: string; cents: number } | null; soldAt: string | null },
  timeZone: string | null,
  now?: Date,
): string | null {
  if (sold.sale || !sold.read || !sold.soldAt) return null;
  return dayIn(sold.soldAt, timeZone, now);
}
