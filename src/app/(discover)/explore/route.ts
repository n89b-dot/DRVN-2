import { NextResponse, type NextRequest } from "next/server";

import { exploreRedirectHref } from "@/lib/marketplace/state";

/**
 * Explore is gone (PRD 2026-12 N-6). An old link, bookmark or search-engine
 * result for `/explore` opens the Marketplace, carrying the search and the
 * filters both pages understood (`exploreRedirectHref` says which).
 *
 * Temporary (307), not permanent: a browser keeps a permanent redirect for
 * good, and Explore is parked, not ruled out for ever.
 */
export function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const raw: Record<string, string[]> = {};
  for (const key of new Set(params.keys())) raw[key] = params.getAll(key);
  return NextResponse.redirect(new URL(exploreRedirectHref(raw), request.url), 307);
}
