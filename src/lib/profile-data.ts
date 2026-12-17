import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { carFocal, type CarFocal } from "@/lib/cars/focal";
import { orderCars } from "@/lib/cars/order";
import { reportError } from "@/lib/monitoring";
import { boundedPage, MAX_PAGE } from "@/lib/page-param";

export type ProfileVehicle = {
  id: string;
  slug: string;
  year: number | null;
  make: string | null;
  model: string | null;
  /** The card's photo: the chosen cover, else the first photo. */
  cover: string | null;
  /** The chosen cover's saved framing; null for a first photo standing in. */
  coverFocal: CarFocal | null;
  /** Parts off it for sale now; null when they could not all be counted. */
  partsForSale: number | null;
  /** What is on it, in build order: each mod's brand, else its product. */
  modNames: string[];
  /** How many mods are on it. */
  modCount: number;
};

export type ProfileReview = {
  id: string;
  rating: number;
  body: string | null;
  date: string;
  reviewerName: string;
  reviewerUsername: string | null;
};

/**
 * A count is null when it could not be read: its fact is left out of the
 * line rather than shown as a zero. A list that could not be read says so
 * (`carsFailed`, `reviewsFailed`) rather than showing as empty.
 */
export type ProfileView = {
  vehicles: ProfileVehicle[];
  carsFailed: boolean;
  reviews: ProfileReview[];
  reviewsFailed: boolean;
  /** Null until they've been reviewed at least once, or when it can't be read. */
  rating: number | null;
  reviewCount: number | null;
  salesCount: number | null;
  followerCount: number | null;
  followingCount: number | null;
  /** Pagination: "Show more reviews". */
  reviewsPage: number;
  reviewsPageSize: number;
  reviewsHasMore: boolean;
};

export const PROFILE_REVIEWS_PAGE_SIZE = 20;
/** How many parts for sale are read to count them by the car they came off. */
export const SOURCE_COUNT_ROWS = 500;

function formatDate(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

/**
 * Loads what a member's profile shows besides their parts (the store reads
 * those itself): their cars, with what is on each and how many parts off it
 * are for sale, their reviews, and the counts for the facts line.
 *
 * `publicOnly` restricts to public cars for /u/[username].
 */
export async function loadProfileView(
  supabase: SupabaseClient<Database>,
  profileId: string,
  { publicOnly, reviewsPage: reviewsPageAsked = 1 }: { publicOnly: boolean; reviewsPage?: number }
): Promise<ProfileView> {
  // Whole pages within bounds before any offset or limit is computed (N79).
  const reviewsPage = boundedPage(reviewsPageAsked);
  const reviewsFrom = (reviewsPage - 1) * PROFILE_REVIEWS_PAGE_SIZE;

  // Everything below depends only on the profile id, so it goes out as one
  // parallel round, with photos and reviewer names embedded in the rows that
  // own them. This used to be a chain of dependent round trips (cars →
  // images → listings and reviews → all ratings → listing covers → reviewer
  // names), the deepest chain on the site.
  // P-5: main car first, then newest. Sorting by model year had the
  // profile lead with whichever car happened to be oldest on paper.
  // Each car's first photo only (it is a cover, never a gallery here), and
  // what is installed on it, in build order, for the brands line.
  let carsQuery = supabase
    .from("cars")
    .select("id, slug, year, make, model, created_at, cover_image_url, cover_focal_x, cover_focal_y, car_images(url, position), mod_items(brand, product, position)")
    .eq("owner_id", profileId)
    .eq("mod_items.status", "installed")
    .order("position", { referencedTable: "car_images" })
    .limit(1, { referencedTable: "car_images" })
    .order("position", { referencedTable: "mod_items" });
  if (publicOnly) carsQuery = carsQuery.eq("is_public", true);

  const [carsRes, sourceRows, mainCarRes, reviewsRes, salesRes, followRes, ratingRes] = await Promise.all([
    carsQuery,
    // Which car each part for sale came off, for "3 parts off it for sale"
    // on the car's row. One read, bounded: past the bound no car is given a
    // number rather than a short one.
    supabase
      .from("listings")
      .select("source_car_id")
      .eq("seller_id", profileId)
      .eq("status", "active")
      .not("source_car_id", "is", null)
      .limit(SOURCE_COUNT_ROWS + 1),
    supabase.from("profiles").select("main_car_id").eq("id", profileId).maybeSingle(),
    supabase
      .from("reviews")
      .select(
        "id, rating, body, created_at, reviewer_id, reviewer:profiles!reviews_reviewer_id_fkey(display_name, username)",
        { count: "exact" }
      )
      .eq("reviewee_id", profileId)
      .order("created_at", { ascending: false })
      .range(reviewsFrom, reviewsFrom + PROFILE_REVIEWS_PAGE_SIZE - 1),
    // Orders are private to their buyer and seller, so a visitor counting
    // them through RLS saw 0 sold. The function returns the total only.
    supabase.rpc("profile_sales_count", { p_profile: profileId }),
    // `follows` rows are private to the two people in them, so a visitor
    // counting through RLS saw 0. The function returns the totals only.
    supabase.rpc("profile_follow_counts", { p_profile: profileId }).maybeSingle(),
    // Average rating has to look at every review, not just the current page —
    // otherwise it would drift as the reviewer paged through history. The
    // database averages them: fetching the ratings stopped at 1,000 (N30).
    supabase.rpc("seller_review_summaries", { p_sellers: [profileId] }).maybeSingle(),
  ]);

  for (const [what, res] of [
    ["cars", carsRes],
    ["parts off each car", sourceRows],
    ["main car", mainCarRes],
    ["reviews", reviewsRes],
    ["sales count", salesRes],
    ["follow counts", followRes],
    ["rating", ratingRes],
  ] as const) {
    if (res.error) reportError(`[profile] ${what} could not be read`, { profileId, error: res.error });
  }

  const carList = orderCars(carsRes.error ? [] : (carsRes.data ?? []), mainCarRes.data?.main_car_id);

  const sourceComplete = !sourceRows.error && (sourceRows.data?.length ?? 0) <= SOURCE_COUNT_ROWS;
  const offCar = new Map<string, number>();
  if (sourceComplete) {
    for (const row of sourceRows.data ?? []) {
      if (row.source_car_id) offCar.set(row.source_car_id, (offCar.get(row.source_car_id) ?? 0) + 1);
    }
  }

  const vehicles: ProfileVehicle[] = carList.map((c) => {
    const mods = c.mod_items ?? [];
    return {
      id: c.id,
      slug: c.slug,
      year: c.year,
      make: c.make,
      model: c.model,
      cover: c.cover_image_url ?? c.car_images?.[0]?.url ?? null,
      coverFocal: c.cover_image_url ? carFocal(c) : null,
      partsForSale: sourceComplete ? (offCar.get(c.id) ?? 0) : null,
      modNames: mods.map((m) => (m.brand?.trim() || m.product?.trim() || "")).filter(Boolean),
      modCount: mods.length,
    };
  });

  const reviews: ProfileReview[] = (reviewsRes.error ? [] : (reviewsRes.data ?? [])).map((r) => {
    const reviewer = r.reviewer;
    return {
      id: r.id,
      rating: r.rating,
      body: r.body,
      date: formatDate(r.created_at),
      reviewerName: reviewer?.display_name ?? (reviewer?.username ? `@${reviewer.username}` : "A buyer"),
      reviewerUsername: reviewer?.username ?? null,
    };
  });

  const summary = ratingRes.error ? null : ratingRes.data;
  const rating = summary?.review_count ? Math.round(Number(summary.rating_avg) * 10) / 10 : null;
  const reviewsTotal = reviewsRes.error ? null : reviewsRes.count;
  const follows = followRes.error ? null : followRes.data;

  return {
    vehicles,
    carsFailed: Boolean(carsRes.error),
    reviews,
    reviewsFailed: Boolean(reviewsRes.error),
    rating,
    reviewCount: reviewsTotal ?? summary?.review_count ?? null,
    salesCount: salesRes.error || salesRes.data == null ? null : Number(salesRes.data),
    followerCount: follows ? Number(follows.followers ?? 0) : null,
    followingCount: follows ? Number(follows.following ?? 0) : null,
    reviewsPage,
    reviewsPageSize: PROFILE_REVIEWS_PAGE_SIZE,
    reviewsHasMore: reviewsPage < MAX_PAGE && (reviewsTotal ?? 0) > reviewsFrom + PROFILE_REVIEWS_PAGE_SIZE,
  };
}
