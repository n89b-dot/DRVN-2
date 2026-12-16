import { expect, test, type Page } from "@playwright/test";

import { cleanupFixtureUser, fixtureAdmin } from "./fixtures";
import {
  cleanupE2eUsers,
  enableSellerPayouts,
  makeUser,
  publishListing,
  signIn,
  signUp,
} from "./helpers";

/**
 * Feature-level regressions from the Aug 2026 remediation:
 * part-number search (raw and separator-stripped), shipping visibility on
 * marketplace cards, the messages → offers navigation, and what /home says it shows.
 */

const stamp = Date.now();
const seller = makeUser("fr-seller", stamp);

const PART_NUMBER = "11-42-7-566-327";
const PART_NUMBER_COMPACT = "11427566327";
const pnTitle = `E2E PN Downpipe ${stamp}`;
const freeShipTitle = `E2E Free Ship Gasket ${stamp}`;
/** The Marketplace's wall of part cards: its "Parts for sale" list. */
const partsForSale = (page: Page) => page.getByRole("list", { name: "Parts for sale", exact: true });

test.describe.serial("feature regressions", () => {
  test("seller lists a part-numbered listing and a free-shipping listing", async ({ page }) => {
    await signUp(page, seller);
    await enableSellerPayouts(seller.username);
    await publishListing(page, {
      title: pnTitle,
      price: "180",
      shipping: "25",
      partNumber: PART_NUMBER,
    });
    await publishListing(page, {
      title: freeShipTitle,
      price: "90",
      shipping: "0",
    });
  });

  test("marketplace search matches the raw part number", async ({ page }) => {
    // Anonymous: search must work without an account. Listing navigation
    // must not reuse a racing partial-prefetch payload with an empty body.
    const prefetchedListings: string[] = [];
    page.on("request", (request) => {
      const headers = request.headers();
      if (/\/listings\/[0-9a-f-]+(?:\?|$)/.test(request.url()) &&
          (headers["next-router-prefetch"] || headers["next-router-segment-prefetch"])) {
        prefetchedListings.push(request.url());
      }
    });
    await page.goto(`/marketplace?q=${encodeURIComponent(PART_NUMBER)}`);
    await expect(partsForSale(page).getByText(pnTitle)).toBeVisible();
    // The shopping card and detail both preserve the original identifier.
    await partsForSale(page).getByRole("listitem").getByRole("link").filter({ hasText: pnTitle }).first().click();
    // The card's own title is a heading too: wait for the part's page first.
    await expect(page).toHaveURL(/\/listings\/[\w-]+/);
    await expect(page.getByRole("heading", { level: 1, name: pnTitle, exact: true })).toBeVisible();
    await expect(page.getByText(PART_NUMBER).first()).toBeVisible();
    expect(prefetchedListings).toEqual([]);
  });

  test("marketplace search matches the compact part number", async ({ page }) => {
    // KNOWN APP GAP (src/lib/marketplace/query.ts): the search only strips
    // separators from the QUERY (`compact` clause), so a separator-less query
    // like "11427566327" matches via the stored generated column
    // part_number_compact (migration 0033) — both sides normalised.
    await page.goto(`/marketplace?q=${PART_NUMBER_COMPACT}`);
    await expect(partsForSale(page).getByText(pnTitle)).toBeVisible();
  });

  test("marketplace cards state the shipping cost", async ({ page }) => {
    await page.goto(`/marketplace?q=${encodeURIComponent(pnTitle)}`);
    const paidCard = partsForSale(page).getByRole("listitem").filter({ hasText: pnTitle }).first();
    // formatPrice drops trailing .00 for whole dollars — accept either form.
    // The shipping cost is on the card's own line, under the price.
    await expect(paidCard.getByText(/shipping/)).toHaveText(/^\$25(\.00)? shipping/);

    await page.goto(`/marketplace?q=${encodeURIComponent(freeShipTitle)}`);
    const freeCard = partsForSale(page).getByRole("listitem").filter({ hasText: freeShipTitle }).first();
    await expect(freeCard.getByText(/Free shipping/)).toHaveText(/Free shipping/);
  });

  test("messages inbox filters by side of the deal", async ({ page }) => {
    // A brand-new inbox shows only its empty state (inbox-pane.tsx), so the
    // seller needs a conversation first: a buyer makes an offer with a note.
    // Threads hang off an order or offer (message_attach_conversation), and
    // the offer is also what puts this person under Selling.
    const admin = fixtureAdmin();
    const buyer = await admin.auth.admin.createUser({
      email: `e2e-fr-buyer-${stamp}@drvn.test`,
      email_confirm: true,
    });
    if (buyer.error) throw buyer.error;
    try {
      const listing = await admin.from("listings").select("id,seller_id").eq("title", pnTitle).single().throwOnError();
      const question = `Still have the downpipe? ${stamp}`;
      const offer = await admin.from("offers").insert({
        listing_id: listing.data.id,
        buyer_id: buyer.data.user.id,
        amount_cents: 15000,
        status: "open",
      }).select("id").single().throwOnError();
      await admin.from("messages").insert({
        listing_id: listing.data.id,
        offer_id: offer.data.id,
        sender_id: buyer.data.user.id,
        recipient_id: listing.data.seller_id,
        body: question,
      }).throwOnError();

      await signIn(page, seller);
      await page.goto("/messages");
      // Scoped to the page body: the rail also has a "Selling" link.
      const main = page.getByRole("main");
      await main.getByRole("link", { name: /^selling/i }).click();
      await expect(page).toHaveURL(/filter=selling/);
      await expect(main.getByText(question)).toBeVisible();
      await main.getByRole("link", { name: /^buying/i }).click();
      await expect(page).toHaveURL(/filter=buying/);
      await expect(main.getByText(question)).toHaveCount(0);
    } finally {
      await cleanupFixtureUser(buyer.data.user.id);
    }
  });

  test("home says what the wall shows", async ({ page }) => {
    await signIn(page, seller);
    await page.goto("/home");
    await expect(page.locator("h1").first()).toContainText(/Parts for sale|Nothing is for sale/);
  });
});

test.afterAll(async () => {
  await cleanupE2eUsers();
});
