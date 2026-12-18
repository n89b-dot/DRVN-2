import type { createClient } from "@/lib/supabase/server";
import { reportError } from "@/lib/monitoring";

/** The visitor's own Supabase client: its reads go through their row-level
 *  permissions, so a paused, archived or hidden listing simply isn't there. */
export type VisitorReader = Awaited<ReturnType<typeof createClient>>;

/** What checkout calls a part the buyer can no longer read. It never says
 *  "deleted": an unreadable listing may be paused or hidden, not gone. */
export const UNAVAILABLE_PART = "an unavailable part";

/**
 * Review finding 1: the titles checkout shows a buyer, read under the buyer's
 * own permissions. A listing they cannot read (paused, renamed while paused,
 * a suspended seller's) is absent from the map, so its current title never
 * reaches them. A failed read is reported and names nothing.
 */
export async function readableListingTitles(
  reader: VisitorReader,
  listingIds: string[]
): Promise<Map<string, string>> {
  if (!listingIds.length) return new Map();
  const { data, error } = await reader.from("listings").select("id, title").in("id", listingIds);
  if (error) {
    reportError("[checkout] listing titles unavailable", { error });
    return new Map();
  }
  return new Map((data ?? []).map((listing) => [listing.id, listing.title]));
}

/** A list of parts to show the buyer, where every unreadable part is one
 *  generic phrase: "Intercooler, 2 unavailable parts". */
export function describeParts(titles: (string | null)[]): string {
  const named = titles.filter((title): title is string => Boolean(title));
  const hidden = titles.length - named.length;
  if (hidden === 1) named.push(UNAVAILABLE_PART);
  if (hidden > 1) named.push(`${hidden} unavailable parts`);
  const text = named.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
