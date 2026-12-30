import { readCents } from "@/lib/money";

import { CONDITIONS, getCategory } from "./taxonomy";
import { isTheme } from "./ways";

export type ListingSort = "newest" | "price_asc" | "price_desc";
export type ListingFilters = Partial<Record<
  "q" | "category" | "subcategory" | "condition" | "min" | "max" | "fit" |
  "brand" | "location" | "vehicle" | "vyear" | "ymin" | "ymax" | "sort" | "page" |
  /** A theme from "More ways to shop" (ways.ts): "boost" or "lights". */
  "way" |
  /** Where a page starts: the last part of the page before ("after") or the
   *  first part of the page after ("before"), as an opaque position token
   *  (query.ts). Only meaningful beside `page`, so dropped without it. */
  "after" | "before", string
>>;
export type RawMarketplaceParams = Record<string, string | string[] | undefined>;

export const CATEGORY_REDIRECTS: Readonly<Record<string, string>> = {
  interior: "interior-lighting",
  lighting: "interior-lighting",
  brakes: "brakes-suspension",
  suspension: "brakes-suspension",
  exterior: "exterior-body",
  body: "exterior-body",
  // The UK spelling, and the halves of the pair, are normal things to type.
  "wheels-tyres": "wheels-tires",
  wheels: "wheels-tires",
  tires: "wheels-tires",
  tyres: "wheels-tires",
};
/** The highest price a part can have, and so a filter can ask for. */
export const MOST_CENTS = 2147483647;
export const REFINEMENT_KEYS = ["condition", "brand", "min", "max", "location", "fit", "ymin", "ymax", "way"] as const;

/** One URL vocabulary for controls, category destinations and saved links. */
export function normalizeMarketplaceState(raw: RawMarketplaceParams): ListingFilters {
  const value = (key: string) => {
    const input = raw[key];
    return (Array.isArray(input) ? input[0] : input)?.trim() ?? "";
  };
  const state: ListingFilters = {};
  for (const key of ["q", "location"] as const) {
    if (value(key)) state[key] = value(key).slice(0, 200);
  }
  // Brand is free text from the facet, not an enum: the brand list grows
  // every time somebody lists a part nobody has listed before, and a fixed
  // allow-list would silently drop the new ones.
  if (value("brand")) state.brand = value("brand").slice(0, 120);
  const slug = CATEGORY_REDIRECTS[value("category")] ?? value("category");
  const category = getCategory(slug);
  if (category) {
    state.category = category.slug;
    if (category.subcategories.some(s => s.slug === value("subcategory"))) state.subcategory = value("subcategory");
  }
  if (CONDITIONS.some(c => c.value === value("condition"))) state.condition = value("condition");
  for (const key of ["min", "max"] as const) {
    // Typed in the filter, so read as every typed amount is ("1,250",
    // "$500"), and kept as plain dollars ("1250").
    const cents = readCents(value(key));
    if (cents !== null && cents <= MOST_CENTS) state[key] = String(cents / 100);
  }
  if (state.min && state.max && Number(state.min) > Number(state.max)) {
    delete state.min;
    delete state.max;
  }
  if (/^[1-9]\d{0,9}(?:-[1-9]\d{0,9})?$/.test(value("vehicle"))) state.vehicle = value("vehicle");
  // One car, or every car in the garage: never both. The one named wins.
  else if (value("fit") === "1") state.fit = "1";
  if (state.vehicle && /^\d{4}$/.test(value("vyear")) && Number(value("vyear")) >= 1900 && Number(value("vyear")) <= new Date().getFullYear() + 1) state.vyear = value("vyear");
  for (const key of ["ymin", "ymax"] as const) {
    if (/^\d{4}$/.test(value(key))) state[key] = value(key);
  }
  if (state.ymin && state.ymax && state.ymin > state.ymax) {
    delete state.ymin;
    delete state.ymax;
  }
  if (isTheme(value("way"))) state.way = value("way");
  if (["newest", "price_asc", "price_desc"].includes(value("sort"))) state.sort = value("sort");
  const page = Number(value("page"));
  if (Number.isSafeInteger(page) && page > 1 && page <= 1_000_000) state.page = String(page);
  if (state.page) {
    if (/^[A-Za-z0-9_-]{8,200}$/.test(value("after"))) state.after = value("after");
    else if (/^[A-Za-z0-9_-]{8,200}$/.test(value("before"))) state.before = value("before");
  }
  return state;
}

export function marketplacePath(state: ListingFilters): string {
  return `/marketplace${state.category ? `/${state.category}` : ""}${state.category && state.subcategory ? `/${state.subcategory}` : ""}`;
}

export function marketplaceHref(state: ListingFilters, changes: ListingFilters = {}): string {
  const next = normalizeMarketplaceState({ ...state, ...changes });
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(next)) {
    if (value && key !== "category" && key !== "subcategory") params.set(key, value);
  }
  return `${marketplacePath(next)}${params.size ? `?${params}` : ""}`;
}

/** Category navigation changes scope, keeping search and refinements. */
export function categoryHref(state: ListingFilters, category?: string, subcategory?: string): string {
  return marketplaceHref(state, { category, subcategory, page: undefined });
}

export function clearRefinements(state: ListingFilters): ListingFilters {
  const next = { ...state, page: undefined };
  for (const key of REFINEMENT_KEYS) delete next[key];
  return next;
}

export function refinementCount(state: ListingFilters): number {
  return [state.condition, state.brand, state.min || state.max, state.location, state.fit, state.ymin || state.ymax, state.way].filter(Boolean).length;
}

export function hasMarketplaceSearch(state: ListingFilters): boolean {
  return Boolean(state.q || state.vehicle || refinementCount(state));
}

/** The car being shopped for, however it was chosen: one car, or every car in
 *  the garage (`fit`). */
export function carState(state: ListingFilters): ListingFilters {
  return { vehicle: state.vehicle, vyear: state.vyear, fit: state.fit };
}

/** `/marketplace` with nothing chosen, or with only a car chosen, is the
 *  front (M-1). A search, a category, a filter, a sort or a page is the list. */
export function isFront(state: ListingFilters): boolean {
  return !Object.entries(state).some(([key, value]) => value && !["vehicle", "vyear", "fit"].includes(key));
}

/** An address on the list, wherever the changes leave it: taking the last
 *  filter off shows every part, not the front, so `sort` says it is a list. */
export function listHref(state: ListingFilters, changes: ListingFilters = {}): string {
  const next = normalizeMarketplaceState({ ...state, page: undefined, ...changes });
  return marketplaceHref(isFront(next) ? { ...next, sort: "newest" } : next);
}

/** The list with its filters off. The search, the category and the car stay:
 *  each has a control of its own. */
export function withoutFilters(state: ListingFilters): ListingFilters {
  return { ...clearRefinements(state), fit: state.fit };
}

/** What an old `/explore` link carries over to the Marketplace (PRD 2026-12
 *  N-6): the search and the filters both pages understood. Its tab, the
 *  builders view, its page number and anything else are dropped. */
export const EXPLORE_CARRIED_KEYS = ["q", "vehicle", "category", "condition", "min", "max", "fit"] as const;

/** Where an old `/explore` address goes: the Marketplace, with the carried
 *  filters read by the Marketplace's own rules (an unknown category or a bad
 *  price is dropped, an old category name lands on the current one). */
export function exploreRedirectHref(raw: RawMarketplaceParams): string {
  const carried: RawMarketplaceParams = {};
  for (const key of EXPLORE_CARRIED_KEYS) carried[key] = raw[key];
  return marketplaceHref(normalizeMarketplaceState(carried));
}

/** Accept only shopping destinations; never forward arbitrary return URLs. */
export function shoppingReturn(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 3000 || !/^\/marketplace(?:\/|\?|$)/.test(value) || /[\\\r\n]/.test(value)) return null;
  const url = new URL(value, "https://drvn.invalid");
  const [, , category, subcategory, extra] = url.pathname.split("/");
  if (extra || (category && !getCategory(CATEGORY_REDIRECTS[category] ?? category))) return null;
  return marketplaceHref(normalizeMarketplaceState({ ...Object.fromEntries(url.searchParams), ...(category ? { category, subcategory } : {}) }));
}

export function listingHref(id: string, returnTo?: string): string {
  const destination = shoppingReturn(returnTo);
  return `/listings/${encodeURIComponent(id)}${destination ? `?from=${encodeURIComponent(destination)}` : ""}`;
}
