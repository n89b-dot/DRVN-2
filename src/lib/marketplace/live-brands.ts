import { createPublicClient } from "@/lib/supabase/public";

/** The most brands read at once: PostgREST answers at most 1,000 rows, and
 *  the function returns them with the most parts first. */
export const LIVE_BRANDS_MAX = 1000;

/**
 * The brands that have parts for sale, the most used first (M-6). One read
 * for everything that names a brand: the Marketplace filter's suggestions,
 * the sell form's and a build line's, and the spelling a typed brand is
 * saved in (`snapBrand`). It is the same for everyone, so it comes through
 * the one-minute shared copy; an unreadable list is an empty one, and every
 * caller then behaves as it did before there were suggestions.
 */
export async function liveBrands(): Promise<{ brand: string; total: number }[]> {
  try {
    const client = createPublicClient({ maxAge: 60, kinds: ["listings"] });
    const { data, error } = await client.rpc("marketplace_brand_counts").limit(LIVE_BRANDS_MAX);
    if (error) return [];
    return (data ?? []).map((row) => ({ brand: row.brand, total: Number(row.total) }));
  } catch {
    return [];
  }
}

/** Their names only, for a field's suggestions and for `snapBrand`. */
export async function liveBrandNames(): Promise<string[]> {
  return (await liveBrands()).map((row) => row.brand);
}
