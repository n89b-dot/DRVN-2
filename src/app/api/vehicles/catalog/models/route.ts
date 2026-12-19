import { getPickerModels } from "@/lib/vehicles/catalog";

/**
 * One make's models for the car picker, the popular ones with their place,
 * aliases included so it can match "Rabbit" to Golf. Public reference data,
 * cacheable.
 */
export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("make") ?? "";
  const makeId = Number.parseInt(raw, 10);
  if (!Number.isFinite(makeId) || makeId <= 0) {
    return Response.json({ models: [] }, { status: 400 });
  }
  return Response.json(
    { models: await getPickerModels(makeId) },
    { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" } },
  );
}
