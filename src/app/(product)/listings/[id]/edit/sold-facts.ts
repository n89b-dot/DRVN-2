import { dateSaid } from "@/lib/format";
import { formatPrice } from "@/lib/payments/fee";

/**
 * The line under a sold listing on Edit a listing. "Sold off DRVN" only
 * when the orders were read and none bought it; when they couldn't be
 * read, only what the listing itself knows: "Sold", with its date if it
 * has one.
 */
export function soldFacts(
  sold: { read: boolean; sale: { orderId: string; at: string; cents: number } | null; soldAt: string | null },
  timeZone: string,
  now?: Date,
): string {
  if (sold.sale) {
    return `Sold ${dateSaid(sold.sale.at, timeZone, now)} for ${formatPrice(sold.sale.cents)} · order ${sold.sale.orderId.slice(0, 8).toUpperCase()}`;
  }
  if (sold.read) return "Sold off DRVN";
  return sold.soldAt ? `Sold ${dateSaid(sold.soldAt, timeZone, now)}` : "Sold";
}
