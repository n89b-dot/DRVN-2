import { createDiscoveryFixture, fixtureAdmin } from "./fixtures";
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
 * The production mobile verification matrix (SYS-01).
 *
 * Behavioral contracts at the three named phone tiers — 320×568, 390×844,
 * 430×932 — covering the systemic remediations: compact task heads
 * (SYS-02), the marketplace discovery hierarchy (SYS-03), garage
 * management rows (SYS-04), the PDP transaction order (SYS-09), the Home
 * attention stack (SYS-10), offer decision placement, and — when the
 * server settles payments inline (stub mode) — order rows and the pinned
 * thread composer (SYS-08).
 *
 * Payments-mode adaptive: against a Stripe(test) server the purchase stops
 * at the payment step, which is exactly where the checkout review contract
 * (SYS-11) lives; against a stub server the same flow completes and the
 * order/message contracts run instead. Both paths are asserted; neither is
 * silently skipped.
 */

let discovery: Awaited<ReturnType<typeof createDiscoveryFixture>>;
// One watcher, so the public "Watching" line is drawn and its place in the
// record is measured, not skipped (D8, R2-09).
test.beforeAll(async () => { discovery = await createDiscoveryFixture({ watchers: 1 }); });
test.afterAll(async () => { await discovery?.cleanup(); });

const stamp = Date.now();
const seller = makeUser("mx-seller", stamp);
const buyer = makeUser("mx-buyer", stamp);
const carNames = [1, 2, 3].map((n) => `E2E MX Car ${n} ${stamp}`);
const partA = `E2E MX Brake Master ${stamp}`;
const partB = `E2E MX Coilover Set ${stamp}`;

let listingA = "";
let listingB = "";

async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow, "page must not scroll horizontally").toBeLessThanOrEqual(1);
}

/** SYS-02 acceptance: the head has spent its runway inside 45% of the viewport. */
async function assertHeadBudget(page: Page, height: number) {
  const h1 = page.getByRole("main").getByRole("heading", { level: 1 }).first();
  await expect(h1).toBeVisible();
  const box = await h1.boundingBox();
  expect(box!.y + box!.height, "task h1 must end within 45% of the viewport").toBeLessThan(
    height * 0.45
  );
}

// ---------------------------------------------------------------------------
// Guest discovery contracts, per phone tier
// ---------------------------------------------------------------------------

for (const tier of PHONE_TIERS) {
  const vp = VIEWPORTS[tier];

  test.describe(`guest discovery @ ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: vp });

    test("marketplace: the front starts with its search and the car, and nothing is wider than the screen", async ({ page }) => {
      await page.goto("/marketplace");
      await assertNoHorizontalOverflow(page);
      await expect(page.getByRole("main").getByRole("search").getByLabel(/search parts/i)).toBeVisible();
      await expect(page.getByRole("heading", { level: 2, name: "See the parts that fit your car", exact: true })).toBeInViewport();
      const categories = page.getByRole("list", { name: "Categories", exact: true }).getByRole("link");
      await expect(categories).toHaveCount(6);
      for (const box of await categories.evaluateAll((all) => all.map((el) => el.getBoundingClientRect().height))) expect(box).toBeGreaterThanOrEqual(40);
    });

    test("marketplace: compact controls, then inventory", async ({ page }) => {
      await page.goto("/marketplace?sort=newest");
      await assertNoHorizontalOverflow(page);

      // The page's own field; the bar's, with the same label, is not drawn
      // on a phone.
      const search = page.getByRole("main").getByRole("search").getByLabel(/search parts/i);
      await expect(search).toBeVisible();
      for (const name of ["Select your car", "Filters", "Category"]) {
        const pill = page.getByRole("button", { name, exact: true });
        await expect(pill).toBeVisible();
        expect((await pill.boundingBox())!.height).toBeGreaterThanOrEqual(40);
      }
      await expect(page.getByRole("combobox", { name: "Sort results", exact: true })).toBeVisible();

      // The desktop sort chips stay retired on compact — one sort control.
      await expect(page.locator('div[role="group"][aria-label="Sort results"]')).toBeHidden();

      // Inventory beats chrome: the first listing card starts inside the
      // first viewport at the 390/430 tiers (SYS-03 acceptance), and within
      // 1.5 viewports even at 320×568.
      // No cards is a failure: the discovery fixture lists parts.
      const firstCard = page.getByRole("list", { name: "Parts for sale", exact: true }).getByRole("listitem").first();
      await expect(firstCard, "the marketplace must show a part card").toBeVisible();
      const box = await firstCard.boundingBox();
      const budget = tier === "compactShort" ? vp.height * 1.5 : vp.height;
      expect(box!.y, "first listing must begin within the viewport budget").toBeLessThan(budget);
    });

    test("marketplace: the Filters sheet gives focus back when it closes", async ({ page }) => {
      await page.goto("/marketplace?sort=newest");
      const filters = page.getByRole("button", { name: "Filters", exact: true });
      await filters.click();
      const dialog = page.getByRole("dialog", { name: "Filters", exact: true });
      await expect(dialog.getByRole("region", { name: "Ships from", exact: true })).toBeAttached();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(filters).toBeFocused();
    });

    test("listing detail: price and actions precede record metadata", async ({ page }) => {
      await page.goto(discovery.listingPath);
      await expect(page).toHaveURL(/\/listings\/[\w-]+/);
      await assertNoHorizontalOverflow(page);

      // Wait out the route's loading skeleton first — evaluate() doesn't
      // auto-wait the way locators do.
      await page.getByTestId("listing-rail").getByTestId("asking-price").waitFor();

      // One atomic measurement pass — sequential boundingBox() reads flaked
      // when an image settled (or failed) between reads and shifted layout.
      const order = await page.evaluate(() => {
        const rail = document.querySelector("[data-testid=listing-rail]");
        const content = document.querySelector("[data-testid=listing-content]");
        if (!rail || !content) return null;
        const y = (el: Element | null | undefined) =>
          el ? el.getBoundingClientRect().top + window.scrollY : null;
        const buttons = [...rail.querySelectorAll("button")];
        const buy = buttons.find((b) => /buy now/i.test(b.textContent ?? ""));
        // The watcher count is one of the part's facts, below the rail.
        const watching = [...content.querySelectorAll("*")].find(
          (el) => el.children.length === 0 && /^watching$/i.test((el.textContent ?? "").trim())
        );
        const dispatch = [...rail.querySelectorAll("p")].find((el) =>
          /expected to dispatch/i.test(el.textContent ?? "")
        );
        return {
          price: y(rail.querySelector("[data-testid=asking-price]")),
          buy: y(buy),
          buyHeight: buy ? buy.getBoundingClientRect().height : null,
          watching: y(watching),
          dispatch: y(dispatch),
        };
      });

      // SYS-09: price → actions → (seller) → record. No secondary metric
      // may sit between the price and the primary action.
      expect(order).not.toBeNull();
      expect(order!.buyHeight!).toBeGreaterThanOrEqual(40);
      expect(order!.price!).toBeLessThan(order!.buy!);
      // The fixture's one watcher is public (listing_watch_counts, R2-09),
      // so "Watching" is drawn for a guest, among the part's facts after the
      // actions. The dispatch note is always part of the seller's block.
      expect(order!.watching, "a guest sees the public watcher count").not.toBeNull();
      expect(order!.buy!).toBeLessThan(order!.watching!);
      // Under the label "Watching" the value is just the number.
      await expect(page.getByTestId("listing-content").locator("dt", { hasText: /^Watching$/ }).locator("+ dd")).toHaveText("1");
      expect(order!.dispatch, "the dispatch note must render").not.toBeNull();
      expect(order!.buy!).toBeLessThan(order!.dispatch!);

      // The sticky buybar takes over once the in-rail actions scroll out of
      // view, and the page reserves clearance for it.
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      const buybar = page.getByTestId("buy-bar");
      await expect(buybar).toBeVisible();
      await expect(buybar).not.toHaveAttribute("data-hidden", "true");
      const bodyPad = await page.evaluate(() =>
        parseFloat(getComputedStyle(document.body).paddingBottom)
      );
      expect(bodyPad).toBeGreaterThanOrEqual(76);
    });
  });
}

// ---------------------------------------------------------------------------
// Documented-transition probes (SYS-05) — resize sweep, one page load each
// ---------------------------------------------------------------------------

test.describe("anatomy transitions land on documented thresholds", () => {
  test("the part page's buy bar retires exactly where the phone's frame ends (900/901)", async ({ page }) => {
    await page.goto(discovery.listingPath);
    await expect(page).toHaveURL(/\/listings\/[\w-]+/);

    for (const width of [899, 900]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(page.getByTestId("buy-bar")).toBeAttached();
      expect(
        await page.getByTestId("buy-bar").evaluate((el) => getComputedStyle(el).display)
      ).not.toBe("none");
    }
    await page.setViewportSize({ width: 901, height: 900 });
    expect(await page.getByTestId("buy-bar").evaluate((el) => getComputedStyle(el).display)).toBe(
      "none"
    );
  });

  test("the phone menu exists only at 900px and down", async ({ page }) => {
    // Signed-out shells never show the side menu; this probes the phone
    // menu's button instead, which must exist ≤900 and go ≥901.
    await page.goto("/marketplace");
    await page.setViewportSize({ width: 900, height: 900 });
    await expect(page.getByRole("button", { name: "Open the menu", exact: true })).toBeVisible();
    await page.setViewportSize({ width: 901, height: 900 });
    await expect(page.getByRole("button", { name: "Open the menu", exact: true })).toBeHidden();
    for (const width of [639, 640, 641]) {
      await page.setViewportSize({ width, height: 900 });
      await assertNoHorizontalOverflow(page);
    }
  });
});

// ---------------------------------------------------------------------------
// Authenticated story @ 390×844 — seller with three cars, buyer with intent
// ---------------------------------------------------------------------------

test.describe.serial("authenticated matrix @ 390x844", () => {
  test.use({ viewport: VIEWPORTS.phone });

  test.afterAll(async () => {
    await cleanupE2eUsers();
  });

  test("setup: seller with three cars and two listings", async ({ page }) => {
    test.setTimeout(180_000);
    await signUp(page, seller);
    await enableSellerPayouts(seller.username);
    for (const name of carNames) await addCar(page, name);
    listingA = await publishListing(page, {
      title: partA,
      price: "180",
      shipping: "12",
      sourceCar: `${carNames[0]}`,
    });
    listingB = await publishListing(page, {
      title: partB,
      price: "420",
      shipping: "25",
      sourceCar: `${carNames[0]}`,
    });
    expect(listingA).toMatch(/^\/listings\//);
    expect(listingB).toMatch(/^\/listings\//);
  });

  test("task heads: h1 lands within 45% of the viewport on every task route", async ({
    page,
  }) => {
    await signIn(page, seller);
    for (const route of [
      "/home",
      "/marketplace",
      "/garage",
      "/listings",
      "/offers",
      "/orders",
      "/messages",
      "/notifications",
      "/saved",
      "/payouts",
    ]) {
      await page.goto(route);
      await assertHeadBudget(page, VIEWPORTS.phone.height);
      await assertNoHorizontalOverflow(page);
    }
  });

  // SYS-04's intent — every car manageable, its tools reachable without
  // hunting — on the Garage's cards (G-7): all three cards render, and the
  // first card's List a part and Manage sit inside the first viewport. The
  // card's anatomy is covered in mobile-layout.spec.
  test("garage: the first card's List a part and Manage inside the first viewport", async ({ page }) => {
    await signIn(page, seller);
    await page.goto("/garage");
    // Each card is an article named by its car's heading.
    const cards = page.getByRole("article", { name: new RegExp(carNames.join("|")) });
    await expect(cards).toHaveCount(3);

    const first = cards.first();
    for (const tool of [first.getByRole("link", { name: "List a part", exact: true }), first.getByRole("link", { name: "Manage →" })]) {
      await expect(tool).toBeVisible();
      const box = await tool.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(40);
      expect(box!.y + box!.height, "the first card's tools must fit the first viewport").toBeLessThan(VIEWPORTS.phone.height);
    }
  });

  test("buyer: offer lands; seller sees who acts next everywhere", async ({ page }) => {
    test.setTimeout(120_000);
    await signUp(page, buyer);
    await page.goto(listingB);
    await page.getByRole("button", { name: /make an offer/i }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(/your offer/i).fill("350");
    await dialog.getByRole("button", { name: /send offer/i }).click();
    await expect(page.getByText(/offer sent/i).first()).toBeVisible({ timeout: 30_000 });

    // Switch personas: drop the buyer session first — /login redirects a
    // signed-in visitor straight back to /home.
    await page.context().clearCookies();

    // Seller: the attention stack lives on Selling (H-6) — Home is parts to
    // buy; a seller's to-dos are where they went to work.
    await signIn(page, seller);
    await page.goto("/selling");
    // The card's own label — the page's subtitle says "what needs you" too,
    // and it is hidden at this width.
    const needsYou = page.locator("main").getByText("Needs you", { exact: true }).first();
    await expect(needsYou).toBeVisible();
    // The count in words is itself the way in (review finding 20): the
    // phrase links to the offers they received, the ones it counted.
    const offerRow = page.locator("main").getByRole("link", { name: /^\d+ offers? waiting on you$/i }).first();
    await expect(offerRow).toBeVisible();
    await expect(offerRow).toHaveAttribute("href", "/offers?role=received");
    expect((await offerRow.boundingBox())!.y).toBeLessThan(VIEWPORTS.phone.height);

    // …the offers index it opens flags the row…
    await offerRow.click();
    await expect(page).toHaveURL(/\/offers\?role=received$/);
    await expect(page.locator("main").getByText(/needs you/i).first()).toBeVisible();

    // …and the thread leads with the decision, above the conversation.
    await page.getByRole("list", { name: "Offers" }).getByRole("link").filter({ hasText: partB }).first().click();
    await expect(page).toHaveURL(/\/offers\/[\w-]+/);
    const accept = page.getByRole("button", { name: /accept \$/i }).first();
    await expect(accept).toBeVisible();
    // The conversation lives in Messages now (one thread per person,
    // 33dd259); the offer page links to it below the decision.
    const conversation = page.getByRole("link", { name: /^(open the conversation|message) →$/i }).first();
    await expect(conversation).toBeVisible();
    const acceptBox = await accept.boundingBox();
    const conversationBox = await conversation.boundingBox();
    expect(acceptBox!.y, "decision actions must precede the conversation").toBeLessThan(
      conversationBox!.y
    );
    await assertNoHorizontalOverflow(page);
  });

  test("checkout: one Delivery & contact edit, one cart edit — or stub completes", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await signIn(page, buyer);
    await page.goto(listingA);
    await page.getByRole("button", { name: "Add to cart", exact: true }).click();
    // No toast since 3daf293: the button turns into the cart link.
    await expect(page.getByRole("link", { name: /in cart.*view cart/i })).toBeVisible();
    await page.goto("/cart");
    await page.getByRole("link", { name: /proceed to checkout/i }).first().click();
    await expect(page).toHaveURL(/\/checkout/);
    await assertNoHorizontalOverflow(page);

    await page.getByLabel(/^full name$/i).fill("E2E MX Buyer");
    await page.getByLabel(/^address line 1$/i).fill("1 Matrix Street");
    await page.getByLabel(/city/i).fill("Testville");
    await page.getByLabel(/zip code/i).fill("TE5 7MX");
    await page.getByLabel(/country/i).selectOption({ label: "United Kingdom" });
    await page.getByRole("button", { name: /continue to payment|confirm and pay/i }).click();

    // Stripe(test) stops at the payment step — the SYS-11 review; stub
    // settles inline and lands on the order.
    const outcome = await Promise.race([
      page
        .waitForURL(/\/orders/, { timeout: 30_000 })
        .then(() => "order" as const)
        .catch(() => null),
      page
        .getByText(/delivery & contact/i)
        .waitFor({ timeout: 30_000 })
        .then(() => "review" as const)
        .catch(() => null),
    ]);

    if (outcome === "review") {
      // Exactly one edit affordance per conceptual block (SYS-11).
      await expect(page.getByRole("button", { name: /^edit$/i })).toHaveCount(1);
      await expect(page.getByRole("link", { name: /edit cart/i })).toHaveCount(1);
      // Editing returns with every field retained.
      await page.getByRole("button", { name: /^edit$/i }).click();
      await expect(page.getByLabel(/^address line 1$/i)).toHaveValue("1 Matrix Street");
      await expect(page.getByLabel(/zip code/i)).toHaveValue("TE5 7MX");
    } else if (outcome === "order") {
      // Stub path: the order exists — orders triage leads with next action
      // and the thread composer is conversation-native (SYS-08).
      await page.goto("/orders");
      const row = page.locator('a[href^="/orders/"]').first();
      await expect(row.getByTestId("order-next-action")).toBeVisible();

      await row.click();
      await page.waitForURL(/\/orders\/[\w-]+/);
      const orderId = new URL(page.url()).pathname.split("/")[2];
      await page.goto(`/messages/${orderId}`);
      const composer = page.getByTestId("chat-composer");
      await expect(composer).toBeVisible();
      expect(await composer.evaluate((el) => getComputedStyle(el).position)).toBe("sticky");
      const input = composer.getByPlaceholder(/^Message /);
      expect(
        await input.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
      ).toBeGreaterThanOrEqual(16);
      await input.fill("Matrix check — does this fit the MX car?");
      await composer.getByRole("button", { name: /send/i }).click();
      // The box empties only once the send is stored, and the conversation
      // with it. The text alone was found in the box itself while sending (a
      // controlled textarea carries its value as text), so the history visit
      // below raced the send: before it was stored the order id had no
      // conversation and stayed put; after, it redirected. Server action +
      // router.refresh on a cold production route can take a while — the
      // default 10s flaked.
      await expect(input).toHaveValue("", { timeout: 30_000 });
      // In the conversation: once stored, the message is also the inbox
      // list's preview, and on a phone the list is hidden.
      await expect(page.getByTestId("conversation").getByText(/does this fit the MX car/i)).toBeVisible({
        timeout: 30_000,
      });

      // History mode retires the composer and offers the way back. The order
      // id now has a conversation, so this goes through its redirect, which
      // keeps `before`.
      await page.goto(`/messages/${orderId}?before=${encodeURIComponent(new Date().toISOString())}`);
      await expect(page).toHaveURL(
        (url) => url.pathname !== `/messages/${orderId}` && url.searchParams.has("before"),
      );
      await expect(page.getByTestId("chat-composer")).toHaveCount(0);
      await expect(page.getByRole("link", { name: /back to the latest to reply/i })).toBeVisible();
    } else {
      throw new Error("checkout reached neither the payment review nor an order");
    }
  });

  // N77 (OS-W33, Neil's ruling): partB has had an offer, so My listings
  // withdraws it instead of deleting it — the record and its offer history
  // stay. Withdraw is the one name (7.2b): the row then reads "Withdrawn".
  test("seller withdraws a listing with offers from its More, keeping its record", async ({ page }) => {
    await signIn(page, seller);
    await page.goto("/listings");
    await page.getByRole("button", { name: `More for ${partB}` }).click();
    const menu = page.getByRole("menu", { name: `More for ${partB}` });
    await expect(menu.getByRole("menuitem", { name: /^delete/i })).toHaveCount(0);
    await menu.getByRole("menuitem", { name: /^withdraw/i }).click();

    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Withdraw it" }).click();
    await expect(dialog).toBeHidden();

    // Kept, withdrawn: it is under Withdrawn, not gone.
    await expect
      .poll(async () => {
        await page.goto("/listings?register=archived");
        return page.getByRole("listitem").filter({ hasText: partB }).filter({ hasText: "Withdrawn" }).count();
      }, { timeout: 30_000 })
      .toBeGreaterThan(0);
  });

  // Signed in, the marketplace's front offers the member's cars: a long name
  // must wrap inside the screen, not push the page wider (Tuner 2.1).
  test("marketplace, signed in with a long car name: nothing wider than the screen", async ({ page }) => {
    test.setTimeout(120_000);
    const longCar = makeUser("mx-longcar", stamp);
    await signUp(page, longCar);
    await addCar(page, "Alfa Romeo");
    const carId = new URL(page.url()).pathname.match(/^\/garage\/([\w-]+)\/edit/)![1];
    // The shortcut is offered only for a car the catalogue knows, and a car
    // typed in by hand has no catalogue identity: give this one a catalogue
    // model with a long name.
    const admin = fixtureAdmin();
    const model = `Giulia Quadrifoglio Verde Carbon Edition ${stamp}`;
    const known = await admin.from("catalog_makes").select("id").eq("name", "Alfa Romeo").maybeSingle().throwOnError();
    const makeId: number =
      known.data?.id ?? (await admin.from("catalog_makes").insert({ name: "Alfa Romeo" }).select("id").single().throwOnError()).data.id;
    const modelId: number = (
      await admin.from("catalog_models").insert({ make_id: makeId, name: model }).select("id").single().throwOnError()
    ).data.id;
    try {
      await admin
        .from("cars")
        .update({ make: "Alfa Romeo", model, catalog_make_id: makeId, catalog_model_id: modelId })
        .eq("id", carId)
        .throwOnError();
      for (const tier of PHONE_TIERS) {
        await page.setViewportSize(VIEWPORTS[tier]);
        await page.goto("/marketplace");
        const mine = page.getByRole("article").getByRole("link", { name: /Alfa Romeo Giulia Quadrifoglio/ });
        await expect(mine).toBeVisible();
        await assertNoHorizontalOverflow(page);
        // Chosen, it is the car's pill on every list, whole.
        await page.goto(`/marketplace/performance?vehicle=${makeId}-${modelId}`);
        const pill = page.getByRole("button", { name: /^Car: .*Giulia Quadrifoglio.*\. Change$/ });
        await expect(pill).toBeVisible();
        expect(await pill.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), "the name is not cut").toBe(true);
        await assertNoHorizontalOverflow(page);
      }
    } finally {
      await admin.from("cars").delete().eq("id", carId).throwOnError();
      await admin.from("catalog_models").delete().eq("id", modelId).throwOnError();
      if (!known.data) await admin.from("catalog_makes").delete().eq("id", makeId).throwOnError();
    }
  });
});
