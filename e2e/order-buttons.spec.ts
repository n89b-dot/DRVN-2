import { createHmac, randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

import { cleanupFixtureUser, confirmAdminAuthenticator, fixtureAdmin } from "./fixtures";

/**
 * Three buttons that move money or end a dispute had no browser test that
 * pressed them (7.1c): a buyer reporting that a late part never arrived (and
 * a collection marked ready but never handed over), a seller cancelling a paid order (a full refund), and DRVN support closing a
 * dispute in the seller's favour ("Close dispute", in the console). They are
 * pressed here by the names a person reads, wherever on the page they sit,
 * so the tests hold while 7.1c moves the order page's buttons to the top.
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

  const staff: string[] = [];
  test.afterAll(async () => {
    for (const id of [people.buyer, people.seller, ...staff]) if (id) await cleanupFixtureUser(id);
  });

  /** The authenticator's current six digits, from the secret /admin-verify shows. */
  function totp(secret: string) {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    const bits = [...secret.toUpperCase().replaceAll("=", "")]
      .map((character) => alphabet.indexOf(character).toString(2).padStart(5, "0"))
      .join("");
    const key = Buffer.from(bits.match(/.{8}/g)!.map((byte) => Number.parseInt(byte, 2)));
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
    const digest = createHmac("sha1", key).update(counter).digest();
    return ((digest.readUInt32BE(digest[19] & 15) & 0x7fffffff) % 1_000_000).toString().padStart(6, "0");
  }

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

  test("a buyer reports that a collection marked ready was never handed over", async ({ page }) => {
    // Marked ready, then past the date it had to be available: the Pickup
    // Pass is still shown, and reporting it stays a (grey) button beside it.
    const orderId = await paidOrder({
      is_collection: true,
      available_by: new Date(Date.now() - 2 * 86_400_000).toISOString(),
      pickup_ready_at: new Date(Date.now() - 3 * 86_400_000).toISOString(),
    });
    await signIn(page, "buyer");
    await page.goto(`/orders/${orderId}`);
    await expect(page.getByRole("button", { name: /show pickup pass/i })).toBeVisible();
    await expect(async () => {
      await page.getByRole("button", { name: "Report it never arrived", exact: true }).click({ timeout: 2_000 });
      await expect(page.locator('select[name="category"]')).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await expect(page.locator('select[name="category"]')).toHaveValue("item_not_received");
    await page.locator('textarea[name="reason"]').fill("The seller never turned up at the handoff.");
    await page.getByRole("button", { name: /open dispute/i }).click();
    await expect.poll(async () => status(orderId)).toEqual({ status: "disputed", dispute_category: "item_not_received" });
    await expect(page.getByText("The seller never turned up at the handoff.")).toBeVisible();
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

  test("support closes a dispute in the seller's favour, with a reason on record", async ({ page }) => {
    const orderId = await paidOrder({
      status: "disputed",
      pre_dispute_status: "shipped",
      shipped_at: new Date(Date.now() - 6 * 86_400_000).toISOString(),
      dispute_category: "wrong_item",
      dispute_reason: "The caps are 68 mm, not 70.",
      disputed_at: new Date().toISOString(),
    });
    // A console member, signed in with a confirmed authenticator.
    const staffEmail = `e2e-order-buttons-staff-${randomUUID()}@drvn.test`;
    const staffPassword = `Staff-${randomUUID()}!`;
    const made = await admin.auth.admin.createUser({ email: staffEmail, password: staffPassword, email_confirm: true });
    if (made.error || !made.data.user) throw made.error ?? new Error("Missing staff user");
    const staffId = made.data.user.id;
    staff.push(staffId);
    await admin.from("profiles").update({ username: `ordstaff${randomUUID().replaceAll("-", "").slice(0, 13)}` }).eq("id", staffId).throwOnError();
    await admin.from("admin_users").insert({ user_id: staffId, role: "admin" }).throwOnError();
    await page.goto("/login");
    await page.getByLabel(/^email$/i).fill(staffEmail);
    await page.getByLabel(/^password$/i).fill(staffPassword);
    await page.getByRole("button", { name: /log in|sign in/i }).click();
    await page.waitForURL(/\/home/);
    await page.goto(`/admin/orders/${orderId}`);
    await expect(page).toHaveURL(/\/admin-verify/);
    await page.getByRole("button", { name: "Set up authenticator" }).click();
    const secret = page.locator("code");
    await expect(secret).toBeVisible();
    await page.getByLabel("Authenticator code").fill(totp((await secret.textContent())!));
    await page.getByRole("button", { name: /verify/i }).click();
    await confirmAdminAuthenticator(page, admin, staffId, `/admin/orders/${orderId}`);
    await expect(page).toHaveURL(new RegExp(`/admin/orders/${orderId}$`));

    const dialog = page.getByRole("dialog", { name: "Resolve for seller" });
    await expect(async () => {
      await page.getByRole("button", { name: "Resolve for seller", exact: true }).click({ timeout: 2_000 });
      await expect(dialog).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    // The confirm step keeps its words, and a reason is required.
    await expect(dialog).toContainText("Closes the dispute with no refund and restores the order to its pre-dispute status. Both parties are notified.");
    const reason = dialog.getByLabel("Reason (recorded in the audit log)");
    await expect(reason).toHaveAttribute("required", "");
    const why = `Photos show 70 mm caps ${randomUUID().slice(0, 8)}`;
    await reason.fill(why);
    await dialog.getByRole("button", { name: "Close dispute", exact: true }).click();

    // Back where it was before the dispute, closed by support, with no refund.
    await expect
      .poll(async () => (await admin.from("orders").select("status, dispute_outcome").eq("id", orderId).single()).data)
      .toEqual({ status: "shipped", dispute_outcome: "admin_resolved" });
    const paid = await admin.from("payments").select("refunded_cents").eq("order_id", orderId).single();
    expect(paid.data?.refunded_cents ?? 0).toBe(0);
    const logged = await admin.from("admin_audit_log").select("actor_id, reason").eq("order_id", orderId).eq("action", "dispute.resolve_for_seller");
    expect(logged.data?.some((row) => row.actor_id === staffId && row.reason === why)).toBe(true);
  });
});
