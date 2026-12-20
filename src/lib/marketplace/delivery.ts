import { formatPrice } from "./taxonomy";

export function deliveryLabel(item: { shipping_mode?: string; shipping_cents?: number | null; allows_collection?: boolean }): string {
  if (item.shipping_mode === "pickup_only") return "Pickup only";
  const shipping = item.shipping_mode === "drvn" ? "Shipping calculated at checkout"
    : typeof item.shipping_cents !== "number" ? "Delivery details not provided"
    : item.shipping_cents > 0 ? `+ ${formatPrice(item.shipping_cents)} shipping`
    : item.shipping_mode === "flat" ? "Shipping included" : "Delivery details on listing";
  return shipping + (item.allows_collection ? " · Pickup available" : "");
}

/**
 * The shipping line on a part card: the cost, or pickup, in as few words as
 * say it ("$45 shipping", "Pickup only"). Nothing when the listing gives no
 * delivery details: a card says what is known, and the part page says the
 * rest.
 */
export function cardDeliveryLabel(item: { shipping_mode?: string; shipping_cents?: number | null; allows_collection?: boolean }): string | null {
  if (item.shipping_mode === "pickup_only") return "Pickup only";
  const shipping = item.shipping_mode === "drvn" ? "Shipping at checkout"
    : typeof item.shipping_cents !== "number" ? null
    : item.shipping_cents > 0 ? `${formatPrice(item.shipping_cents)} shipping`
    : item.shipping_mode === "flat" ? "Free shipping" : null;
  if (!shipping) return item.allows_collection ? "Pickup available" : null;
  return item.allows_collection ? `${shipping} · or pickup` : shipping;
}
