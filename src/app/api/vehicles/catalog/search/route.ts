import { abuseIdentity, attributedNetworkIdentity } from "@/lib/abuse-identity";
import { RATE_LIMITS, allowAction } from "@/lib/rate-limit";
import { findCatalogCars } from "@/lib/vehicles/catalog";

const MAX_QUERY = 80;

/**
 * The car picker's search as you type: models across every make
 * ("golf", "vw golf r", "evo"), and the year when one was typed with them.
 * Public reference data, so no sign-in; limited like autocomplete.
 */
export async function GET(request: Request) {
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim();
  if (!q || q.length > MAX_QUERY) return Response.json({ cars: [], year: null });

  const visitor = attributedNetworkIdentity(request.headers);
  const rule = visitor ? RATE_LIMITS.carSearch : RATE_LIMITS.carSearchUnattributed;
  if (!(await allowAction(rule, visitor ?? abuseIdentity(request.headers)))) {
    return Response.json(
      { cars: [], year: null },
      { status: 429, headers: { "Retry-After": String(rule.windowSeconds), "Cache-Control": "no-store" } },
    );
  }
  return Response.json(await findCatalogCars(q), {
    headers: { "Cache-Control": "public, max-age=300, s-maxage=3600" },
  });
}
