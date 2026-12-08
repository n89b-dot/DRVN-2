import { NextResponse } from "next/server";

import { abuseIdentity, attributedNetworkIdentity } from "@/lib/abuse-identity";
import { allowAction, RATE_LIMITS } from "@/lib/rate-limit";
import { getObjectSearchProvider } from "@/lib/search/provider";
import { searchSellers } from "@/lib/search/sellers";
import { getSearchProvider } from "@/lib/marketplace/search/provider";
import { formatPrice } from "@/lib/marketplace/taxonomy";
import { createClient } from "@/lib/supabase/server";
import { carTitle } from "@/lib/vehicles/label";

/**
 * Search suggestions (PRD 2026-12 N-2): what drops down under every search
 * field as you type. A compact aid, not the results page in a dropdown: at
 * most 3 parts, 3 sellers and 3 cars, in that order.
 *
 *   parts    for sale only, with the price. The part search answers with
 *            parts for sale and cuts to three in the database, so a sold or
 *            reserved match never takes a place.
 *   sellers  members who match and have a part for sale, with how many.
 *            A member who sells nothing is not suggested.
 *   cars     public cars.
 *
 * Each group comes from an id search that applies its own read rule; the
 * rows are then read again through the visitor's client, under the row
 * policies, before anything is shown. Public data only, the same for a
 * signed-out visitor, so the endpoint never reads the session. Minimum query
 * length lives here AND in the client so a hand-crafted request can't turn
 * one keystroke into a fan-out.
 *
 * Throttled (N27) before any query runs: by the visitor's address, or — where
 * no address can be trusted — by one shared ceiling. A refused request gets a
 * 429 with no groups and a Retry-After; the client already treats any
 * non-OK answer as "no suggestions" and the search form still submits.
 * A query longer than an autocomplete query is answered with no groups
 * rather than searched: the results page takes long queries.
 */

export type SuggestItem = { id: string; label: string; sub: string | null; href: string };
export type SuggestGroup = { kind: "parts" | "sellers" | "cars"; label: string; items: SuggestItem[] };
export type SuggestResponse = { q: string; groups: SuggestGroup[]; limited?: true };

type PartRow = { id: string; title: string; price_cents: number };
type SellerRow = { id: string; username: string | null; display_name: string | null };
type CarRow = { id: string; slug: string; make: string; model: string | null; year: number | null };

const MIN_QUERY = 2;
const MAX_QUERY = 80;
const PARTS = 3;
const SELLERS = 3;
const CARS = 3;

export async function GET(request: Request): Promise<NextResponse<SuggestResponse>> {
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  if (q.length < MIN_QUERY || q.length > MAX_QUERY) return NextResponse.json({ q: q.slice(0, MAX_QUERY), groups: [] });

  const visitor = attributedNetworkIdentity(request.headers);
  const rule = visitor ? RATE_LIMITS.searchSuggest : RATE_LIMITS.searchSuggestUnattributed;
  if (!(await allowAction(rule, visitor ?? abuseIdentity(request.headers)))) {
    return NextResponse.json(
      { q, groups: [], limited: true },
      { status: 429, headers: { "Retry-After": String(rule.windowSeconds), "Cache-Control": "no-store" } },
    );
  }

  const supabase = await createClient();

  const [listingIds, sellers, carIds] = await Promise.all([
    getSearchProvider()
      .searchIds(q, { limit: PARTS })
      .then((ids) => (ids ?? []).slice(0, PARTS))
      .catch(() => [] as string[]),
    searchSellers(q, SELLERS)
      .then((rows) => (rows ?? []).slice(0, SELLERS))
      .catch(() => []),
    getObjectSearchProvider()
      .searchIds("car", q, { limit: CARS })
      .then((ids) => (ids ?? []).slice(0, CARS))
      .catch(() => [] as string[]),
  ]);

  const [listingsRes, profilesRes, carsRes] = await Promise.all([
    listingIds.length
      ? supabase.from("listings").select("id, title, price_cents").eq("status", "active").in("id", listingIds)
      : Promise.resolve({ data: [] as PartRow[] }),
    sellers.length
      ? supabase
          .from("profiles")
          .select("id, username, display_name")
          .in(
            "id",
            sellers.map((s) => s.id),
          )
      : Promise.resolve({ data: [] as SellerRow[] }),
    carIds.length
      ? supabase.from("cars").select("id, slug, make, model, year").eq("is_public", true).in("id", carIds)
      : Promise.resolve({ data: [] as CarRow[] }),
  ]);

  /** The rows that came back, in the order the search ranked their ids. */
  function ranked<T extends { id: string }>(rows: readonly T[] | null, ids: string[]): T[] {
    const byId = new Map((rows ?? []).map((row) => [row.id, row]));
    return ids.flatMap((id) => byId.get(id) ?? []);
  }

  const groups: SuggestGroup[] = [];

  const partItems: SuggestItem[] = ranked<PartRow>(listingsRes.data, listingIds).map((l) => ({
    id: l.id,
    label: l.title,
    sub: formatPrice(l.price_cents),
    href: `/listings/${l.id}`,
  }));
  if (partItems.length) groups.push({ kind: "parts", label: "Parts", items: partItems });

  const forSale = new Map(sellers.map((s) => [s.id, s.forSale]));
  const sellerItems: SuggestItem[] = ranked<SellerRow>(
    profilesRes.data,
    sellers.map((s) => s.id),
  )
    .filter((p) => p.username && (forSale.get(p.id) ?? 0) > 0)
    .map((p) => {
      const count = forSale.get(p.id) ?? 0;
      return {
        id: p.id,
        label: p.display_name ?? `@${p.username}`,
        sub: `${count.toLocaleString("en-US")} ${count === 1 ? "part" : "parts"} for sale`,
        href: `/u/${p.username}`,
      };
    });
  if (sellerItems.length) groups.push({ kind: "sellers", label: "Sellers", items: sellerItems });

  const carItems: SuggestItem[] = ranked<CarRow>(carsRes.data, carIds).map((c) => ({
    id: c.id,
    label: carTitle(c),
    sub: null,
    href: `/cars/${c.slug}`,
  }));
  if (carItems.length) groups.push({ kind: "cars", label: "Cars", items: carItems });

  return NextResponse.json({ q, groups });
}
