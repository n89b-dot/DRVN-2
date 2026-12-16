import { expect, test, type Page } from "@playwright/test";

import {
  addCar,
  cleanupE2eUsers,
  enableSellerPayouts,
  makeUser,
  publishListing,
  signIn,
  signUp,
} from "./helpers";
import { PHONE_TIERS, VIEWPORTS } from "./viewports";

/**
 * The marketplace + discovery remediation (22 Aug 2026) as contracts:
 *
 *   · "My Listings" is what the seller's register is called, everywhere.
 *   · Home is a page of parts (December 2026): no feed and no tabs,
 *     categories one tap away.
 *   · Categories are navigation: a tile grid ≥640px, a Browse sheet on
 *     phones, real /marketplace/[category] routes either way.
 *   · Marketplace cards emphasize the part and Save; purchase continues on detail,
 *     and the card never nests interactives.
 *   · Engagement icons name themselves on keyboard focus.
 */

const stamp = Date.now();
const seller = makeUser("dr-seller", stamp);
const partTitle = `E2E Remediation Manifold ${stamp}`;
let listingPath = "";

/** The Marketplace's part cards: the items of its "Parts for sale" list. */
const partCards = (page: Page) => page.getByRole("list", { name: "Parts for sale", exact: true }).getByRole("listitem");

async function assertNoNestedInteractives(page: Page, label: string) {
  const nested = await page
    .locator("a a, a button, button a, button button, a [role=button]")
    .count();
  expect(nested, `nested interactive elements on ${label}`).toBe(0);
}

test.describe.serial("discovery + marketplace remediation", () => {
  test("setup: a seller publishes a part", async ({ page }) => {
    await signUp(page, seller);
    await addCar(page, `Discovery fixture ${stamp}`);
    await enableSellerPayouts(seller.username);
    listingPath = await publishListing(page, { title: partTitle, price: "180", shipping: "12" });
    expect(listingPath).toMatch(/^\/listings\//);
  });

  // ---------- naming ----------

  test("the seller's register is called My Listings in the family nav, rail and index", async ({
    page,
  }) => {
    await signIn(page, seller);
    // The register moved into the Selling family (§J): discovery pages carry
    // no operational strip; sellers reach their stock from /selling.
    // Where the open side menu lists the same rows the plate stands down
    // (11-responsive.css, selling-nav.tsx), so read the plate below that.
    await page.setViewportSize(VIEWPORTS.tabletPortrait);
    await page.goto("/selling");
    const nav = page.getByRole("navigation", { name: /selling sections/i });
    await expect(nav.getByRole("link", { name: "My Listings" })).toBeVisible();
    await expect(nav.getByRole("link", { name: /^Listings$/ })).toHaveCount(0);
    await nav.getByRole("link", { name: "My Listings" }).click();
    await expect(page).toHaveURL(/\/listings$/);
    await expect(
      page.getByRole("navigation", { name: /selling sections/i }).getByRole("link", { name: "My Listings" })
    ).toHaveAttribute("aria-current", "page");

    // The side menu and the phone menu read the same register.
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.getByRole("complementary", { name: /sections/i }).getByRole("link", { name: "My Listings" })).toBeVisible();
    await page.setViewportSize(VIEWPORTS.phone);
    await page.getByRole("button", { name: /open the menu/i }).click();
    await expect(
      page.getByRole("dialog", { name: "Menu", exact: true }).locator('a[href="/listings"]')
    ).toContainText("My Listings");
  });

  // ---------- Home is a page of parts (PRD 2026-12 H-7 to H-13) ----------

  test("Home is a page of parts: no feed, no tabs, categories one tap away", async ({ page }) => {
    await signIn(page, seller);
    await page.goto("/home");

    // H-7: no feed and no tabs. Newly listed is always drawn (H-8), with its
    // way to the Marketplace sorted the same way (D-10).
    await expect(page.getByRole("group", { name: /which feed to show/i })).toHaveCount(0);
    const newest = page.getByRole("region", { name: "Newly listed" });
    await expect(newest).toBeVisible();
    await expect(newest.getByRole("link", { name: "See all newly listed parts" })).toHaveAttribute("href", /\/marketplace\?.*sort=newest/);

    // H-9: a member's own parts are left out.
    // Every list of parts on Home is a named section (a region).
    await expect(page.getByRole("region").getByText(partTitle)).toHaveCount(0);

    // H-13: categories are one tap from Home.
    const categories = page.getByRole("group", { name: "Marketplace categories" });
    await expect(categories.getByRole("link").first()).toHaveAttribute("href", /^\/marketplace\/[a-z0-9-]+$/);

    // An old tab link is Home, not an empty page.
    await page.goto("/home?tab=for-sale");
    await expect(page.getByRole("region", { name: "Newly listed" })).toBeVisible();

    // No Buy now anywhere on Home (a ruling: buying is decided on the part's
    // page), and nothing starts a post.
    await expect(page.getByRole("link", { name: /buy now/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /buy now/i })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /^post/i })).toHaveCount(0);

    // Phones: search is the first thing on Home, and nothing scrolls sideways.
    await page.setViewportSize(VIEWPORTS.compactShort);
    await page.goto("/home");
    await expect(page.getByRole("main").getByPlaceholder("Search parts")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, "Home must not scroll sideways at 320px").toBeLessThanOrEqual(0);
  });

  // ---------- category navigation ----------

  test("categories are destinations: tiles in the left column on desktop, a Categories sheet on phones", async ({
    page,
  }) => {
    await page.context().clearCookies();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/marketplace");

    // M-3, M-13: from 1024px the categories are tiles in the left column,
    // inside the search form, with "All parts" chosen. The sticky row's
    // Categories button, and the sheet's copy of the tiles, are not shown.
    const side = page.getByRole("search").getByRole("navigation", { name: "Browse by category" });
    await expect(side).toBeVisible();
    await expect(side.getByRole("link", { name: "All parts", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("button", { name: /browse categories/i })).toBeHidden();
    // Six categories, three across: the tiles are the same width.
    const tiles = side.getByRole("link").filter({ hasNotText: "All parts" });
    await expect(tiles).toHaveCount(6);
    const widths = await tiles.evaluateAll((links) => links.map((link) => Math.round(link.getBoundingClientRect().width)));
    expect(new Set(widths).size, `tile widths ${widths.join(", ")}`).toBe(1);
    await side.getByRole("link", { name: "Brakes & Suspension", exact: true }).click();
    await expect(page).toHaveURL(/\/marketplace\/brakes-suspension$/);
    // The current category opens to its part types, in place.
    const types = page.getByRole("search").getByRole("navigation", { name: "Brakes & Suspension part types" });
    await types.getByRole("link", { name: /coilovers/i }).click();
    await expect(page).toHaveURL(/\/marketplace\/brakes-suspension\/coilovers$/);
    // Leaf: the list is still there, with the leaf marked as where you are.
    await expect(types.getByRole("link", { name: /coilovers/i })).toHaveAttribute("aria-current", "page");
    // Search/refine survive on the category route. At this width the page's
    // own field is not drawn: the bar's is the Marketplace's search (PRD
    // 2026-12 N-2), and it keeps the category you are in.
    await expect(page.getByRole("main").getByLabel(/search parts/i)).toBeHidden();
    const barSearch = page.getByRole("combobox", { name: "Search parts" });
    await barSearch.fill("coil");
    await barSearch.press("Enter");
    await expect(page).toHaveURL(/\/marketplace\/brakes-suspension\/coilovers\?q=coil/);

    // Phones: the left column retires, the sticky row's Categories sheet
    // carries the whole taxonomy.
    await page.setViewportSize(VIEWPORTS.phone);
    await page.goto("/marketplace");
    await expect(page.getByRole("navigation", { name: "Browse by category" })).toBeHidden();
    const browse = page.getByRole("button", { name: /browse categories/i });
    await expect(browse).toBeVisible();
    expect((await browse.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    await browse.click();
    const sheet = page.getByRole("dialog", { name: /browse by category/i });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("link", { name: /wheels & tires/i })).toBeVisible();
    await sheet.getByRole("link", { name: /wheels & tires/i }).click();
    await expect(page).toHaveURL(/\/marketplace\/wheels-tires$/);
    // …and on a category page the sheet unfolds that category's part types.
    await page.getByRole("button", { name: /browse categories/i }).click();
    await expect(
      page.getByRole("dialog", { name: /browse by category/i }).getByRole("link", { name: /spacers & hardware/i })
    ).toBeVisible();
    await page.keyboard.press("Escape");
  });

  // ---------- quick commerce ----------

  for (const tier of PHONE_TIERS) {
    test(`marketplace cards: separate Save, no nested interactives @ ${VIEWPORTS[tier].width}`, async ({
      page,
    }) => {
      await page.context().clearCookies();
      await page.setViewportSize(VIEWPORTS[tier]);
      await page.goto(`/marketplace?q=${encodeURIComponent(partTitle)}`);
      await assertNoNestedInteractives(page, `/marketplace @ ${VIEWPORTS[tier].width}`);
      const card = partCards(page).first();
      await expect(card).toBeVisible();
      // M-5 (2026-09): add-to-cart belongs on the card — it is for the part
      // you already recognised. Buy now does not: deciding to buy happens on
      // the item page. M-14 puts one Like on the card, beside the seller.
      await expect(card.getByRole("button", { name: /^buy now/i })).toHaveCount(0);
      const like = card.getByRole("button", { name: /^like /i });
      await expect(like).toHaveCount(1);
      expect((await like.boundingBox())!.height).toBeGreaterThanOrEqual(40);
      const cart = card.getByRole("button", { name: /add to cart/i });
      await expect(cart).toBeVisible();
      expect((await cart.boundingBox())!.height).toBeGreaterThanOrEqual(40);
      const save = card.getByRole("button", { name: /^save /i });
      await expect(save).toBeVisible();
      expect((await save.boundingBox())!.height).toBeGreaterThanOrEqual(40);
      // The photo is a large target for a pointer (hidden from a screen
      // reader): a 4:3 photo two across is about 93px high at 320. The
      // title is the card's one named link to the part.
      expect((await card.getByTestId("partcard-photo").boundingBox())!.height).toBeGreaterThanOrEqual(80);
      await expect(card.getByRole("link", { name: partTitle, exact: true })).toHaveAttribute("href", /^\/listings\//);
    });
  }

  test("guest: opening a shopping card preserves context and Buy now continues to cart", async ({ page }) => {
    await page.context().clearCookies();
    await page.goto(`/marketplace?q=${encodeURIComponent(partTitle)}`);
    await partCards(page).first().getByRole("link", { name: partTitle, exact: true }).click();
    await expect(page).toHaveURL(/\/listings\/[^?]+\?from=/);
    expect(new URL(page.url()).searchParams.get("from")).toContain("/marketplace?q=");
    await page.getByRole("button", { name: /buy now/i }).first().click();
    await expect(page).toHaveURL(/\/cart\?buynow=1/);
    await expect(page.getByText(partTitle).first()).toBeVisible();
  });

  test("own listing: the seller sees no purchase controls on their own card", async ({ page }) => {
    await signIn(page, seller);
    await page.goto(`/marketplace?q=${encodeURIComponent(partTitle)}`);
    const card = partCards(page).first();
    await expect(card).toBeVisible();
    await expect(card.getByRole("button", { name: /buy now/i })).toHaveCount(0);
    await expect(card.getByRole("button", { name: /add to cart/i })).toHaveCount(0);
    await card.getByRole("link", { name: partTitle, exact: true }).click();
    await expect(page).toHaveURL(/\/listings\/[^/?]+(\?|$)/);
    // Proved ready (its title, and the seller's own controls in their place)
    // before a count of nothing is trusted. Only the page's own purchase
    // buttons are asked about; other parts' cards below keep theirs
    // ("Add to cart — …").
    await expect(page.getByRole("heading", { level: 1, name: partTitle })).toBeVisible();
    const rail = page.getByTestId("listing-rail");
    await expect(rail.getByRole("link", { name: "Edit listing", exact: true })).toBeVisible();
    await expect(rail.getByRole("button", { name: /^(buy now|add to cart)$/i })).toHaveCount(0);
    await expect(page.getByTestId("buy-bar")).toHaveCount(0);
  });

  test.afterAll(async () => {
    await cleanupE2eUsers();
  });
});
