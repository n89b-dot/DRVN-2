import Link from "next/link";
import { redirect } from "next/navigation";

import { AccountRowList, PartCard, PartGrid } from "@/components/commerce";
import {
  Block,
  ButtonLink,
  CursorPagination,
  Deck,
  EmptyState,
  FilterGroup,
  FilterLink,
  Finder,
  Foot,
  Narrowing,
  Note,
  ObjectRow,
  PageFrame,
  PageHead,
  Pagination,
  RowList,
  RowTitle,
  SortDropdown,
  Statement,
  TextLink,
  TileHead,
} from "@/components/ui";
import { FollowButton, SaveButton } from "@/features/social/buttons";
import { carFocal } from "@/lib/cars/focal";
import { withParams as buildParams } from "@/lib/url-params";
import { hydrateListingCards, withViewerMarks } from "@/lib/marketplace/query";
import { getPageClient as createClient, getViewer } from "@/lib/supabase/page-context";
import { reportError } from "@/lib/monitoring";
import { SavedSearchList } from "@/features/marketplace/saved-search-list";
import { savedSearchName } from "@/features/marketplace/saved-search-name";
import { carTitle } from "@/lib/vehicles/label";
import { cursorArgs, cursorPage, decodePageCursor, encodePageCursor, type PageCursor } from "@/lib/page-cursor";

import { ClearUnavailable } from "./clear-unavailable";

export const metadata = { title: "Saved - DRVN" };

type CarRowData = {
  id: string;
  slug: string;
  make: string | null;
  model: string | null;
  year: number | null;
  cover_image_url: string | null;
  cover_focal_x: number | null;
  cover_focal_y: number | null;
};

type SavedTab = "saved" | "following";
type SortKey = "newest" | "price";

const PAGE_SIZE = 24;
/** Each other section shows this many at a time, paged on its own (N68: they
 *  used to stop at 100 with no way to see older ones). */
const SECTION_SIZE = 24;

/** A Saved section, as saved_page (20261107180000) names it, and the query
 *  parameter that holds its position. Each section reads on independently,
 *  so paging one leaves the others where they were. Saves of parts nobody
 *  can see are only counted (saved_counts): the line under the parts says
 *  how many, and Clear them lets go of all of them. */
const SECTION_PARAM = {
  build: "cars",
  followed_seller: "sellers",
} as const;
type SectionKey = keyof typeof SECTION_PARAM;
type SavedSearchParams = { tab?: string; page?: string; q?: string; sort?: string } & Partial<
  Record<(typeof SECTION_PARAM)[SectionKey], string>
>;

function withParams(
  params: Record<string, string | undefined>,
  overrides: Record<string, string | undefined>
) {
  return buildParams("/saved", params, overrides);
}

type SectionPage = { ids: string[]; next: PageCursor | null; failed: boolean };

/** One page of a section: the ids of what the caller saved or follows, still
 *  there and still visible, newest first, from `before`. */
async function loadSection(
  supabase: Awaited<ReturnType<typeof createClient>>,
  collection: SectionKey,
  before: PageCursor | null
): Promise<SectionPage> {
  const { data, error } = await supabase.rpc("saved_page", {
    p_collection: collection,
    p_limit: SECTION_SIZE + 1,
    ...cursorArgs(before),
  });
  if (error) reportError(`[saved] failed to load ${collection}`, error);
  const page = cursorPage(data, SECTION_SIZE, (row) => ({ at: row.saved_at, id: row.target_id }));
  return { ids: page.rows.map((row) => row.target_id), next: page.next, failed: Boolean(error) };
}

const NO_SECTION: SectionPage = { ids: [], next: null, failed: false };

/**
 * Saved and followed, correctly labelled — and now complete at any size.
 *
 * Three bugs fixed here first (two originally, one newly found). "Sellers you
 * follow" read profile *saves*, but nothing in the app ever renders a save
 * button for a profile — so that section could never populate, while actual
 * follows appeared nowhere at all. There was no way to unsave anything from
 * this page. And the saved-parts query had no limit at all.
 *
 * Then OS-W22. The page read every save and follow (Supabase stops at 1,000
 * rows), counted them here, and asked for the things behind them with every
 * id in one URL — too long past a few hundred, and the page showed empty
 * (N31). The side sections stopped at 100 (N68), and a save of something
 * deleted still counted (N61). Now the database counts what still exists and
 * the member can see (saved_counts), the parts grid is its own page of the
 * member's saves (saved_listing_page), and every other section is paged on
 * its own from a position (saved_page). Only a page's ids are ever asked for.
 */
export default async function SavedPage({
  searchParams,
}: {
  searchParams: Promise<SavedSearchParams>;
}) {
  const params = await searchParams;
  const { tab: tabParam, page: pageParam, q, sort: sortParam } = params;
  const tab: SavedTab = tabParam === "following" ? "following" : "saved";
  const sort: SortKey = sortParam === "price" ? "price" : "newest";
  const query = (q ?? "").trim();
  const page = Math.max(1, Number(pageParam) || 1);
  const from = (page - 1) * PAGE_SIZE;
  const positionOf = (key: SectionKey) => decodePageCursor(params[SECTION_PARAM[key]]);

  const supabase = await createClient();
  const user = await getViewer();
  if (!user) redirect("/login");

  const onSaved = tab === "saved";
  const [countsResult, { data: savedSearches, error: searchesError }, partsResult, builds, sellers] =
    await Promise.all([
      supabase.rpc("saved_counts").maybeSingle(),
      // rows-bounded: save_marketplace_search allows 50 a member.
      supabase
        .from("saved_searches")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(50),
      onSaved
        ? supabase.rpc("saved_listing_page", {
            p_query: query || undefined,
            p_sort: sort,
            p_limit: PAGE_SIZE,
            p_offset: from,
          })
        : Promise.resolve({ data: [] as { listing_id: string; total: number }[], error: null }),
      onSaved ? loadSection(supabase, "build", positionOf("build")) : NO_SECTION,
      onSaved ? NO_SECTION : loadSection(supabase, "followed_seller", positionOf("followed_seller")),
    ]);

  const countsError = countsResult.error;
  if (countsError) reportError("[saved] failed to count saves", countsError);
  const counts = countsResult.data;
  const listingsError = partsResult.error;
  if (listingsError) reportError("[saved] failed to load saved parts", listingsError);
  if (searchesError) reportError("[saved] failed to load saved searches", searchesError);

  // Only this page's parts: at most PAGE_SIZE ids, in the page's own order.
  const pagePartIds = (partsResult.data ?? []).map((row) => row.listing_id);
  const listingsTotal = partsResult.data?.[0]?.total ?? (from > 0 ? null : 0);
  const carIds = builds.ids;

  const [listingsRead, carsRead, profilesRead] = await Promise.all([
    pagePartIds.length
      ? supabase
          .from("listings")
          .select("id, title, price_cents, shipping_cents, shipping_mode, allows_collection, condition, location, status, reserved_until, part_number, seller_id, source_car_id")
          .in("id", pagePartIds)
      : Promise.resolve({ data: [], error: null }),
    carIds.length
      ? supabase.from("cars").select("id, slug, make, model, year, cover_image_url, cover_focal_x, cover_focal_y").in("id", carIds)
      : Promise.resolve({ data: [], error: null }),
    sellers.ids.length
      ? supabase.from("profiles").select("id, username, display_name, avatar_url, profile_type").in("id", sellers.ids)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const listings = listingsRead.data;
  const cars = carsRead.data;
  const profiles = profilesRead.data;

  // One failure state for the whole page: a section read that failed is
  // never drawn as an empty one ("Nothing saved yet" over saves that are
  // there).
  const failed = Boolean(
    countsError || listingsError || searchesError || builds.failed || sellers.failed || listingsRead.error || carsRead.error || profilesRead.error
  );
  for (const [what, error] of [["parts", listingsRead.error], ["cars", carsRead.error], ["sellers", profilesRead.error]] as const) {
    if (error) reportError(`[saved] failed to read the saved ${what}`, error);
  }

  // Same hydration as the Marketplace grid, so a saved part is the same card
  // it was when it was saved: cover, source car, seller trust, state flag.
  const listingById = new Map((listings ?? []).map((l) => [l.id, l]));
  // Every part here is saved; the read also says which are liked.
  const savedCards = failed
    ? []
    : (
        await withViewerMarks(
          supabase,
          user.id,
          await hydrateListingCards(
            supabase,
            pagePartIds.flatMap((id) => {
              const listing = listingById.get(id);
              return listing ? [listing] : [];
            })
          ),
          "saved"
        )
      ).map((card) => ({
        ...card,
        // Every card here is one of the member's saves (the rows are the
        // saves), so its bookmark is on even if the marks read failed:
        // a sold part's save can then always be removed (finding 21).
        viewer_saved: true,
      }));

  const carById = new Map<string, CarRowData>((cars ?? []).map((c) => [c.id, c]));
  const savedCars = builds.ids.map((id) => carById.get(id)).filter((c): c is CarRowData => Boolean(c));
  const profileById = new Map((profiles ?? []).map((p) => [p.id, p]));
  const followedSellers = sellers.ids.map((id) => profileById.get(id)).filter((p): p is NonNullable<typeof p> => Boolean(p));
  const searches = savedSearches ?? [];

  // Totals of what still exists and the member can see (N61).
  const totalListingSaves = counts?.parts ?? 0;
  const totalUnavailable = counts?.unavailable_parts ?? 0;
  const totalCarSaves = counts?.builds ?? 0;
  const sellerCount = counts?.followed_sellers ?? 0;
  const isEmpty = !failed && !totalListingSaves && !totalUnavailable && !totalCarSaves && !sellerCount && !searches.length;
  const hasMoreListings = onSaved && (listingsTotal ?? 0) > from + PAGE_SIZE;

  // Every link keeps every other section where it is.
  const currentParams: Record<string, string | undefined> = { ...params };
  const sectionLinks = (key: SectionKey, section: SectionPage) => ({
    newestHref: positionOf(key) ? withParams(currentParams, { [SECTION_PARAM[key]]: undefined }) : null,
    olderHref: section.next ? withParams(currentParams, { [SECTION_PARAM[key]]: encodePageCursor(section.next) }) : null,
  });

  const tabParams = { q: query || undefined, sort: sort === "price" ? "price" : undefined };
  const sortHref = (next: SortKey) => withParams({ q: query || undefined }, { sort: next === "price" ? "price" : undefined, tab: undefined, page: undefined });

  const parts = (
    <Block as="section" aria-label="Parts">
      <TileHead as="h2" label="Parts" />
      {totalListingSaves > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <Finder
            action="/saved"
            className="!mb-0 min-w-0 flex-1 basis-full sm:max-w-[420px] sm:basis-auto"
            inputLabel="Search saved parts"
            placeholder="Search saved parts"
            defaultValue={query}
            /* Carries the chosen sort through a search, the way the
               marketplace finder does. */
            hidden={{ sort: sort === "price" ? "price" : undefined }}
            clearHref={query ? sortHref(sort) : undefined}
          />
          <SortDropdown
            value={sort}
            busyLabel="Updating parts…"
            options={[
              { value: "newest", label: "Newest", href: sortHref("newest") },
              { value: "price", label: "Price: low to high", href: sortHref("price") },
            ]}
          />
        </div>
      )}
      {savedCards.length > 0 ? (
        <Narrowing keep="saved-parts" cards className="mt-4">
          <PartGrid label="Saved parts">
            {savedCards.map((card) => (
              <PartCard key={card.id} part={card} isLoggedIn viewerId={user.id} path="/saved" />
            ))}
          </PartGrid>
        </Narrowing>
      ) : (
        <Note plain className="mt-2">
          {query
            ? `No saved part matches “${query}”.`
            : totalListingSaves > 0
              ? "Nothing more on this page."
              : "You haven't saved a part yet. Tap the bookmark on any part to keep it here."}
        </Note>
      )}
      <Pagination
        page={page}
        hasMore={hasMoreListings}
        hrefFor={(p) => withParams(currentParams, { page: p === 1 ? undefined : String(p) })}
      />
    </Block>
  );

  const searchesBlock = searches.length > 0 && (
    <Block as="section" aria-label="Searches">
      <TileHead as="h2" label="Searches" />
      {/* Named from what's set, so searches saved before names said
          "2003 BMW M3 · KW" read the same as new ones. */}
      <SavedSearchList searches={await Promise.all(searches.map(async (search) => ({ ...search, name: (await savedSearchName(search.params)) ?? search.name })))} />
      <Note>
        Switched on, new matches land in Notifications, and once a day by email unless you turn emails off in{" "}
        <TextLink href="/settings/notifications" tone="inline">
          Settings
        </TextLink>
        .
      </Note>
    </Block>
  );

  const carsBlock = totalCarSaves > 0 && (
    <Block as="section" aria-label="Cars">
      <TileHead as="h2" label="Cars" />
      <RowList>
        {savedCars.map((car) => (
          <ObjectRow
            key={car.id}
            as="div"
            media={{ src: car.cover_image_url ?? undefined, alt: "", focal: carFocal(car) }}
            mediaHref={`/cars/${car.slug}`}
            // The bookmark a saved part has: tap to let the car go, tap again
            // to keep it. The row stays where it is until Saved is next opened.
            actions={<SaveButton variant="icon" targetType="car" targetId={car.id} itemLabel={carTitle(car)} path="/saved" initialSaved isLoggedIn />}
          >
            <div className="min-w-0">
              <RowTitle href={`/cars/${car.slug}`}>{carTitle(car)}</RowTitle>
            </div>
          </ObjectRow>
        ))}
      </RowList>
      <CursorPagination label="Cars you've saved" {...sectionLinks("build", builds)} />
    </Block>
  );

  return (
    // One measure with Cart and Notifications (the bar's three icons).
    <PageFrame width="wide">
      <PageHead task eyebrow="Saved">
        <Statement>
          <strong>Everything</strong> you&apos;re keeping an eye on.
        </Statement>
      </PageHead>

      <FilterGroup ariaLabel="Saved or following" segmented hug as="nav" className="mb-4">
        <FilterLink href={withParams(tabParams, { tab: undefined, page: undefined })} selected={tab === "saved"}>
          Saved
        </FilterLink>
        <FilterLink href={withParams(tabParams, { tab: "following", page: undefined })} selected={tab === "following"}>
          Following
        </FilterLink>
      </FilterGroup>

      {failed ? (
        <EmptyState
          hero
          title="We couldn't load what you've saved"
          action={<ButtonLink href={withParams(currentParams, {})}>Try again</ButtonLink>}
        >
          Nothing was removed. This page reads it again when you try.
        </EmptyState>
      ) : isEmpty ? (
        // Nothing anywhere: one empty state, and nothing around it.
        <EmptyState
          icon="bookmark"
          hero
          title="Nothing saved yet"
          action={
            <ButtonLink href="/marketplace" variant="live">
              Browse parts
            </ButtonLink>
          }
        >
          Save parts and cars and follow sellers as you browse. They all collect here.
        </EmptyState>
      ) : onSaved ? (
        <Deck as="div">
          <div>
            {parts}
            {totalUnavailable > 0 && !query && <ClearUnavailable count={totalUnavailable} />}
          </div>
          {searchesBlock && carsBlock ? (
            <Deck layout="split" className="!mb-0">
              {searchesBlock}
              {carsBlock}
            </Deck>
          ) : (
            searchesBlock || carsBlock
          )}
        </Deck>
      ) : (
        <Deck as="div">
          <Block as="section" aria-label="Sellers you follow">
            <TileHead as="h2" label="Sellers you follow" />
            {sellerCount > 0 ? (
              <>
                <AccountRowList
                  // Who they are, never how many parts. The list builds the
                  // line itself (the handle, which ends in "…" before the
                  // button, then Shop), so no meta of its own here. The
                  // button is a profile's own Follow: a quiet Following, tap to
                  // stop, and a black Follow to follow again, the row staying
                  // where it is.
                  accounts={followedSellers}
                  action={(p) => <FollowButton primary targetType="profile" targetId={p.id} path="/saved" initialFollowing isLoggedIn />}
                />
                <CursorPagination label="Sellers you follow" {...sectionLinks("followed_seller", sellers)} />
              </>
            ) : (
              <Note plain className="mt-2">
                You don&apos;t follow anyone yet. Follow a seller from their profile and they&apos;re listed here.
              </Note>
            )}
            <Note>
              A seller you follow listing a new part sends you a notice. Turn that off in{" "}
              <TextLink href="/settings/notifications" tone="inline">
                Settings
              </TextLink>
              .
            </Note>
          </Block>
        </Deck>
      )}

      <Foot left="DRVN — saved" right={<Link href="/marketplace">← Marketplace</Link>} />
    </PageFrame>
  );
}
