import { matchEvidence, matchEvidenceForCar, type MatchEvidence } from "@/lib/marketplace/fitment";
import { marketplaceHref } from "@/lib/marketplace/state";
import { carTitle, platformLabel } from "@/lib/vehicles/label";

/**
 * Home's fixed rules (PRD 2026-12 §4.2, H-7 to H-14). Home is a page of parts
 * for sale in four sections; everything that decides what a section holds, in
 * what order and what a card says is here, as plain functions over rows the
 * reads in `./reads` return. No model and no learned ranking (H-14).
 *
 * Nothing here touches the database, so the "Show more" buttons run the same
 * rules in the browser that the server ran for the first screen.
 */

/** How many parts one car's block holds on the first screen. Six fills whole
 *  rows at two and at three columns, the two widths Home's main column has. */
export const CAR_BLOCK_SIZE = 6;
/** How many of a member's cars get a block and a side-column row: the main
 *  car, then the newest. Each costs two reads, so the number is bounded. */
export const HOME_CAR_LIMIT = 6;
/** One page of a section that shows more in place. */
export const HOME_PAGE_SIZE = 12;
/** From sellers you follow reads this many at a time: a page, plus as many
 *  as the run rule may hold back (SELLER_HOLD_LIMIT). */
export const FOLLOWED_BATCH_SIZE = 24;
/** A member's follows are read newest first up to this many; the list rides
 *  in a query's address, which has a length limit. */
export const FOLLOWED_SELLER_LIMIT = 150;
/** "Sellers to follow" rows. */
export const SUGGESTED_SELLER_LIMIT = 4;
/** Past this the side column says "99+". */
export const CAR_COUNT_CAP = 99;

// ── Which sections there are ───────────────────────────────────────────────

export type HomePlan = {
  forYourCars: boolean;
  fromSellers: boolean;
  moreForMakes: boolean;
  /** Always: Home is never empty while anything is for sale (H-8). */
  newlyListed: true;
  /** H-11: one line asking what they drive. An offer, never a gate. */
  askWhatYouDrive: boolean;
};

/**
 * Which sections Home asks for. A member with no car gets Newly listed and
 * the line that offers add-a-car; a member who follows nobody simply has no
 * "From sellers you follow". Whether a section that is asked for is DRAWN is
 * decided by what it found: a section with nothing to show is not drawn.
 */
export function homePlan({ carCount, followCount }: { carCount: number; followCount: number }): HomePlan {
  const hasCar = carCount > 0;
  return {
    forYourCars: hasCar,
    fromSellers: followCount > 0,
    moreForMakes: hasCar,
    newlyListed: true,
    askWhatYouDrive: !hasCar,
  };
}

/** H-10: the one line under For your cars. With nothing listed for them the
 *  line is all the section draws. */
export function forYourCarsLine(partsShown: number): string {
  return partsShown > 0 ? "That's everything for your cars right now" : "Nothing is listed for your cars yet";
}

// ── What a card says (H-9, FT-1 to FT-4) ───────────────────────────────────

type CarRef = { make: string | null; model: string | null; year?: number | null };

/**
 * Why a part is shown for one of the member's cars, in Home's words, by kind
 * of evidence (FT-3: the words are written here, from the kind).
 *
 * "Fits your {car}" is said only for a seller-stated fit that covers the car
 * (FT-2). A part that came off the same model says that, and is never called
 * a fit. The two year kinds keep the shared vocabulary's own label. No
 * evidence, no line: nothing is drawn from a shared make alone (FT-4).
 */
export function homeFitEvidence(kind: MatchEvidence["kind"] | null | undefined, car: CarRef | null | undefined): MatchEvidence | null {
  if (!kind || kind === "unknown" || !car?.make) return null;
  const base = matchEvidence(kind, Boolean(car.model));
  if (kind === "seller_stated") {
    // A make with no model chosen is not a car the seller's fitment can cover.
    if (!car.model) return null;
    return { ...base, label: `Fits your ${carTitle({ year: car.year ?? null, make: car.make, model: car.model })}` };
  }
  if (kind === "source_model") {
    if (!car.model) return null;
    return { ...base, label: `Came off a ${platformLabel(car)}` };
  }
  return matchEvidenceForCar(kind, car);
}

/** The line on a card under From sellers you follow. */
export function followLine(sellerName: string | null | undefined): string {
  const name = (sellerName ?? "").trim();
  return name ? `You follow ${name}` : "From a seller you follow";
}

// ── Where "See all" goes (D-10) ────────────────────────────────────────────

type CatalogCar = { catalog_make_id: number | null; catalog_model_id: number | null; year: number | null };

/** A car as the Marketplace's vehicle filter names it, or null for a car the
 *  catalogue does not know (typed by hand and never matched). */
export function carVehicle(car: CatalogCar): { vehicle: string; vyear?: string } | null {
  if (!car.catalog_make_id || !car.catalog_model_id) return null;
  return {
    vehicle: `${car.catalog_make_id}-${car.catalog_model_id}`,
    ...(car.year ? { vyear: String(car.year) } : {}),
  };
}

/** The Marketplace on one car: where its block's "See all" and its side row
 *  go. A car the catalogue does not know opens the "Fits my garage" filter. */
export function carMarketplaceHref(car: CatalogCar): string {
  const vehicle = carVehicle(car);
  return vehicle ? marketplaceHref(vehicle) : marketplaceHref({ fit: "1" });
}

/** Newly listed's "See all": the Marketplace, newest first. */
export const NEWEST_HREF = marketplaceHref({ sort: "newest" });

/** "12 parts listed", "99+ parts listed", "No parts listed yet". */
export function carCountLabel(count: number | null | undefined): string | null {
  if (count === null || count === undefined) return null;
  if (count <= 0) return "No parts listed yet";
  if (count > CAR_COUNT_CAP) return `${CAR_COUNT_CAP}+ parts listed`;
  return `${count} ${count === 1 ? "part" : "parts"} listed`;
}

// ── No part twice on the first screen ──────────────────────────────────────

/**
 * Fills the sections in page order: each takes its first `size` parts that no
 * earlier section took (and none twice within itself). Order within a section
 * is kept. `more` says parts it could still show were left over. A section
 * may come back empty: it is then not drawn.
 */
export function fillWithoutRepeats<T extends { id: string }>(
  sections: readonly { rows: readonly T[]; size: number }[]
): { rows: T[]; more: boolean }[] {
  const seen = new Set<string>();
  return sections.map(({ rows, size }) => {
    const kept: T[] = [];
    let more = false;
    for (const item of rows) {
      if (seen.has(item.id)) continue;
      if (kept.length >= size) {
        more = true;
        break;
      }
      seen.add(item.id);
      kept.push(item);
    }
    return { rows: kept, more };
  });
}

/** A later page of one section: never a part already on the page. */
export function unseen<T extends { id: string }>(items: readonly T[], seen: ReadonlySet<string>): T[] {
  const local = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.id) || local.has(item.id)) return false;
    local.add(item.id);
    return true;
  });
}

/** Never the member's own part (H-9). */
export function notOwn<T extends { seller_id?: string | null }>(items: readonly T[], viewerId: string): T[] {
  return items.filter((item) => item.seller_id !== viewerId);
}

// ── At most three in a row from one seller (H-8, B-1) ──────────────────────

/** The longest run one seller gets while another seller's part is waiting. */
export const MAX_SELLER_RUN = 3;
/** How many of one seller's parts wait for another seller's before the
 *  oldest of them is let through anyway. */
export const SELLER_HOLD_LIMIT = 12;

export type SellerRun<T> = {
  /** The seller of the last part placed, and how many they have in a row. */
  seller: string | null;
  count: number;
  /** Parts waiting for another seller's part to break the run, in order. */
  held: T[];
};

export function emptySellerRun<T>(): SellerRun<T> {
  return { seller: null, count: 0, held: [] };
}

/**
 * Arranges parts that arrive newest first so one seller never has more than
 * three in a row while another seller's part is among the next twelve.
 *
 * The rule, over the whole ordered list: parts are placed in the order they
 * arrive. A part that would be a fourth in a row from its seller waits; the
 * next part from anyone else goes ahead of it, and then the waiting parts
 * follow in their own order, three at a time. When more than twelve are
 * waiting, the oldest goes through: a seller who lists a long run with nobody
 * else in between is shown as a run, not hidden. At the end of the list
 * (`final`) whatever is waiting is placed, in order.
 *
 * It is a pass with a small memory (`state`), and it only ever appends:
 * running it over a list in one go gives the same order as running it page
 * by page and carrying the state across. So "Show more" never moves a part
 * that is already on the page, and the order does not depend on how big a
 * page is.
 */
export function arrangeBySeller<T extends { id: string; seller_id?: string | null }>(
  state: SellerRun<T>,
  incoming: readonly T[],
  options: { final?: boolean } = {}
): { placed: T[]; state: SellerRun<T> } {
  const placed: T[] = [];
  let seller = state.seller;
  let count = state.count;
  const held = [...state.held];

  const sellerOf = (item: T) => item.seller_id ?? `part:${item.id}`;
  const fits = (item: T) => sellerOf(item) !== seller || count < MAX_SELLER_RUN;
  const place = (item: T) => {
    const next = sellerOf(item);
    count = next === seller ? count + 1 : 1;
    seller = next;
    placed.push(item);
  };
  const drain = () => {
    while (held.length && fits(held[0])) place(held.shift() as T);
  };

  for (const item of incoming) {
    drain();
    if (fits(item)) {
      place(item);
      drain();
    } else {
      held.push(item);
      if (held.length > SELLER_HOLD_LIMIT) place(held.shift() as T);
    }
  }
  if (options.final) {
    while (held.length) place(held.shift() as T);
  }
  return { placed, state: { seller, count, held } };
}

// ── Newest first, from several reads ───────────────────────────────────────

type Dated = { id: string; published_at?: string | null; created_at?: string | null };

function listedAt(row: Dated): string {
  return row.published_at ?? row.created_at ?? "";
}

/** Newest first, then by id, the same total order the database pages by. */
export function byNewest(a: Dated, b: Dated): number {
  const at = listedAt(a);
  const bt = listedAt(b);
  if (at !== bt) {
    const am = Date.parse(at);
    const bm = Date.parse(bt);
    if (am !== bm && !Number.isNaN(am) && !Number.isNaN(bm)) return bm - am;
    // Same millisecond: the database's own text holds the microseconds.
    return at < bt ? 1 : -1;
  }
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

/**
 * One newest-first page out of several newest-first reads that all started
 * from the same position (More for your makes reads once per make). A part in
 * two of them is one part. `last` is the position the next page reads from:
 * the last part of this page, so no read skips a part another read had yet
 * to give.
 */
export function mergeNewest<T extends Dated>(lists: readonly (readonly T[])[], limit: number): { rows: T[]; hasMore: boolean; last: T | null } {
  const byId = new Map<string, T>();
  for (const list of lists) for (const row of list) if (!byId.has(row.id)) byId.set(row.id, row);
  const merged = [...byId.values()].sort(byNewest);
  const rows = merged.slice(0, limit);
  return { rows, hasMore: merged.length > limit, last: rows.length ? rows[rows.length - 1] : null };
}
