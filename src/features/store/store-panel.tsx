import type { SupabaseClient } from "@supabase/supabase-js";

import { PartCard, PartGrid } from "@/components/commerce";
import { FilterGroup, FilterLink } from "@/components/ui";
import { MarketplaceResults } from "@/features/marketplace/results";
import type { Database } from "@/lib/database.types";
import { reportError } from "@/lib/monitoring";
import { FIRST_PARTS } from "@/lib/store/first-parts";
import { fetchStorePage } from "@/lib/store/query";
import { parseStoreTab, storeTabsFor, type StoreTab } from "@/lib/store/visible-statuses";

/** Says what the count is a count of — "12 parts available" over a page of
 *  sold parts was simply untrue. The owner's All holds what isn't live too,
 *  so it doesn't call it all for sale or sold. */
export function storeHeading(tab: StoreTab, total: number, isOwner = false): string {
  const n = total.toLocaleString("en-US");
  const parts = total === 1 ? "part" : "parts";
  if (tab === "sold") return `${n} sold`;
  if (tab === "hidden") return `${n} not live`;
  if (tab === "all") return isOwner ? `${n} ${parts}: for sale, sold and not live` : `${n} ${parts}, for sale and sold`;
  return `${n} ${parts} for sale`;
}

/** What an empty tab says: about that tab, never another's (an empty Sold
 *  tab is not "No parts for sale"). */
export function storeEmpty(tab: StoreTab, isOwner: boolean): { title: string; body: string } {
  switch (tab) {
    case "sold":
      return { title: "Nothing sold yet", body: isOwner ? "Parts you sell show up here." : "Parts they sell show up here." };
    case "hidden":
      return { title: "Nothing waiting on you", body: "Drafts, paused parts and parts a buyer is paying for show up here." };
    case "all":
      return isOwner
        ? { title: "Nothing here yet", body: "Parts you list, or release off a build, show up here." }
        : { title: "No parts yet", body: "When they list something, it shows up here." };
    default:
      return isOwner
        ? { title: "Nothing for sale", body: "Parts you list, or release off a build, show up here." }
        : { title: "No parts for sale", body: "When they list something, it shows up here." };
  }
}

/**
 * A member's store (P-6): the marketplace's grid and card, for one seller.
 *
 * One component because the store is reached two ways — the public profile
 * and the member's own /profile — and they must be the same thing. Which
 * statuses it may show is decided from `isOwner`, which the CALLER derives
 * from the session; the `tab` it is handed can only narrow that.
 */
export async function StorePanel({
  supabase,
  sellerId,
  isOwner,
  viewerId,
  basePath,
  tab: rawTab,
  page,
}: {
  supabase: SupabaseClient<Database>;
  sellerId: string;
  isOwner: boolean;
  viewerId: string | null;
  /** The profile URL this store sits on; `?view=parts` is appended. */
  basePath: string;
  tab: string | undefined;
  page: number;
}) {
  const tab = parseStoreTab(rawTab, isOwner);
  const storePage = await fetchStorePage(supabase, { sellerId, isOwner, viewerId, tab, page });
  const empty = storeEmpty(tab, isOwner);

  return (
    <>
      <FilterGroup ariaLabel="Which parts to show" scroll className="mb-4">
        {storeTabsFor(isOwner).map((t) => (
          <FilterLink
            key={t.key}
            href={t.key === "active" ? `${basePath}?view=parts` : `${basePath}?view=parts&status=${t.key}`}
            selected={tab === t.key}
            scroll={false}
          >
            {t.label}
          </FilterLink>
        ))}
      </FilterGroup>
      {/* The same grid and the same card as the marketplace — a part should
          not look like a different object because of which page it is on. */}
      <MarketplaceResults
        page={storePage}
        basePath={basePath}
        params={{ view: "parts", status: tab === "active" ? undefined : tab }}
        store={{ pageParam: "listingsPage", heading: (total) => storeHeading(tab, total, isOwner) }}
        isLoggedIn={Boolean(viewerId)}
        viewerId={viewerId}
        emptyTitle={empty.title}
        emptyBody={empty.body}
      />
    </>
  );
}

/** How many of a member's parts are for sale; null when it can't be counted. */
export async function forSaleCount(
  supabase: SupabaseClient<Database>,
  sellerId: string
): Promise<number | null> {
  const { count, error } = await supabase
    .from("listings")
    .select("id", { count: "exact", head: true })
    .eq("seller_id", sellerId)
    .eq("status", "active");
  if (error) {
    reportError("[profile] parts for sale could not be counted", { sellerId, error });
    return null;
  }
  return count ?? null;
}

/**
 * A profile's Overview (P-4): the first FIRST_PARTS of a member's parts for sale,
 * newest first, as the Marketplace's cards. The Parts tab has the rest.
 */
export async function StoreFirstParts({
  supabase,
  sellerId,
  isOwner,
  viewerId,
  path,
}: {
  supabase: SupabaseClient<Database>;
  sellerId: string;
  isOwner: boolean;
  viewerId: string | null;
  /** The profile the cards sit on: what a save or like revalidates. */
  path: string;
}) {
  const page = await fetchStorePage(supabase, { sellerId, isOwner, viewerId, tab: "active", pageSize: FIRST_PARTS });
  if (page.status !== "success" || page.results.length === 0) {
    return page.status === "success" ? null : <p className="text-body text-ink-2">These parts could not be loaded. Open the Parts tab to try again.</p>;
  }
  return (
    <PartGrid label="For sale">
      {/* The seller is whose profile this is: the card doesn't say it again. */}
      {page.results.map((part, i) => (
        <PartCard key={part.id} part={{ ...part, seller: null }} isLoggedIn={Boolean(viewerId)} viewerId={viewerId} path={path} eager={i < 4} />
      ))}
    </PartGrid>
  );
}
