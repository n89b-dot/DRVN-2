"use server";

import { readWallPage, type WallPage } from "@/lib/home/reads";
import { parseWallState } from "@/lib/home/rules";
import { CATEGORIES } from "@/lib/marketplace/taxonomy";
import { createClient } from "@/lib/supabase/server";

export type MoreWall = ({ ok: true } & WallPage) | { ok: false };

/**
 * The wall's next page, as the member scrolls (H-16).
 *
 * What is chosen and the position are the page's words for where it is, so
 * both are checked rather than trusted: the state against the member's own
 * cars and the catalogue, the position by its shape. Everything that decides
 * WHAT a member may see (who they follow, what they drive, which parts are
 * theirs) is read from the session inside `readWallPage`.
 */
export async function loadMoreWall(
  params: { whose?: string; cat?: string; sub?: string },
  cursor: string
): Promise<MoreWall> {
  if (typeof cursor !== "string" || !params || typeof params !== "object") return { ok: false };
  const clean = (value: unknown) => (typeof value === "string" && value.length <= 120 ? value : undefined);
  const raw = { whose: clean(params.whose), cat: clean(params.cat), sub: clean(params.sub) };

  const supabase = await createClient();
  // Verified locally against the project's signing keys (getClaims), not a
  // round trip to the auth server on every page. Row security still checks
  // each read.
  const { data: verified } = await supabase.auth.getClaims();
  const viewerId = typeof verified?.claims.sub === "string" && verified.claims.sub ? verified.claims.sub : null;
  if (!viewerId) return { ok: true, cards: [], cursor: null, incomplete: false };

  try {
    const page = await readWallPage(supabase, viewerId, (cars) => parseWallState(raw, { carSlugs: cars.map((car) => car.slug), categories: CATEGORIES }), cursor);
    return { ok: true, ...page };
  } catch {
    // Already reported where it failed. The wall offers to try again.
    return { ok: false };
  }
}
