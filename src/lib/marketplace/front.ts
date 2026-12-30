import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { ListingCardData } from "@/components/ui";
import type { Database } from "@/lib/database.types";
import type { GarageCar } from "@/lib/marketplace/fitment";
import { readCents } from "@/lib/money";
import { reportError } from "@/lib/monitoring";
import { createPublicClient } from "@/lib/supabase/public";
import type { VehicleFilterSelection } from "@/lib/vehicles/catalog";

import { CARD_COLUMNS, COUNT_CAP, decorateListings, listingRowsQuery } from "./query";
import { carState, type ListingFilters } from "./state";
import { CATEGORIES } from "./taxonomy";
import { FRONT_TYPES, inRange, inTheme, PRICE_RANGES, WAYS, type PriceRange, type Way } from "./ways";

/**
 * What the Marketplace's front reads (M-1). One read of the newest parts, for
 * the car chosen or for everyone, answers nearly all of it: what was just
 * listed, the price ranges, the part types and the themes. While fewer parts
 * than that are for sale it is all of them, and nothing else is asked. Past
 * it, only what those newest parts leave out is asked for, a few rows each.
 */

type Client = SupabaseClient<Database>;

/** The most `marketplace_page` hands over at once, less its one extra. */
export const POOL = 100;
/** Parts in Just listed. */
export const SHELF = 5;
/** Parts looked through for one with a photo, for a tile. */
const TRIES = 4;

const POOL_COLUMNS = `${CARD_COLUMNS}, category, subcategory` as const;
export type PoolPart = {
  id: string; title: string; price_cents: number; category: string | null; subcategory: string | null;
};

const TYPES = FRONT_TYPES.flatMap((slug) =>
  CATEGORIES.flatMap((category) => category.subcategories.filter((sub) => sub.slug === slug).map((sub) => ({ slug, category: category.slug, label: sub.label }))),
);

export type FrontType = { slug: string; category: string; label: string; photo: string | null };
export type FrontWay = { way: Way; photo: string | null; /** Null when the lowest price couldn't be read: it is then not said. */ fromCents: number | null };
export type FrontShelf = { range: PriceRange | null; parts: ListingCardData[] };
export type Front =
  | { status: "error"; errorReference: string }
  | {
      status: "success";
      /** Parts for the car chosen; null with no car, where it is not said. */
      total: number | null;
      totalIsCapped: boolean;
      /** Categories (`engine`) and part types (`engine/drivetrain`) known to hold nothing for the car. */
      empty: string[];
      types: FrontType[];
      ways: FrontWay[];
      /** Everything first, then each price range that has a part. */
      shelves: FrontShelf[];
    };

const inWay = (way: Way, part: PoolPart) =>
  "way" in way.filter ? inTheme(way.filter.way, part) : inRange({ max: way.filter.max, label: "" }, part.price_cents);

/** What the newest parts can't answer, so it has to be asked for. With every
 *  part in hand (`complete`) there is nothing to ask. */
export function frontGaps(pool: PoolPart[], complete: boolean) {
  if (complete) return { ranges: [], types: [], ways: [] };
  return {
    ranges: PRICE_RANGES.filter((range) => pool.filter((part) => inRange(range, part.price_cents)).length < SHELF),
    types: TYPES.filter((type) => !pool.some((part) => part.subcategory === type.slug)),
    // Each card names its lowest price, which the newest parts can't settle.
    ways: [...WAYS],
  };
}

/** The first of these with a photo, else the first of them. Never one already shown. */
export function pickPhoto<P extends { id: string }>(parts: P[], photos: Map<string, string>, shown: Set<string>): string | null {
  const pick = parts.find((part) => photos.has(part.id) && !shown.has(part.id)) ?? parts.find((part) => photos.has(part.id));
  if (!pick) return null;
  shown.add(pick.id);
  return photos.get(pick.id) ?? null;
}

/** Parts for every shopper come through the one-minute shared copy; "all my
 *  cars" is the member's own question, so it is asked as them. */
function readerFor(car: ListingFilters, viewer: Client): Client {
  return car.fit === "1" ? viewer : (createPublicClient({ maxAge: 60, kinds: ["listings"] }) as unknown as Client);
}

const carArgs = (car: ListingFilters) => ({ p_vehicle: car.vehicle ?? "", p_vyear: Number(car.vyear ?? 0), p_fit: car.fit === "1" });

const newest = (client: Client, car: ListingFilters, limit: number, more: { p_subcategory?: string; p_min_cents?: number; p_max_cents?: number } = {}) =>
  client.rpc("marketplace_page", { ...carArgs(car), ...more, p_limit: limit }).select(POOL_COLUMNS)
    .order("published_at", { ascending: false }).order("id", { ascending: false });

const cents = (range: PriceRange) => ({
  p_min_cents: readCents(range.min) ?? undefined,
  p_max_cents: readCents(range.max) ?? undefined,
});

/** Whether a car has anything in each of these categories or part types. */
async function askWhichAreEmpty(client: Client, car: ListingFilters, keys: string[]): Promise<string[]> {
  const answers = await Promise.all(keys.map(async (key) => {
    const [category, subcategory] = key.split("/");
    const { data, error } = await client.rpc("marketplace_count", { ...carArgs(car), p_category: category, p_subcategory: subcategory ?? "", p_cap: 1 });
    if (error) reportError("[marketplace] whether a car has parts in a category failed", { key, code: error.code, message: error.message });
    // Unknown is not empty: the choice stays open.
    return !error && Number(data) === 0 ? key : null;
  }));
  return answers.filter((key): key is string => key !== null);
}

/** What the parts in hand leave without a part. `asked` is what must be
 *  settled when they are not all of them; anything else is then left open. */
async function emptyFor(client: Client, car: ListingFilters, pool: Pick<PoolPart, "category" | "subcategory">[], complete: boolean, asked: string[]): Promise<string[]> {
  const held = new Set(pool.flatMap((part) => (part.category ? [part.category, `${part.category}/${part.subcategory}`] : [])));
  if (complete) return CATEGORIES.flatMap((c) => [c.slug, ...c.subcategories.map((s) => `${c.slug}/${s.slug}`)]).filter((key) => !held.has(key));
  return askWhichAreEmpty(client, car, asked.filter((key) => !held.has(key)));
}

/** The categories, and the open category's part types, with nothing for the
 *  car: they can't be pressed. Nothing is ruled out with no car chosen. */
export async function emptyForCar(viewer: Client, filters: ListingFilters): Promise<string[]> {
  const car = carState(filters);
  if (!car.vehicle && !car.fit) return [];
  const client = readerFor(car, viewer);
  const { data, error } = await client.rpc("marketplace_page", { ...carArgs(car), p_limit: POOL }).select("category, subcategory");
  if (error) {
    reportError("[marketplace] categories for a car failed", error);
    return [];
  }
  const open = CATEGORIES.find((c) => c.slug === filters.category);
  return emptyFor(client, car, data ?? [], (data ?? []).length < POOL, [
    ...CATEGORIES.map((c) => c.slug),
    ...(open?.subcategories.map((s) => `${open.slug}/${s.slug}`) ?? []),
  ]);
}

export async function readFront(
  viewer: Client,
  filters: ListingFilters,
  viewerId: string | undefined,
  context: { garage: Promise<GarageCar[]>; selection: Promise<VehicleFilterSelection | null> },
): Promise<Front> {
  const car = carState(filters);
  const forCar = Boolean(car.vehicle || car.fit);
  const client = readerFor(car, viewer);
  const read = await newest(client, car, POOL);
  if (read.error) {
    const errorReference = crypto.randomUUID();
    reportError("[marketplace] the front's parts failed", { reference: errorReference, code: read.error.code, message: read.error.message });
    return { status: "error", errorReference };
  }
  const pool = read.data ?? [];
  type Row = (typeof pool)[number];
  const complete = pool.length < POOL;
  const gaps = frontGaps(pool, complete);

  // Null when it couldn't be read, which is not the same as none: the gap is
  // then left as the newest parts have it.
  const rows = async <R>(what: string, query: PromiseLike<{ data: R[] | null; error: { code?: string; message: string } | null }>): Promise<R[] | null> => {
    const { data, error } = await query;
    if (!error) return data ?? [];
    reportError("[marketplace] part of the front failed", { what, code: error.code, message: error.message });
    return null;
  };
  const wayRows = (way: Way, cheapest: boolean) => {
    if (!("way" in way.filter)) {
      const max = readCents(way.filter.max) ?? undefined;
      return cheapest
        ? client.rpc("marketplace_page", { ...carArgs(car), p_max_cents: max, p_sort: "price_asc", p_limit: 1 }).select("id, price_cents").order("price_cents")
        : client.rpc("marketplace_page", { ...carArgs(car), p_max_cents: max, p_limit: SHELF }).select("id, price_cents");
    }
    const query = listingRowsQuery(client, { ...car, way: way.filter.way }, undefined, { count: false });
    return cheapest ? query.order("price_cents").limit(1) : query.order("published_at", { ascending: false }).limit(SHELF);
  };
  const [ranges, types, ways, empty, count] = await Promise.all([
    Promise.all(gaps.ranges.map(async (range) => [range, await rows(range.label, newest(client, car, SHELF, cents(range)))] as const)),
    Promise.all(gaps.types.map(async (type) => [type.slug, await rows(type.slug, newest(client, car, TRIES, { p_subcategory: type.slug }))] as const)),
    Promise.all(gaps.ways.map(async (way) => {
      const [parts, low] = await Promise.all([
        rows<{ id: string; price_cents: number }>(way.name, wayRows(way, false)),
        rows<{ id: string; price_cents: number }>(`${way.name}, lowest price`, wayRows(way, true)),
      ]);
      return [way.key, { parts, low: low?.[0]?.price_cents ?? null }] as const;
    })),
    forCar ? emptyFor(client, car, pool, complete, CATEGORIES.map((c) => c.slug)) : Promise.resolve([]),
    forCar && !complete ? client.rpc("marketplace_count", { ...carArgs(car), p_cap: COUNT_CAP + 1 }) : null,
  ]);
  if (count?.error) reportError("[marketplace] part of the front failed", { what: "count", code: count.error.code, message: count.error.message });

  // Just listed, and each price range that has a part.
  const askedRanges = new Map(ranges);
  const shelfRows: { range: PriceRange | null; rows: Row[] }[] = [
    { range: null, rows: pool.slice(0, SHELF) },
    ...PRICE_RANGES.map((range) => ({ range, rows: askedRanges.get(range) ?? pool.filter((part) => inRange(range, part.price_cents)).slice(0, SHELF) })),
  ].filter((shelf) => shelf.rows.length > 0);

  // The parts a tile or a card may show the photo of.
  const askedTypes = new Map(types);
  const typeRows = TYPES.map((type) => ({ type, parts: askedTypes.get(type.slug) ?? pool.filter((part) => part.subcategory === type.slug).slice(0, TRIES) })).filter(({ parts }) => parts.length > 0);
  const askedWays = new Map(ways);
  const wayParts = WAYS.map((way) => {
    const asked = askedWays.get(way.key);
    const parts: { id: string; price_cents: number }[] = asked?.parts ?? pool.filter((part) => inWay(way, part));
    return { way, parts, low: asked ? asked.low : Math.min(...parts.map((part) => part.price_cents)) };
  }).filter(({ way, parts }) => parts.length >= way.least);

  const wanted = [...new Set([...typeRows.flatMap(({ parts }) => parts), ...wayParts.flatMap(({ parts }) => parts.slice(0, TRIES * 2))].map((part) => part.id))];
  const onShelves = [...new Map(shelfRows.flatMap((shelf) => shelf.rows).map((row) => [row.id, row])).values()];
  const [garage, selection] = await Promise.all([context.garage, context.selection]);
  const [covers, cards] = await Promise.all([
    wanted.length
      ? rows("photos", client.from("listing_images").select("*").in("listing_id", wanted).eq("position", 0).limit(wanted.length))
      : [],
    decorateListings(viewer, onShelves, car, viewerId, garage, selection),
  ]);
  const photos = new Map((covers ?? []).map((image) => [image.listing_id, image.url]));
  const cardById = new Map(cards.map((card) => [card.id, card]));
  const shown = new Set<string>();

  // Past the newest parts and not counted: at least as many as they are.
  const total = count && !count.error ? Number(count.data) : pool.length;
  return {
    status: "success",
    total: forCar ? Math.min(total, COUNT_CAP) : null,
    totalIsCapped: total > COUNT_CAP || Boolean(count?.error),
    empty,
    types: typeRows.map(({ type, parts }) => ({ ...type, photo: pickPhoto(parts, photos, new Set()) })),
    ways: wayParts.map(({ way, parts, low }) => ({ way, fromCents: low, photo: pickPhoto(parts, photos, shown) })),
    shelves: shelfRows.map(({ range, rows: shelf }) => ({ range, parts: shelf.flatMap((row) => cardById.get(row.id) ?? []) })),
  };
}
