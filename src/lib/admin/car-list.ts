import "server-only";

import { reportError } from "@/lib/monitoring";
import { findCatalogCars } from "@/lib/vehicles/catalog";

import { adminReadClient } from "./guard";

/**
 * Cars members typed because DRVN's list doesn't have them
 * (20261229120000), one row for each make and model as typed. Read with the
 * service role; a decision goes through resolve_unlisted_car, which checks
 * the admin and the step-up itself.
 */

export const UNLISTED_CARS_PAGE_SIZE = 25;

export type UnlistedCar = {
  make: string;
  model: string;
  /** Garage cars and parts for sale that say it. */
  cars: number;
  listings: number;
  yearFrom: number | null;
  yearTo: number | null;
  firstAt: string;
  /** Names in the list that come near it. */
  near: string[];
  /** Why it was left as typed, and when. */
  reason: string | null;
  leftAt: string | null;
};

export type UnlistedCarsResult = {
  rows: UnlistedCar[];
  total: number;
  page: number;
  hasMore: boolean;
  /** The read failed: the page says so rather than "nothing to decide". */
  failed?: true;
};

/** Up to three listed cars near the typed words, by the picker's own search:
 *  all the words, else the make and the model's first word, else the model. */
async function nearInTheList(make: string, model: string): Promise<string[]> {
  for (const query of new Set([`${make} ${model}`, `${make} ${model.split(/\s+/)[0]}`, model])) {
    const { cars } = await findCatalogCars(query);
    if (cars.length) return cars.slice(0, 3).map((car) => `${car.make} ${car.model}`);
  }
  return [];
}

export async function getUnlistedCars(scope: "open" | "left", opts: { page?: number } = {}): Promise<UnlistedCarsResult> {
  const page = Math.max(0, opts.page ?? 0);
  const { data, error } = await (await adminReadClient()).rpc("unlisted_cars", {
    p_left: scope === "left",
    p_limit: UNLISTED_CARS_PAGE_SIZE,
    p_offset: page * UNLISTED_CARS_PAGE_SIZE,
  });
  if (error) {
    reportError("[admin] cars not in the list read failed", error);
    return { rows: [], total: 0, page, hasMore: false, failed: true };
  }
  const total = data?.[0]?.total ?? 0;
  const rows = await Promise.all(
    (data ?? []).map(async (row) => ({
      make: row.make,
      model: row.model,
      cars: row.cars,
      listings: row.listings,
      yearFrom: row.year_from,
      yearTo: row.year_to,
      firstAt: row.first_at,
      // Only a hint: without it the car can still be named or left.
      near: await nearInTheList(row.make, row.model).catch(() => []),
      reason: row.reason,
      leftAt: row.left_at,
    })),
  );
  return { rows, total, page, hasMore: (page + 1) * UNLISTED_CARS_PAGE_SIZE < total };
}

/** How many wait for a decision, for the console's menu; null when it can't be read. */
export async function countUnlistedCars(): Promise<number | null> {
  const { data, error } = await (await adminReadClient()).rpc("unlisted_cars", { p_limit: 1 });
  if (error) {
    reportError("[admin] nav count cars not in the list failed", error);
    return null;
  }
  return data?.[0]?.total ?? 0;
}
