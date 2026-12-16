import { expect, test } from "@playwright/test";

import {
  addCar,
  cleanupE2eUsers,
  enableSellerPayouts,
  makeUser,
  publishListing,
  signIn,
  signUp,
} from "./helpers";

/**
 * Targeted phone-layout assertions (375x812) for the remediated surfaces:
 * the listing detail purchase order + sticky buybar, the Home/Garage vehicle
 * presentation and the marketplace filter chips. Data is
 * created through the real signup/garage/sell flows, golden-path style.
 */

const stamp = Date.now();
const seller = makeUser("ml-seller", stamp);
const buyer = makeUser("ml-buyer", stamp);
const carName = `E2E ML Car ${stamp}`;
const partTitle = `E2E ML Intake ${stamp}`;

let listingPath = "";

test.describe.serial("mobile layout @ 375x812", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("setup: seller signs up, adds a car, lists a part", async ({ page }) => {
    await signUp(page, seller);
    await enableSellerPayouts(seller.username);
    await addCar(page, carName);
    listingPath = await publishListing(page, {
      title: partTitle,
      price: "150",
      shipping: "15",
      sourceCarLabel: `Off my sheet — ${carName}`,
    });
  });

  test("listing detail: rail precedes content, buybar behaves", async ({ page }) => {
    // A second user views it, so purchase actions render (not the owner view).
    await signUp(page, buyer);
    await page.goto(listingPath);
    await expect(page.getByRole("heading", { name: partTitle })).toBeVisible();

    const rail = page.getByTestId("listing-rail");
    const content = page.getByTestId("listing-content");
    await expect(rail).toBeVisible();
    await expect(content).toBeVisible();

    // DOM order: purchase rail before the long-form content.
    const railBeforeContent = await page.evaluate(() => {
      const r = document.querySelector("[data-testid=listing-rail]");
      const c = document.querySelector("[data-testid=listing-content]");
      if (!r || !c) return false;
      return Boolean(r.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    expect(railBeforeContent, "the listing rail must precede the listing content in the DOM").toBe(true);

    // Visual order on a phone: the rail sits above the description.
    const railBox = await rail.boundingBox();
    const contentBox = await content.boundingBox();
    expect(railBox, "rail bounding box").toBeTruthy();
    expect(contentBox, "content bounding box").toBeTruthy();
    expect(railBox!.y).toBeLessThan(contentBox!.y);

    // Scroll the real purchase actions off screen — the sticky buybar shows.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const buybar = page.getByTestId("buy-bar");
    await expect(buybar).toBeVisible();
    await expect(buybar).not.toHaveAttribute("data-hidden", "true");

    // Its Buy now is a real tap target.
    const buyNow = buybar.getByRole("button", { name: /buy now/i });
    await expect(buyNow).toBeVisible();
    const buyBox = await buyNow.boundingBox();
    expect(buyBox!.height).toBeGreaterThanOrEqual(40);

    // The bar must not obscure the page's last content: with the page fully
    // scrolled, the Foot clears the buybar (body padding accounts for it).
    const { footBottom, barTop } = await page.evaluate(() => {
      const foot = document.querySelector("footer")!.getBoundingClientRect();
      const bar = document.querySelector("[data-testid=buy-bar]")!.getBoundingClientRect();
      return { footBottom: foot.bottom, barTop: bar.top };
    });
    expect(footBottom, "Foot must clear the sticky buybar").toBeLessThanOrEqual(barTop + 1);
  });

  test("home: whose-parts band is one row of big enough targets, and scrolls in its own row", async ({ page }) => {
    await signIn(page, seller);
    await page.goto("/home");
    const band = page.getByRole("group", { name: "Whose parts to show" });
    await expect(band).toBeVisible();
    const sizes = await band.getByRole("button").evaluateAll((buttons) => buttons.map((b) => b.getBoundingClientRect().height));
    // All parts, each car, Following.
    expect(sizes.length).toBeGreaterThanOrEqual(3);
    for (const height of sizes) expect(height).toBeGreaterThanOrEqual(48);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, "Home must not scroll sideways").toBeLessThanOrEqual(0);
  });

  test("garage: build sheet — full-width plate, folded details, three-tool rail", async ({ page }) => {
    await signIn(page, seller);
    // /garage opens on the main car; the sheet list is ?car=all.
    await page.goto("/garage?car=all");
    // Each sheet is an article named by its car's heading (aria-labelledby).
    const sheet = page.getByRole("article", { name: carName });
    await expect(sheet).toBeVisible();
    // On phones the cover plate runs the sheet's full inner width above the
    // identity — the car leads, then what's measured about it.
    const plate = await sheet.getByTestId("car-plate").boundingBox();
    const sheetBox = await sheet.boundingBox();
    expect(plate!.width).toBeGreaterThanOrEqual(sheetBox!.width - 40);
    // The measured half is folded behind a digest on phones; the tool rail
    // stays visible regardless: Manage, List a part and Parts for this car,
    // each a 44px tool.
    const toggle = sheet.getByRole("button", { expanded: false });
    await expect(toggle).toBeVisible();
    await expect(sheet.getByTestId("car-dims")).toBeHidden();
    const rail = sheet.getByTestId("sheet-tools").locator("a");
    await expect(rail).toHaveCount(3);
    for (const tool of await rail.all()) {
      await expect(tool).toBeVisible();
      const box = await tool.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(40);
    }
    // Unfold: up to four dimensions (Earned retired 22 Aug 2026), each label
    // on one line. Zero-valued ones are left off (3daf293); this seller has a
    // part live, so at least that one is drawn.
    await toggle.click();
    const dims = sheet.getByTestId("car-dims").getByTestId("live-dim");
    await expect(dims.first()).toBeVisible();
    expect(await dims.count()).toBeLessThanOrEqual(4);
    for (const label of await dims.locator("span:first-child").all()) {
      const box = await label.boundingBox();
      expect(box!.height).toBeLessThanOrEqual(18);
    }
    // The car's title is the way to its build page.
    await sheet.getByRole("heading", { level: 2 }).getByRole("link").click();
    await expect(page).toHaveURL(/\/cars\/[\w-]+/);
  });

  test("marketplace: filter chips only when filters are applied", async ({ page }) => {
    await page.goto("/marketplace?condition=used&min=10");
    const chipsGroup = page.getByRole("group", { name: "Active filters" });
    await expect(chipsGroup).toBeVisible();
    // WS9 renamed this: "Clear filters" says what it clears, where "Clear
    // all" read as if it might clear the search too.
    await expect(chipsGroup.getByRole("link", { name: /clear filters/i })).toBeVisible();

    const chips = chipsGroup.getByRole("link", { name: /^Remove filter:/ });
    const count = await chips.count();
    expect(count).toBeGreaterThanOrEqual(2); // condition + price
    for (let i = 0; i < count; i++) {
      const box = await chips.nth(i).boundingBox();
      expect(box!.height, `chip ${i} tap height`).toBeGreaterThanOrEqual(32);
    }

    await page.goto("/marketplace");
    await expect(page.getByRole("group", { name: "Active filters", includeHidden: true })).toHaveCount(0);
  });
});

test.afterAll(async () => {
  await cleanupE2eUsers();
});
