"use server";

import { readWallPage, type WallPage } from "@/lib/home/reads";
import { viewerMarks } from "@/lib/marketplace/query";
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
  cursor: string,
): Promise<MoreWall> {
  if (typeof cursor !== "string" || !params || typeof params !== "object")
    return { ok: false };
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
    );
    return { ok: true, ...page };
  } catch {
    // Already reported where it failed. The wall offers to try again.
    return { ok: false };
  }
}

/** The most parts whose marks one call reads: ten pages of the wall. */
const MARKS_MOST = 240;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A kept part as it is now: its state word for the card ("sold",
 *  "reserved", "unavailable"; none when for sale) and its price. */
export type WallPartNow = { id: string; status_flag: string | null; price_cents: number | null };

export type WallMarks =
  | {
      ok: true;
      saved: string[];
      liked: string[];
      /** Each part asked about, as it is now; null when that couldn't be read. */
      parts: WallPartNow[] | null;
    }
  | { ok: false };

/** The card's word for a part's state: none while it is for sale; "unavailable"
 *  for one paused, archived or no longer readable. */
function flagFor(status: string | null): string | null {
  if (status === "active") return null;
  if (status === "reserved" || status === "sold") return status;
  return "unavailable";
}

/**
 * Save and Like for parts the wall kept from an earlier visit, read again
 * when the member comes Back, so a part saved on its own page shows saved.
 * Only the member's own marks, read under their session.
 */
export async function wallMarks(ids: string[]): Promise<WallMarks> {
  if (!Array.isArray(ids)) return { ok: false };
  const wanted = [
    ...new Set(ids.filter((id) => typeof id === "string" && UUID.test(id))),
  ].slice(0, MARKS_MOST);
  if (!wanted.length) return { ok: true, saved: [], liked: [], parts: [] };
  const supabase = await createClient();
  const { data: verified } = await supabase.auth.getClaims();
  const viewerId =
    typeof verified?.claims.sub === "string" && verified.claims.sub
      ? verified.claims.sub
      : null;
  if (!viewerId) return { ok: false };
  const saved: string[] = [];
  const liked: string[] = [];
  const now = new Map<string, { status: string; price_cents: number }>();
  let partsRead = true;
  // A hundred at a time: each read names its parts in the address.
  for (let at = 0; at < wanted.length; at += 100) {
    const chunk = wanted.slice(at, at + 100);
    const [marks, listings] = await Promise.all([
      viewerMarks(supabase, viewerId, chunk, "home"),
      // Whether each is still for sale, and at what price: a part sold or
      // paused since it was kept says so on its card (the member's own
      // reading rights: one they can no longer see is unavailable).
      supabase.from("listings").select("id, status, price_cents").in("id", chunk).limit(chunk.length),
    ]);
    saved.push(...marks.saved);
    liked.push(...marks.liked);
    if (listings.error) partsRead = false;
    for (const row of listings.data ?? []) now.set(row.id, { status: row.status, price_cents: row.price_cents });
  }
  const parts = partsRead
    ? wanted.map((id) => {
        const row = now.get(id);
        return { id, status_flag: flagFor(row?.status ?? null), price_cents: row?.price_cents ?? null };
      })
    : null;
  return { ok: true, saved, liked, parts };
}
