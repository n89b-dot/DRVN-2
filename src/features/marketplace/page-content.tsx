import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import {
  Alert,
  Breadcrumb,
  Deck,
  Foot,
  PageFrame,
  PageSub,
  SkeletonCardGrid,
  Statement,
} from "@/components/ui";
import { fetchListings } from "@/lib/marketplace/query";
import { CATEGORY_REDIRECTS, categoryHref, hasMarketplaceSearch, marketplaceHref, marketplacePath, normalizeMarketplaceState, type RawMarketplaceParams } from "@/lib/marketplace/state";
import { getCategory } from "@/lib/marketplace/taxonomy";
import { getPageClient, getPublicPageClient, getViewer } from "@/lib/supabase/page-context";
import { ActiveFilters } from "@/app/(discover)/marketplace/active-filters";
import { CategoryPicker } from "@/app/(discover)/marketplace/category-picker";
import { CategorySheet } from "@/app/(discover)/marketplace/category-sheet";
import { FilterBar } from "@/app/(discover)/marketplace/filter-bar";
import { SortSelect } from "@/app/(discover)/marketplace/sort-select";
import { MarketplaceResults } from "./results";
import { VehicleControl } from "./vehicle-control";
import { resolveVehicleFilter } from "@/lib/vehicles/catalog";
import { SaveSearchButton } from "./save-search-button";
import { SentenceFilters } from "./sentence-filters";
import { agentStepOpen } from "@/lib/agent/beta";
import { resolveAiConfig } from "@/lib/ai/config";
import { orderCars } from "@/lib/cars/order";
import { createPublicClient } from "@/lib/supabase/public";
import { carTitle } from "@/lib/vehicles/label";
import { cx } from "@/lib/format";

/** Every marketplace route composes the same controls and result states. */
export async function MarketplacePageContent({ raw, categorySlug, subcategorySlug }: {
  raw: RawMarketplaceParams;
  categorySlug?: string;
  subcategorySlug?: string;
}) {
  const canonicalCategory = categorySlug ? CATEGORY_REDIRECTS[categorySlug] ?? categorySlug : undefined;
  const resolvedCategory = canonicalCategory ? getCategory(canonicalCategory) : undefined;
  // A slug that names nothing isn't a dead end: the visitor was looking for
  // parts, so they get the marketplace (the whole of it, or the category they
  // did get right) with a line saying what wasn't found — never the generic
  // "this car, part or profile isn't around" page.
  const missing = categorySlug && !resolvedCategory
    ? categorySlug
    : subcategorySlug && !resolvedCategory?.subcategories.some(s => s.slug === subcategorySlug)
      ? subcategorySlug
      : null;
  const category = resolvedCategory;
  const leafSlug = missing === subcategorySlug ? undefined : subcategorySlug;
  const filters = normalizeMarketplaceState({
    ...raw,
    ...(category ? { category: category.slug, subcategory: leafSlug ?? raw.subcategory } : {}),
  });
  const basePath = marketplacePath(filters);
  const requestedPath = `/marketplace${categorySlug ? `/${categorySlug}` : ""}${subcategorySlug ? `/${subcategorySlug}` : ""}`;
  if (!missing && basePath !== requestedPath) redirect(marketplaceHref(filters));

  // Typed searches and price ranges are different for nearly every shopper,
  // so they read live; the shared copy is for the category pages, sorts and
  // vehicle filters every signed-out visitor sees the same.
  const freeForm = [filters.q, filters.brand, filters.location, filters.min, filters.max, filters.ymin, filters.ymax].some(Boolean);
  const [supabase, user] = await Promise.all([freeForm ? getPageClient() : getPublicPageClient(), getViewer()]);
  const vehiclePromise = filters.vehicle ? resolveVehicleFilter(filters.vehicle) : Promise.resolve(null);
  // A4: offer "Turn this into filters" for a sentence-like search with no
  // filters on yet, when the model is on and the chat step is open.
  const sentenceSearch =
    Boolean(user) &&
    (filters.q ?? "").trim().split(/\s+/).length >= 4 &&
    !filters.category && !filters.condition && !filters.min && !filters.max && !filters.brand &&
    resolveAiConfig().mode === "anthropic" &&
    (await agentStepOpen("chat"));
  // P-5: the shopper's own car order, so the picker leads with the car they
  // mean. The main car is OFFERED as a one-tap choice, never applied — see
  // VehicleControl.
  const garagePromise = user
    ? Promise.all([
        supabase.from("cars").select("id, make, model, year, created_at, catalog_make_id, catalog_model_id").eq("owner_id", user.id),
        supabase.from("profiles").select("main_car_id").eq("id", user.id).maybeSingle(),
      ]).then(([{ data }, { data: profile }]) =>
        orderCars(data ?? [], profile?.main_car_id).map(car => ({ ...car, isMain: car.id === profile?.main_car_id }))
      )
    : Promise.resolve([]);

  // M-6's facet: the brands that actually have parts live, so the field
  // suggests what exists rather than a hardcoded list that goes stale.
  // Both counts are the same for every shopper, so they come through a
  // one-minute cache instead of being grouped on every view.
  const countsClient = createPublicClient({ maxAge: 60, kinds: ["listings"] });
  const brandPromise = Promise.resolve(countsClient.rpc("marketplace_brand_counts"))
    .then(({ data, error }) => (error ? [] : ((data ?? []) as { brand: string; total: number }[])));
  // Read only where it is used: an unfiltered view's total.
  const categoryCounts = () => Promise.resolve(countsClient.rpc("marketplace_category_counts")).then(categoryResult => categoryResult.error ? undefined : (categoryResult.data ?? []).reduce<Record<string, number>>((counts, row) => {
    counts[row.category] = (counts[row.category] ?? 0) + Number(row.total);
    if (row.subcategory) counts[`${row.category}/${row.subcategory}`] = Number(row.total);
    counts.all = (counts.all ?? 0) + Number(row.total);
    return counts;
  }, {}));
  // An unfiltered view's total is one of the category counts already being
  // read, so the page of parts is fetched without counting them a second
  // time — at volume the count costs far more than the page.
  const totalKey = filters.subcategory && filters.category ? `${filters.category}/${filters.subcategory}` : filters.category ?? "all";
  const pagePromise = fetchListings(supabase, filters, user?.id, {
    garage: garagePromise,
    selection: vehiclePromise,
    ...(hasMarketplaceSearch(filters) ? {} : { total: categoryCounts().then((counts) => (counts ? counts[totalKey] ?? 0 : undefined)) }),
  });
  // The condition choices offered are the ones with parts in them: a filter
  // whose options always return nothing is worse than no option. Read from
  // the totals table (migration 20261011120000) — every condition in use,
  // where sampling the first 1,000 parts could miss a rare one; before that
  // migration, the sample.
  const conditionPromise = Promise.resolve(countsClient.from("marketplace_facet_counts").select("key").eq("facet", "condition"))
    .then(async ({ data, error }) => {
      if (!error) return (data ?? []).map(row => row.key);
      const sample = await countsClient.rpc("marketplace_browse_rows", {}).select("condition").limit(1000);
      return sample.error ? undefined : [...new Set((sample.data ?? []).flatMap(row => row.condition ? [row.condition] : []))];
    });
  // The category counts feed only the page's total (above); nothing on the
  // categories shows a count.
  const [vehicle, garage, brands, conditions] = await Promise.all([
    vehiclePromise,
    garagePromise,
    brandPromise,
    conditionPromise,
  ]);
  const garageChoices = (garage ?? []).flatMap(car => car.catalog_make_id ? [{ label: carTitle(car), vehicle: `${car.catalog_make_id}${car.catalog_model_id ? `-${car.catalog_model_id}` : ""}`, year: car.year ? String(car.year) : "", isMain: car.isMain }] : []);
  const leaf = category?.subcategories.find(s => s.slug === filters.subcategory);
  const title = leaf?.label ?? category?.label;
  const vehicleLabel = vehicle ? [filters.vyear, vehicle.label].filter(Boolean).join(" ") : undefined;
  // The results' head in words (M-13, Neil 13 Dec 2026): a count only once
  // a vehicle is chosen (MarketplaceResults).
  const heading = filters.q ? `“${filters.q}”${title ? ` in ${title}` : ""}` : title ?? "Parts for sale";
  const pickerProps = { category, subcategory: leaf?.slug, filters };
  // Save search sits on the results' head; on a phone, on a category page,
  // it sits at the end of the grey trail instead, since the results' head
  // is not drawn there. The two copies are never on screen together.
  const saveSearch = (where: "head" | "trail") => (hasMarketplaceSearch(filters) || category) ? <SaveSearchButton key={`saved-search:${where}:${marketplaceHref(filters)}`} resume={raw.action === "save_search"} signedIn={Boolean(user)} params={Object.fromEntries(Object.entries(filters).filter((entry): entry is [string, string] => Boolean(entry[1])))} /> : null;
  const savable = Boolean(hasMarketplaceSearch(filters) || category);

  return (
    <PageFrame>
      {/* One column on a phone; from 1024px the categories and filters are
          a column on the left and the rest sits beside them. The left
          column draws no box below 1024px (`contents`), so the form's
          sticky row is held for the whole page. */}
      {/* The second row takes the height the left column needs beyond the
          header's, so a short result (nothing found) never opens a gap
          under the header. */}
      {/* The left column is 256px: its category tiles are three across, and
          the longest name ("Performance") needs a third of that. With 24px
          between the columns, four parts fit beside it from 1420px with
          the side menu open (PartGrid `dense`; M-15). */}
      <div className="grid grid-cols-1 min-[1024px]:grid-cols-[256px_minmax(0,1fr)] min-[1024px]:grid-rows-[auto_1fr] min-[1024px]:gap-x-6">
        {/* With nothing chosen the page draws no title and no line of copy
            (Neil, 24 Dec 2026): it starts with its search on a phone, and
            wider with the vehicle row, the search being in the top bar. Its
            name stays as the page's one level-one heading, for a screen
            reader. A category page keeps its title: it says where you are. */}
        <header className={cx("min-[1024px]:col-start-2 min-[1024px]:pt-8", category && "pt-4 min-[1024px]:pb-6")}>
          {/* On a category page the grey "Marketplace" (and the category,
              on a part type) are the way back, with where you are in
              black. */}
          {/* On a phone the whole trail at 40px took four lines on a part
              type: there only where you are is large, at the phone's page
              size, with the way back above it as a small grey link. */}
          {category ? (
            <>
              <div className="mb-2 flex items-center justify-between gap-4 min-[640px]:hidden">
                <Breadcrumb
                  quiet
                  label="Back up"
                  className="min-w-0"
                  crumbs={[
                    { href: categoryHref(filters), label: "Marketplace" },
                    ...(leaf ? [{ href: categoryHref(filters, category.slug), label: category.label }] : []),
                  ]}
                />
                {saveSearch("trail")}
              </div>
              <Statement size="s" className="[overflow-wrap:anywhere] min-[640px]:hidden">{title}</Statement>
              <Statement size="page" className="max-[639px]:hidden">
                <Link href={categoryHref(filters)}>Marketplace</Link>{" "}
                {leaf && <><Link href={categoryHref(filters, category.slug)}>{category.label}</Link>{" "}</>}
                <strong>{title}</strong>
              </Statement>
            </>
          ) : (
            <h1 className="sr-only">Marketplace</h1>
          )}
          {/* Signed out, the loudest thing in the header is "Join DRVN": say
              plainly that shopping doesn't need it. Guest checkout is open
              (OS-W31), capped at two live holds per device and network. */}
          {!user && <PageSub keep className={cx("max-[639px]:hidden", category ? "mt-2" : "max-[1023px]:mt-4 min-[1024px]:mb-6")}>No account needed to buy · Payment held until it arrives</PageSub>}
        </header>
        <div className="contents min-[1024px]:col-start-1 min-[1024px]:row-span-2 min-[1024px]:row-start-1 min-[1024px]:block min-[1024px]:pt-8">
          <div className="grid gap-6 max-[1023px]:contents">
            <FilterBar
              key={`filters:${marketplaceHref(filters)}`}
              action={basePath}
              filters={filters}
              // With no title over it, the search sits where Home's does:
              // 4px under the top bar. Signed out from 640px a line is
              // over it.
              searchClassName={category ? "mt-4" : user ? "mt-1" : "mt-1 min-[640px]:mt-4"}
              showFitToggle={Boolean(user)}
              brands={brands}
              conditions={conditions}
              browse={
                <CategorySheet chosen={Boolean(category)} label={title ?? "All parts"} slug={category?.slug} clearHref={categoryHref(filters)}>
                  <CategoryPicker {...pickerProps} />
                </CategorySheet>
              }
              sidebar={<CategoryPicker {...pickerProps} titled />}
            />
          </div>
        </div>
        <div className="min-w-0 min-[1024px]:col-start-2">
          {missing && (
            <Alert ico="?" title={<>There&apos;s no category called &ldquo;{missing.replace(/-/g, " ")}&rdquo;</>} className="mb-6">
              {category ? `Here's everything in ${category.label} instead` : "Here's every part for sale instead"}: or choose a category.
            </Alert>
          )}
          {/* M-1: the main car is offered, never applied. */}
          <VehicleControl key={`vehicle-${filters.vehicle}-${filters.vyear}`} filters={filters} selection={vehicle} garage={garageChoices} />
          {/* With nothing found and no vehicle chosen, "Clear filters" is
              the empty state's own button, so the chips leave theirs out. */}
          <Suspense key={`chips:${marketplaceHref(filters)}`} fallback={<ActiveFilters basePath={basePath} filters={filters} />}>
            {pagePromise.then(page => (
              <ActiveFilters basePath={basePath} filters={filters} clear={!(page.status === "success" && page.total === 0 && !filters.vehicle)} />
            ))}
          </Suspense>
          {/* A4: a search that reads like a sentence can become filters (signed in, model on). */}
          {user && sentenceSearch && <SentenceFilters sentence={filters.q!} />}
          <Deck as="section" aria-label="Marketplace results">
            <Suspense key={marketplaceHref(filters)} fallback={<SkeletonCardGrid label="Loading parts" cards={8} dense />}>
              {pagePromise.then(page => (
                <MarketplaceResults
                  page={page}
                  basePath={basePath}
                  params={filters}
                  isLoggedIn={Boolean(user)}
                  viewerId={user?.id ?? null}
                  heading={heading}
                  headingRepeatsTitle={Boolean(title) && !filters.q}
                  // Nothing chosen: a phone draws no heading over the parts.
                  quietOnPhone={!title && !filters.q}
                  headEndOnPhone={savable && !category}
                  vehicleLabel={vehicleLabel}
                  emptyTitle={category ? `No ${(title ?? "parts").toLowerCase()} listed right now` : "No parts listed right now"}
                  emptyBody="Parts arrive as owners release them from their builds. Browse another category or check back soon."
                  headEnd={
                    // On the right, with a heading beside it or none.
                    <span className="ml-auto flex flex-wrap items-center gap-2">
                      {savable && <span className={category ? "max-[639px]:hidden" : undefined}>{saveSearch("head")}</span>}
                      {/* From 1024px the sort sits here; below, in the sticky row. */}
                      <SortSelect value={filters.sort} filters={filters} className="max-[1023px]:!hidden" />
                    </span>
                  }
                />
              ))}
            </Suspense>
          </Deck>
        </div>
      </div>
      <Foot left="DRVN — marketplace" right={<><Link href={categoryHref(filters)}>All parts</Link><span aria-hidden="true"> · </span><Link href="/terms">Shopping policies</Link></>} />
    </PageFrame>
  );
}
