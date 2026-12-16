import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

import { cleanupFixtureUser, fixtureAdmin } from "./fixtures";

/**
 * Two of the order page's buttons that move money or change an order had no
 * browser test that pressed them (7.1c): a buyer reporting that a late part
 * never arrived, and a seller cancelling a paid order (a full refund). Both
 * are pressed here by the names a member reads, wherever on the page they
 * sit, so the tests hold while 7.1c moves them to the top.
 *
 * The others are pressed elsewhere: Mark dispatched and Mark as received in
 * golden-path; Offer a refund, Accept refund, Ask for the item back and the
 * return panels in transaction-completion and return-dispute-recovery; Ask
 * DRVN to step in in dispute-recovery-matrix; Mark ready for pickup, Show
 * pickup pass and Confirm handoff in transaction-completion Flow C.
 */
test.describe("order page buttons that move money (7.1c)", () => {
  test.skip(process.env.E2E_TEST_PROJECT_REF !== "local-drvn-remediation", "Order fixtures are restricted to the isolated local stack");
  test.setTimeout(120_000);

  let admin: ReturnType<typeof fixtureAdmin>;
  const password = `Order-buttons-${randomUUID()}!`;
  const people = { buyer: "", seller: "" };
  const emails = {
    buyer: `e2e-order-buttons-buyer-${randomUUID()}@drvn.test`,
    seller: `e2e-order-buttons-seller-${randomUUID()}@drvn.test`,
  };

  test.beforeAll(async () => {
    admin = fixtureAdmin();
    for (const who of ["buyer", "seller"] as const) {
      const created = await admin.auth.admin.createUser({ email: emails[who], password, email_confirm: true });
      if (created.error || !created.data.user) throw created.error ?? new Error("Missing order-buttons user");
      people[who] = created.data.user.id;
      await admin
        .from("profiles")
        .update({ username: `ordbtn${randomUUID().replaceAll("-", "").slice(0, 15)}` })
        .eq("id", people[who])
        .throwOnError();
    }
  });

  test.afterAll(async () => {
    for (const id of [people.buyer, people.seller]) if (id) await cleanupFixtureUser(id);
  });

  /** A paid order for one part, with the stub card payment behind it. */
  async function paidOrder(extra: Record<string, unknown> = {}) {
    const listing = await admin
      .from("listings")
      .insert({ seller_id: people.seller, title: `Order buttons ${randomUUID()}`, category: "performance", price_cents: 10000, shipping_cents: 0, currency: "USD", status: "sold" })
      .select("id")
      .single()
      .throwOnError();
    const order = await admin
      .from("orders")
      .insert({ buyer_id: people.buyer, seller_id: people.seller, status: "paid", subtotal_cents: 10000, shipping_cents: 0, platform_fee_cents: 1000, total_cents: 10000, currency: "USD", ...extra })
      .select("id")
      .single()
      .throwOnError();
    await admin.from("order_items").insert({ order_id: order.data.id, listing_id: listing.data.id, title: "Order buttons part", price_cents: 10000, shipping_cents: 0 }).throwOnError();
    await admin
      .from("payments")
      .insert({ order_id: order.data.id, provider: "stub", provider_reference: `stub_${randomUUID()}`, status: "succeeded", amount_cents: 10000, currency: "USD" })
      .throwOnError();
    return order.data.id as string;
  }

  async function signIn(page: Page, who: "buyer" | "seller") {
    await page.goto("/login");
    await page.getByLabel(/^email$/i).fill(emails[who]);
    await page.getByLabel(/^password$/i).fill(password);
    await page.getByRole("button", { name: /log in|sign in/i }).click();
    await page.waitForURL(/\/home/);
  }

  const status = async (id: string) => (await admin.from("orders").select("status, dispute_category").eq("id", id).single()).data;

  test("a buyer reports that a late part never arrived", async ({ page }) => {
    // Past the latest delivery date and well inside the 30 days to report it.
    const orderId = await paidOrder({ deliver_by: new Date(Date.now() - 2 * 86_400_000).toISOString() });
    await signIn(page, "buyer");
    await page.goto(`/orders/${orderId}`);
    // Pressed until the form opens: a press before the page is live does nothing.
    await expect(async () => {
      await page.getByRole("button", { name: /^(report it never arrived|report a problem)$/i }).click({ timeout: 2_000 });
      await expect(page.locator('select[name="category"]')).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    // The one category a part never sent can be reported under, already chosen.
    await expect(page.locator('select[name="category"]')).toHaveValue("item_not_received");
    await page.locator('textarea[name="reason"]').fill("Nothing has come and there is no tracking.");
    await page.getByRole("button", { name: /open dispute/i }).click();
    await expect.poll(async () => status(orderId)).toEqual({ status: "disputed", dispute_category: "item_not_received" });
    await expect(page.getByText("Nothing has come and there is no tracking.")).toBeVisible();
  });

  test("a seller cancels a paid order, refunding the buyer in full", async ({ page }) => {
    const orderId = await paidOrder();
    await signIn(page, "seller");
    await page.goto(`/orders/${orderId}`);
    const dialog = page.getByRole("dialog");
    await expect(async () => {
      await page.getByRole("button", { name: "Cancel this order", exact: true }).click({ timeout: 2_000 });
      await expect(dialog).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await expect(dialog).toContainText("Refunds the buyer in full");
    await dialog.getByRole("button", { name: "Confirm cancellation", exact: true }).click();
    await expect.poll(async () => (await status(orderId))?.status).toMatch(/^(cancelled|refunded)$/);
    await expect
      .poll(async () => (await admin.from("payments").select("refunded_cents").eq("order_id", orderId).single()).data?.refunded_cents)
      .toBe(10000);
  });
});
