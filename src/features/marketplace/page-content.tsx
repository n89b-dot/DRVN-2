import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";

import { Alert, Foot, Icon, PageFrame, SkeletonCardGrid, Statement, TextLink } from "@/components/ui";
import { agentStepOpen } from "@/lib/agent/beta";
import { resolveAiConfig } from "@/lib/ai/config";
import { carFocal } from "@/lib/cars/focal";
import { orderCars } from "@/lib/cars/order";
import { brandForFilter } from "@/lib/marketplace/brands";
import { emptyForCar, readFront } from "@/lib/marketplace/front";
import { liveBrands } from "@/lib/marketplace/live-brands";
import { livePlaces } from "@/lib/marketplace/live-places";
import { fetchListings } from "@/lib/marketplace/query";
import { carState, CATEGORY_REDIRECTS, hasMarketplaceSearch, isFront, listHref, marketplaceHref, marketplacePath, normalizeMarketplaceState, type ListingFilters, type RawMarketplaceParams } from "@/lib/marketplace/state";
import { getCategory } from "@/lib/marketplace/taxonomy";
import type { Database } from "@/lib/database.types";
import { getPageClient, getPublicPageClient, getViewer } from "@/lib/supabase/page-context";
import { createPublicClient } from "@/lib/supabase/public";
import { resolveVehicleFilter } from "@/lib/vehicles/catalog";

import { MarketplaceFront } from "./front";
import { FrontSkeleton } from "./front-skeleton";
import { PhoneSearch } from "./phone-search";
import { MarketplaceResults } from "./results";
import { SaveSearchButton } from "./save-search-button";
import { SentenceFilters } from "./sentence-filters";
import { shopCar, type GarageChoice } from "./shop-car";
import { ShopControls } from "./shop-controls";

/** A list's reads, all started at once: its page of parts, the choices its
 *  filters offer, and what the car has nothing in. */
function readList(supabase: SupabaseClient<Database>, filters: ListingFilters, viewerId: string | undefined, { garage, selection }: Pick<NonNullable<Parameters<typeof fetchListings>[3]>, "garage" | "selection">) {
  // Counts are the same for every shopper, so they come through a one-minute
  // cache instead of being grouped on every view.
  const countsClient = createPublicClient({ maxAge: 60, kinds: ["listings"] });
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
  const page = fetchListings(supabase, filters, viewerId, {
    garage,
    selection,
    ...(hasMarketplaceSearch(filters) ? {} : { total: categoryCounts().then((counts) => (counts ? counts[totalKey] ?? 0 : undefined)) }),
  });
  // The condition choices offered are the ones with parts in them: a filter
  // whose options always return nothing is worse than no option. Read from
  // the totals table (migration 20261011120000) — every condition in use,
  // where sampling the first 1,000 parts could miss a rare one; before that
  // migration, the sample.
  const conditions = Promise.resolve(countsClient.from("marketplace_facet_counts").select("key").eq("facet", "condition"))
    .then(async ({ data, error }) => {
      if (!error) return (data ?? []).map(row => row.key);
      const sample = await countsClient.rpc("marketplace_browse_rows", {}).select("condition").limit(1000);
      return sample.error ? undefined : [...new Set((sample.data ?? []).flatMap(row => row.condition ? [row.condition] : []))];
    });
  return { page, conditions, places: livePlaces(), empty: emptyForCar(supabase, filters) };
}

/**
 * Every Marketplace route: with nothing chosen (or only a car) the front,
 * otherwise the list, whose title is the category's name.
 */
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
  let filters = normalizeMarketplaceState({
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
  // P-5: the shopper's own cars in their own order, the main one first. They
  // are OFFERED as one-tap choices, never applied (M-1).
  const garagePromise = user
    ? Promise.all([
        // owner_id rides along so the photo signer can check the cover's folder (N940).
        supabase.from("cars").select("id, make, model, year, created_at, catalog_make_id, catalog_model_id, cover_image_url, cover_focal_x, cover_focal_y, owner_id").eq("owner_id", user.id),
        supabase.from("profiles").select("main_car_id").eq("id", user.id).maybeSingle(),
      ]).then(([{ data }, { data: profile }]) => orderCars(data ?? [], profile?.main_car_id))
    : Promise.resolve([]);

  // M-6's facet: the brands that actually have parts live, so the field
  // suggests what exists rather than a hardcoded list that goes stale.
  const front = !missing && isFront(filters);
  const brandPromise = front ? Promise.resolve([]) : liveBrands();
  // A typed brand is asked for in the spelling parts are listed under:
  // "ohlins" finds what is listed as "Öhlins" (brandForFilter). The field
  // then shows that spelling. Only a view filtered by brand waits for the
  // list before it reads its parts.
  if (filters.brand) {
    filters = { ...filters, brand: brandForFilter(filters.brand, (await brandPromise).map((row) => row.brand)) };
  }
  // What the page is made of is asked for before the garage and the car's
  // name are waited for: those only name the car and mark the cards.
  const forCards = { garage: garagePromise, selection: vehiclePromise };
  const frontPromise = front ? readFront(supabase, filters, user?.id, forCards) : null;
  const list = frontPromise ? null : readList(supabase, filters, user?.id, forCards);
  const [vehicle, cars] = await Promise.all([vehiclePromise, garagePromise]);
  const garage: GarageChoice[] = cars.flatMap((car) => car.catalog_make_id ? [{
    id: car.id,
    vehicle: `${car.catalog_make_id}${car.catalog_model_id ? `-${car.catalog_model_id}` : ""}`,
    vyear: car.year ? String(car.year) : "",
    make: car.make,
    model: car.model,
    photo: car.cover_image_url,
    focal: carFocal(car),
  }] : []);
  const picked = vehicle && filters.vehicle ? { vehicle: filters.vehicle, make: vehicle.make, model: vehicle.model } : null;
  const foot = <Foot left="DRVN — marketplace" right={<><Link href={listHref({})}>All parts</Link><span aria-hidden="true"> · </span><Link href="/terms">Shopping policies</Link></>} />;

  if (!list) {
    return (
      <PageFrame className="pt-1 min-[901px]:pt-6">
        <h1 className="sr-only">Marketplace</h1>
        <PhoneSearch filters={filters} />
        <Suspense fallback={<FrontSkeleton />}>
          {frontPromise?.then((read) => (
            <MarketplaceFront front={read} filters={filters} garage={garage} owned={cars.length} picked={picked} viewerId={user?.id ?? null} resumeSave={raw.action === "save_search"} />
          ))}
        </Suspense>
        {foot}
      </PageFrame>
    );
  }

  const [brands, conditions, places] = await Promise.all([brandPromise, list.conditions, list.places]);
  const params = Object.fromEntries(Object.entries(filters).filter((entry): entry is [string, string] => Boolean(entry[1])));
  // On the bar wide, and under the parts on a phone: never both on screen.
  const save = hasMarketplaceSearch(filters) || category
    ? <SaveSearchButton key={`saved-search:${marketplaceHref(filters)}`} resume={raw.action === "save_search"} signedIn={Boolean(user)} params={params} />
    : null;
  // The way back is the front, with the car still chosen.
  const back = marketplaceHref(carState(filters));

  return (
    <PageFrame className="pt-1 min-[901px]:pt-6">
      <div className="shop__top">
        <Link href={back} className="shop__round" aria-label="Back to the Marketplace"><Icon name="arrow-left" /></Link>
        <PhoneSearch filters={filters} />
      </div>
      <p className="shop__back shop__wide"><TextLink press href={back}><Icon name="arrow-left" className="h-4 w-4" />Search</TextLink></p>
      <Statement size="m" className="shop__title">{category?.label ?? "All parts"}</Statement>
      {missing && (
        <Alert ico="?" title={<>There&apos;s no category called &ldquo;{missing.replace(/-/g, " ")}&rdquo;</>} className="mb-6">
          {category ? `Here's everything in ${category.label} instead` : "Here's every part for sale instead"}: or choose a category.
        </Alert>
      )}
      <ShopControls
        filters={filters}
        garage={garage}
        owned={cars.length}
        picked={picked}
        signedIn={Boolean(user)}
        offered={{ brands: brands.map((row) => row.brand).sort((a, b) => a.localeCompare(b)), places, conditions }}
        empty={list.empty}
        save={save}
      />
      {/* A4: a search that reads like a sentence can become filters (signed in, model on). */}
      {user && sentenceSearch && <SentenceFilters sentence={filters.q!} />}
      <section id="parts" className="shop__parts" aria-label="Marketplace results">
        <Suspense key={marketplaceHref(filters)} fallback={<SkeletonCardGrid label="Loading parts" cards={8} dense />}>
          {list.page.then(page => (
            <MarketplaceResults page={page} filters={filters} car={shopCar(filters, garage, picked)} isLoggedIn={Boolean(user)} viewerId={user?.id ?? null} save={save} />
          ))}
        </Suspense>
      </section>
      {foot}
    </PageFrame>
  );
}
