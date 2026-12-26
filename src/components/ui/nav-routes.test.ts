import { describe, expect, it } from "vitest";

import {
  BAR_ROUTES,
  BOTTOM_NAV,
  BOTTOM_NAV_PUBLIC,
  bottomNavActive,
  bottomNavHiddenOn,
  FAMILY_KEYS,
  SELLING_FAMILY,
  isMarketplaceFamily,
  isSellingFamily,
  MARKETPLACE_NAV_LABEL,
  matchesFamily,
  PRIMARY_NAV,
  PUBLIC_ROUTES,
  SELL_SIGNUP_HREF,
} from "./nav-routes";

describe("family membership", () => {
  it("puts every Selling route in the Selling family", () => {
    for (const route of SELLING_FAMILY) {
      expect(isSellingFamily(route.href), route.href).toBe(true);
    }
  });

  it("keeps Marketplace out of Selling, and vice versa", () => {
    expect(isSellingFamily("/marketplace")).toBe(false);
    expect(isMarketplaceFamily("/selling")).toBe(false);
    expect(isMarketplaceFamily("/marketplace")).toBe(true);
  });

  it("keeps non-family routes out", () => {
    for (const path of ["/home", "/garage", "/messages", "/settings", "/sell", "/cart"]) {
      expect(isSellingFamily(path), path).toBe(false);
      expect(isMarketplaceFamily(path), path).toBe(false);
    }
  });

  it("reads a public part sheet as Marketplace, not the seller's Listings", () => {
    const sheet = "/listings/3f7a1c9e-0000-4000-8000-000000000000";
    expect(matchesFamily(sheet, "marketplace")).toBe(true);
    expect(matchesFamily(sheet, "listings")).toBe(false);
  });

  it("reads the seller's own register and edit view as Listings", () => {
    expect(matchesFamily("/listings", "listings")).toBe(true);
    expect(matchesFamily("/listings/abc/edit", "listings")).toBe(true);
    expect(matchesFamily("/listings", "marketplace")).toBe(false);
  });

  it("reads detail routes as their own family member", () => {
    expect(matchesFamily("/offers/abc", "offers")).toBe(true);
    expect(matchesFamily("/orders/abc", "orders")).toBe(true);
    expect(matchesFamily("/orders/abc/checkout", "orders")).toBe(true);
  });

  it("reads category routes as Marketplace", () => {
    expect(matchesFamily("/marketplace/suspension", "marketplace")).toBe(true);
    expect(matchesFamily("/marketplace/suspension/coilovers", "marketplace")).toBe(true);
  });

  it("never matches two family members at once", () => {
    const paths = [
      "/selling",
      "/marketplace",
      "/marketplace/suspension",
      "/listings",
      "/listings/abc",
      "/listings/abc/edit",
      "/offers",
      "/offers/abc",
      "/orders",
      "/orders/abc",
      "/payouts",
    ];
    for (const path of paths) {
      const hits = FAMILY_KEYS.filter((key) => matchesFamily(path, key));
      expect(hits, `${path} matched ${hits.join(", ")}`).toHaveLength(1);
    }
  });
});

describe("the register", () => {
  it("calls the seller's register 'My listings' so it can't be read as the public Marketplace", () => {
    const listings = SELLING_FAMILY.find((r) => r.href === "/listings");
    expect(listings?.label).toBe("My listings");
  });

  /**
   * PRD 2026-12 N-1. The rail's top level is a fixed order, and Garage sits
   * above the Selling family — the car is the middle of the product, Selling
   * is a workspace. Settings is account plumbing and stays last. No Explore
   * row and no Agent row.
   */
  it("orders the top level Home · Search · Garage · Selling · Messages · Profile · Settings (N-1)", () => {
    const sellingChildren = new Set(SELLING_FAMILY.map((r) => r.href));
    const topLevel = PRIMARY_NAV.filter(
      (e) => e.kind === "group" || !sellingChildren.has(e.href)
    ).map((e) => (e.kind === "group" ? e.label : e.label));
    expect(topLevel).toEqual([
      "Home",
      "Search",
      "Garage",
      "Selling",
      "Messages",
      "Profile",
      "Settings",
    ]);
  });

  it("keeps Marketplace a plain top-level route — discovery, not operations", () => {
    const market = PRIMARY_NAV.find((e) => e.kind === "route" && e.href === "/marketplace");
    expect(market && "child" in market ? market.child : undefined).toBeFalsy();
  });

  it("exposes the Selling family's children directly, not behind the group", () => {
    const hrefs = BAR_ROUTES.map((r) => r.href);
    for (const route of SELLING_FAMILY) {
      expect(hrefs).toContain(route.href);
    }
  });

  it("heads the family with a non-link group so no child costs a second click", () => {
    const groupIndex = PRIMARY_NAV.findIndex((e) => e.kind === "group");
    expect(groupIndex).toBeGreaterThan(-1);
    const children = PRIMARY_NAV.slice(groupIndex + 1, groupIndex + 1 + SELLING_FAMILY.length);
    expect(children.map((c) => (c.kind === "route" ? c.href : null))).toEqual(
      SELLING_FAMILY.map((r) => r.href)
    );
    expect(children.every((c) => c.kind === "route" && c.child)).toBe(true);
  });

  it("never advertises private management surfaces to signed-out visitors", () => {
    const hrefs = PUBLIC_ROUTES.map((r) => r.href);
    for (const surface of ["/selling", "/listings", "/offers", "/orders", "/payouts"]) {
      expect(hrefs).not.toContain(surface);
    }
    expect(hrefs).toContain("/marketplace");
  });

  it("offers a signed-out visitor the Marketplace and nothing else", () => {
    expect(PUBLIC_ROUTES.map((r) => r.label)).toEqual(["Marketplace"]);
  });

  /**
   * PRD 2026-12 N-1, N-6 and AG-8: Explore is on no navigation surface, and
   * the agent has no row or tab — it is opened from the Selling page.
   */
  it("lists neither Explore nor the agent anywhere", () => {
    const every = [...BAR_ROUTES, ...PUBLIC_ROUTES, ...BOTTOM_NAV, ...BOTTOM_NAV_PUBLIC];
    for (const route of every) {
      expect(route.href, route.label).not.toMatch(/^\/(explore|agent)(\/|\?|$)/);
      expect(route.label).not.toMatch(/explore|agent/i);
    }
  });
});

/** PRD 2026-12 N-7: the bottom bar at 900px and down. */
describe("the bottom bar", () => {
  it("is Home · Search · List a part · Garage · Messages when signed in (N-7)", () => {
    expect(BOTTOM_NAV.map((r) => r.label)).toEqual(["Home", "Search", "List a part", "Garage", "Messages"]);
    expect(BOTTOM_NAV.map((r) => r.href)).toEqual(["/home", "/marketplace", "/sell", "/garage", "/messages"]);
    expect(BOTTOM_NAV.map((r) => r.href)).toEqual(["/home", "/marketplace", "/sell", "/garage", "/messages"]);
  });

  it("draws the Marketplace as the magnifier in every menu (N-1, N-7)", () => {
    const everywhere = [
      ...BOTTOM_NAV,
      ...BOTTOM_NAV_PUBLIC,
      ...PUBLIC_ROUTES,
      ...PRIMARY_NAV.flatMap((entry) => (entry.kind === "route" ? [entry] : [])),
    ].filter((route) => route.href === "/marketplace");
    expect(everywhere).toHaveLength(4);
    for (const route of everywhere) expect(route.icon).toBe("search");
  });

  it("names it Search in the side menu, the phone's bar and the phone's menu, at the same address (N-1, N-7)", () => {
    expect(MARKETPLACE_NAV_LABEL).toBe("Search");
    for (const menu of [BOTTOM_NAV, BOTTOM_NAV_PUBLIC, PRIMARY_NAV.flatMap((entry) => (entry.kind === "route" ? [entry] : []))]) {
      expect(menu.find((route) => route.href === "/marketplace")?.label).toBe("Search");
      expect(menu.some((route) => route.label === "Marketplace")).toBe(false);
    }
  });

  it("fills one item, List a part, and it is the centre", () => {
    const filled = BOTTOM_NAV.filter((r) => r.primary);
    expect(filled.map((r) => r.label)).toEqual(["List a part"]);
    expect(BOTTOM_NAV.indexOf(filled[0])).toBe((BOTTOM_NAV.length - 1) / 2);
  });

  it("is Search · Sell · Join when signed out (N-7)", () => {
    expect(BOTTOM_NAV_PUBLIC.map((r) => r.label)).toEqual(["Search", "Sell", "Join"]);
    expect(BOTTOM_NAV_PUBLIC.filter((r) => r.primary).map((r) => r.label)).toEqual(["Sell"]);
  });

  it("sends a signed-out Sell to sign-up, coming back to the sell form", () => {
    const sell = BOTTOM_NAV_PUBLIC.find((r) => r.label === "Sell");
    expect(sell?.href).toBe(SELL_SIGNUP_HREF);
    const url = new URL(SELL_SIGNUP_HREF, "https://drvn.test");
    expect(url.pathname).toBe("/signup");
    // The return path sign-up hands back to: the sell form, with the intent.
    expect(url.searchParams.get("next")).toBe("/sell?action=sell");
  });

  it("hides on checkout and the sell form", () => {
    for (const path of ["/checkout", "/checkout/pay", "/orders/abc/checkout", "/sell", "/sell/import"]) {
      expect(bottomNavHiddenOn(path), path).toBe(true);
    }
  });

  it("hides on the listing editor, which is the sell form on a part that exists", () => {
    expect(bottomNavHiddenOn("/listings/abc/edit")).toBe(true);
  });

  it("shows on every place it lists, and on the pages around them: a part page, the cart and an open conversation too (N-7)", () => {
    for (const path of ["/home", "/marketplace", "/marketplace/suspension", "/garage", "/garage/abc/edit", "/messages", "/messages/abc", "/listings/abc", "/orders/abc", "/cart", "/selling", "/profile"]) {
      expect(bottomNavHiddenOn(path), path).toBe(false);
    }
  });

  it("lights Marketplace on a category and on a part's page, and nothing on Selling", () => {
    expect(bottomNavActive("/marketplace/suspension", "/marketplace")).toBe(true);
    expect(bottomNavActive("/listings/abc", "/marketplace")).toBe(true);
    expect(bottomNavActive("/messages", "/messages")).toBe(true);
    for (const route of BOTTOM_NAV) {
      expect(bottomNavActive("/selling", route.match ?? route.href), route.label).toBe(false);
    }
  });
});
