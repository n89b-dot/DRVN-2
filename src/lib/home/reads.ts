import "server-only";

import { createHash } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { ListingCardData } from "@/components/ui";
import { carFocal, type CarFocal } from "@/lib/cars/focal";
import { orderCars, withMainCar } from "@/lib/cars/order";
import { countPartsForCars } from "@/lib/cars/part-count";
import type { Database } from "@/lib/database.types";
import { explainMatch, firstFit, FITMENT_ROW_LIMIT, shownForCar, type FitmentClaim, type MatchEvidence, type PartFit } from "@/lib/marketplace/fitment";
import { decodePosition, encodePosition, hydrateListingCards, viewerMarks } from "@/lib/marketplace/query";
import { reportError } from "@/lib/monitoring";
import { createAdminClient } from "@/lib/supabase/admin";
import { requiredRead } from "@/lib/supabase/required-read";

import {
  ALL_PARTS,
  arrangeBySeller,
  carVehicle,
  chosenCar,
  emptySellerRun,
  FOLLOWED_SELLER_LIMIT,
  followLine,
  HOME_CAR_LIMIT,
  mergeNewest,
  byNewest,
  SUGGESTED_SELLER_LIMIT,
  wallHref,
  type WallCard,
  type WallState,
} from "./rules";

/**
 * Home's reads (PRD H-15 to H-21). Home is one wall of parts for sale, and
 * every part on it is read the way the Marketplace reads parts: through
 * `marketplace_page` or the listings table under the member's own row
 * security, so a part that is sold, reserved or from a suspended seller is
 * never here. A member's own parts are left out (H-16), in the database
 * where it can (`p_not_seller`).
 *
 * The wall is read in tiers, newest first within each (H-16): parts that
 * fit the member's cars, then parts off the same model merged with sellers
 * they follow, then everything else. Narrowed to one car it is that car's
 * two tiers; on Following it is the followed sellers' parts. Every read of
 * a page goes out in one parallel round. The rules are in `./rules`.
 */

type Client = SupabaseClient<Database>;

/** The columns a card is built from, the Marketplace's own list. */
const CARD_COLUMNS =
  "id, title, description, created_at, published_at, price_cents, shipping_cents, shipping_mode, allows_collection, condition, location, source_car_id, part_number, brand, part_miles, part_miles_unit, seller_id, category, subcategory";

type PartRow = Pick<
  Database["public"]["Tables"]["listings"]["Row"],
  | "id" | "title" | "description" | "created_at" | "published_at" | "price_cents" | "shipping_cents" | "shipping_mode"
  | "allows_collection" | "condition" | "location" | "source_car_id" | "part_number" | "brand" | "part_miles"
  | "part_miles_unit" | "seller_id" | "category" | "subcategory"
>;

export type HomeCar = {
  id: string;
  slug: string;
  make: string | null;
  model: string | null;
  year: number | null;
  cover_image_url: string | null;
  /** The cover's saved framing, so the band crops it as everywhere else. */
  cover_focal?: CarFocal | null;
  created_at: string;
  catalog_make_id: number | null;
  catalog_model_id: number | null;
};

export type HomeSeller = {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  meta: string | null;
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
        "display_name, username, main_car_id, main_car:cars!profiles_main_car_id_fkey(id, slug, make, model, year, cover_image_url, cover_focal_x, cover_focal_y, created_at, catalog_make_id, catalog_model_id, owner_id)"
      )
      .eq("id", viewerId)
      .single(),
    supabase
      .from("cars")
      // owner_id rides along so the photo signer can check the cover's folder (N940).
      .select("id, slug, make, model, year, cover_image_url, cover_focal_x, cover_focal_y, created_at, catalog_make_id, catalog_model_id, owner_id", { count: "exact" })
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
        cover_focal: carFocal(car),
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

/** What one stream of the wall reads: the Marketplace's own read, or the
 *  parts of the sellers the member follows. */
type Stream =
  | { kind: "market"; fit?: boolean; via?: "stated" | "source"; vehicle?: string; vyear?: string }
  | { kind: "followed" };

/** What every stream is narrowed by (H-15's second and third steps). */
type Narrow = { cat: string | null; sub: string | null };

type Read = { rows: PartRow[]; error: unknown };

/** The newest parts the Marketplace would show for this stream, never the
 *  member's own, read on from `position`. */
async function marketRows(
  supabase: Client,
  viewerId: string,
  stream: Extract<Stream, { kind: "market" }>,
  narrow: Narrow,
  limit: number,
  position: string | null
): Promise<Read> {
  const after = decodePosition(position ?? undefined, "newest");
  const { data, error } = await supabase
    .rpc("marketplace_page", {
      p_category: narrow.cat ?? "",
      p_subcategory: narrow.sub ?? "",
      p_vehicle: stream.vehicle ?? "",
      p_vyear: Number(stream.vyear ?? 0),
      p_fit: stream.fit ?? false,
      p_fit_via: stream.via ?? "",
      p_not_seller: viewerId,
      p_sort: "newest",
      p_limit: limit,
      ...(after?.created ? { p_after_created: after.created, p_after_id: after.id } : {}),
    })
    .select(CARD_COLUMNS)
    .order("published_at", { ascending: false })
    .order("id", { ascending: false });
  return { rows: (data ?? []) as PartRow[], error };
}

/** Parts for sale from these sellers, newest first, read on from
 *  `position`. The listings table under the member's row security: a
 *  suspended seller's parts are not there to be read. */
async function followedRows(
  supabase: Client,
  viewerId: string,
  sellerIds: string[],
  narrow: Narrow,
  limit: number,
  position: string | null
): Promise<Read> {
  if (!sellerIds.length) return { rows: [], error: null };
  // rows-bounded: the builder is finished below with .limit(limit).
  let query = supabase
    .from("listings")
    .select(CARD_COLUMNS)
    .eq("status", "active")
    .in("seller_id", sellerIds)
    .neq("seller_id", viewerId);
  if (narrow.cat) query = query.eq("category", narrow.cat);
  if (narrow.cat && narrow.sub) query = query.eq("subcategory", narrow.sub);
  const after = decodePosition(position ?? undefined, "newest");
  // decodePosition lets through only a timestamp and a uuid, so both are
  // safe inside the filter; the quotes keep the timestamp's own dots and
  // colons from being read as the filter's.
  if (after?.created) {
    query = query.or(`published_at.lt."${after.created}",and(published_at.eq."${after.created}",id.lt.${after.id})`);
  }
  const { data, error } = await query
    .order("published_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  return { rows: (data ?? []) as PartRow[], error };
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
  // The cars the parts came off are read once, with the cards: their make
  // and model are the evidence for "same model as yours" (round 9, 34).
  const [cards, marks, claims] = await Promise.all([
    hydrateListingCards(supabase, rows, evidence.sources),
    viewerMarks(supabase, viewerId, ids, "home"),
    cars.length
      ? // A part can state many vehicles. Past the limit a card loses its
        // line about the member's car; it never gains one it has no evidence for.
        supabase.from("listing_fitments").select("listing_id, make, model, year_start, year_end").in("listing_id", ids).limit(FITMENT_ROW_LIMIT)
      : Promise.resolve({ data: [] as (FitmentClaim & { listing_id: string })[], error: null }),
  ]);
  // A card with no fit line is still a true card, so these are reported
  // and the page carries on (as `viewerMarks` does for Save and Like).
  if (claims.error) reportError("[home] fitment read failed", claims.error);
  evidence.complete = !claims.error && (claims.data ?? []).length < FITMENT_ROW_LIMIT;
  for (const claim of claims.data ?? []) {
    const bucket = evidence.claims.get(claim.listing_id) ?? [];
    bucket.push(claim);
    evidence.claims.set(claim.listing_id, bucket);
  }
  const rowById = new Map(rows.map((row) => [row.id, row]));
  return {
    evidence,
    cards: new Map(
      cards.map((card) => {
        const row = rowById.get(card.id);
        return [
          card.id,
          {
            ...card,
            viewer_saved: marks.saved.has(card.id),
            viewer_liked: marks.liked.has(card.id),
            fit: row ? garageFit(row, cars, evidence) : null,
            // Its kind, so Home can narrow the parts it already has (plan step 2).
            category: row?.category ?? null,
            subcategory: row?.subcategory ?? null,
          },
        ] as const;
      })
    ),
  };
}

/** A followed seller's part says who, and nothing about fit: one line. */
function asFollowed(card: ListingCardData): ListingCardData {
  return { ...card, shown_because: followLine(card.seller?.name), fit: null };
}

/**
 * What a card says on this wall. On Following, who, while they are followed. On one car's wall, that
 * car's evidence and nothing else (FT-2): it never keeps what another of
 * the member's cars gives it, since the sentence names this car and the
 * card says only "Fits". A year needed or outside the years is said; no
 * evidence, or evidence not all read, says nothing. On every car, the first
 * car it is shown for; a followed seller's part shown for none says who.
 */
function lineFor(
  card: ListingCardData,
  row: PartRow,
  plan: WallPlan,
  evidence: Evidence,
  { following, followedSeller }: { /** The wall is Following. */ following: boolean; followedSeller: boolean }
): ListingCardData {
  if (following) return followedSeller ? asFollowed(card) : { ...card, fit: null };
  if (plan.car) {
    const { year, make, model } = plan.car;
    const kind = evidence.complete ? evidenceKind(row, plan.car, evidence) : "unknown";
    return { ...card, fit: kind === "unknown" ? null : { kind, car: { year, make, model } } };
  }
  if (followedSeller && !shownForCar(card.fit)) return asFollowed(card);
  return card;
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
      return [
        {
          id: profile.id,
          username: profile.username,
          display_name: profile.display_name,
          avatar_url: profile.avatar_url,
          // No count of their parts: a count shows only for the member's own car.
          meta: row.same_model ? "Owns your model" : null,
        },
      ];
    });
  } catch (error) {
    reportError("[home] sellers to follow failed", error);
    return [];
  }
}


// ── The wall ───────────────────────────────────────────────────────────────

/** One page of the wall. Whole rows at two, three and four columns. */
export const WALL_PAGE_SIZE = 24;

/**
 * Why the cards of a tier are there (H-19): what the member's cars know
 * about them (`garage`), what the chosen car knows (`car`), or "You follow
 * {name}" (`followed`).
 */
type Line = "garage" | "car" | "followed";

/**
 * A tier's name says what it is, so a position taken on one page still
 * means the same tier on the next, even if the member followed someone or
 * added a car in between and the tiers moved. `rank` orders them: a tier
 * that has gone is read on from the next one, from its start.
 */
type TierName = "stated" | "near" | "newest" | "source" | "followed";
const TIER_RANK: Record<TierName, number> = { stated: 0, near: 1, source: 1, followed: 0, newest: 2 };

/** A stream's name, the key its position is kept under. */
type StreamName = "stated" | "source" | "followed" | "newest";
function streamName(stream: Stream): StreamName {
  if (stream.kind === "followed") return "followed";
  return stream.via ?? "newest";
}

/** One tier of the wall: its streams, merged newest first. */
type Tier = {
  name: TierName;
  streams: Stream[];
  line: Line;
  /** The newest parts: without them there is no wall (RR-11). */
  required?: boolean;
  /** Leave out the followed sellers' parts: an earlier tier showed them all. */
  dropFollowed?: boolean;
};

export type WallPlan = {
  tiers: Tier[];
  /** The chosen car, when one is chosen. */
  car: HomeCar | null;
  /** The chosen car is one the catalogue does not know: no part can be matched to it. */
  unmatched: boolean;
};

/**
 * H-16: the tiers of what is chosen. All parts is yours first, in full:
 * what fits your cars as the seller states it, then the same model merged
 * with sellers you follow, then everything else. One car is its own two
 * tiers. Following is the followed sellers' parts.
 */
export function wallPlan(state: WallState, cars: HomeCar[], followed: string[]): WallPlan {
  if (state.whose === "following") {
    return { tiers: followed.length ? [{ name: "followed", streams: [{ kind: "followed" }], line: "followed" }] : [], car: null, unmatched: false };
  }
  const car = chosenCar(state, cars);
  if (car) {
    const vehicle = carVehicle(car);
    if (!vehicle) return { tiers: [], car, unmatched: true };
    return {
      tiers: [
        { name: "stated", streams: [{ kind: "market", via: "stated", ...vehicle }], line: "car" },
        { name: "source", streams: [{ kind: "market", via: "source", ...vehicle }], line: "car" },
      ],
      car,
      unmatched: false,
    };
  }
  const tiers: Tier[] = [];
  if (cars.length) tiers.push({ name: "stated", streams: [{ kind: "market", fit: true, via: "stated" }], line: "garage" });
  const second: Stream[] = [
    ...(cars.length ? [{ kind: "market", fit: true, via: "source" } as const] : []),
    ...(followed.length ? [{ kind: "followed" } as const] : []),
  ];
  if (second.length) tiers.push({ name: "near", streams: second, line: "garage" });
  tiers.push({ name: "newest", streams: [{ kind: "market" }], line: "garage", required: true, dropFollowed: followed.length > 0 });
  return { tiers, car: null, unmatched: false };
}

/** Where the wall reads on from: the tier by name, each of its streams'
 *  positions by name, and the run of one seller the page ended on (B-1). */
type Cursor = { t: TierName; p: Partial<Record<StreamName, string>>; r: [string | null, number] };

const TIER_NAMES = Object.keys(TIER_RANK) as TierName[];
const STREAM_NAMES: StreamName[] = ["stated", "source", "followed", "newest"];

/**
 * Where in today's plan a cursor reads on: its own tier at its positions,
 * or, if that tier has gone, the next one from its start.
 */
function resume(plan: WallPlan, cursor: Cursor | null): { start: number; positions: (tier: Tier) => (string | null)[] } | null {
  const none = (tier: Tier) => tier.streams.map(() => null);
  if (!cursor) return { start: 0, positions: none };
  const same = plan.tiers.findIndex((tier) => tier.name === cursor.t);
  if (same >= 0) return { start: same, positions: (tier) => tier.streams.map((stream) => cursor.p[streamName(stream)] ?? null) };
  const later = plan.tiers.findIndex((tier) => TIER_RANK[tier.name] > TIER_RANK[cursor.t]);
  return later >= 0 ? { start: later, positions: none } : null;
}

export function encodeWallCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

/** A cursor the page sent back, checked rather than trusted; null when it is not one. */
export function decodeWallCursor(token: string | null | undefined): Cursor | null {
  if (typeof token !== "string" || !token || token.length > 600) return null;
  try {
    const value: unknown = JSON.parse(Buffer.from(token, "base64url").toString("utf8"));
    if (!value || typeof value !== "object") return null;
    const { t, p, r } = value as Record<string, unknown>;
    const position = (x: unknown) => x === null || (typeof x === "string" && x.length <= 200 && decodePosition(x, "newest") !== null);
    if (typeof t !== "string" || !TIER_NAMES.includes(t as TierName)) return null;
    if (!p || typeof p !== "object" || Array.isArray(p)) return null;
    const entries = Object.entries(p as Record<string, unknown>);
    if (entries.length > 2 || !entries.every(([name, at]) => STREAM_NAMES.includes(name as StreamName) && typeof at === "string" && position(at))) return null;
    if (!Array.isArray(r) || r.length !== 2 || !(r[0] === null || (typeof r[0] === "string" && r[0].length <= 64))) return null;
    if (!Number.isInteger(r[1]) || (r[1] as number) < 0 || (r[1] as number) > 3) return null;
    return { t: t as TierName, p: p as Cursor["p"], r: [r[0] as string | null, r[1] as number] };
  } catch {
    return null;
  }
}

export type WallPage = {
  cards: WallCard[];
  /** Where the next page reads from; null at the end. */
  cursor: string | null;
  /** A tier could not be read, so the end may not say "That is everything". */
  incomplete: boolean;
};

type Taken = { row: PartRow; tier: number; stream: number };

/**
 * One page of the wall, read on from `cursor`. Every stream of the tier the
 * cursor is in, and of every tier after it, is read in one parallel round;
 * the page is then filled in tier order, newest first within each, and
 * never twice the same part. A tier with more to read ends the page there,
 * even short, so a later tier never jumps ahead of it.
 *
 * On the first screen a failed tier is reported and left out (`incomplete`),
 * except the newest parts, which the page cannot do without (RR-11). On a
 * later page any failure throws, so the page can offer to try again.
 */
async function readTiers(
  supabase: Client,
  viewerId: string,
  plan: WallPlan,
  narrow: Narrow,
  cars: HomeCar[],
  followed: string[],
  cursor: Cursor | null
): Promise<WallPage> {
  const picked = await pickTiers(supabase, viewerId, plan, narrow, followed, cursor, WALL_PAGE_SIZE);
  const { cards, evidence } = await buildCards(
    supabase,
    viewerId,
    picked.ordered.map((item) => item.row),
    cars
  );
  return { cards: cardsFor(plan, picked.ordered, cards, evidence), cursor: picked.cursor, incomplete: picked.incomplete };
}

type Picked = { ordered: Taken[]; cursor: string | null; incomplete: boolean };

/** The rows of one page of the wall, in the order they are shown, and where
 *  the next page reads from: every read of `readTiers` but the cards'. */
async function pickTiers(
  supabase: Client,
  viewerId: string,
  plan: WallPlan,
  narrow: Narrow,
  followed: string[],
  cursor: Cursor | null,
  /** Cards a page: WALL_PAGE_SIZE, or AHEAD_PAGE_SIZE when read ahead. */
  size: number
): Promise<Picked> {
  const from = resume(plan, cursor);
  if (!from) return { ordered: [], cursor: null, incomplete: false };
  const { start } = from;
  const tiers = plan.tiers.slice(start);
  const firstPositions = tiers.length ? from.positions(tiers[0]) : [];
  if (!tiers.length) return { ordered: [], cursor: null, incomplete: false };
  // The tier read on from reads a page; the ones after it read more, so a
  // page still fills after the parts an earlier tier showed are left out.
  const limitFor = (k: number) => (k === 0 ? size : size * 2) + 1;

  const reads = await Promise.all(
    tiers.map((tier, k) =>
      Promise.all(
        tier.streams.map((stream, s) => {
          const position = k === 0 ? firstPositions[s] : null;
          return stream.kind === "market"
            ? marketRows(supabase, viewerId, stream, narrow, limitFor(k), position)
            : followedRows(supabase, viewerId, followed, narrow, limitFor(k), position);
        })
      )
    )
  );

  let incomplete = false;
  reads.forEach((tierReads, k) =>
    tierReads.forEach((read, s) => {
      if (!read.error) return;
      if (cursor) {
        reportError("[home] more wall parts failed", read.error);
        throw new Error("Could not load more parts");
      }
      if (tiers[k].required) requiredRead({ data: null, error: read.error }, "the newest parts");
      reportError(`[home] wall tier ${start + k} stream ${s} failed`, read.error);
      incomplete = true;
    })
  );

  const followedSet = new Set(followed);
  const taken: Taken[] = [];
  const takenIds = new Set<string>();
  let next: Cursor | null = null;

  for (let k = 0; k < tiers.length; k += 1) {
    const tier = tiers[k];
    const limit = limitFor(k);
    const tierReads = reads[k];
    const more = tierReads.map((read) => !read.error && read.rows.length >= limit);
    const lists = tierReads.map((read, s) => (read.error ? [] : read.rows.slice(0, limit - 1).map((row) => ({ ...row, stream: s }))));
    // Merged newest first, but never past the last row read of a stream
    // with more: a row older than that may have a newer one still unread.
    const bounds = lists.flatMap((list, s) => (more[s] && list.length ? [list[list.length - 1]] : []));
    const merged = mergeNewest(lists, Number.MAX_SAFE_INTEGER).rows;
    const positions = tier.streams.map((_, s) => (k === 0 ? firstPositions[s] : null));
    let stopped = false;
    for (const item of merged) {
      if (taken.length >= size || bounds.some((bound) => byNewest(item, bound) > 0)) {
        stopped = true;
        break;
      }
      positions[item.stream] = encodePosition("newest", item);
      if (takenIds.has(item.id)) continue;
      if (tier.dropFollowed && item.seller_id && followedSet.has(item.seller_id)) continue;
      takenIds.add(item.id);
      const { stream, ...row } = item;
      taken.push({ row, tier: start + k, stream });
    }
    if (stopped || more.some(Boolean)) {
      const p: Cursor["p"] = {};
      tier.streams.forEach((stream, s) => {
        if (positions[s]) p[streamName(stream)] = positions[s];
      });
      next = { t: tier.name, p, r: [null, 0] };
      break;
    }
  }

  // B-1: at most three in a row from one seller where followed sellers'
  // parts are merged in, carried on from where the last page ended.
  const runs = (tier: number) => sellerRuns(plan, tier);
  const before = taken.filter((item) => !runs(item.tier));
  const inRuns = taken.filter((item) => runs(item.tier));
  let ordered = taken;
  if (inRuns.length) {
    const last = taken[taken.length - 1];
    const carried = cursor && runs(start) ? cursor.r : ([null, 0] as const);
    const arranged = arrangeBySeller(
      { ...emptySellerRun<Taken & { id: string; seller_id: string | null }>(), seller: carried[0], count: carried[1] },
      inRuns.map((item) => ({ ...item, id: item.row.id, seller_id: item.row.seller_id })),
      { final: true }
    );
    const firstRun = taken.indexOf(inRuns[0]);
    ordered = [...before.filter((item) => taken.indexOf(item) < firstRun), ...arranged.placed, ...before.filter((item) => taken.indexOf(item) > firstRun)];
    if (next && runs(plan.tiers.findIndex((tier) => tier.name === next!.t)) && runs(last.tier)) next.r = [arranged.state.seller, Math.min(arranged.state.count, 3)];
  }

  return { ordered, cursor: next ? encodeWallCursor(next) : null, incomplete };
}

/** B-1 holds in this tier: followed sellers' parts are merged into it. */
function sellerRuns(plan: WallPlan, tier: number): boolean {
  return plan.tiers[tier]?.streams.some((stream) => stream.kind === "followed") ?? false;
}

/** Each row's card, saying what this wall says about it (H-19, FT-2), and
 *  where it stands on the wall, so Home can narrow the cards on screen at a
 *  tap (`previewFrom`): its tier, whether B-1 holds there, when it was
 *  listed, and when this read was made. */
function cardsFor(plan: WallPlan, ordered: Taken[], cards: Map<string, ListingCardData>, evidence: Evidence): WallCard[] {
  const readAt = Date.now();
  return ordered.flatMap((item): WallCard[] => {
    const card = cards.get(item.row.id);
    if (!card) return [];
    const tier = plan.tiers[item.tier];
    const place = {
      tier: tier.name,
      seller_run: sellerRuns(plan, item.tier),
      listed_at: item.row.published_at ?? item.row.created_at,
      read_at: readAt,
    };
    return [{ ...lineFor(card, item.row, plan, evidence, { following: tier.line === "followed", followedSeller: tier.streams[item.stream]?.kind === "followed" }), ...place }];
  });
}

/**
 * What a wall is, for the cards it can carry: the member, what is chosen,
 * and the cars the fit on its cards is read against (one car's, or every
 * car in the band's order, which decides whose fit a card shows). A page
 * read on, or a card kept for Back, belongs to one wall: if a car was
 * removed, replaced or matched to another model since, the wall is not the
 * one its cards were read for, and nothing of it is carried over (night
 * review, finding 6: a part shown "Fits" under another car's name).
 */
export function wallIdentity(viewerId: string, state: WallState, cars: HomeCar[]): string {
  const against = state.whose.startsWith("car:") ? cars.filter((car) => `car:${car.slug}` === state.whose) : state.whose === "all" ? cars : [];
  return createHash("sha256")
    .update(
      JSON.stringify([
        1,
        viewerId,
        state.whose,
        state.cat,
        state.sub,
        against.map((car) => [car.id, car.slug, car.catalog_make_id, car.catalog_model_id, car.make, car.model, car.year]),
      ])
    )
    .digest("hex");
}

export type WallData = WallPage & {
  /** The band's cars: the main car, then the newest. */
  cars: HomeCar[];
  followCount: number;
  plan: Pick<WallPlan, "car" | "unmatched">;
  /** The chosen car's count, capped one past CAR_COUNT_CAP (rules). */
  count: number | null;
  /** H-21: on Following, for a member who follows nobody. */
  sellers: HomeSeller[];
  /** What the wall is (`wallIdentity`): a page read on must be for the same one. */
  identity: string;
};

/** The wall's first screen for what is chosen. */
export async function readWall(supabase: Client, viewerId: string, readState: (cars: HomeCar[]) => WallState): Promise<WallData & { state: WallState }> {
  const [{ cars }, followed] = await Promise.all([readHomeCars(supabase, viewerId), readFollowedSellers(supabase, viewerId)]);
  const state = readState(cars);
  const plan = wallPlan(state, cars, followed);
  const [page, count, sellers] = await Promise.all([
    readTiers(supabase, viewerId, plan, state, cars, followed, null),
    // The Garage's count, narrowed to what is chosen: one way to count a car.
    plan.car && !plan.unmatched
      ? countPartsForCars(supabase, viewerId, [plan.car], state).then((counts) => counts.get(plan.car!.id) ?? null)
      : Promise.resolve(null),
    state.whose === "following" && !followed.length ? readSellersToFollow(supabase, viewerId) : Promise.resolve([]),
  ]);
  return {
    ...page,
    state,
    cars,
    followCount: followed.length,
    plan: { car: plan.car, unmatched: plan.unmatched },
    count,
    sellers,
    identity: wallIdentity(viewerId, state, cars),
  };
}

/**
 * The next page of the wall. Who the member follows and what they drive are
 * read here from their session, never taken from the caller; the state is
 * checked against their cars, and a cursor that is not one ends the wall.
 * A page for a wall that is no longer the one on screen (`identity`: a car
 * removed, replaced or matched afresh since) is not read: the wall is to be
 * drawn again (`reset`), never carried on with another car's parts.
 */
export async function readWallPage(
  supabase: Client,
  viewerId: string,
  readState: (cars: HomeCar[]) => WallState,
  token: string,
  identity: string
): Promise<WallPage | { reset: true }> {
  const cursor = decodeWallCursor(token);
  if (!cursor) return { cards: [], cursor: null, incomplete: false };
  const [{ cars }, followed] = await Promise.all([readHomeCars(supabase, viewerId), readFollowedSellers(supabase, viewerId)]);
  const state = readState(cars);
  if (wallIdentity(viewerId, state, cars) !== identity) return { reset: true };
  return readTiers(supabase, viewerId, wallPlan(state, cars, followed), state, cars, followed, cursor);
}

// ── Read ahead (docs/plans/2026-12-home-narrows-in-place.md, step 3) ───────

/** Cards a wall read ahead: two rows on most screens, never a whole page. */
export const AHEAD_PAGE_SIZE = 12;
/** Walls whose rows are read at once: few, so a tap's own reads are not crowded out. */
const AHEAD_AT_ONCE = 2;

export type AheadWall = {
  /** The wall, as its address names it: no kind chosen. */
  href: string;
  /** Its first cards, as its own page would draw them (fit lines its own). */
  cards: WallCard[];
  /** All of it was read, its fit too: only then may it supply a preview. */
  complete: boolean;
};

/**
 * The first cards of every wall the band offers, so a tap can answer at once
 * with parts Home already has (a preview: never a count or an ending): all
 * parts, each car on the band (HOME_CAR_LIMIT) and Following if they follow
 * anyone; at most eight, less the one already `drawn`. Each wall's rows are
 * read as its own page reads them, with no kind chosen (a kind filters what
 * is here, `previewFrom`); cars of one model and year share their read. The
 * cards of all of them are then filled in one round, each saying what its
 * own wall says. The cars and follows are read from the session: `drawn`
 * only leaves a wall out. A wall that cannot be read is left out, and its
 * tap waits for the server. `garage` is what All parts is (`wallIdentity`),
 * so the browser can tell an answer for another member or other cars.
 */
export async function readWallsAhead(
  supabase: Client,
  viewerId: string,
  { drawn, signal }: { drawn: string | null; signal?: AbortSignal }
): Promise<{ garage: string; walls: AheadWall[] }> {
  const [{ cars }, followed] = await Promise.all([readHomeCars(supabase, viewerId), readFollowedSellers(supabase, viewerId)]);
  const garage = wallIdentity(viewerId, ALL_PARTS, cars);
  const states: WallState[] = [
    ALL_PARTS,
    ...cars.map((car): WallState => ({ ...ALL_PARTS, whose: `car:${car.slug}` })),
    ...(followed.length ? [{ ...ALL_PARTS, whose: "following" } as WallState] : []),
  ].filter((state) => state.whose !== drawn);
  // Walls with the same reads (two cars of one model and year) read once.
  const reads = new Map<string, { plan: WallPlan; picked: Picked | null }>();
  const walls: { state: WallState; plan: WallPlan; key: string }[] = [];
  for (const state of states) {
    const plan = wallPlan(state, cars, followed);
    if (plan.unmatched || !plan.tiers.length) continue;
    const key = JSON.stringify(plan.tiers);
    if (!reads.has(key)) reads.set(key, { plan, picked: null });
    walls.push({ state, plan, key });
  }
  const waiting = [...reads.values()];
  for (let at = 0; at < waiting.length && !signal?.aborted; at += AHEAD_AT_ONCE) {
    await Promise.all(
      waiting.slice(at, at + AHEAD_AT_ONCE).map(async (read) => {
        try {
          read.picked = await pickTiers(supabase, viewerId, read.plan, ALL_PARTS, followed, null, AHEAD_PAGE_SIZE);
        } catch (error) {
          reportError("[home] read ahead failed", error);
        }
      })
    );
  }
  if (signal?.aborted) return { garage, walls: [] };
  // One round of covers, sellers, marks and fitments for every wall's rows,
  // a part on two walls read once.
  const rows = new Map<string, PartRow>();
  for (const { picked } of waiting) for (const item of picked?.ordered ?? []) rows.set(item.row.id, item.row);
  const { cards, evidence } = await buildCards(supabase, viewerId, [...rows.values()], cars);
  return {
    garage,
    walls: walls.flatMap(({ state, plan, key }) => {
      const picked = reads.get(key)?.picked;
      return picked ? [{ href: wallHref(state), cards: cardsFor(plan, picked.ordered, cards, evidence), complete: !picked.incomplete && evidence.complete }] : [];
    }),
  };
}

/** The card's word for a part's state: none while it is for sale; "unavailable"
 *  for one paused, archived or no longer readable. */
export function flagFor(status: string | null): string | null {
  if (status === "active") return null;
  if (status === "reserved" || status === "sold") return status;
  return "unavailable";
}

/** A wall as the member has it now: their cars and follows, read from the
 *  session, what is chosen, checked against them, and what the wall is. */
export type WallNow = { cars: HomeCar[]; followed: string[]; state: WallState; identity: string };

export async function readWallNow(supabase: Client, viewerId: string, readState: (cars: HomeCar[]) => WallState): Promise<WallNow> {
  const [{ cars }, followed] = await Promise.all([readHomeCars(supabase, viewerId), readFollowedSellers(supabase, viewerId)]);
  const state = readState(cars);
  return { cars, followed, state, identity: wallIdentity(viewerId, state, cars) };
}

/**
 * The tier of this wall a part stands in as its listing is now, by the rules
 * the tiers are read with (`wallPlan`, `marketplace_query_sql`), or null when
 * the wall would not have it: another kind, a seller no longer followed, a
 * fit withdrawn. Null too when its fitment was not all read, since nothing
 * then says where it stands. A car with no year is read every part stated
 * for its model, whatever the years; a garage only those stated for all. A
 * garage is read whole and judged here by the band's cars, so a part there
 * for a car past them is said to have moved, never wrongly to have stayed.
 */
function tierNow(row: PartRow & { status: string | null }, { cars, followed, state }: WallNow, plan: WallPlan, evidence: Evidence): TierName | null {
  if (row.status !== "active") return null;
  if ((state.cat && row.category !== state.cat) || (state.sub && row.subcategory !== state.sub)) return null;
  const isFollowed = Boolean(row.seller_id && followed.includes(row.seller_id));
  if (state.whose === "following") return isFollowed ? "followed" : null;
  if (plan.unmatched || !evidence.complete) return null;
  if (plan.car) {
    const kind = evidenceKind(row, plan.car, evidence);
    if (kind === "seller_stated" || (kind === "year_needed" && plan.car.year === null)) return "stated";
    return kind === "source_model" ? "source" : null;
  }
  const kinds = cars.filter((car) => car.make && car.model).map((car) => evidenceKind(row, car, evidence));
  if (kinds.includes("seller_stated")) return "stated";
  return isFollowed || kinds.includes("source_model") ? "near" : "newest";
}

/**
 * The cards a wall kept for Back, read again as they are now, for the wall
 * they are on (night review, finding 7): price and state, Save and Like,
 * and what each says about fit, from the listing's own fitment and source
 * car today, never from what was kept. A fit the seller has since removed,
 * a source car made private, a car of the member's replaced: none of it
 * survives. Each says the tier it stands in today, or none when this wall
 * would no longer have it. A part no longer readable is `gone`. The wall is read once by
 * the caller (`readWallNow`), who checks it is still the one on screen.
 * At most 100 parts a call (they are named in the address).
 */
export async function readKeptCards(supabase: Client, viewerId: string, wall: WallNow, ids: string[]): Promise<{ cards: WallCard[]; gone: string[] }> {
  const { cars, followed, state } = wall;
  const plan = wallPlan(state, cars, followed);
  const wanted = ids.slice(0, 100);
  const result = await supabase.from("listings").select(`${CARD_COLUMNS}, status`).in("id", wanted).limit(wanted.length);
  if (result.error) throw result.error;
  const rows = result.data ?? [];
  const { cards, evidence } = await buildCards(supabase, viewerId, rows, cars);
  const following = new Set(followed);
  const fresh = rows.flatMap((row) => {
    const card = cards.get(row.id);
    if (!card) return [];
    const line = lineFor(card, row, plan, evidence, {
      following: state.whose === "following",
      followedSeller: Boolean(row.seller_id && following.has(row.seller_id)),
    });
    return [{ ...line, status_flag: flagFor(row.status), tier: tierNow(row, wall, plan, evidence) ?? undefined }];
  });
  const found = new Set(fresh.map((card) => card.id));
  return { cards: fresh, gone: wanted.filter((id) => !found.has(id)) };
}
