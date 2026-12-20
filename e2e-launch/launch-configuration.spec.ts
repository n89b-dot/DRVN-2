import { expect, test, type Page } from "@playwright/test";

import { cleanupE2eUsers, enableSellerPayouts, makeUser, publishListing, signIn, signUp } from "../e2e/helpers";

import { confirmWithTestCard, forwardPaymentEvent, intentStatus } from "./stripe-forward";

/**
 * The configuration DRVN launches with, in a browser (plan 2 item A4, review
 * finding #162, OS id R-unproven).
 *
 * The app under test was built and started from the recorded launch
 * configuration (docs/release-evidence/launch-configuration.json): Stripe in
 * test mode, the public data cache on, the agent off, DRVN Shipping off. The
 * main suite runs none of those. What this protects:
 *
 *   - a signed-out visitor's second read is answered from the shared copy,
 *     not the database (the cache is really on);
 *   - a seller's edit shows to visitors at once (a write really clears it);
 *   - a guest can pay with a card through Stripe's own form, and the order is
 *     settled by the webhook;
 *   - with DRVN Shipping off, a completed sale leaves nothing in the label,
 *     label-refund or cost-carrying tables;
 *   - a member who goes back from Stripe's form carries on with their own
 *     checkout and its payment, or lets it go (walk-through issue 2);
 *   - a guest's held pickup stays a pickup, and opens by its own link beside
 *     another part in the cart (second review, findings 8 and 9);
 *   - a payment is only ever shown beside its own parts (finding 5).
 */

const stamp = Date.now();
const seller = makeUser("launch-seller", stamp);
const guestEmail = `e2e-launch-guest-${stamp}@drvn.test`;
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

const firstTitle = `E2E Launch Manifold ${stamp}`;
const databaseTitle = `E2E Launch Changed Underneath ${stamp}`;
const editedTitle = `E2E Launch Edited By Seller ${stamp}`;
const saleTitle = `E2E Launch Turbo ${stamp}`;
const backTitle = `E2E Launch Intercooler ${stamp}`;
const backBuyer = makeUser("launch-back-buyer", stamp);

const pickupTitle = `E2E Launch Pickup Seats ${stamp}`;
const besideTitle = `E2E Launch Spare Wheel ${stamp}`;
const tabTitle = `E2E Launch First Tab ${stamp}`;
const otherTabTitle = `E2E Launch Second Tab ${stamp}`;

const AGENT_STEPS = ["seller", "buyer", "chat", "jobs"];

let cachedListingPath = "";
let saleListingPath = "";
let pickupPath = "";
let besidePath = "";
let tabPath = "";
let otherTabPath = "";

async function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("the launch lane needs a Supabase service key for its fixtures");
  const { createClient } = await import("@supabase/supabase-js");
  return createClient(url, key, { auth: { persistSession: false } });
}

const listingId = (path: string) => path.split("/").pop()!;

/**
 * Stripe's own payment form has mounted and offers card payment. This proves
 * the publishable key, Stripe.js and the client secret the server minted all
 * work together in this configuration. The form is not typed into: Stripe
 * varies what it shows from visit to visit (Link, bank and Klarna options
 * appear and disappear) and asks integrators not to automate it, so the card
 * is presented through Stripe's API instead (confirmWithTestCard).
 */
async function expectStripeFormMounted(page: Page) {
  const frame = page.frameLocator('iframe[title="Secure payment input frame"]').first();
  const cardFields = frame.locator('input[name="number"]');
  const cardChoice = frame.getByText("Card", { exact: true }).first();
  await expect(cardFields.or(cardChoice).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: /pay \$/i })).toBeEnabled();
}

async function addToCart(page: Page, path: string) {
  await page.goto(path);
  await page.getByRole("button", { name: "Add to cart", exact: true }).click();
  await expect(page.getByRole("link", { name: /in cart.*view cart/i })).toBeVisible();
}

async function guestDetails(page: Page, email: string) {
  await page.locator('input[name="email"]').fill(email);
  await page.getByLabel(/18 or over/i).check();
}

/** The one order holding a part, and its payment at Stripe. */
async function paymentFor(path: string) {
  const admin = await serviceClient();
  const { data: items } = await admin.from("order_items").select("order_id").eq("listing_id", listingId(path));
  expect(items, "one order holds the part").toHaveLength(1);
  const orderId = items![0].order_id as string;
  const { data: payments } = await admin.from("payments").select("provider_reference").eq("order_id", orderId);
  expect(payments, "with one payment").toHaveLength(1);
  return { orderId, reference: payments![0].provider_reference as string };
}

test.describe.serial("launch configuration (N1078)", () => {
  test.afterAll(async () => {
    const admin = await serviceClient();
    await admin.from("agent_beta_steps").update({ open: false }).in("step", AGENT_STEPS);
    await cleanupE2eUsers();
  });

  test("the seller's side shows no DRVN Shipping and no agent (R-unproven)", async ({ page }) => {
    await signUp(page, seller);
    await enableSellerPayouts(seller.username);

    await page.goto("/sell");
    const modes = await page
      .locator('input[type="radio"][name="shipping_mode"]')
      .evaluateAll((radios) => radios.map((r) => (r as HTMLInputElement).labels?.[0]?.textContent?.trim() ?? ""));
    expect(modes, "DRVN Shipping is off at launch, so the sell form must not offer it").toEqual(["Flat rate", "Local pickup only"]);

    // The agent is off because the environment switch is absent, whatever the
    // admin console says. Open every beta step in the database, as an admin
    // could, and the agent must still be nowhere a member can see. (With the
    // steps closed this check would pass even with the switch on.)
    const admin = await serviceClient();
    const opened = await admin.from("agent_beta_steps").update({ open: true }).in("step", AGENT_STEPS).select("step");
    expect(opened.error, "the fixture could not open the agent beta steps").toBeNull();
    expect(opened.data, "all four beta steps exist and are now open").toHaveLength(AGENT_STEPS.length);
    await page.goto("/home");
    await expect(page.getByRole("link", { name: /^agent$/i })).toHaveCount(0);
    // Its address answers with the app's "not here" page, not the agent.
    await page.goto("/agent");
    await expect(page.getByRole("heading", { level: 1, name: "Not here, or not yours." })).toBeVisible();

    cachedListingPath = await publishListing(page, { title: firstTitle, price: "140", shipping: "12" });
    saleListingPath = await publishListing(page, { title: saleTitle, price: "310", shipping: "15" });
  });

  test("a signed-out visitor's second read comes from the shared copy (R-unproven)", async ({ browser }) => {
    const visitor = await (await browser.newContext({ reducedMotion: "reduce" })).newPage();
    await visitor.goto(cachedListingPath);
    await expect(visitor.getByRole("heading", { name: firstTitle }).first()).toBeVisible();

    // Change the row underneath the app, the way no member can: no action
    // runs, so nothing clears the shared copy.
    const admin = await serviceClient();
    const { error } = await admin.from("listings").update({ title: databaseTitle }).eq("id", listingId(cachedListingPath));
    expect(error, "the fixture could not change the listing directly").toBeNull();
    const { data: row } = await admin.from("listings").select("title").eq("id", listingId(cachedListingPath)).single();
    expect(row?.title, "the database really holds the new title").toBe(databaseTitle);

    // The database has the new title; a visitor is still shown the old one,
    // which can only have come from the copy. With the cache off this fails.
    await visitor.reload();
    await expect(visitor.getByRole("heading", { name: firstTitle }).first()).toBeVisible();
    await expect(visitor.getByText(databaseTitle)).toHaveCount(0);
    await visitor.context().close();
  });

  test("a seller's edit shows to visitors at once (R-unproven)", async ({ page, browser }) => {
    await signIn(page, seller);
    await page.goto(`${cachedListingPath}/edit`);
    // The form opens on what the database holds, not on the shared copy.
    await expect(page.getByLabel("Title")).toHaveValue(databaseTitle);
    await page.getByLabel("Title").fill(editedTitle);
    await page.locator(".saverow").getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Listing updated.")).toBeVisible({ timeout: 30_000 });

    // No waiting for the copy to age out: the edit itself cleared it.
    const visitor = await (await browser.newContext({ reducedMotion: "reduce" })).newPage();
    await visitor.goto(cachedListingPath);
    await expect(visitor.getByRole("heading", { name: editedTitle }).first()).toBeVisible();
    await visitor.goto("/marketplace");
    await expect(visitor.getByText(editedTitle).first()).toBeVisible();
    await visitor.context().close();
  });

  test("a guest pays by card through Stripe and the webhook settles the order (R-unproven)", async ({ browser }) => {
    const guest = await (await browser.newContext({ reducedMotion: "reduce" })).newPage();
    await guest.goto(saleListingPath);
    await guest.getByRole("button", { name: /buy now/i }).first().click();
    await expect(guest).toHaveURL(/\/cart/);
    await guest.getByRole("link", { name: /proceed to checkout/i }).first().click();
    await expect(guest).toHaveURL(/\/checkout/);

    await guest.locator('input[name="email"]').fill(guestEmail);
    await guest.getByLabel(/18 or over/i).check();
    await guest.locator('input[name="ship_name"]').fill("Launch Guest");
    await guest.locator('input[name="ship_line1"]').fill("1 Test Street");
    await guest.locator('input[name="ship_city"]').fill("Reno");
    await guest.locator('input[name="ship_postcode"]').fill("89501");
    await guest.locator("#checkout-ship-country").selectOption("US");
    await guest.getByLabel(/state \/ province/i).fill("NV");
    await guest.getByRole("button", { name: /continue to payment/i }).first().click();

    // Stripe's own form, loaded with the publishable key. The stub never shows it.
    await expectStripeFormMounted(guest);

    const admin = await serviceClient();
    const { data: account } = await admin.from("account_emails").select("user_id").eq("email", guestEmail).maybeSingle();
    expect(account?.user_id, "guest checkout creates an account for the order").toBeTruthy();
    const { data: orders } = await admin.from("orders").select("id, status, total_cents").eq("buyer_id", account!.user_id);
    expect(orders, "exactly one order for the guest").toHaveLength(1);
    const order = orders![0];
    const { data: payment } = await admin.from("payments").select("provider_reference, amount_cents").eq("order_id", order.id).single();
    const intentId = payment!.provider_reference as string;
    expect(intentId, "the payment is a real Stripe intent, not the stub's").toMatch(/^pi_/);
    expect(await intentStatus(intentId), "the intent the app minted is for the order's total, in test mode").toMatchObject({ amount: order.total_cents, livemode: false });

    // Pay with Stripe's test Visa, then arrive where Stripe sends the buyer back to.
    const returnUrl = new URL("/cart/complete", baseURL);
    returnUrl.searchParams.set("orders", order.id);
    expect((await confirmWithTestCard(intentId, returnUrl.toString())).status).toBe("succeeded");
    returnUrl.searchParams.set("payment_intent", intentId);
    await guest.goto(returnUrl.toString());

    // Stripe has the money, but the app has not settled: it never trusts the browser's return.
    await expect(guest).toHaveURL(/\/order-placed\?processing=1/);
    await expect(guest.getByText(/payment is still settling/i)).toBeVisible();
    expect((await admin.from("orders").select("status").eq("id", order.id).single()).data?.status, "before the webhook the order is not paid").not.toBe("paid");

    const delivered = await forwardPaymentEvent({ intentId, type: "payment_intent.succeeded", baseURL });
    expect(delivered.status, `the webhook answered ${delivered.status}: ${delivered.body}`).toBe(200);
    await expect
      .poll(async () => (await admin.from("orders").select("status").eq("id", order.id).single()).data?.status, { timeout: 30_000 })
      .toBe("paid");
    // A second delivery of the same event changes nothing.
    const again = await forwardPaymentEvent({ intentId, type: "payment_intent.succeeded", baseURL });
    expect({ status: again.status, body: again.body }).toEqual({ status: 200, body: "duplicate" });

    // The receipt this browser was given now says so.
    await guest.goto("/order-placed");
    await expect(guest.getByText(/paid and confirmed/i).first()).toBeVisible();

    // The part is sold, and visitors see that at once: the webhook cleared the shared copy.
    const visitor = await (await browser.newContext({ reducedMotion: "reduce" })).newPage();
    await visitor.goto(saleListingPath);
    await expect(visitor.getByRole("button", { name: /buy now/i })).toHaveCount(0);
    await visitor.context().close();
    await guest.context().close();
  });

  test("with DRVN Shipping off, a completed sale leaves the label and carry tables empty (R-unproven)", async () => {
    const admin = await serviceClient();
    for (const table of ["shipping_rate_quotes", "seller_adjustments", "seller_carry_entries", "outbound_label_void_requests"]) {
      const { count, error } = await admin.from(table).select("*", { count: "exact", head: true });
      expect(error, `${table} could not be read`).toBeNull();
      expect(count, `${table} must be empty in the launch configuration`).toBe(0);
    }
    const { data: drvn } = await admin.from("listings").select("id").eq("shipping_mode", "drvn");
    expect(drvn ?? [], "no listing offers DRVN Shipping").toHaveLength(0);
  });

  test("back from payment, a member carries on with their own checkout, or lets it go (walk-through issue 2)", async ({ browser }) => {
    const sellerPage = await (await browser.newContext({ reducedMotion: "reduce" })).newPage();
    await signIn(sellerPage, seller);
    const backPath = await publishListing(sellerPage, { title: backTitle, price: "180", shipping: "10" });
    await sellerPage.context().close();

    const page = await (await browser.newContext({ reducedMotion: "reduce" })).newPage();
    await signUp(page, backBuyer);
    await page.goto(backPath);
    await page.getByRole("button", { name: "Add to cart", exact: true }).click();
    await page.getByRole("link", { name: /in cart.*view cart/i }).click();
    await page.getByRole("link", { name: /proceed to checkout/i }).first().click();
    await expect(page).toHaveURL(/\/checkout/);
    await page.locator('input[name="ship_name"]').fill("Launch Member");
    await page.locator('input[name="ship_line1"]').fill("1 Test Street");
    await page.locator('input[name="ship_city"]').fill("Reno");
    await page.locator('input[name="ship_postcode"]').fill("89501");
    await page.locator("#checkout-ship-country").selectOption("US");
    await page.getByLabel(/state \/ province/i).fill("NV");
    await page.getByRole("button", { name: /continue to payment/i }).first().click();
    await expectStripeFormMounted(page);

    const admin = await serviceClient();
    const listing = listingId(backPath);
    const { data: items } = await admin.from("order_items").select("order_id").eq("listing_id", listing);
    expect(items, "one order holds the part").toHaveLength(1);
    const orderId = items![0].order_id as string;
    const paymentOf = async () =>
      (await admin.from("payments").select("provider_reference").eq("order_id", orderId)).data ?? [];
    const [first] = await paymentOf();
    expect(first?.provider_reference).toMatch(/^pi_/);

    // Back, as a buyer would. The part is theirs, not "someone else's".
    await page.goBack();
    await page.goBack();
    await page.goto(backPath);
    await expect(page.getByText("In your checkout").first()).toBeVisible();
    await expect(page.getByText(/someone is buying this/i)).toHaveCount(0);

    // The cart lists the held part, with the way back into that checkout.
    await page.goto("/cart");
    await expect(page.getByText("Your checkout is holding this").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Let it go" })).toBeVisible();
    await page.getByRole("link", { name: "Finish checkout" }).first().click();
    await expect(page).toHaveURL(new RegExp(`/checkout\\?order=${orderId}`));
    await page.getByRole("button", { name: /continue to payment/i }).first().click();
    await expectStripeFormMounted(page);
    // The same checkout and the same payment, not a second one.
    expect(await paymentOf()).toEqual([first]);
    const { data: held } = await admin.from("order_items").select("order_id").eq("listing_id", listing);
    expect(held, "still one order for the part").toHaveLength(1);

    // Let it go: the payment is cancelled and the part is back on sale.
    await page.goto("/cart");
    await page.getByRole("button", { name: "Let it go" }).click();
    await expect
      .poll(async () => (await admin.from("listings").select("status").eq("id", listing).single()).data?.status, { timeout: 30_000 })
      .toBe("active");
    expect((await intentStatus(first!.provider_reference as string)).status).toBe("canceled");
    await page.context().close();
  });

  test("parts for the guest checkouts below", async ({ page }) => {
    await signIn(page, seller);
    pickupPath = await publishListing(page, { title: pickupTitle, price: "220", shipping: "40", pickup: true });
    besidePath = await publishListing(page, { title: besideTitle, price: "75", shipping: "20" });
    tabPath = await publishListing(page, { title: tabTitle, price: "95", shipping: "10" });
    otherTabPath = await publishListing(page, { title: otherTabTitle, price: "65", shipping: "10" });
  });

  test("guest pickup survives reload and resumes the same payment, with another part in the cart (second review findings 8 and 9)", async ({ browser }) => {
    const email = `e2e-launch-pickup-${stamp}@drvn.test`;
    const page = await (await browser.newContext({ reducedMotion: "reduce" })).newPage();
    await addToCart(page, pickupPath);
    await page.goto("/checkout");
    await guestDetails(page, email);
    await page.getByLabel(/collecting in person/i).check();
    await page.locator('input[name="ship_name"]').fill("Launch Collector");
    await page.getByRole("button", { name: /continue to payment/i }).first().click();
    await expectStripeFormMounted(page);
    const first = await paymentFor(pickupPath);

    // Reloaded, it is still a pickup, and still the same payment.
    await page.goto("/checkout");
    await expect(page.getByText(/collecting in person/i).first()).toBeVisible();
    await expect(page.locator("#checkout-ship-line1")).toHaveCount(0);
    await guestDetails(page, email);
    await page.getByRole("button", { name: /continue to payment/i }).first().click();
    await expectStripeFormMounted(page);
    expect(await paymentFor(pickupPath)).toEqual(first);

    // Another part goes in the cart. Finish checkout opens the pickup.
    await addToCart(page, besidePath);
    await page.goto("/cart");
    await page.locator(`a[href="/checkout?guestOrder=${first.orderId}"]`).first().click();
    await expect(page).toHaveURL(new RegExp(`/checkout\\?guestOrder=${first.orderId}`));
    // The phone's folded summary names it too, hidden at this width.
    await expect(page.getByText(pickupTitle).filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByText(besideTitle)).toHaveCount(0);
    await guestDetails(page, email);
    await page.getByRole("button", { name: /continue to payment/i }).first().click();
    await expectStripeFormMounted(page);
    await expect(page.getByText(besideTitle)).toHaveCount(0);
    expect(await paymentFor(pickupPath)).toEqual(first);
    const admin = await serviceClient();
    const { data: order } = await admin.from("orders").select("is_collection, shipping_cents").eq("id", first.orderId).single();
    expect(order).toEqual({ is_collection: true, shipping_cents: 0 });

    // Let it go, so the next guest checkout here is under the cap on holds.
    await page.goto("/cart");
    await page.getByRole("button", { name: "Let it go" }).click();
    await expect
      .poll(async () => (await admin.from("listings").select("status").eq("id", listingId(pickupPath)).single()).data?.status, { timeout: 30_000 })
      .toBe("active");
    await page.context().close();
  });

  test("payment for A stays beside A after another tab adds B (second review finding 5)", async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const page = await context.newPage();
    await addToCart(page, tabPath);
    await page.goto("/checkout");
    await guestDetails(page, `e2e-launch-tabs-${stamp}@drvn.test`);
    await page.locator('input[name="ship_name"]').fill("Launch Tabs");
    await page.locator('input[name="ship_line1"]').fill("1 Test Street");
    await page.locator('input[name="ship_city"]').fill("Reno");
    await page.locator('input[name="ship_postcode"]').fill("89501");
    await page.locator("#checkout-ship-country").selectOption("US");
    await page.getByLabel(/state \/ province/i).fill("NV");

    const otherTab = await context.newPage();
    await addToCart(otherTab, otherTabPath);
    await otherTab.close();

    await page.getByRole("button", { name: /continue to payment/i }).first().click();
    await expectStripeFormMounted(page);
    const { orderId } = await paymentFor(tabPath);
    await expect(page).toHaveURL(new RegExp(`/checkout\\?guestOrder=${orderId}`));
    await expect(page.getByText(tabTitle).filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByText(otherTabTitle)).toHaveCount(0);
    await context.close();
  });
});
