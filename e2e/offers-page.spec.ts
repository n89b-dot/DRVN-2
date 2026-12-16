import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

import { assertAccessible } from "./accessibility";
import { cleanupFixtureUser, fixtureAdmin } from "./fixtures";

// 6.4d: Offers on Tuner. The list sits beside "How offers work" and nothing
// opens by itself, because opening an offer marks its messages and notices
// read: hovering the rows (Link prefetches them in the production build this
// runs against) reads nothing. An offer opens beside the list, which keeps
// its filters; the offer page leads with the figure live now.

async function seed() {
  const admin = fixtureAdmin();
  const users: string[] = [];
  const password = `Offers-${randomUUID()}!`;
  const sellerEmail = `e2e-offers-seller-${randomUUID()}@drvn.test`;
  for (const [address, name] of [
    [sellerEmail, "Rae Seller"],
    [`e2e-offers-buyer-${randomUUID()}@drvn.test`, "Sam Buyer"],
  ]) {
    const result = await admin.auth.admin.createUser({ email: address, password, email_confirm: true });
    if (result.error) throw result.error;
    users.push(result.data.user.id);
    const named = await admin
      .from("profiles")
      .update({ username: `ofr${randomUUID().replaceAll("-", "").slice(0, 18)}`, display_name: name })
      .eq("id", result.data.user.id);
    if (named.error) throw named.error;
  }
  const [seller, buyer] = users;
  const listings = await admin
    .from("listings")
    .insert([
      { seller_id: seller, title: "Big brake kit, 355mm rotors", category: "performance", price_cents: 145000, shipping_cents: 0, currency: "USD", status: "active" },
      { seller_id: seller, title: "Coilovers, front and rear", category: "performance", price_cents: 145000, shipping_cents: 0, currency: "USD", status: "active" },
    ])
    .select("id, title");
  if (listings.error) throw listings.error;
  const [brakes, coilovers] = listings.data;
  // Open, waiting on the seller.
  const open = await admin.from("offers").insert({ listing_id: brakes.id, buyer_id: buyer, amount_cents: 130000 }).select("id").single();
  if (open.error) throw open.error;
  // Countered by the seller: the row and the page lead with the counter.
  const countered = await admin
    .from("offers")
    .insert({ listing_id: coilovers.id, buyer_id: buyer, amount_cents: 120000, counter_amount_cents: 140000, status: "countered", countered_at: new Date().toISOString() })
    .select("id")
    .single();
  if (countered.error) throw countered.error;
  const sent = await admin.from("messages").insert({
    offer_id: open.data.id,
    listing_id: brakes.id,
    sender_id: buyer,
    recipient_id: seller,
    body: "Would you take $1,300?",
  });
  if (sent.error) throw sent.error;
  const notice = await admin.from("notifications").insert({
    user_id: seller,
    kind: "offer",
    section: "marketplace",
    title: "Sam Buyer offered $1,300",
    href: `/offers/${open.data.id}`,
  });
  if (notice.error) throw notice.error;
  return { admin, users, seller, sellerEmail, password, openId: open.data.id, counteredId: countered.data.id };
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel(/^email$/i).fill(email);
  await page.getByLabel(/^password$/i).fill(password);
  await page.getByRole("button", { name: /log in|sign in/i }).click();
  await page.waitForURL(/\/home/);
}

const SHOTS = "test-results/design/offers";
const WIDTHS = [390, 1024, 1180, 1440] as const;

test.describe("Offers (6.4d)", () => {
  test("nothing opens by itself, the list keeps its filters, and the page leads with the live figure", async ({ page }) => {
    test.setTimeout(180_000);
    const fixture = await seed();
    const unread = async () => {
      const [messages, notices] = await Promise.all([
        fixture.admin.from("conversation_unreads").select("unread_count").eq("user_id", fixture.seller),
        fixture.admin
          .from("notifications")
          .select("id", { count: "exact", head: true })
          .eq("user_id", fixture.seller)
          .is("read_at", null)
          .eq("href", `/offers/${fixture.openId}`),
      ]);
      if (messages.error) throw messages.error;
      if (notices.error) throw notices.error;
      return { messages: (messages.data ?? []).reduce((n, r) => n + r.unread_count, 0), notices: notices.count ?? 0 };
    };
    try {
      await signIn(page, fixture.sellerEmail, fixture.password);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/offers");

      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Offers");
      const pane = page.getByRole("region", { name: "How offers work", exact: true });
      await expect(pane.getByRole("heading", { name: "How offers work.", exact: true })).toBeVisible();
      await expect(pane.getByText("A buyer can make up to three offers on a listing.")).toBeVisible();
      // No counts on controls.
      await expect(page.getByRole("link", { name: "Received", exact: true })).toBeVisible();

      const list = page.getByRole("list", { name: "Offers", exact: true });
      const brakes = list.getByRole("link").filter({ hasText: "Big brake kit" });
      const coilovers = list.getByRole("link").filter({ hasText: "Coilovers" });
      await expect(brakes).toContainText("$1,300");
      await expect(brakes).toContainText("on $1,450 · −10%");
      // A live counter leads its row, and the first offer keeps its smaller line.
      await expect(coilovers).toContainText("$1,400");
      await expect(coilovers).toContainText("First offer $1,200 · on $1,450 · −3%");
      await assertAccessible(page, "/offers");

      const before = await unread();
      expect(before.messages, "the seeded message is unread").toBeGreaterThan(0);
      expect(before.notices, "the seeded notice is unread").toBeGreaterThan(0);
      for (const row of [brakes, coilovers]) {
        await row.hover();
        await page.waitForTimeout(1_000);
      }
      await page.mouse.move(0, 0);
      await page.waitForTimeout(1_000);
      expect(await unread(), "hovering the rows reads nothing").toEqual(before);

      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(300);
        await page.screenshot({ path: `${SHOTS}/list-${width}.png`, fullPage: width === 390 });
      }

      // Narrow the list, then open an offer: the list beside keeps its filter.
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.getByRole("group", { name: "Offer status" }).getByRole("link", { name: "Open", exact: true }).click();
      await expect(page).toHaveURL(/status=open/);
      await brakes.click();
      await page.waitForURL(new RegExp(`/offers/${fixture.openId}\\?.*status=open`));
      const h1 = page.getByRole("heading", { level: 1 });
      await expect(h1).toHaveCount(1);
      await expect(h1).toHaveText("Offer on your listing");
      await expect(page.getByRole("group", { name: "Offer status" }).getByRole("link", { name: "Open", exact: true })).toHaveAttribute("aria-current", "true");
      await expect(list.getByRole("link", { name: /Big brake kit/ })).toHaveAttribute("aria-current", "page");
      const offer = page.getByRole("region", { name: /^Offer on / });
      await expect(offer.getByText("$1,300", { exact: true })).toHaveCount(1);
      await expect(offer.getByRole("button", { name: "Accept $1,300", exact: true })).toBeVisible();
      expect((await unread()).notices, "opening the offer deals with its notice").toBe(0);
      await assertAccessible(page, "an offer");

      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(300);
        await page.screenshot({ path: `${SHOTS}/offer-${width}.png`, fullPage: width === 390 });
      }
      // On a phone the list goes, and the way back lands on the same filtered list.
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(list).toBeHidden();
      await page.getByRole("link", { name: "← All offers", exact: true }).click();
      await page.waitForURL(/\/offers\?.*status=open/);

      // The countered offer leads with the counter.
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/offers/${fixture.counteredId}`);
      await expect(page.getByRole("region", { name: /^Offer on / }).getByText("$1,400", { exact: true })).toHaveCount(1);
      await page.screenshot({ path: `${SHOTS}/countered-1440.png` });
    } finally {
      for (const id of fixture.users.reverse()) await cleanupFixtureUser(id);
    }
  });
});
