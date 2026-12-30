import type { ReactNode } from "react";

import { PartCard, PartGrid } from "@/components/commerce";
import { ButtonLink, EmptyState, Pagination, RowMeta, Said, Statement, TextLink } from "@/components/ui";
import { cx } from "@/lib/format";
import { COUNT_CAP, type ListingPage } from "@/lib/marketplace/query";
import { carState, listHref, marketplaceHref, refinementCount, withoutFilters, type ListingFilters } from "@/lib/marketplace/state";
import { getCategory } from "@/lib/marketplace/taxonomy";
import { withParams } from "@/lib/url-params";

import { MarketplaceRetrievalError } from "./retrieval-error";
import type { ShopCar } from "./shop-car";
import { MarketplaceViewEvent } from "./view-events";

type ListProps = {
  page: ListingPage;
  /** Powers each card's engagement strip (auth prompt when signed out). */
  isLoggedIn?: boolean;
  /** Lets a card hide purchase controls on the viewer's own listing. */
  viewerId?: string | null;
};

/** A page of part cards and the way to the next. */
function PartsList({ page, isLoggedIn = false, viewerId = null, dense = false, narrowedAt, returnPath, hrefFor }: Omit<ListProps, "page"> & {
  page: Extract<ListingPage, { status: "success" }>;
  dense?: boolean;
  /** Where this list's searches and filters go: the whole Marketplace (its
   *  categories are paths under it), or a shop's own page. */
  narrowedAt: string;
  returnPath: string;
  hrefFor: (page: number, position: { after?: string; before?: string }) => string;
}) {
  const { results, page: current, hasMore } = page;
  return (
    <>
      <PartGrid label="Parts for sale" dense={dense} narrows={{ keep: narrowedAt, within: narrowedAt }}>
        {results.map((listing, index) => (
          <PartCard key={listing.id} part={listing} share eager={index === 0} isLoggedIn={isLoggedIn} viewerId={viewerId} path={returnPath} />
        ))}
      </PartGrid>
      <Pagination
        page={current}
        hasMore={hasMore}
        // The next page starts after this page's last part, the previous one
        // before its first: read from there, not by skipping. Page one, and
        // any page without a position, skips as before.
        hrefFor={(p) => hrefFor(p, {
          after: p === current + 1 && page.nextCursor ? page.nextCursor : undefined,
          before: p === current - 1 && p > 1 && page.prevCursor ? page.prevCursor : undefined,
        })}
        // The range is with the page links, and only when there is more than
        // one page: on one page it would repeat the count.
        status={`Showing ${(current - 1) * page.pageSize + 1}–${(current - 1) * page.pageSize + results.length}`}
        className="!mt-8"
      />
    </>
  );
}

/**
 * The Parts tab on a profile (P-6): the Marketplace's card, in the plain
 * grid, and none of its state. It pages on its own key (the profile has two
 * paged tabs), returns to the store rather than to /marketplace, logs no
 * marketplace view, and its count says what it is a count OF.
 */
export function StoreResults({ page, isLoggedIn, viewerId, basePath, params, pageParam, heading, emptyTitle, emptyBody }: ListProps & {
  basePath: string;
  /** Current query params, preserved across page links. */
  params: Record<string, string | undefined>;
  pageParam: string;
  heading: (total: number) => string;
  emptyTitle: string;
  emptyBody: string;
}) {
  if (page.status === "error") return <MarketplaceRetrievalError reference={page.errorReference} />;
  const words = heading(page.total);
  return (
    <>
      <div className="mb-4" role="status" aria-live="polite" aria-atomic="true">
        <h2 className="min-w-0 text-section [overflow-wrap:anywhere]"><Said block words={words}>{words}</Said></h2>
      </div>
      {page.results.length === 0 ? (
        <EmptyState
          icon="search"
          title={page.total > 0 ? "No parts on this page" : emptyTitle}
          action={page.total > 0 ? <ButtonLink href={withParams(basePath, params, { [pageParam]: undefined })}>Back to page one</ButtonLink> : undefined}
        >
          {page.total > 0 ? "Return to the first page to see the available parts." : emptyBody}
        </EmptyState>
      ) : (
        <PartsList
          page={page}
          isLoggedIn={isLoggedIn}
          viewerId={viewerId}
          narrowedAt={basePath}
          returnPath={withParams(basePath, params)}
          hrefFor={(p, position) => withParams(basePath, params, { [pageParam]: p === 1 ? undefined : String(p), ...position })}
        />
      )}
    </>
  );
}

/** What an empty list says to do, and its one button, one step wider each
 *  time: the filters off, the whole category, everything for the car, every
 *  part. The words never offer to take off a filter that isn't on, the button
 *  never does nothing, and the car stays while there is anywhere wider to go. */
export function emptyWayOut(filters: ListingFilters): { body: string; label: string; href: string } {
  const category = filters.category ? getCategory(filters.category)?.label : undefined;
  if (refinementCount({ ...filters, fit: undefined }) > 0) {
    return {
      body: "Take a filter off, or save the search and check back.",
      label: "Clear filters",
      href: listHref({ ...withoutFilters(filters), subcategory: undefined }),
    };
  }
  if (filters.subcategory) {
    return {
      body: `Look at the rest of ${category}, or save the search and check back.`,
      label: `See all ${category}`,
      href: listHref({ ...filters, subcategory: undefined }),
    };
  }
  if ((filters.vehicle || filters.fit) && (category || filters.q)) {
    const car = filters.fit ? "your cars" : "this car";
    return { body: `Look at every part for ${car}, or save the search and check back.`, label: `See all for ${car}`, href: listHref(carState(filters)) };
  }
  return { body: "Save the search and check back, or look at every part.", label: "Shop every part", href: listHref({}) };
}

/**
 * The Marketplace's list of parts (M-13): over it, in words, the car or the
 * search it answers, and a count only once a car is chosen; the parts; the
 * next page. A category with neither says nothing over its parts, the page's
 * title being just above.
 */
export function MarketplaceResults({ page, filters, car, isLoggedIn, viewerId, save }: ListProps & {
  filters: ListingFilters;
  car: ShopCar | null;
  /** Save search: under the parts on a phone, whose controls have no room for it. */
  save?: ReactNode;
}) {
  if (page.status === "error") return <MarketplaceRetrievalError reference={page.errorReference} />;
  const { results, page: current, total } = page;
  // A filtered view is counted up to COUNT_CAP; past it the count reads "10,000+".
  const capped = page.totalIsCapped === true;
  const count = capped ? `${(page.totalCap ?? COUNT_CAP).toLocaleString("en-US")}+` : total.toLocaleString("en-US");
  const parts = `${count} ${total === 1 && !capped ? "part" : "parts"} for `;
  const search = filters.q ? `“${filters.q}”` : null;
  // Where there is nothing: the part type or the category, when one is open.
  // With a search or a filter on, all it can say is that nothing matches.
  const category = filters.category ? getCategory(filters.category) : undefined;
  const place = category?.subcategories.find((sub) => sub.slug === filters.subcategory)?.label ?? category?.label;
  const nothing = `${filters.q || refinementCount({ ...filters, fit: undefined }) ? "No match" : "Nothing"}${place ? ` in ${place}` : ""} for `;
  const words = car ? (total ? `${parts}${car.whose}` : `${nothing}${car.whose} yet`) : search;
  const wayOut = emptyWayOut(filters);
  const said = (
    <div role="status" aria-live="polite" aria-atomic="true">
      {words ? (
        <Statement as="div" size="xs" className="shop__said">
          <h2 className="mr-2 inline"><Said words={words}>
            {car ? (total ? <><span className="shop__n">{count}</span>{parts.slice(count.length)}<strong>{car.whose}</strong></> : <>{nothing}<strong>{car.whose}</strong> yet</>) : <strong>{search}</strong>}
          </Said></h2>
          {search && <>{" "}<TextLink press href={listHref(filters, { q: undefined })} className="text-small tracking-normal">Clear search</TextLink></>}
        </Statement>
      ) : (
        <h2 className="sr-only">Parts for sale</h2>
      )}
    </div>
  );
  return (
    <>
      {current === 1 && <MarketplaceViewEvent viewKey={marketplaceHref(filters)} entry={{ kind: "results", count: total, hasQuery: Boolean(filters.q), filters: refinementCount(filters), category: Boolean(filters.category) }} />}
      {said}
      {results.length === 0 && total > 0 ? (
        <EmptyState icon="search" title="No parts on this page" action={<ButtonLink href={marketplaceHref(filters, { page: undefined })}>Back to page one</ButtonLink>}>
          Return to the first page to see the available parts.
        </EmptyState>
      ) : results.length === 0 ? (
        <div className={cx("shop__none", words && "shop__none--said")}>
          {!car && <Statement as="p" size="xs">No parts match that yet</Statement>}
          <p className="text-body text-ink-3">Parts arrive as owners release them from their builds. {wayOut.body}</p>
          <ButtonLink variant="live" href={wayOut.href}>{wayOut.label}</ButtonLink>
          {save && <div className="min-[901px]:hidden">{save}</div>}
        </div>
      ) : (
        <>
          {page.searchTruncated && <RowMeta role="status" className="mb-4">More matches may be available. Add a make, model or part number to narrow your search.</RowMeta>}
          {page.corrections?.length ? <RowMeta className="mb-4">Including results for {page.corrections.map(c => `“${c.correction}”`).join(", ")}.</RowMeta> : null}
          <PartsList
            page={page}
            isLoggedIn={isLoggedIn}
            viewerId={viewerId}
            dense
            narrowedAt="/marketplace"
            returnPath={marketplaceHref(filters)}
            hrefFor={(p, position) => marketplaceHref(filters, { page: p === 1 ? undefined : String(p), after: undefined, before: undefined, ...position })}
          />
          {save && <div className="mt-6 min-[901px]:hidden">{save}</div>}
        </>
      )}
    </>
  );
}
