import { reportError } from "@/lib/monitoring";
import type { createClient } from "@/lib/supabase/server";

/**
 * How many offers a buyer has left on a part.
 *
 * A buyer gets 3 on each part, across every thread: a first offer, each
 * counter back and each attempt under the seller's minimum counts. The
 * database enforces it; this is only so a page can say how many are left
 * and leave "Counter back" off at none. The offer's page and a
 * conversation's offer card both read it here.
 */

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Offers a buyer gets on one part. */
export const BUYER_OFFERS_PER_PART = 3;

/** The moves that use one up. */
const COUNTED_KINDS = ["offer", "counter", "below_minimum"];

/** Offers left after `used`, never under none. */
export function offersLeft(used: number): number {
  return Math.max(0, BUYER_OFFERS_PER_PART - used);
}

/**
 * One buyer's offers left on each of `listingIds`, in one read. A part is
 * missing from the answer when the count couldn't be read, so the card says
 * nothing about a number it doesn't know. No read at all for no parts.
 */
export async function loadBuyerOffersLeft(
  supabase: Supabase,
  buyerId: string,
  listingIds: string[],
): Promise<Map<string, number>> {
  const left = new Map<string, number>();
  const parts = [...new Set(listingIds)];
  if (!parts.length) return left;
  // rows-bounded: a buyer's counted moves on a part stop at 3 (offer_move refuses a fourth), so this is a few rows a part
  const { data, error } = await supabase
    .from("offer_rounds")
    .select("listing_id")
    .eq("buyer_id", buyerId)
    .in("listing_id", parts)
    .eq("actor_role", "buyer")
    .in("kind", COUNTED_KINDS);
  if (error || !data) {
    if (error) reportError("[offers] offers left couldn't be read", error);
    return left;
  }
  const used = new Map<string, number>(parts.map((id) => [id, 0]));
  for (const row of data) used.set(row.listing_id, (used.get(row.listing_id) ?? 0) + 1);
  for (const id of parts) left.set(id, offersLeft(used.get(id) ?? 0));
  return left;
}
