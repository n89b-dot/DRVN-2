import { CAR_LIST_CACHE, getPickerMakes } from "@/lib/vehicles/catalog";

/**
 * The makes the car picker offers, A to Z, the popular ones with their place. Public
 * reference data, cached for a moment.
 */
export async function GET() {
  return Response.json(
    { makes: await getPickerMakes() },
    { headers: CAR_LIST_CACHE },
  );
}
