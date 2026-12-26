import type { SupabaseClient } from "@supabase/supabase-js";

import type { ListingRowData } from "@/components/commerce";
import type { Database } from "@/lib/database.types";
import { deliveryLabel } from "@/lib/marketplace/delivery";
import { fetchWatchCounts } from "@/lib/marketplace/query";
import { reportError } from "@/lib/monitoring";
import { offerUnexpired } from "@/lib/offer-live";
import { offersForListings } from "@/lib/seller-page-reads";
import { carTitle } from "@/lib/vehicles/label";

/**
 * A seller's own parts as their rows (ListingRow): one way to read what a
 * row says, for every page that lists them (Selling's Your parts, My
 * listings). A page reads which parts it shows; this reads the offers,
 * sales, cars and delivery behind them, so the same part says the same
 * thing on both pages.
 *
 * My listings has its parts from `seller_listing_stats`, with the watchers
 * and questions counted. Selling can't: that function filters to one state
 * at a time and Selling shows four together (live, draft, paused,
 * reserved), so it would be four calls, and it has no delivery columns. So
 * Selling keeps its one read of its newest parts, with their delivery, car
 * and questions in it, and the watchers are counted here in one request.
 */
type Client = SupabaseClient<Database>;

/** What a page has read of a part before its row is put together. My
 *  listings has it from `seller_listing_stats`; Selling from its own read of
 *  the newest parts. */
export type SellerListingRead = {
  id: string;
  title: string;
  cover_url: string | null;
  status: string;
  price_cents: number;
  view_count: number | null;
  /** How many members saved it. Left off, it is counted here: one request
   *  for all the parts (`listing_watch_counts`, the count the part page says). */
  watch_count?: number | null;
  /** The database's own top live offer: said without a buyer when the offers
   *  can't be read. null when there is none, or the page didn't read one. */
  top_offer_cents: number | null;
  unanswered_questions: number | null;
  /** The listing's version, from the same read as the rest of the row. */
  updated_at: string | null;
  /** The car it came off, read here and named only if it is the seller's.
   *  null when none, or when the page gives `source_car`. */
  source_car_id: string | null;
  /** The seller's own car it came off, when the page read it with the part
   *  (null: none). Left off, it is read here from `source_car_id`. */
  source_car?: { slug: string; year: number | null; make: string | null; model: string | null } | null;
  /** How it ships, when the page read it with the part. Left off, it is
   *  read here. */
  delivery?: string | null;
};

/** The member's own car a part came off, as its row names and links it;
 *  null when none is linked or it couldn't be read. */
export function sourceCarOf(
  car: { slug: string; year: number | null; make: string | null; model: string | null } | null | undefined,
): { slug: string; title: string } | null {
  const title = carTitle(car ? { year: car.year ?? undefined, make: car.make ?? undefined, model: car.model ?? undefined } : null);
  return car && title ? { slug: car.slug, title } : null;
}

type LiveOffer = {
  buyer_id: string;
  amount_cents: number;
  counter_amount_cents: number | null;
  status: string;
  expires_at: string | null;
};

/**
 * The best live offer on a listing: the highest amount on the table (a
 * counter's, once countered), and of equal ones the one ending first. Its
 * amount, its buyer and its end all come from this one offer, so the row
 * never pairs one buyer's amount with another's deadline. One whose end has
 * passed is out, though the database hasn't closed it yet (round 9, 18).
 */
export function topLiveOffer<T extends LiveOffer>(offers: readonly T[], now: number): T | null {
  let best: T | null = null;
  const amount = (o: LiveOffer) => o.counter_amount_cents ?? o.amount_cents;
  for (const offer of offers) {
    if (offer.status !== "open" && offer.status !== "countered") continue;
    if (!offerUnexpired(offer.expires_at, now)) continue;
    if (
      !best ||
      amount(offer) > amount(best) ||
      (amount(offer) === amount(best) && (offer.expires_at ?? "\uffff") < (best.expires_at ?? "\uffff"))
    ) {
      best = offer;
    }
  }
  return best;
}

/** An order that bought the part: not one that never paid. */
const BOUGHT = ["paid", "shipped", "delivered", "completed", "disputed", "refunded"];

/**
 * The rows for these parts, in the order given. `page` names the page in
 * what is reported when a read fails ("listings", "selling"). A read that
 * fails is reported and the row says less, never something it can't vouch
 * for: no buyer or deadline without the offers, no sale without the orders.
 */
export async function sellerListingRows(supabase: Client, sellerId: string, read: readonly SellerListingRead[], now: number, page: string): Promise<ListingRowData[]> {
  if (!read.length) return [];
  const listingIds = read.map((s) => s.id);
  const soldIds = read.filter((s) => s.status === "sold").map((s) => s.id);
  // The member's own cars these parts came off: named to them, as theirs.
  const carIds = [...new Set(read.filter((s) => s.source_car === undefined).map((s) => s.source_car_id).filter((id): id is string => Boolean(id)))];
  const unshipped = read.filter((s) => s.delivery === undefined).map((s) => s.id);
  const uncounted = read.filter((s) => s.watch_count === undefined).map((s) => s.id);
  const [offersRes, salesRes, carsRes, shippingRes, watching] = await Promise.all([
    // Every offer on these listings, not the first 1,000 (N718).
    offersForListings(supabase, listingIds),
    soldIds.length
      ? supabase
          // rows-bounded: the orders of the sold listings on this page (50 at most), one or two each
          .from("order_items")
          .select("listing_id, price_cents, orders!inner(id, created_at, status)").in("listing_id", soldIds)
      : Promise.resolve({ data: [], error: null }),
    carIds.length
      ? supabase.from("cars").select("id, year, make, model, slug").in("id", carIds).eq("owner_id", sellerId).limit(carIds.length)
      : Promise.resolve({ data: [] as { id: string; year: number | null; make: string | null; model: string | null; slug: string }[], error: null }),
    unshipped.length
      ? supabase.from("listings").select("id, shipping_cents, shipping_mode, allows_collection").in("id", unshipped).eq("seller_id", sellerId).limit(unshipped.length)
      : Promise.resolve({ data: [] as { id: string; shipping_cents: number | null; shipping_mode: string; allows_collection: boolean }[], error: null }),
    // null: the count couldn't be read (reported there); the row says nothing about watchers.
    uncounted.length ? fetchWatchCounts(supabase, uncounted) : null,
  ]);
  if (offersRes.error) reportError(`[${page}] offers failed to load`, offersRes.error);
  if (salesRes.error) reportError(`[${page}] sales failed to load`, salesRes.error);
  if (carsRes.error) reportError(`[${page}] source cars failed to load`, carsRes.error);
  if (shippingRes.error) reportError(`[${page}] delivery failed to load`, shippingRes.error);
  const carById = new Map((carsRes.data ?? []).map((car) => [car.id, car]));
  const shippingById = new Map((shippingRes.data ?? []).map((listing) => [listing.id, listing]));
  const offers = offersRes.rows ?? [];

  const buyerIds = [...new Set(offers.map((o) => o.buyer_id))];
  const { data: buyers } = buyerIds.length
    ? await supabase.from("profiles").select("id, display_name, username").in("id", buyerIds)
    : { data: [] };
  const buyerById = new Map((buyers ?? []).map((b) => [b.id, b]));
  const buyerName = (id: string) => {
    const b = buyerById.get(id);
    return b?.display_name ?? (b?.username ? `@${b.username}` : "a buyer");
  };

  // The newest order that bought each sold listing.
  const saleByListing = new Map<string, ListingRowData["sale"]>();
  for (const item of salesRes.data ?? []) {
    const order = Array.isArray(item.orders) ? item.orders[0] : item.orders;
    if (!item.listing_id || !order || !BOUGHT.includes(order.status)) continue;
    const known = saleByListing.get(item.listing_id);
    if (!known || known === "unread" || known.at < order.created_at) saleByListing.set(item.listing_id, { orderId: order.id, at: order.created_at, cents: item.price_cents });
  }

  return read.map((s) => {
    const mine = offers.filter((o) => o.listing_id === s.id);
    // The amount, the buyer and the end all from one offer. When the offers
    // couldn't be read, the database's top amount is said without a buyer
    // or a deadline it can't vouch for.
    const top = offersRes.error ? null : topLiveOffer(mine, now);
    const shipping = shippingById.get(s.id);
    return {
      id: s.id,
      title: s.title,
      cover: s.cover_url,
      status: s.status,
      priceCents: s.price_cents,
      views: s.view_count ?? 0,
      watchers: s.watch_count ?? watching?.get(s.id) ?? 0,
      topOffer: top
        ? { cents: top.counter_amount_cents ?? top.amount_cents, buyer: buyerName(top.buyer_id) }
        : offersRes.error && s.top_offer_cents !== null
          ? { cents: s.top_offer_cents, buyer: "a buyer" }
          : null,
      expiresAt: top?.expires_at ?? null,
      hasOffers: offersRes.error ? null : mine.length > 0,
      // From the same read as the title, price and status the row shows:
      // Publish and Relist make live that version or nothing (round 9).
      version: s.updated_at ?? null,
      unansweredQuestions: s.unanswered_questions ?? 0,
      sale: salesRes.error ? "unread" : (saleByListing.get(s.id) ?? null),
      sourceCar: sourceCarOf(s.source_car !== undefined ? s.source_car : s.source_car_id ? carById.get(s.source_car_id) : null),
      delivery: s.delivery !== undefined ? s.delivery : shipping ? deliveryLabel(shipping) : null,
    };
  });
}

/**
 * How many of a part's questions nobody has answered, from its questions
 * and answers read together: a question counts while no answer points at it
 * (as `seller_listing_stats` counts it).
 */
export function unansweredCount(questions: readonly { id: string; parent_id: string | null }[]): number {
  const answered = new Set(questions.map((q) => q.parent_id).filter(Boolean));
  return questions.filter((q) => q.parent_id === null && !answered.has(q.id)).length;
}
