import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Members who match a search and have a part for sale, best match first,
 * with how many parts each has for sale (search_seller_ids, 20261208130000).
 *
 * The function applies its own read rule (not suspended, a part for sale
 * right now) and is open to the server only, which is why it is called
 * through the service-role client, the same pattern as the part and car id
 * searches. It answers with ids and a count, never a name: the caller reads
 * the profiles again under the row policies before showing anything.
 *
 * null = the database could not answer; the caller shows no sellers.
 */
export type SellerMatch = { id: string; forSale: number };

export async function searchSellers(rawQuery: string, limit = 3): Promise<SellerMatch[] | null> {
  const term = rawQuery.replace(/[,()]/g, " ").trim();
  if (!term) return [];
  const { data, error } = await createAdminClient().rpc("search_seller_ids", { p_query: term, p_limit: limit });
  if (error) return null;
  return (data ?? []).map((row) => ({ id: row.id, forSale: Number(row.for_sale) }));
}
