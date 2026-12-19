"use server";

import { readKeptCards, readWallNow, readWallPage, type WallPage } from "@/lib/home/reads";
import { reportError } from "@/lib/monitoring";
import { parseWallState, WALL_IDENTITY, type WallCard } from "@/lib/home/rules";
import { CATEGORIES } from "@/lib/marketplace/taxonomy";
import { createClient } from "@/lib/supabase/server";

import { MARKS_MOST } from "./wall-memory";

/** `reset`: the wall on screen is no longer the one the member has (a car
 *  removed or matched afresh since): it is drawn again, not read on. */
export type MoreWall = ({ ok: true; reset?: false } & WallPage) | { ok: true; reset: true } | { ok: false };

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
  cursor: string,
  identity: string,
): Promise<MoreWall> {
  if (typeof cursor !== "string" || !params || typeof params !== "object")
    return { ok: false };
  if (typeof identity !== "string" || !WALL_IDENTITY.test(identity)) return { ok: false };
  const clean = (value: unknown) =>
    typeof value === "string" && value.length <= 120 ? value : undefined;
  const raw = {
    whose: clean(params.whose),
    cat: clean(params.cat),
    sub: clean(params.sub),
  };

  const supabase = await createClient();
  // Verified locally against the project's signing keys (getClaims), not a
  // round trip to the auth server on every page. Row security still checks
  // each read.
  const { data: verified } = await supabase.auth.getClaims();
  const viewerId =
    typeof verified?.claims.sub === "string" && verified.claims.sub
      ? verified.claims.sub
      : null;
  if (!viewerId)
    return { ok: true, cards: [], cursor: null, incomplete: false };

  try {
    const page = await readWallPage(
      supabase,
      viewerId,
      (cars) =>
        parseWallState(raw, {
          carSlugs: cars.map((car) => car.slug),
          categories: CATEGORIES,
        }),
      cursor,
      identity,
    );
    return "reset" in page ? { ok: true, reset: true } : { ok: true, ...page };
  } catch {
    // Already reported where it failed. The wall offers to try again.
    return { ok: false };
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Parts the wall kept from an earlier visit, as they are now. */
export type KeptCards =
  | {
      ok: true;
      reset?: false;
      /** Each part read afresh: price, state, Save and Like, its line for this
       *  wall, and the tier it stands in now (none: no longer this wall's). */
      cards: WallCard[];
      /** Parts no longer readable: unavailable, with nothing said about fit. */
      gone: string[];
    }
  /** The wall is no longer the one the member has: it is drawn again. */
  | { ok: true; reset: true }
  | { ok: false };

/**
 * The parts a wall kept for Back, read again when the member comes Back
 * (night review, finding 7): a part saved on its own page shows saved, one
 * sold since says so, and what it says about fit is read from the listing
 * as it is now, for this wall, never kept. Read under the member's session,
 * for their own cars, for the wall `params` and `identity` name.
 */
export async function keptCards(
  params: { whose?: string; cat?: string; sub?: string },
  identity: string,
  ids: string[],
): Promise<KeptCards> {
  if (!params || typeof params !== "object" || !Array.isArray(ids)) return { ok: false };
  if (typeof identity !== "string" || !WALL_IDENTITY.test(identity)) return { ok: false };
  const wanted = [...new Set(ids.filter((id) => typeof id === "string" && UUID.test(id)))].slice(0, MARKS_MOST);
  if (!wanted.length) return { ok: true, cards: [], gone: [] };
  const clean = (value: unknown) => (typeof value === "string" && value.length <= 120 ? value : undefined);
  const raw = { whose: clean(params.whose), cat: clean(params.cat), sub: clean(params.sub) };
  const supabase = await createClient();
  const { data: verified } = await supabase.auth.getClaims();
  const viewerId = typeof verified?.claims.sub === "string" && verified.claims.sub ? verified.claims.sub : null;
  if (!viewerId) return { ok: false };
  const readState = (cars: { slug: string }[]) => parseWallState(raw, { carSlugs: cars.map((car) => car.slug), categories: CATEGORIES });
  const cards: WallCard[] = [];
  const gone: string[] = [];
  try {
    // Their cars and follows once: is this still their wall?
    const wall = await readWallNow(supabase, viewerId, readState);
    if (wall.identity !== identity) return { ok: true, reset: true };
    // Then a hundred parts at a time: each read names its parts in the address.
    for (let at = 0; at < wanted.length; at += 100) {
      const read = await readKeptCards(supabase, viewerId, wall, wanted.slice(at, at + 100));
      cards.push(...read.cards);
      gone.push(...read.gone);
    }
  } catch (error) {
    reportError("[home] kept parts read failed", error);
    return { ok: false };
  }
  return { ok: true, cards, gone };
}
