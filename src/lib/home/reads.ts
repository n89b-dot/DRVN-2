import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { ListingCardData } from "@/components/ui";
import { orderCars, withMainCar } from "@/lib/cars/order";
import type { Database } from "@/lib/database.types";
import { explainMatch, firstFit, FITMENT_ROW_LIMIT, shownForCar, type FitmentClaim, type MatchEvidence, type PartFit } from "@/lib/marketplace/fitment";
import { decodePosition, encodePosition, hydrateListingCards } from "@/lib/marketplace/query";
import { reportError } from "@/lib/monitoring";
import { createAdminClient } from "@/lib/supabase/admin";
import { requiredRead } from "@/lib/supabase/required-read";

import {
  arrangeBySeller,
  CAR_BLOCK_SIZE,
  CAR_COUNT_CAP,
  carMarketplaceHref,
  carVehicle,
  emptySellerRun,
  fillWithoutRepeats,
  FOLLOWED_BATCH_SIZE,
  FOLLOWED_SELLER_LIMIT,
  followLine,
  forYourCarsLine,
  HOME_CAR_LIMIT,
  HOME_PAGE_SIZE,
  homePlan,
  mergeNewest,
  notOwn,
  SUGGESTED_SELLER_LIMIT,
  type HomePlan,
  type SellerRun,
} from "./rules";

/**
 * Home's reads (PRD 2026-12 §4.2). Home is a page of parts for sale, and
 * every part on it is read the way the Marketplace reads parts: through
 * `marketplace_page` or the listings table under the member's own row
 * security, so a part that is sold, reserved or from a suspended seller is
 * never here. A member's own parts are left out (H-9); the Marketplace shows
 * a member their own, so that is done here.
 *
 * No new database object: existing tables, `marketplace_page`,
 * `marketplace_count` and `suggested_sellers`. The rules that decide order
 * and wording are in `./rules`.
 */

type Client = SupabaseClient<Database>;

/** The columns a card is built from, the Marketplace's own list. */
const CARD_COLUMNS =
  "id, title, description, created_at, published_at, price_cents, shipping_cents, shipping_mode, allows_collection, condition, location, source_car_id, part_number, brand, part_miles, part_miles_unit, seller_id";

type PartRow = Pick<
  Database["public"]["Tables"]["listings"]["Row"],
  | "id" | "title" | "description" | "created_at" | "published_at" | "price_cents" | "shipping_cents" | "shipping_mode"
  | "allows_collection" | "condition" | "location" | "source_car_id" | "part_number" | "brand" | "part_miles"
  | "part_miles_unit" | "seller_id"
>;

export type HomeCar = {
  id: string;
  slug: string;
  make: string | null;
  model: string | null;
  year: number | null;
  cover_image_url: string | null;
  created_at: string;
  catalog_make_id: number | null;
  catalog_model_id: number | null;
};

export type HomeSection = "followed" | "makes" | "newest";

/** One page of a section that shows more in place. `cursor` is where the
 *  next page reads from; null when there is none. */
export type HomePartsPage = { cards: ListingCardData[]; hasMore: boolean; cursor: string | null };

export type HomeSeller = {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  meta: string;
};

export type HomeData = {
  /** Who Home greets. */
  name: string | null;
  plan: HomePlan;
  /** The side column's Your cars: main first. `count` is how many parts are
   *  listed for the car by other members, null when it could not be counted. */
  cars: { car: HomeCar; href: string; count: number | null }[];
  /** How many cars the member has, which may be more than Home shows. */
  carCount: number;
  /** For your cars, one block per car that has parts to show. */
  blocks: { car: HomeCar; href: string; cards: ListingCardData[] }[];
  /** H-10's line, or null when it would not be true: a block was cut short
   *  (it has "See all"), a car could not be read, or there is no car. */
  forYourCarsLine: string | null;
  followed: (HomePartsPage & { run: SellerRun<ListingCardData> }) | null;
  makes: (HomePartsPage & { names: string[] }) | null;
  newest: HomePartsPage;
  sellers: HomeSeller[];
  /** Every part on the first screen, so a later page never repeats one. */
  seen: string[];
};

// ── The member ─────────────────────────────────────────────────────────────

/** The member's cars Home works from: the main car, then the newest, up to
 *  HOME_CAR_LIMIT. `carCount` is all of them. */
export async function readHomeCars(supabase: Client, viewerId: string): Promise<{ name: string | null; cars: HomeCar[]; carCount: number }> {
  const [profileResult, carsResult] = await Promise.all([
    supabase
      .from("profiles")
      // The main car rides along, so it leads even when it is older than the
      // newest few read below (RR-12).
      .select(
        "display_name, username, main_car_id, main_car:cars!profiles_main_car_id_fkey(id, slug, make, model, year, cover_image_url, created_at, catalog_make_id, catalog_model_id, owner_id)"
      )
      .eq("id", viewerId)
      .single(),
    supabase
      .from("cars")
      // owner_id rides along so the photo signer can check the cover's folder (N940).
      .select("id, slug, make, model, year, cover_image_url, created_at, catalog_make_id, catalog_model_id, owner_id", { count: "exact" })
      .eq("owner_id", viewerId)
      .order("created_at", { ascending: false })
      .limit(HOME_CAR_LIMIT),
  ]);
  // RR-11: these decide what Home is (which sections, whether it asks what
  // they drive). A failed read is a failed page, not a member with no car.
  const profile = requiredRead(profileResult, "your profile");
  const recent = requiredRead(carsResult, "your cars") ?? [];
  const cars = orderCars(withMainCar(recent, profile?.main_car, viewerId), profile?.main_car_id)
    .slice(0, HOME_CAR_LIMIT)
    .map(
      (car): HomeCar => ({
        id: car.id,
        slug: car.slug,
        make: car.make,
        model: car.model,
        year: car.year,
        cover_image_url: car.cover_image_url,
        created_at: car.created_at,
        catalog_make_id: car.catalog_make_id,
        catalog_model_id: car.catalog_model_id,
      })
    );
  return {
    name: profile?.display_name ?? profile?.username ?? null,
    cars,
    carCount: Math.max(carsResult.count ?? 0, cars.length),
  };
}

/** The members this member follows, newest follow first. Only a member can
 *  be followed; an old follow of a car is not one. */
export async function readFollowedSellers(supabase: Client, viewerId: string): Promise<string[]> {
  const result = await supabase
    .from("follows")
    .select("target_id")
    .eq("follower_id", viewerId)
    .eq("target_type", "profile")
    .order("created_at", { ascending: false })
    .limit(FOLLOWED_SELLER_LIMIT);
  return (requiredRead(result, "who you follow") ?? []).map((row) => row.target_id).filter((id) => id !== viewerId);
}

// ── Rows, newest first ─────────────────────────────────────────────────────

/** The newest parts the Marketplace would show, optionally for one vehicle,
 *  read on from `cursor`. */
async function marketplaceRows(
  supabase: Client,
  filter: { vehicle?: string; vyear?: string },
  limit: number,
  cursor?: string | null
): Promise<{ rows: PartRow[]; error: unknown }> {
  const position = decodePosition(cursor ?? undefined, "newest");
  const { data, error } = await supabase
    .rpc("marketplace_page", {
      p_vehicle: filter.vehicle ?? "",
      p_vyear: Number(filter.vyear ?? 0),
      p_sort: "newest",
      p_limit: limit,
      ...(position?.created ? { p_after_created: position.created, p_after_id: position.id } : {}),
    })
    .select(CARD_COLUMNS)
    .order("published_at", { ascending: false })
    .order("id", { ascending: false });
  return { rows: (data ?? []) as PartRow[], error };
}

/** Parts for sale from these sellers, newest first, read on from `cursor`.
 *  The listings table under the member's row security: a suspended seller's
 *  parts are not there to be read. */
async function followedRows(
  supabase: Client,
  viewerId: string,
  sellerIds: string[],
  limit: number,
  cursor?: string | null
): Promise<{ rows: PartRow[]; error: unknown }> {
  if (!sellerIds.length) return { rows: [], error: null };
  let query = supabase
    .from("listings")
    .select(CARD_COLUMNS)
    .eq("status", "active")
    .in("seller_id", sellerIds)
    .neq("seller_id", viewerId)
    .order("published_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  const position = decodePosition(cursor ?? undefined, "newest");
  // decodePosition lets through only a timestamp and a uuid, so both are
  // safe inside the filter; the quotes keep the timestamp's own dots and
  // colons from being read as the filter's.
  if (position?.created) {
    query = query.or(`published_at.lt."${position.created}",and(published_at.eq."${position.created}",id.lt.${position.id})`);
  }
  const { data, error } = await query;
  return { rows: (data ?? []) as PartRow[], error };
}

/** The makes of the member's cars the catalogue knows, as the Marketplace's
 *  vehicle filter names a make, with the name Home prints. */
function carMakes(cars: HomeCar[]): { vehicle: string; name: string }[] {
  const makes = new Map<number, string>();
  for (const car of cars) {
    if (car.catalog_make_id && car.make && !makes.has(car.catalog_make_id)) makes.set(car.catalog_make_id, car.make);
  }
  return [...makes].map(([id, name]) => ({ vehicle: String(id), name }));
}

/** More for your makes: one newest-first read per make, merged. */
async function makeRows(
  supabase: Client,
  makes: { vehicle: string }[],
  size: number,
  cursor?: string | null
): Promise<{ rows: PartRow[]; hasMore: boolean; error: unknown }> {
  if (!makes.length) return { rows: [], hasMore: false, error: null };
  const reads = await Promise.all(makes.map((make) => marketplaceRows(supabase, { vehicle: make.vehicle }, size + 1, cursor)));
  const failed = reads.find((read) => read.error);
  if (failed) return { rows: [], hasMore: false, error: failed.error };
  const merged = mergeNewest(reads.map((read) => read.rows), size);
  return { rows: merged.rows, hasMore: merged.hasMore, error: null };
}

function positionOf(row: PartRow | undefined): string | null {
  return row ? encodePosition("newest", row) : null;
}

// ── Cards ──────────────────────────────────────────────────────────────────

/** `complete` is false when the fitment rows were cut off or not read: a
 *  card may then be missing the row that says it fits, so no card on the
 *  screen says anything about fit. */
type Evidence = { claims: Map<string, FitmentClaim[]>; sources: Map<string, { make: string | null; model: string | null }>; complete: boolean };

/** Why a part is shown for a car, by the shared rule (`explainMatch`). */
function evidenceKind(row: PartRow, car: HomeCar, evidence: Evidence): MatchEvidence["kind"] {
  const source = row.source_car_id ? evidence.sources.get(row.source_car_id) ?? null : null;
  return explainMatch(car, evidence.claims.get(row.id) ?? [], source).kind;
}

/** What a card knows about the member's cars: the first car the part is
 *  shown for, else a year the seller's fitment needs or rules out. */
function garageFit(row: PartRow, cars: HomeCar[], evidence: Evidence): PartFit | null {
  if (!evidence.complete) return null;
  return firstFit(cars, (car) => evidenceKind(row, car, evidence));
}

/**
 * Cards for these rows: covers and sellers (the Marketplace's own
 * `hydrateListingCards`), whether the member saved each, and the line about
 * their cars. `lineFor` lets a section say something else (a block's own
 * car, "You follow {name}").
 */
async function buildCards(
  supabase: Client,
  viewerId: string,
  rows: PartRow[],
  cars: HomeCar[]
): Promise<{ cards: Map<string, ListingCardData>; evidence: Evidence }> {
  const evidence: Evidence = { claims: new Map(), sources: new Map(), complete: true };
  if (!rows.length) return { cards: new Map(), evidence };
  const ids = rows.map((row) => row.id);
  const sourceCarIds = cars.length ? ([...new Set(rows.map((row) => row.source_car_id).filter(Boolean))] as string[]) : [];
  const [cards, saves, claims, sources] = await Promise.all([
    hydrateListingCards(supabase, rows),
    // At most one save a part.
    supabase.from("saves").select("target_id").eq("user_id", viewerId).eq("target_type", "listing").in("target_id", ids).limit(ids.length),
    cars.length
      ? // A part can state many vehicles. Past the limit a card loses its
        // line about the member's car; it never gains one it has no evidence for.
        supabase.from("listing_fitments").select("listing_id, make, model, year_start, year_end").in("listing_id", ids).limit(FITMENT_ROW_LIMIT)
      : Promise.resolve({ data: [] as (FitmentClaim & { listing_id: string })[], error: null }),
    sourceCarIds.length
      ? supabase.from("cars").select("id, make, model").in("id", sourceCarIds).limit(sourceCarIds.length)
      : Promise.resolve({ data: [] as { id: string; make: string | null; model: string | null }[], error: null }),
  ]);
  // A card with no fit line or an unmarked Save is still a true card, so
  // these three are reported and the page carries on.
  if (saves.error) reportError("[home] saved marks failed", saves.error);
  if (claims.error) reportError("[home] fitment read failed", claims.error);
  evidence.complete = !claims.error && (claims.data ?? []).length < FITMENT_ROW_LIMIT;
  if (sources.error) reportError("[home] source cars read failed", sources.error);
  for (const claim of claims.data ?? []) {
    const bucket = evidence.claims.get(claim.listing_id) ?? [];
    bucket.push(claim);
    evidence.claims.set(claim.listing_id, bucket);
  }
  for (const car of sources.data ?? []) evidence.sources.set(car.id, car);
  const saved = new Set((saves.data ?? []).map((row) => row.target_id));
  const rowById = new Map(rows.map((row) => [row.id, row]));
  return {
    evidence,
    cards: new Map(
      cards.map((card) => {
        const row = rowById.get(card.id);
        return [
          card.id,
          { ...card, viewer_saved: saved.has(card.id), fit: row ? garageFit(row, cars, evidence) : null },
        ] as const;
      })
    ),
  };
}

function pick(cards: Map<string, ListingCardData>, rows: PartRow[]): ListingCardData[] {
  return rows.flatMap((row) => {
    const card = cards.get(row.id);
    return card ? [card] : [];
  });
}

/** A followed seller's part says who, and nothing about fit: one line. */
function asFollowed(card: ListingCardData): ListingCardData {
  return { ...card, shown_because: followLine(card.seller?.name), fit: null };
}

// ── Sellers to follow ──────────────────────────────────────────────────────

/**
 * H-12: members with a part for sale whom the member does not follow, owners
 * of their own model first. `suggested_sellers` is open to the server only,
 * so it is asked with the service role and its rows are then read again
 * under the member's row security: only a profile they can see is shown,
 * with the fields they may read. A database without the function, or any
 * error, is "no suggestions" and the block is not drawn.
 */
async function readSellersToFollow(supabase: Client, viewerId: string): Promise<HomeSeller[]> {
  try {
    const { data: suggested, error } = await createAdminClient().rpc("suggested_sellers", {
      p_viewer: viewerId,
      p_limit: SUGGESTED_SELLER_LIMIT,
    });
    if (error) {
      // PGRST202: the function is not in this database yet.
      if (error.code !== "PGRST202") reportError("[home] sellers to follow failed", error);
      return [];
    }
    if (!suggested?.length) return [];
    const { data: profiles, error: profilesError } = await supabase
      .from("profiles")
      .select("id, username, display_name, avatar_url")
      .in("id", suggested.map((row) => row.id))
      .limit(suggested.length);
    if (profilesError) {
      reportError("[home] sellers to follow profiles failed", profilesError);
      return [];
    }
    const visible = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
    return suggested.flatMap((row) => {
      const profile = visible.get(row.id);
      if (!profile?.username) return [];
      const forSale = Number(row.for_sale);
      return [
        {
          id: profile.id,
          username: profile.username,
          display_name: profile.display_name,
          avatar_url: profile.avatar_url,
          meta: [row.same_model ? "Owns your model" : null, `${forSale} ${forSale === 1 ? "part" : "parts"} for sale`]
            .filter(Boolean)
            .join(" · "),
        },
      ];
    });
  } catch (error) {
    reportError("[home] sellers to follow failed", error);
    return [];
  }
}

// ── The first screen ───────────────────────────────────────────────────────

/** A member's own parts can take places in a car's read; this many spare. */
const OWN_SLACK = 4;

export async function loadHome(supabase: Client, viewerId: string): Promise<HomeData> {
  const [{ name, cars, carCount }, followedIds] = await Promise.all([
    readHomeCars(supabase, viewerId),
    readFollowedSellers(supabase, viewerId),
  ]);
  const plan = homePlan({ carCount: cars.length, followCount: followedIds.length });

  // One read per distinct vehicle: two cars of one model and year share it.
  const vehicles = new Map<string, { vehicle: string; vyear?: string }>();
  for (const car of cars) {
    const vehicle = carVehicle(car);
    if (vehicle) vehicles.set(`${vehicle.vehicle}|${vehicle.vyear ?? ""}`, vehicle);
  }
  const vehicleKeys = [...vehicles.keys()];
  const makes = carMakes(cars);

  // Each later section reads enough extra to stay full after the parts an
  // earlier section already shows are taken out of it.
  const carsMax = vehicleKeys.length * CAR_BLOCK_SIZE;
  const followedSize = FOLLOWED_BATCH_SIZE + carsMax;
  const makesSize = HOME_PAGE_SIZE + carsMax + FOLLOWED_BATCH_SIZE;
  const newestSize = HOME_PAGE_SIZE + carsMax + FOLLOWED_BATCH_SIZE + HOME_PAGE_SIZE;

  const [carReads, carCounts, followedRead, makesRead, newestRead, sellers] = await Promise.all([
    Promise.all(vehicleKeys.map((key) => marketplaceRows(supabase, vehicles.get(key)!, CAR_BLOCK_SIZE + OWN_SLACK + 1))),
    Promise.all(
      vehicleKeys.map(async (key) => {
        const vehicle = vehicles.get(key)!;
        const { data, error } = await supabase.rpc("marketplace_count", {
          p_vehicle: vehicle.vehicle,
          p_vyear: Number(vehicle.vyear ?? 0),
          p_cap: CAR_COUNT_CAP + 1,
        });
        if (error) reportError("[home] car part count failed", error);
        return error ? null : Number(data ?? 0);
      })
    ),
    plan.fromSellers ? followedRows(supabase, viewerId, followedIds, followedSize + 1) : Promise.resolve({ rows: [], error: null }),
    plan.moreForMakes ? makeRows(supabase, makes, makesSize) : Promise.resolve({ rows: [], hasMore: false, error: null }),
    marketplaceRows(supabase, {}, newestSize + 1),
    readSellersToFollow(supabase, viewerId),
  ]);

  // Newly listed is what makes Home never empty: without it there is no page.
  requiredRead({ data: newestRead.rows, error: newestRead.error }, "the newest parts");
  // The other sections are extras: one that fails is reported and not drawn.
  const carsFailed = carReads.some((read) => read.error);
  for (const read of carReads) if (read.error) reportError("[home] parts for a car failed", read.error);
  if (followedRead.error) reportError("[home] followed sellers' parts failed", followedRead.error);
  if (makesRead.error) reportError("[home] parts for makes failed", makesRead.error);

  const carRows = carReads.map((read) => notOwn(read.rows, viewerId));
  const followedAll = followedRead.rows;
  const newestAll = notOwn(newestRead.rows.slice(0, newestSize), viewerId);
  const makesAll = notOwn(makesRead.rows, viewerId);

  // No part twice on the first screen: the sections fill in page order.
  const filled = fillWithoutRepeats<PartRow>([
    ...carRows.map((rows) => ({ rows, size: CAR_BLOCK_SIZE })),
    { rows: followedAll.slice(0, followedSize), size: FOLLOWED_BATCH_SIZE },
    { rows: makesAll, size: HOME_PAGE_SIZE },
    { rows: newestAll, size: HOME_PAGE_SIZE },
  ]);
  const blockFills = filled.slice(0, vehicleKeys.length);
  const [followedFill, makesFill, newestFill] = filled.slice(vehicleKeys.length);

  const shownRows = filled.flatMap((section) => section.rows);
  const { cards, evidence } = await buildCards(supabase, viewerId, shownRows, cars);

  // For your cars: a block for the first car of each vehicle, main car first.
  const blockOf = new Map(vehicleKeys.map((key, index) => [key, index]));
  const drawn = new Set<string>();
  const blocks: HomeData["blocks"] = [];
  let blocksCut = false;
  for (const car of cars) {
    const vehicle = carVehicle(car);
    const key = vehicle ? `${vehicle.vehicle}|${vehicle.vyear ?? ""}` : null;
    if (!key || drawn.has(key)) continue;
    drawn.add(key);
    const fill = blockFills[blockOf.get(key)!];
    if (fill.more) blocksCut = true;
    if (!fill.rows.length) continue;
    blocks.push({
      car,
      href: carMarketplaceHref(car),
      cards: fill.rows.flatMap((row) => {
        const card = cards.get(row.id);
        if (!card) return [];
        // The block is this car's: say why for this car. Where the shared
        // rule finds no evidence (a car whose typed name differs from the
        // catalogue's), the card keeps whatever line the garage gives it and
        // claims nothing.
        const kind = evidence.complete ? evidenceKind(row, car, evidence) : "unknown";
        return [shownForCar({ kind }) ? { ...card, fit: { kind, car: { year: car.year, make: car.make, model: car.model } } } : card];
      }),
    });
  }

  // From sellers you follow: the run rule over what is left, in order.
  const followedMore = followedFill.more || followedAll.length > followedSize;
  const arranged = arrangeBySeller(emptySellerRun<ListingCardData>(), pick(cards, followedFill.rows).map(asFollowed), {
    final: !followedMore,
  });
  // The next page reads on from the last part taken; when everything read
  // was already on the page, from the last part read.
  const followedCursor = followedMore
    ? positionOf(followedFill.more ? followedFill.rows[followedFill.rows.length - 1] : followedAll[followedSize - 1])
    : null;

  const makesMore = makesFill.more || makesRead.hasMore;
  const makesCursor = makesMore
    ? positionOf(makesFill.more ? makesFill.rows[makesFill.rows.length - 1] : makesRead.rows[makesRead.rows.length - 1])
    : null;

  const newestMore = newestFill.more || newestRead.rows.length > newestSize;
  const newestCursor = newestMore
    ? positionOf(newestFill.more ? newestFill.rows[newestFill.rows.length - 1] : newestRead.rows[newestSize - 1])
    : null;

  // The Marketplace counts a member's own parts for their car; Home leaves a
  // member's own parts out everywhere (H-9), so those it read are taken off.
  const countOf = new Map(
    vehicleKeys.map((key, index) => {
      const count = carCounts[index];
      const own = carReads[index].rows.length - carRows[index].length;
      return [key, count === null || count > CAR_COUNT_CAP ? count : Math.max(0, count - own)];
    })
  );
  const partsForCars = blocks.reduce((total, block) => total + block.cards.length, 0);

  return {
    name,
    plan,
    carCount,
    cars: cars.map((car) => {
      const vehicle = carVehicle(car);
      return {
        car,
        href: carMarketplaceHref(car),
        count: vehicle ? countOf.get(`${vehicle.vehicle}|${vehicle.vyear ?? ""}`) ?? null : null,
      };
    }),
    blocks,
    // "That's everything" is only true when every car was read and no block
    // was cut short (one that was has "See all" instead). A garage of cars
    // the catalogue does not know was not read at all, so nothing is said.
    forYourCarsLine:
      plan.forYourCars && vehicleKeys.length > 0 && !blocksCut && !carsFailed ? forYourCarsLine(partsForCars) : null,
    followed:
      plan.fromSellers && (arranged.placed.length > 0 || followedMore)
        ? { cards: arranged.placed, run: arranged.state, hasMore: followedMore, cursor: followedCursor }
        : null,
    makes:
      plan.moreForMakes && (makesFill.rows.length > 0 || makesMore)
        ? { cards: pick(cards, makesFill.rows), hasMore: makesMore, cursor: makesCursor, names: makes.map((make) => make.name) }
        : null,
    newest: { cards: pick(cards, newestFill.rows), hasMore: newestMore, cursor: newestCursor },
    sellers,
    seen: shownRows.map((row) => row.id),
  };
}

// ── A later page of one section ────────────────────────────────────────────

/**
 * The next page of a section that shows more in place, read on from
 * `cursor`. Who the member follows and what they drive are read here from
 * their session, never taken from the caller; the cursor is parsed, and a
 * cursor that is not one reads from the top.
 *
 * The rows come back in the database's order. The page drops what it already
 * shows and, for followed sellers, applies the run rule as it appends.
 */
export async function loadHomeSectionPage(supabase: Client, viewerId: string, section: HomeSection, cursor: string | null): Promise<HomePartsPage> {
  const size = section === "followed" ? FOLLOWED_BATCH_SIZE : HOME_PAGE_SIZE;
  let rows: PartRow[] = [];
  let hasMore = false;
  let cars: HomeCar[] = [];
  let error: unknown = null;

  if (section === "followed") {
    const [followedIds, member] = await Promise.all([readFollowedSellers(supabase, viewerId), readHomeCars(supabase, viewerId)]);
    cars = member.cars;
    const read = await followedRows(supabase, viewerId, followedIds, size + 1, cursor);
    error = read.error;
    hasMore = read.rows.length > size;
    rows = read.rows.slice(0, size);
  } else {
    cars = (await readHomeCars(supabase, viewerId)).cars;
    if (section === "makes") {
      const read = await makeRows(supabase, carMakes(cars), size, cursor);
      error = read.error;
      hasMore = read.hasMore;
      rows = read.rows;
    } else {
      const read = await marketplaceRows(supabase, {}, size + 1, cursor);
      error = read.error;
      hasMore = read.rows.length > size;
      rows = read.rows.slice(0, size);
    }
  }
  if (error) {
    reportError(`[home] more ${section} parts failed`, error);
    throw new Error("Could not load more parts");
  }

  const next = hasMore ? positionOf(rows[rows.length - 1]) : null;
  const shown = notOwn(rows, viewerId);
  const { cards } = await buildCards(supabase, viewerId, shown, cars);
  const page = pick(cards, shown);
  return { cards: section === "followed" ? page.map(asFollowed) : page, hasMore, cursor: next };
}
