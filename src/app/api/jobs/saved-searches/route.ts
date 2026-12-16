import { trackedWorker } from "@/lib/tracked-worker";
import { cronAuthorized } from "@/lib/cron-auth";
import { NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { listingRowsQuery } from "@/lib/marketplace/query";
import { readSavedSearch } from "@/lib/marketplace/saved-search";
import { marketplaceHref } from "@/lib/marketplace/state";
import { deliverNotification } from "@/lib/notifications/deliver";
import { flushMonitoring, reportError } from "@/lib/monitoring";

export const dynamic = "force-dynamic";

/**
 * The half-hourly notice job: two passes that share this route's timer
 * (drvn-saved-search-worker) and health record (savedSearches) and nothing
 * else. Either can fail without stopping the other, and the run is unhealthy
 * if either did. Runs behind CRON_SECRET like the transfer worker and media
 * GC (see docs/production-runbook.md).
 */
async function run(request: Request) {
  if (!cronAuthorized(request)) {
    return new NextResponse(null, { status: 404 });
  }

  const admin = createAdminClient();
  try {
    // First: it is one short database call, and the saved-search pass below
    // can use most of the time this route is allowed.
    const followedSellers = await followedSellerPass(admin);
    const searches = await savedSearchPass(admin);
    return NextResponse.json(
      { ...searches.body, followedSellers: followedSellers.body },
      { status: searches.status !== 200 ? searches.status : followedSellers.failed ? 503 : 200 },
    );
  } finally {
    await flushMonitoring();
  }
}

type Admin = ReturnType<typeof createAdminClient>;

/**
 * Followed-seller notices (PRD 2026-12 B-2): a member is told, in the app,
 * when a seller they follow lists a part. One notice per seller per run,
 * with the count ("Kaito listed 3 new parts"; one part is named), never one
 * per part. No email, no push.
 *
 * The whole pass is one database call, public.deliver_followed_seller_notices
 * (20261208150000): it reads the parts first put on sale since its marker and
 * for sale now, writes the notices and moves the marker in one transaction,
 * so a failed run sends nothing and the next one reads the same parts again.
 * Who is told (following when the part was listed, switch on, not suspended,
 * no block either way) is decided there. A part that also matches one of the
 * member's saved searches raises both notices.
 *
 * A run reads at most 2,000 parts; `more` says the next run has some waiting.
 */
async function followedSellerPass(admin: Admin): Promise<{ failed: boolean; body: Record<string, unknown> }> {
  try {
    const { data, error } = await admin.rpc("deliver_followed_seller_notices");
    if (error) {
      reportError("[followed-sellers] pass failed", { code: error.code });
      return { failed: true, body: { error: true } };
    }
    const out = (data && typeof data === "object" && !Array.isArray(data) ? data : {}) as Record<string, unknown>;
    return {
      failed: false,
      body: { parts: Number(out.parts) || 0, notified: Number(out.notified) || 0, more: out.more === true },
    };
  } catch (error) {
    reportError("[followed-sellers] pass failed", { error: String(error) });
    return { failed: true, body: { error: true } };
  }
}

/**
 * Saved-search matching (brief §C/§D). One pass: for every saved search with
 * alerts ON, find active listings published since the last check that match its
 * params, and raise ONE quiet in-app notification summarizing them — never a
 * per-listing flood.
 *
 * The first pass for a search only stamps last_checked_at — nobody gets
 * alerted about inventory that predates their opt-in.
 *
 * "Published", not "created" (N73): a part saved as a draft and put on sale
 * later goes on the market when it is published, so that is when it enters
 * a window (listings.published_at, first publication, set by the database).
 *
 * Email is separate (N78): /api/jobs/saved-search-digests sends at most one
 * digest a day per search, from its own window, so nothing here changes it.
 */
async function savedSearchPass(admin: Admin): Promise<{ status: number; body: Record<string, unknown> }> {
  const started = new Date().toISOString();
  let checked = 0;
  let matchedSearches = 0;
  let notified = 0;
  let failed = 0;

  try {
    const { data: searches, error: searchError } = await admin
      .from("saved_searches")
      .select("*")
      .eq("alert", true)
      .order("last_checked_at", { ascending: true, nullsFirst: true })
      .limit(200);
    if (searchError) throw new Error(`Saved search lookup: ${searchError.code}`);

    for (const search of searches ?? []) {
      checked += 1;
      const params = readSavedSearch(search.params);
      if (!params) { failed += 1; reportError("[saved-searches] unsupported definition", { id: search.id }); continue; }
      const since = search.last_checked_at;

      // First pass after opt-in: establish the baseline, alert from then on.
      if (!since) {
        const { error } = await admin
          .from("saved_searches")
          .update({ last_checked_at: started })
          .eq("id", search.id);
        if (error) { failed += 1; reportError("[saved-searches] baseline failed", { id: search.id, code: error.code }); }
        continue;
      }

      // All criteria and visibility run before the limit; unlike the old
      // candidate-prefix path, a new match cannot be lost behind older rows.
      const { data: matches, count, error } = await listingRowsQuery(admin, params, search.user_id)
        .gt("published_at", since).lte("published_at", started).neq("seller_id", search.user_id)
        .order("published_at", { ascending: false }).order("id").limit(3);
      if (error) {
        failed += 1;
        reportError("[saved-searches] match query failed", { id: search.id, code: error.code });
        continue;
      }
      const matchCount = count ?? matches?.length ?? 0;
      if (matchCount > 0) {
        matchedSearches += 1;
        const destination = marketplaceHref(params);
        const outcome = await deliverNotification({
          userId: search.user_id,
          kind: "saved_search",
          section: "marketplace",
          title:
            matchCount === 1
              ? `New match for ${search.name}: ${matches?.[0]?.title ?? "A new part"}`
              : `${matchCount} new parts match ${search.name}`,
          body: (matches ?? [])
            .slice(0, 3)
            .map((m) => m.title)
            .join(" · "),
          href: destination,
          // The same three, in the same order: who sold each title above.
          listingRefs: (matches ?? []).slice(0, 3).map((m) => ({ id: m.id, seller_id: m.seller_id, title: m.title })),
        });
        if (outcome === "delivered") notified += 1;
        // Retain the cursor after a failed delivery so the next pass retries.
        if (outcome === "failed") { failed += 1; continue; }
      }

      const { error: cursorError } = await admin
        .from("saved_searches")
        .update({
          last_checked_at: started,
          ...(matchCount > 0 ? { last_matched_at: started } : {}),
        })
        .eq("id", search.id);
      if (cursorError) { failed += 1; reportError("[saved-searches] cursor update failed", { id: search.id, code: cursorError.code }); }
    }

    return { status: failed ? 503 : 200, body: { checked, matchedSearches, notified, failed } };
  } catch (error) {
    reportError("[saved-searches] pass failed", { error: String(error) });
    return { status: 500, body: { checked, matchedSearches, notified, error: true } };
  }
}

export async function POST(request: Request) { return trackedWorker("savedSearches", request, () => run(request)); }

export const maxDuration = 300;
