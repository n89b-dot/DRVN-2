import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { orderCars } from "@/lib/cars/order";
import { carMarketplaceHref } from "@/lib/home/rules";
import { reportError } from "@/lib/monitoring";
import { requiredRead } from "@/lib/supabase/required-read";
import { generationChoicesFor, type GenerationChoice } from "@/lib/vehicles/generation-choices";

/**
 * Everything the garage knows about one car, measured — the numbers a
 * build sheet dimensions, plus the facts that decide its work orders.
 * One round of bounded queries over the owner's car ids; no per-car N+1.
 */
export type GarageSheet = {
  id: string;
  slug: string;
  year: number | null;
  make: string;
  model: string | null;
  cover_image_url: string | null;
  cover_focal: { x: number | null; y: number | null };
  is_public: boolean;
  created_at: string;
  color: string | null;
  tags: string[];
  /** The catalogue knows the car's make and model, so parts can be matched
   *  to it and counted. A car typed by hand that never matched has no count. */
  catalogued: boolean;
  /** The car's catalogue ids and year, for counting the parts listed for it. */
  catalog_make_id: number | null;
  catalog_model_id: number | null;
  /** G-3's stat strip reads these. They come from the VIN decode or the
   *  owner's own entry; a car with none of them simply has no strip. */
  trim: string | null;
  engine: string | null;
  drivetrain: string | null;
  /** The car's generation (20261020100000), when resolved or chosen. */
  generationId: number | null;
  /** A changeover year: two or more generations fit, and the owner is asked
   *  (vehicles.md, "Generations"). Empty when there's nothing to ask. */
  generationChoices: GenerationChoice[];
  /** Sheet number in the garage — order the cars were added. */
  index: number;
  photos: number;
  /** Every photo on the car, cover first — the plate swipes through them. */
  photoUrls: string[];
  mods: number;
  /** Listed and buyable now. */
  partsLive: number;
  /** Reserved by a checkout in progress — not live, not sold yet. */
  partsHeld: number;
  /** Every sold listing, including ones the seller marked sold elsewhere. */
  partsSold: number;
  /** DRVN sales only (RR-09): what buyers paid for parts off this car on
   *  paid orders, less refunds, before fees and shipping. Never asking
   *  prices, and never a part marked sold somewhere else. */
  salesCents: number;
  salesCount: number;
  openOffers: number;
  likes: number;
  /** G-6, "Parts for this car": the Marketplace opened on this car, by the
   *  same `vehicle` and `vyear` its own car picker writes, and the same
   *  address Home's row for the car opens. A car the catalogue does not know
   *  opens the "Fits my garage" filter. */
  partsHref: string;
};

export type GarageCar = {
  id: string;
  slug: string;
  make: string;
  model: string | null;
  year: number | null;
  cover_image_url: string | null;
  cover_focal_x: number | null;
  cover_focal_y: number | null;
  is_public: boolean;
  created_at: string;
  color: string | null;
  tags: string[];
  trim: string | null;
  engine: string | null;
  drivetrain: string | null;
  catalog_make_id: number | null;
  catalog_model_id: number | null;
  generation_id: number | null;
};

/** The owner's cars, main car first — step one of the garage. Split from
 *  the measuring so the page can start the focused car's editors as soon as
 *  it knows which car that is, beside the measuring rather than after it. */
export async function loadGarageCars(
  supabase: SupabaseClient<Database>,
  ownerId: string
): Promise<GarageCar[]> {
  // P-5: the member's own answer to "which car comes first?", not the
  // accident of which they added first.
  // RR-11: a failed read is not an empty garage — that would offer "add the
  // car you're building" to someone who already has three.
  const [carsResult, profileResult] = await Promise.all([
    supabase
      .from("cars")
      .select("id, slug, make, model, year, cover_image_url, cover_focal_x, cover_focal_y, is_public, created_at, color, tags, trim, engine, drivetrain, catalog_make_id, catalog_model_id, generation_id")
      .eq("owner_id", ownerId),
    supabase.from("profiles").select("main_car_id").eq("id", ownerId).maybeSingle(),
  ]);
  const carRows = requiredRead(carsResult, "your cars");
  const profile = requiredRead(profileResult, "your profile");
  return orderCars(carRows ?? [], profile?.main_car_id);
}

export async function loadGarageSheets(
  supabase: SupabaseClient<Database>,
  ownerId: string
): Promise<GarageSheet[]> {
  return measureGarageSheets(supabase, await loadGarageCars(supabase, ownerId));
}

/** One round over the cars' ids: the photos the plate swipes through, and
 *  everything else counted by the database (RR-25) — the sheet used to fetch
 *  every mod, listing and like row to count them here. The function still
 *  returns a car's update and follower numbers; nothing here reads them
 *  (posting is off and only a member can be followed, December 2026). */
export async function measureGarageSheets(
  supabase: SupabaseClient<Database>,
  cars: GarageCar[]
): Promise<GarageSheet[]> {
  if (!cars.length) return [];
  const ids = cars.map((c) => c.id);

  // Changeover years: the generations of the models whose cars have none yet,
  // so the sheet can ask. An optional read — without it, no picker today.
  const unresolvedModels = [...new Set(cars.filter((c) => c.generation_id == null && c.catalog_model_id != null).map((c) => c.catalog_model_id as number))];
  const [imagesResult, statsResult, generationsResult] = await Promise.all([
    supabase.from("car_images").select("car_id, url, position").in("car_id", ids).order("position"),
    supabase.rpc("garage_car_stats", { p_cars: ids }),
    unresolvedModels.length
      ? supabase.from("vehicle_generations").select("id, model_id, name, platform_code, year_start, year_end").in("model_id", unresolvedModels)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (generationsResult.error) reportError("[garage] generations unreadable", generationsResult.error);
  const generations = generationsResult.data ?? [];
  // RR-11: these are the sheet's own numbers — a failed read is shown as a
  // failed page with "Try again", never as a zero nobody counted.
  const images = requiredRead(imagesResult, "your cars' photos");
  const stats = requiredRead(statsResult, "your cars' numbers");

  const photoUrlsBy = new Map<string, string[]>();
  for (const img of images ?? []) {
    const list = photoUrlsBy.get(img.car_id) ?? [];
    list.push(img.url);
    photoUrlsBy.set(img.car_id, list);
  }
  const statsBy = new Map((stats ?? []).map((row) => [row.car_id, row]));

  return cars.map((car, index) => {
    const row = statsBy.get(car.id);
    const photos = photoUrlsBy.get(car.id) ?? [];
    return {
      id: car.id,
      slug: car.slug,
      year: car.year,
      make: car.make,
      model: car.model,
      cover_image_url: car.cover_image_url,
      cover_focal: { x: car.cover_focal_x, y: car.cover_focal_y },
      is_public: car.is_public,
      created_at: car.created_at,
      color: car.color,
      tags: car.tags ?? [],
      catalogued: Boolean(car.catalog_make_id && car.catalog_model_id),
      catalog_make_id: car.catalog_make_id,
      catalog_model_id: car.catalog_model_id,
      index: index + 1,
      photos: photos.length,
      photoUrls: (() => {
        const rest = photos.filter((u) => u !== car.cover_image_url);
        return car.cover_image_url ? [car.cover_image_url, ...rest] : rest;
      })(),
      trim: car.trim,
      engine: car.engine,
      drivetrain: car.drivetrain,
      generationId: car.generation_id,
      generationChoices: generationChoicesFor(car, generations),
      partsHref: carMarketplaceHref(car),
      mods: row?.mods ?? 0,
      partsLive: row?.parts_live ?? 0,
      partsHeld: row?.parts_held ?? 0,
      partsSold: row?.parts_sold ?? 0,
      salesCents: Number(row?.sales_cents ?? 0),
      salesCount: row?.sales_count ?? 0,
      openOffers: row?.open_offers ?? 0,
      likes: row?.likes ?? 0,
    };
  });
}

type WorkOrder = { label: string; href: string; live?: boolean };

/**
 * What's next for this car: its open work orders, in the order a workshop
 * would take them. Money waiting beats housekeeping, and the car page's gaps
 * come before a reminder to list. Stops at three so the list is a plan, not
 * a backlog. Empty when the car is in good order. An empty mod list isn't
 * one: Current mods, beside it, already says so with Add a mod. Each goes to
 * where it is fixed.
 */
export function workOrders(s: GarageSheet): WorkOrder[] {
  const out: WorkOrder[] = [];
  if (s.openOffers > 0)
    out.push({
      label: `${s.openOffers} open offer${s.openOffers === 1 ? "" : "s"} on parts off this car`,
      href: "/offers",
      live: true,
    });
  if (!s.cover_image_url) out.push({ label: "No cover photo yet", href: `/garage?car=${s.id}&view=media` });
  if (!s.is_public) out.push({ label: "The car's page is private", href: `/garage/${s.id}/edit` });
  if (s.partsLive === 0 && s.partsHeld === 0 && s.mods > 0) out.push({ label: "Nothing listed off it yet", href: `/sell?car=${s.id}` });
  return out.slice(0, 3);
}
