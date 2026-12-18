import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page, type TestInfo } from "@playwright/test";

import { assertAccessible } from "./accessibility";
import { cleanupFixtureUser, fixtureAdmin } from "./fixtures";
import { takePicture } from "./take-picture";

/**
 * Pictures for review (7.1a and 7.1b), the 6.1 way: each view is drawn at
 * 390 and 1440, light and dark, kept with the run (test-results/design/ is
 * uploaded with the part's artifact) and attached to the test. Not compared.
 * A view that fails does not stop the rest: the failures are reported
 * together at the end.
 *
 *   - orders/purchases, orders/sales: Your orders with a row in every state
 *     (to pay, to dispatch, on its way, late, a problem, refunded, done, a
 *     pickup ready), each state a word after its dot
 *   - offers/made: offers in three states, the same words and dots
 *   - order-placed, order-placed-processing: a guest's order, just paid and
 *     still settling, from a real guest checkout
 *
 * Each also checks the page is never pushed sideways and, at 1440, that axe
 * finds nothing.
 */

/** A failure in one line, naming what it looked for. */
function failure(error: unknown): string {
  const lines = (error instanceof Error ? error.message : String(error)).replace(/\u001b\[[0-9;]*m/g, "").split("\n");
  const looked = lines.find((line) => /^\s*Locator:/.test(line))?.trim();
  const got = lines.find((line) => /^\s*(Received|Error):/.test(line) && line !== lines[0])?.trim();
  return [lines[0], looked, got].filter(Boolean).join(" · ");
}

test.describe("orders pictures (7.1a, 7.1b)", () => {
  test.skip(process.env.E2E_TEST_PROJECT_REF !== "local-drvn-remediation", "Order fixtures are restricted to the isolated local stack");

  let admin: ReturnType<typeof fixtureAdmin>;
  const password = `Orders-pictures-${randomUUID()}!`;
  const people = { buyer: "", seller: "" };
  const emails = {
    buyer: `e2e-orders-pictures-buyer-${randomUUID()}@drvn.test`,
    seller: `e2e-orders-pictures-seller-${randomUUID()}@drvn.test`,
  };
  const guestEmail = `e2e-orders-pictures-guest-${randomUUID()}@drvn.test`;
  const files: string[] = [];
  const DAY = 86_400_000;
  const at = (days: number) => new Date(Date.now() + days * DAY).toISOString();
  let guestListing = "";

  type Row = { title: string; photo?: string; order: Record<string, unknown>; paid?: Record<string, unknown> | null };
  // Oldest first: each is placed a day after the one before, so the list
  // keeps this order newest first.
  const ROWS: Row[] = [
    { title: "Recaro Sportster CS seats, pair, black fabric", order: { status: "completed", shipped_at: at(-20), delivered_at: at(-16) } },
    { title: "Bilstein B16 coilovers, front and rear", order: { status: "refunded", pre_dispute_status: "shipped", refunded_cents: 15200, refunded_at: at(-9) }, paid: { status: "refunded", refunded_cents: 15200 } },
    { title: "Akrapovic slip-on, titanium, with link pipe", photo: "part-exhaust.jpg", order: { status: "disputed", pre_dispute_status: "shipped", shipped_at: at(-6), dispute_category: "wrong_item", dispute_reason: "The flange is 63 mm, not 70.", disputed_at: at(-1), dispute_respond_by: at(2) } },
    { title: "Brembo GT six-piston front big brake kit, 380 mm two-piece rotors, red calipers", order: { status: "paid", dispatch_by: at(-6), deliver_by: at(-1) } },
    { title: "Mishimoto aluminium radiator", order: { status: "paid", is_collection: true, available_by: at(3), pickup_ready_at: at(0), shipping_cents: 0 } },
    { title: "BBS CH-R 19in wheels, set of four", photo: "part-wheels.jpg", order: { status: "shipped", shipped_at: at(-2), deliver_by: at(5), carrier: "UPS", tracking_number: "1Z999AA10123456784" } },
    { title: "Cusco front strut brace", order: { status: "paid", dispatch_by: at(2), deliver_by: at(9) } },
    { title: "Haltech Elite 1500 ECU", order: { status: "pending" }, paid: null },
  ];

  async function photo(listingId: string, seed: string) {
    const { default: sharp } = await import("sharp");
    const path = `${people.seller}/orders-pictures-${listingId}.jpg`;
    const body = await sharp(`public/seed/${seed}`).resize(1200, 900, { fit: "cover" }).jpeg().toBuffer();
    const done = await admin.storage.from("listing-images").upload(path, body, { contentType: "image/jpeg", upsert: true });
    if (done.error) throw done.error;
    files.push(path);
    const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, "")}/storage/v1/object/public/listing-images/${path}`;
    await admin.from("listing_images").insert({ listing_id: listingId, position: 0, url, alt: "A part's photo", width: 1200, height: 900 }).throwOnError();
  }

  test.beforeAll(async () => {
    admin = fixtureAdmin();
    for (const who of ["buyer", "seller"] as const) {
      const created = await admin.auth.admin.createUser({ email: emails[who], password, email_confirm: true });
      if (created.error || !created.data.user) throw created.error ?? new Error("Missing orders-pictures user");
      people[who] = created.data.user.id;
      await admin
        .from("profiles")
        .update({
          username: `ordlist${randomUUID().replaceAll("-", "").slice(0, 15)}`,
          display_name: who === "buyer" ? "Alex Moreno" : "Rui Matsuda",
          ...(who === "seller" ? { payouts_enabled: true } : {}),
        })
        .eq("id", people[who])
        .throwOnError();
    }

    for (const [index, row] of ROWS.entries()) {
      const listing = await admin
        .from("listings")
        .insert({ seller_id: people.seller, title: row.title, category: "brakes-suspension", price_cents: 14000, shipping_cents: 1200, currency: "USD", status: row.order.status === "pending" ? "reserved" : "sold" })
        .select("id")
        .single()
        .throwOnError();
      if (row.photo) await photo(listing.data.id, row.photo);
      const order = await admin
        .from("orders")
        .insert({
          buyer_id: people.buyer,
          seller_id: people.seller,
          subtotal_cents: 14000,
          shipping_cents: 1200,
          platform_fee_cents: 1520,
          total_cents: 15200,
          currency: "USD",
          created_at: at(index - ROWS.length - 21),
          ...row.order,
        })
        .select("id")
        .single()
        .throwOnError();
      await admin
        .from("order_items")
        .insert({ order_id: order.data.id, listing_id: listing.data.id, title: row.title, price_cents: 14000, shipping_cents: 1200 })
        .throwOnError();
      if (row.paid !== null) {
        await admin
          .from("payments")
          .insert({ order_id: order.data.id, provider: "stub", provider_reference: `stub_${randomUUID()}`, status: "succeeded", amount_cents: 15200, currency: "USD", ...row.paid })
          .throwOnError();
      }
    }

    // Offers the buyer made, one in each of three states.
    const live = await admin
      .from("listings")
      .insert([
        { seller_id: people.seller, title: "Toyo R888R 245/40R18, set of four", category: "wheels-tires", price_cents: 52000, shipping_cents: 4000, currency: "USD", status: "active" },
        { seller_id: people.seller, title: "Garrett G25-660 turbo, 0.72 A/R", category: "performance", price_cents: 189000, shipping_cents: 3000, currency: "USD", status: "active" },
        { seller_id: people.seller, title: "Sparco steering wheel, 350 mm suede", category: "interior-lighting", price_cents: 24000, shipping_cents: 1500, currency: "USD", status: "active" },
        { seller_id: people.seller, title: "Whiteline rear sway bar, 22 mm adjustable", category: "brakes-suspension", price_cents: 21000, shipping_cents: 1800, currency: "USD", status: "active" },
      ])
      .select("id")
      .throwOnError();
    const [tyres, turbo, wheel, swaybar] = live.data!.map((row) => row.id);
    await admin
      .from("offers")
      // Every row names every key: in one insert PostgREST writes null, not
      // the column's default, for a key a row leaves out.
      .insert([
        { listing_id: tyres, buyer_id: people.buyer, amount_cents: 46000, status: "open", counter_amount_cents: null, countered_at: null, responded_at: null, expires_at: at(1) },
        { listing_id: turbo, buyer_id: people.buyer, amount_cents: 160000, status: "countered", counter_amount_cents: 175000, countered_at: at(0), responded_at: at(0), expires_at: at(2) },
        { listing_id: wheel, buyer_id: people.buyer, amount_cents: 15000, status: "declined", counter_amount_cents: null, countered_at: null, responded_at: at(-1), expires_at: null },
      ])
      .throwOnError();
    guestListing = swaybar;
  });

  test.afterAll(async () => {
    const guest = await admin.from("account_emails").select("user_id").eq("email", guestEmail).maybeSingle();
    for (const id of [people.buyer, people.seller, guest.data?.user_id]) if (id) await cleanupFixtureUser(id);
    if (files.length) await admin.storage.from("listing-images").remove(files);
  });

  async function session(browser: Browser, baseURL: string, who: "buyer" | "seller") {
    const context = await browser.newContext({ baseURL });
    const page = await context.newPage();
    await page.goto("/login");
    await page.getByLabel(/^email$/i).fill(emails[who]);
    await page.getByLabel(/^password$/i).fill(password);
    await page.getByRole("button", { name: /log in|sign in/i }).click();
    await page.waitForURL(/\/home/);
    const state = await context.storageState();
    await context.close();
    return state;
  }

  /** A guest buys the sway bar with an email, as a visitor would, and lands
   *  on Order placed holding its receipt cookie. */
  async function guestReceipt(browser: Browser, baseURL: string) {
    const context = await browser.newContext({ baseURL });
    const page = await context.newPage();
    await page.goto(`/listings/${guestListing}`);
    await page.getByRole("button", { name: /buy now/i }).first().click();
    await expect(page).toHaveURL(/\/cart/);
    await page.getByRole("link", { name: /proceed to checkout/i }).first().click();
    await expect(page).toHaveURL(/\/checkout/);
    // The same fields guest-checkout.spec fills, addressed the same way.
    await page.locator('input[name="email"]').fill(guestEmail);
    await page.getByLabel(/18 or over/i).check();
    await page.locator('input[name="ship_name"]').fill("Sam Okafor");
    await page.locator('input[name="ship_line1"]').fill("118 Juniper Street");
    await page.locator('input[name="ship_city"]').fill("Reno");
    await page.locator('input[name="ship_postcode"]').fill("89501");
    await page.locator("#checkout-ship-country").selectOption("US");
    await page.getByLabel(/state \/ province/i).fill("NV");
    await page.getByRole("button", { name: /continue to payment/i }).first().click();
    await page.waitForURL(/\/order-placed/, { timeout: 30_000 });
    const state = await context.storageState();
    await context.close();
    return state;
  }

  async function shoot(page: Page, file: string, label: string, testInfo: TestInfo) {
    const width = page.viewportSize()!.width;
    await page.setViewportSize({ width, height: Math.max(900, await page.evaluate(() => document.documentElement.scrollHeight)) });
    await takePicture(page, { path: file, animations: "disabled" });
    await testInfo.attach(label, { path: file, contentType: "image/png" });
  }

  test("your orders, offers and order placed, at 390 and 1440, light and dark (7.1a, 7.1b)", async ({ browser }, testInfo) => {
    test.setTimeout(600_000);
    const failures: string[] = [];
    const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
    const sessions = { buyer: await session(browser, baseURL, "buyer"), seller: await session(browser, baseURL, "seller") };
    let guest: Awaited<ReturnType<typeof guestReceipt>> | null = null;
    try {
      guest = await guestReceipt(browser, baseURL);
    } catch (error) {
      failures.push(`guest checkout: ${failure(error)}`);
    }

    type View = { name: string; path: string; as: Awaited<ReturnType<typeof session>> | null; words: string[]; absent?: string[] };
    const VIEWS: View[] = [
      { name: "orders-purchases", path: "/orders?view=purchases", as: sessions.buyer, words: ["Pending", "Paid", "Shipped", "Late", "Disputed", "Refunded", "Completed"] },
      { name: "orders-sales", path: "/orders?view=sales", as: sessions.seller, words: ["Paid", "Shipped", "Late", "Disputed", "Refunded", "Completed"] },
      { name: "offers-made", path: "/offers?role=made", as: sessions.buyer, words: ["Open", "Countered", "Declined"] },
      { name: "order-placed", path: "/order-placed?placed=1", as: guest, words: [] },
      // While the payment settles it says the total, not what was paid.
      { name: "order-placed-processing", path: "/order-placed?processing=1", as: guest, words: ["Total"], absent: ["You paid"] },
    ];

    for (const view of VIEWS) {
      await test.step(view.name, async () => {
        if (!view.as) {
          failures.push(`${view.name}: no session to draw it with`);
          return;
        }
        for (const theme of ["light", "dark"] as const) {
          for (const width of [390, 1440]) {
            let context;
            try {
              context = await browser.newContext({ baseURL, viewport: { width, height: 900 }, storageState: view.as });
              if (theme === "dark") await context.addCookies([{ name: "ls-theme", value: "night", url: baseURL }]);
              const page = await context.newPage();
              await page.goto(view.path);
              const main = page.locator("main");
              await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
              for (const word of view.words) await expect(main.getByText(word, { exact: true }).first()).toBeVisible();
              for (const word of view.absent ?? []) await expect(main.getByText(word, { exact: true })).toHaveCount(0);
              expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
              if (width === 1440) await assertAccessible(page, `${view.path} (${theme})`);
              await shoot(page, `test-results/design/orders/${view.name}-${width}-${theme}.png`, `${view.name}, ${width}px, ${theme}`, testInfo);
            } catch (error) {
              failures.push(`${view.name} at ${width}px, ${theme}: ${failure(error)}`);
            } finally {
              await context?.close();
            }
          }
        }
      });
    }
    expect(failures, "every view's pictures").toEqual([]);
  });
});
