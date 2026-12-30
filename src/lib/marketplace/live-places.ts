import { createPublicClient } from "@/lib/supabase/public";

/**
 * The places parts ship from now, A to Z, for the Marketplace's "Ships from"
 * list. There is no table of them: they are read off the newest parts for
 * sale, at most a thousand (what one read returns), through the one-minute
 * shared copy. A place it misses still works from its address. An unreadable
 * list is an empty one, and the filter then offers "Anywhere" alone.
 */
export async function livePlaces(): Promise<string[]> {
  try {
    const client = createPublicClient({ maxAge: 60, kinds: ["listings"] });
    const { data, error } = await client.rpc("marketplace_browse_rows", {}).select("location, published_at").not("location", "is", null).order("published_at", { ascending: false }).limit(1000);
    if (error) return [];
    return [...new Set((data ?? []).flatMap((row) => (row.location?.trim() ? [row.location.trim()] : [])))].sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}
