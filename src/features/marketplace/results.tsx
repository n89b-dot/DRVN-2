import { PartCard, PartGrid } from "@/components/commerce";
import {
  ButtonLink,
  EmptyState,
  Pagination,
  RowMeta,
  Said,
} from "@/components/ui";
import { COUNT_CAP, type ListingPage } from "@/lib/marketplace/query";
import { withParams } from "@/lib/url-params";
import { cx } from "@/lib/format";
import { clearRefinements, hasMarketplaceSearch, marketplaceHref, refinementCount, type ListingFilters } from "@/lib/marketplace/state";
import { MarketplaceRetrievalError } from "./retrieval-error";
import { MarketplaceViewEvent } from "./view-events";
import type { ReactNode } from "react";

/** The results' head, empty/error recovery, shopping cards and pagination:
 * the Marketplace's results, and the Parts tab on a profile (`store`).
 *
 * The Marketplace's head says what the results are in words ("Parts for
 * sale", the category, the search in quotes: `heading`), and gives a count
 * only while a vehicle is chosen, where someone is filtering for their car
 * (Neil, 13 Dec 2026). With nothing found the empty state says so, and the
 * head keeps only its controls.
 */
/**
 * The way out of an empty search for a car. Clearing the car only shows
 * every part when nothing else narrows the search: with words, a category
 * or a filter still set, the button says it clears the car and no more.
 */
export function vehicleEscape(params: ListingFilters): { label: string; body: string } {
  const narrowed = Boolean(params.q || params.category || refinementCount(params) > 0);
  return narrowed
    ? { label: "Clear vehicle", body: "Clear the vehicle and keep the rest of your search, or choose another vehicle." }
    : { label: "Show all parts", body: "Show all parts, or choose another vehicle." };
}

export function MarketplaceResults({
  page,
  basePath,
  params,
  emptyTitle = "Nothing matches yet",
  emptyBody = "Try widening the filters, or check back — parts arrive as people pull them off.",
  isLoggedIn = false,
  viewerId = null,
  store,
  heading = "Parts for sale",
  headingRepeatsTitle = false,
  quietOnPhone = false,
  headEndOnPhone = true,
  vehicleLabel,
  headEnd,
}: {
  /** The heading only says again what the page's title says (a category or
   *  a part type, nothing searched): it stays for screen readers and is not
   *  drawn. A count ("12 parts found") is always drawn. */
  headingRepeatsTitle?: boolean;
  /** Below 640px the heading stays for screen readers and is not drawn
   *  (nothing chosen: the parts follow the page's own controls). A count
   *  is always drawn. */
  quietOnPhone?: boolean;
  /** Whether anything in `headEnd` is drawn below 640px; when neither it
   *  nor the heading is, the head's row takes no room on a phone. */
  headEndOnPhone?: boolean;
  /** Controls on the head's row: Save search, and the sort from 1024px. */
  headEnd?: ReactNode;
  /** What the results are, in words, when no vehicle is chosen. */
  heading?: string;
  /** The chosen vehicle's name ("2018 BMW 330i"), for the empty state. */
  vehicleLabel?: string;
  page: ListingPage;
  basePath: string;
  /** Current query params, preserved across sort and page links. */
  params: Record<string, string | undefined>;
  emptyTitle?: string;
  emptyBody?: string;
  /** Powers each card's engagement strip (auth prompt when signed out). */
  isLoggedIn?: boolean;
  /** Lets a card hide purchase controls on the viewer's own listing. */
  viewerId?: string | null;
  /** A member's store (P-6): the marketplace's grid and card, and none of
   *  its state. It pages on its own key (the profile has two paged tabs),
   *  returns to the store rather than to /marketplace, logs no marketplace
   *  view, and says what the count is a count OF — sold parts are in it. */
  store?: { heading: (total: number) => string; pageParam: string };
}) {
  if (page.status === "error") return <MarketplaceRetrievalError reference={page.errorReference} />;
  const { results, page: current, hasMore, total } = page;
  // A filtered view is counted up to COUNT_CAP; past it the count reads "10,000+".
  const capped = page.totalIsCapped === true;
  const countLabel = capped ? `${(page.totalCap ?? COUNT_CAP).toLocaleString("en-US")}+` : total.toLocaleString("en-US");
  const hasFilters = hasMarketplaceSearch(params);
  const resetHref = marketplaceHref(clearRefinements(params));
  const pageParam = store?.pageParam ?? "page";
  const returnPath = store ? withParams(basePath, params) : marketplaceHref(params);
  // Where this list's searches and filters go: the whole Marketplace (its
  // categories are paths under it), or a shop's own page.
  const narrowedAt = basePath.startsWith("/marketplace") ? "/marketplace" : basePath;
  const counted = Boolean(store) || Boolean(params.vehicle);
  const words = store
    ? store.heading(total)
    : counted
      ? `${countLabel} ${total === 1 && !capped ? "part" : "parts"} found`
      : heading;
  const noneAtAll = results.length === 0 && total === 0;
  const quietHeading = headingRepeatsTitle && !store && !counted;
  const quietPhoneHeading = quietOnPhone && !store && !counted;
  const headingOnPhone = !(noneAtAll && !store) && !quietHeading && !quietPhoneHeading;
  const viewEvent = !store && current === 1 ? <MarketplaceViewEvent viewKey={marketplaceHref(params)} entry={{ kind: "results", count: total, hasQuery: Boolean(params.q), filters: refinementCount(params), category: Boolean(params.category) }} /> : null;
  // With nothing drawn in it on a phone, the head's row leaves the results
  // deck's flow (and so its 16px gap), so the parts sit right under the
  // vehicle row. It stays in the page as the results' live status.
  const summary = (
    <div className={cx("mb-4 flex flex-wrap items-center gap-x-4 gap-y-2", quietHeading ? "justify-end" : "justify-between", !headingOnPhone && !headEndOnPhone && "max-[639px]:absolute")} role="status" aria-live="polite" aria-atomic="true">
      {/* A long search word breaks rather than running off a phone. */}
      {!(noneAtAll && !store) && <h2 className={cx("min-w-0 text-section [overflow-wrap:anywhere]", quietHeading && "sr-only", quietPhoneHeading && "max-[639px]:sr-only")}><Said block words={words}>{words}</Said></h2>}
      {headEnd}
    </div>
  );

  // "Clear the filters" only means something when filters are set — an empty
  // category with no query shouldn't offer a no-op escape hatch.
  if (results.length === 0) {
    return (
      <>
      {viewEvent}
      {summary}
      <EmptyState
        icon="search"
        title={total > 0 ? "No parts on this page" : params.vehicle && vehicleLabel && !store ? `Nothing listed for your ${vehicleLabel} yet` : hasFilters ? "No parts match this search" : emptyTitle}
        action={
          total > 0 ? <ButtonLink href={withParams(basePath, params, { [pageParam]: undefined, category: undefined, subcategory: undefined })} >Back to page one</ButtonLink>
          : params.vehicle && !store ? <ButtonLink href={marketplaceHref(params, { vehicle: undefined, vyear: undefined, page: undefined })} >{vehicleEscape(params).label}</ButtonLink>
          : refinementCount(params) > 0 ? <ButtonLink href={resetHref} >Clear filters</ButtonLink>
          : params.q ? <ButtonLink href={withParams(basePath, params, { q: undefined, page: undefined, category: undefined, subcategory: undefined })} >Clear search</ButtonLink>
          : undefined
        }
      >
        {total > 0 ? "Return to the first page to see the available parts." : params.vehicle && vehicleLabel && !store ? vehicleEscape(params).body : hasFilters ? `Try another search or remove a filter.${params.category ? " Your category stays selected." : ""}` : emptyBody}
      </EmptyState>
      </>
    );
  }

  return (
    <>
      {viewEvent}
      {summary}
      {page.searchTruncated && <RowMeta role="status" className="mb-4">More matches may be available. Add a make, model or part number to narrow your search.</RowMeta>}
      {page.corrections?.length ? <RowMeta className="mb-4">Including results for {page.corrections.map(c => `“${c.correction}”`).join(", ")}.</RowMeta> : null}
      {/* Beside the Marketplace's filter column a card may be narrower, so
          four fit at 1440 (M-15); a shop's page has no such column. */}
      <PartGrid label="Parts for sale" dense={!store} narrows={{ keep: narrowedAt, within: narrowedAt }}>
          {results.map((listing, index) => (
            <PartCard
              key={listing.id}
              part={listing}
              share
              eager={index === 0}
              isLoggedIn={isLoggedIn}
              viewerId={viewerId}
              path={returnPath}
            />
          ))}
      </PartGrid>

      <Pagination
        page={current}
        hasMore={hasMore}
        hrefFor={(p) =>
          withParams(basePath, params, {
            [pageParam]: p === 1 ? undefined : String(p),
            // The next page starts after this page's last part, the previous
            // one before its first: read from there, not by skipping. Page
            // one, and any page without a position, skips as before.
            after: p === current + 1 && page.nextCursor ? page.nextCursor : undefined,
            before: p === current - 1 && p > 1 && page.prevCursor ? page.prevCursor : undefined,
            category: undefined,
            subcategory: undefined,
          })
        }
        /* The range is with the page links, and only when there is more
           than one page: on one page it would repeat the count. */
        status={`Showing ${(current - 1) * page.pageSize + 1}–${(current - 1) * page.pageSize + results.length}`}
        className="!mt-8"
      />
    </>
  );
}
