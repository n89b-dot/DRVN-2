"use server";

import { loadHomeSectionPage, type HomePartsPage, type HomeSection } from "@/lib/home/reads";
import { createClient } from "@/lib/supabase/server";

const SECTIONS: readonly HomeSection[] = ["followed", "makes", "newest"];

export type MoreHomeParts = ({ ok: true } & HomePartsPage) | { ok: false };

/**
 * The next page of one of Home's sections, for its "Show more" button (H-8,
 * D-10).
 *
 * The section and the position are the page's words for where it is, so both
 * are checked rather than trusted. Everything that decides WHAT a member may
 * see (who they follow, what they drive, which parts are theirs) is read
 * from the session inside `loadHomeSectionPage`, never taken from the caller.
 */
export async function loadMoreHomeParts(section: HomeSection, cursor: string | null): Promise<MoreHomeParts> {
  if (!SECTIONS.includes(section)) return { ok: false };
  const position = typeof cursor === "string" && cursor.length <= 200 ? cursor : null;

  const supabase = await createClient();
  // Verified locally against the project's signing keys (getClaims), not a
  // round trip to the auth server on every press. Row-level security still
  // checks each read.
  const { data: verified } = await supabase.auth.getClaims();
  const viewerId = typeof verified?.claims.sub === "string" && verified.claims.sub ? verified.claims.sub : null;
  if (!viewerId) return { ok: true, cards: [], hasMore: false, cursor: null };

  try {
    return { ok: true, ...(await loadHomeSectionPage(supabase, viewerId, section, position)) };
  } catch {
    // Already reported where it failed. The button stays, to try again.
    return { ok: false };
  }
}
