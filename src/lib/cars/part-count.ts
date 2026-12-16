import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { CAR_COUNT_CAP, carVehicle } from "@/lib/home/rules";
import { reportError } from "@/lib/monitoring";

type CatalogCar = { id: string; catalog_make_id: number | null; catalog_model_id: number | null; year: number | null };

/** Past this many different cars a page asks for no more counts: the rest
 *  keep their link to the Marketplace and say no number. */
export const CAR_COUNTS_MOST = 24;

/**
 * How many parts are listed for each of the member's own cars: the number
 * the Garage's cards and Manage say ("7 parts listed for it"), counted as
 * Home counts one car — the Marketplace's own count for the car's model and
 * year, leaving out the member's own parts, stopped one past CAR_COUNT_CAP so
 * a page can say "99+".
 *
 * One round, in parallel, and one read per different car: two cars of one
 * model and year share it. A car the catalogue doesn't know is not counted
 * (nothing can be matched to it), and neither is one past CAR_COUNTS_MOST. A
 * count that fails is reported and left out, so the page drops the number and
 * keeps the link. Missing from the map means "no number".
 *
 * Home counts its chosen car with this too, narrowed to the category and
 * subcategory the member picked (`narrow`), so the two pages never count a
 * car two ways.
 */
export async function countPartsForCars(
  supabase: SupabaseClient<Database>,
  viewerId: string,
  cars: CatalogCar[],
  narrow?: { cat: string | null; sub: string | null }
): Promise<Map<string, number>> {
  const byVehicle = new Map<string, { vehicle: string; vyear?: string; cars: string[] }>();
  for (const car of cars) {
    const vehicle = carVehicle(car);
    if (!vehicle) continue;
    const key = `${vehicle.vehicle}|${vehicle.vyear ?? ""}`;
    const known = byVehicle.get(key);
    if (known) known.cars.push(car.id);
    else if (byVehicle.size < CAR_COUNTS_MOST) byVehicle.set(key, { ...vehicle, cars: [car.id] });
  }
  const counted = await Promise.all(
    [...byVehicle.values()].map(async (vehicle) => {
      const { data, error } = await supabase.rpc("marketplace_count", {
        p_vehicle: vehicle.vehicle,
        p_vyear: Number(vehicle.vyear ?? 0),
        ...(narrow ? { p_category: narrow.cat ?? "", p_subcategory: narrow.sub ?? "" } : {}),
        p_not_seller: viewerId,
        p_cap: CAR_COUNT_CAP + 1,
      });
      if (error) reportError("[cars] parts count for a car failed", error);
      return { cars: vehicle.cars, n: error ? null : Number(data ?? 0) };
    })
  );
  const out = new Map<string, number>();
  for (const { cars: ids, n } of counted) if (n !== null) for (const id of ids) out.set(id, n);
  return out;
}

/** "7 parts listed for it", "99+ parts listed for it", "Nothing listed for it
 *  yet"; null when there is no number to say. */
export function partsForItLine(count: number | null | undefined): string | null {
  if (count === null || count === undefined) return null;
  if (count <= 0) return "Nothing listed for it yet";
  const figure = count > CAR_COUNT_CAP ? `${CAR_COUNT_CAP}+` : String(count);
  return `${figure} ${count === 1 ? "part" : "parts"} listed for it`;
}
