import { describe, expect, it } from "vitest";
import { categoryHref, clearRefinements, exploreRedirectHref, isFront, listHref, marketplaceHref, normalizeMarketplaceState, refinementCount, withoutFilters } from "./state";

describe("marketplace shopping state", () => {
  const selected = { q: "coilovers", category: "brakes-suspension", subcategory: "coilovers", min: "100", max: "500", condition: "used", vehicle: "1-2", sort: "price_asc", page: "3" };

  it("keeps shopping context when moving to a sibling, parent or all parts, resetting only the page", () => {
    const sibling = new URL(categoryHref(selected, "brakes-suspension", "sway-bars"), "https://drvn.test");
    expect(sibling.pathname).toBe("/marketplace/brakes-suspension/sway-bars");
    expect(Object.fromEntries(sibling.searchParams)).toEqual({ q: "coilovers", min: "100", max: "500", condition: "used", vehicle: "1-2", sort: "price_asc" });
    expect(categoryHref(selected, "brakes-suspension")).not.toContain("/coilovers?");
    expect(categoryHref(selected)).toMatch(/^\/marketplace\?/);
  });

  it("clears refinements without clearing the query, category, vehicle or sort", () => {
    expect(clearRefinements(selected)).toEqual({ q: "coilovers", category: "brakes-suspension", subcategory: "coilovers", vehicle: "1-2", sort: "price_asc", page: undefined });
    expect(refinementCount(selected)).toBe(2);
  });

  it("is the front with nothing chosen or only a car, and the list with anything else (M-1)", () => {
    for (const state of [{}, { vehicle: "1-2", vyear: "2018" }, { fit: "1" }]) expect(isFront(state)).toBe(true);
    for (const state of [{ q: "seats" }, { category: "engine" }, { condition: "used" }, { max: "100" }, { way: "boost" }, { sort: "newest" }, { page: "2" }]) expect(isFront(state)).toBe(false);
  });

  it("stays on the list when the last filter comes off", () => {
    expect(listHref({ condition: "used" }, { condition: undefined })).toBe("/marketplace?sort=newest");
    expect(listHref({ vehicle: "1-2", max: "100" }, { max: undefined })).toBe("/marketplace?vehicle=1-2&sort=newest");
    expect(listHref({ category: "engine", condition: "used", page: "3" }, { condition: undefined })).toBe("/marketplace/engine");
  });

  it("takes the filters off and leaves the search, the category and the car", () => {
    const cleared = withoutFilters({ ...selected, way: "boost" });
    expect(marketplaceHref(cleared)).toBe("/marketplace/brakes-suspension/coilovers?q=coilovers&vehicle=1-2&sort=price_asc");
    expect(withoutFilters({ fit: "1", way: "boost" }).fit).toBe("1");
  });

  it("reads one car or all of them, never both: the car named wins", () => {
    expect(normalizeMarketplaceState({ fit: "1", vehicle: "1-2", vyear: "2018" })).toEqual({ vehicle: "1-2", vyear: "2018" });
    expect(normalizeMarketplaceState({ fit: "1" })).toEqual({ fit: "1" });
    // A car that is not one is no car, so all of them still stands.
    expect(normalizeMarketplaceState({ fit: "1", vehicle: "bmw" })).toEqual({ fit: "1" });
  });

  it("reads a theme only when it is one", () => {
    expect(normalizeMarketplaceState({ way: "boost" })).toEqual({ way: "boost" });
    expect(normalizeMarketplaceState({ way: "toString" })).toEqual({});
  });

  it("reads a price filter the way it is typed, and keeps it as plain dollars", () => {
    expect(normalizeMarketplaceState({ min: "$1,250", max: "2,500.50" })).toEqual({ min: "1250", max: "2500.5" });
    expect(normalizeMarketplaceState({ min: " 1 250 ", max: "12,50" })).toEqual({ min: "1250" });
    expect(normalizeMarketplaceState({ min: "100.999", max: "1e3" })).toEqual({});
  });

  it("maps legacy slugs and removes invalid or repeated URL input deterministically", () => {
    expect(normalizeMarketplaceState({ q: ["  seats  ", "ignored"], category: "interior", subcategory: "seats", condition: "perfect", min: "NaN", max: "-2", sort: "random", page: "1.5", vehicle: "javascript:alert(1)" })).toEqual({ q: "seats", category: "interior-lighting", subcategory: "seats" });
    expect(marketplaceHref({ category: "interior", subcategory: "seats", q: "Recaro" })).toBe("/marketplace/interior-lighting/seats?q=Recaro");
  });

  it("round-trips reserved characters and retains year bounds and explicit sorting", () => {
    const state = { q: "A&B / coil + spring", ymin: "2010", ymax: "2020", sort: "newest", page: "2" };
    const href = new URL(marketplaceHref(state), "https://drvn.test");
    expect(normalizeMarketplaceState(Object.fromEntries(href.searchParams))).toEqual(state);
  });

  it("drops inapplicable leaves and rejects reversed price/year ranges", () => {
    expect(normalizeMarketplaceState({ category: "engine", subcategory: "seats", min: "20", max: "10", ymin: "2020", ymax: "2010" })).toEqual({ category: "engine" });
  });
});

describe("an old /explore address opens the Marketplace (PRD 2026-12 N-6)", () => {
  it("opens the Marketplace when the address carried nothing", () => {
    expect(exploreRedirectHref({})).toBe("/marketplace");
  });

  it("carries the search and the filters both pages understood, the category as a path", () => {
    const href = new URL(
      exploreRedirectHref({ q: "coilovers", vehicle: "1-2", category: "brakes-suspension", condition: "used", min: "100", max: "500" }),
      "https://drvn.test",
    );
    expect(href.pathname).toBe("/marketplace/brakes-suspension");
    expect(Object.fromEntries(href.searchParams)).toEqual({ q: "coilovers", vehicle: "1-2", condition: "used", min: "100", max: "500" });
    expect(exploreRedirectHref({ q: "coilovers", fit: "1" })).toBe("/marketplace?q=coilovers&fit=1");
  });

  it("drops the tab, the builders view, the page and everything else Explore alone read", () => {
    expect(
      exploreRedirectHref({ tab: "updates", show: "builders", page: "3", ymin: "2010", ymax: "2020", sort: "price_asc", subcategory: "coilovers", brand: "HKS", location: "Leeds", after: "abcdefgh", utm_source: "mail" }),
    ).toBe("/marketplace");
    expect(exploreRedirectHref({ tab: "parts", q: "Recaro", page: "2", sort: "newest" })).toBe("/marketplace?q=Recaro");
  });

  it("reads each carried value by the Marketplace's rules", () => {
    // An old category name lands on the current one; an unknown one is dropped.
    expect(exploreRedirectHref({ category: "interior" })).toBe("/marketplace/interior-lighting");
    expect(exploreRedirectHref({ category: "invented", q: "seats" })).toBe("/marketplace?q=seats");
    // A bad value is dropped, never passed on.
    expect(exploreRedirectHref({ vehicle: "javascript:alert(1)", condition: "perfect", min: "NaN", max: "-2", fit: "yes" })).toBe("/marketplace");
    expect(exploreRedirectHref({ min: "500", max: "100" })).toBe("/marketplace");
    // A repeated key reads its first value, as the Marketplace does.
    expect(exploreRedirectHref({ q: ["  seats  ", "ignored"] })).toBe("/marketplace?q=seats");
  });

  it("never leaves the site, whatever the address held", () => {
    for (const q of ["//evil.test", "https://evil.test", "\\evil.test"]) {
      const href = exploreRedirectHref({ q, category: "//evil.test" });
      expect(href.startsWith("/marketplace?q=")).toBe(true);
      expect(new URL(href, "https://drvn.test").origin).toBe("https://drvn.test");
    }
  });
});
