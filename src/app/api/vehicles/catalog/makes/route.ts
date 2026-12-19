import { getPickerMakes } from "@/lib/vehicles/catalog";

/**
 * The makes the car picker offers, A to Z, the popular ones with their place. Public
 * reference data, heavily cacheable; it changes only when the catalogue does.
 */
export async function GET() {
  return Response.json(
    { makes: await getPickerMakes() },
    { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" } },
  );
}
