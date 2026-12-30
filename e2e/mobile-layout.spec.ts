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
      sourceCar: `${carName}`,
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
    // While the bar is up it is the page's only Buy now: the page's own is
    // not drawn, so no slice of it shows beside the bar.
    const ownBuyNow = page.locator("[data-buy-now]");
    await expect(ownBuyNow).toBeHidden();
    await expect(page.getByRole("button", { name: /buy now/i })).toHaveCount(1);

    // The bar must not obscure the page's last content: with the page fully
    // scrolled, the Foot clears the buybar (body padding accounts for it).
    // Similar parts arrive after the page and make it longer, so the end is
    // scrolled to again until it is the end.
    await expect(async () => {
      const { footBottom, barTop } = await page.evaluate(() => {
        window.scrollTo(0, document.body.scrollHeight);
        const foot = document.querySelector("footer")!.getBoundingClientRect();
        const bar = document.querySelector("[data-testid=buy-bar]")!.getBoundingClientRect();
        return { footBottom: foot.bottom, barTop: bar.top };
      });
      expect(footBottom, "Foot must clear the sticky buybar").toBeLessThanOrEqual(barTop + 1);
    }).toPass({ timeout: 10_000 });

    // Back at the page's own buttons, whole on screen: the bar tucks and the
    // page's Buy now is the one drawn.
    await ownBuyNow.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await expect(buybar).toHaveAttribute("data-hidden", "true");
    await expect(ownBuyNow).toBeVisible();
    await expect(page.getByRole("button", { name: /buy now/i })).toHaveCount(1);
  });

  test("home: whose parts is three tabs, and the cars under them, all big enough targets, and nothing scrolls the page sideways", async ({ page }) => {
    await signIn(page, seller);
    await page.goto("/home");
    const band = page.getByRole("group", { name: "Whose parts to show" });
    await expect(band).toBeVisible();
    await expect(band.getByRole("link")).toHaveText(["All parts", /^My cars?$/, "Following"]);
    await band.getByRole("link", { name: /^My cars?$/ }).click();
    await expect(band.getByRole("link", { name: carName })).toBeVisible();
    // The row under them has opened to its height.
    for (const link of await band.getByRole("link").all()) {
      await expect.poll(async () => (await link.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, "Home must not scroll sideways").toBeLessThanOrEqual(0);
  });

  test("garage: a car's card lies sideways, with List a part and Manage at a press's size (G-7)", async ({ page }) => {
    await signIn(page, seller);
    await page.goto("/garage");
    // Each card is an article named by its car's heading (aria-labelledby).
    const card = page.getByRole("article", { name: carName });
    await expect(card).toBeVisible();
    // On a phone the photo sits left of the name at a fixed width, so a long
    // name wraps beside it and never squeezes it.
    const photo = (await card.getByTestId("garage-card-photo").boundingBox())!;
    const name = (await card.getByRole("heading", { level: 2 }).boundingBox())!;
    expect(photo.width).toBe(120);
    expect(name.x).toBeGreaterThan(photo.x + photo.width);
    // List a part and Manage are each at least 40px tall, and Manage opens
    // the car to manage.
    for (const link of [card.getByRole("link", { name: "List a part", exact: true }), card.getByRole("link", { name: "Manage →" })]) {
      await expect(link).toBeVisible();
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    }
    // Nothing on the card pushes the page sideways.
    const box = (await card.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await card.getByRole("link", { name: "Manage →" }).click();
    await expect(page).toHaveURL(/\/garage\?car=[\w-]+$/);
  });

  test("marketplace: filter chips only when filters are applied", async ({ page }) => {
    await page.goto("/marketplace?condition=used&min=10");
    const chipsGroup = page.getByRole("group", { name: "Active filters" });
    await expect(chipsGroup).toBeVisible();
    await expect(chipsGroup.getByRole("button", { name: "Clear", exact: true })).toBeVisible();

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
