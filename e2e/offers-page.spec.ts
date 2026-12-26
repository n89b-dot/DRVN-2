import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";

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
  const buyerEmail = `e2e-offers-buyer-${randomUUID()}@drvn.test`;
  for (const [address, name] of [
    [sellerEmail, "Rae Seller"],
    [buyerEmail, "Sam Buyer"],
  ]) {
    const result = await admin.auth.admin.createUser({ email: address, password, email_confirm: true });
    if (result.error) throw result.error;
    users.push(result.data.user.id);
    const named = await admin
      .from("profiles")
      // The seller can be paid, so an offer can be accepted into an order.
      .update({ username: `ofr${randomUUID().replaceAll("-", "").slice(0, 18)}`, display_name: name, payouts_enabled: true })
      .eq("id", result.data.user.id);
    if (named.error) throw named.error;
  }
  const [seller, buyer] = users;
  const listings = await admin
    .from("listings")
    .insert([
      { seller_id: seller, title: "Big brake kit, 355mm rotors", category: "performance", price_cents: 145000, shipping_cents: 0, currency: "USD", status: "active" },
      { seller_id: seller, title: "Coilovers, front and rear", category: "performance", price_cents: 145000, shipping_cents: 0, currency: "USD", status: "active" },
      { seller_id: seller, title: "Titanium exhaust, cat-back", category: "performance", price_cents: 64000, shipping_cents: 2200, currency: "USD", status: "active" },
    ])
    .select("id, title");
  if (listings.error) throw listings.error;
  const byTitle = (start: string) => listings.data.find((l) => l.title.startsWith(start))!;
  const [brakes, coilovers, exhaust] = [byTitle("Big brake"), byTitle("Coilovers"), byTitle("Titanium")];
  // Open, waiting on the seller.
  // Offers run 72 hours; this one has 20 and a half left, so it says 20 hours.
  const hours = (n: number) => new Date(Date.now() + n * 3_600_000).toISOString();
  const open = await admin
    .from("offers")
    .insert({ listing_id: brakes.id, buyer_id: buyer, amount_cents: 130000, expires_at: hours(20.5) })
    .select("id")
    .single();
  if (open.error) throw open.error;
  // Countered by the seller: the row and the page lead with the counter.
  const countered = await admin
    .from("offers")
    .insert({ listing_id: coilovers.id, buyer_id: buyer, amount_cents: 120000, counter_amount_cents: 140000, status: "countered", countered_at: new Date().toISOString(), expires_at: hours(50.5) })
    .select("id")
    .single();
  if (countered.error) throw countered.error;
  // Accepted the way the seller's Accept does it, so the order exists.
  const accepted = await admin.from("offers").insert({ listing_id: exhaust.id, buyer_id: buyer, amount_cents: 59000 }).select("id").single();
  if (accepted.error) throw accepted.error;
  const acceptedOrder = await admin.rpc("offer_accept_begin", { p_offer_id: accepted.data.id, p_seller_id: seller });
  if (acceptedOrder.error) throw acceptedOrder.error;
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
  return { admin, users, seller, sellerEmail, buyerEmail, password, openId: open.data.id, counteredId: countered.data.id, acceptedId: accepted.data.id };
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel(/^email$/i).fill(email);
  await page.getByLabel(/^password$/i).fill(password);
  await page.getByRole("button", { name: /log in|sign in/i }).click();
  await page.waitForURL(/\/home/);
}

async function signedIn(browser: Browser, email: string, password: string) {
  const page = await (await browser.newContext()).newPage();
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, email, password);
  return page;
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
      // What waits on the seller leads the list, though it is the oldest.
      await expect(list.getByRole("link").first()).toContainText("Big brake kit");
      await expect(list.getByRole("link").first()).toContainText("Needs you");
      await expect(brakes).toContainText("$1,300");
      await expect(brakes).toContainText("on $1,450 · −10%");
      // A standing counter leads its row, and the buyer's offer keeps its smaller line.
      await expect(coilovers).toContainText("$1,400");
      await expect(coilovers).toContainText("Offered $1,200 · on $1,450 · −3%");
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
      // The h1 is the small line naming the offer; the figure leads.
      await expect(h1).toHaveText("Offer from Sam Buyer");
      await expect(page.getByRole("group", { name: "Offer status" }).getByRole("link", { name: "Open", exact: true })).toHaveAttribute("aria-current", "true");
      await expect(list.getByRole("link", { name: /Big brake kit/ })).toHaveAttribute("aria-current", "page");
      const offer = page.getByRole("region", { name: /^Offer on / });
      await expect(offer.getByText("$1,300", { exact: true })).toHaveCount(1);
      await expect(offer.getByRole("button", { name: "Accept $1,300", exact: true })).toBeVisible();
      // The decision says how long is left to answer, in timeLeftSaid's words.
      await expect(offer.getByText("Answer in 20 hours.")).toBeVisible();
      expect((await unread()).notices, "opening the offer deals with its notice").toBe(0);
      await assertAccessible(page, "an offer");

      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(300);
        await page.screenshot({ path: `${SHOTS}/offer-${width}.png`, fullPage: width === 390 });
      }
      // The counter open, an amount typed, its needle between their offer
      // and the asking price (round 9, 15 and 16): one picture at each end.
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
        await offer.getByRole("button", { name: "Counter", exact: true }).click();
        const amount = offer.getByRole("textbox", { name: "Your counter" });
        await amount.fill("1,380");
        await expect(offer.getByText("Their offer $1,300")).toBeVisible();
        await expect(offer.getByText("Your asking price $1,450")).toBeVisible();
        await amount.scrollIntoViewIfNeeded();
        await page.waitForTimeout(300);
        await page.screenshot({ path: `${SHOTS}/counter-${width}.png`, fullPage: width === 390 });
        await offer.getByRole("button", { name: "Cancel", exact: true }).click();
        await expect(offer.getByRole("button", { name: "Counter", exact: true })).toBeVisible();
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
      // History names people, the figure in the sentence.
      await expect(page.getByText("Sam Buyer offered $1,200", { exact: true })).toBeVisible();

      // The three states a seller meets, light and dark, at 390 and 1440:
      // waiting on them, countered by them, accepted into an order.
      const baseURL = test.info().project.use.baseURL ?? "http://localhost:3000";
      for (const theme of ["day", "night"] as const) {
        await page.context().addCookies([{ name: "ls-theme", value: theme, url: baseURL }]);
        for (const [state, id] of [["waiting", fixture.openId], ["countered", fixture.counteredId], ["accepted", fixture.acceptedId]] as const) {
          for (const width of [390, 1440]) {
            await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
            await page.goto(`/offers/${id}`);
            await expect(page.getByRole("heading", { level: 1 })).toHaveText("Offer from Sam Buyer");
            await page.screenshot({ path: `${SHOTS}/${state}-${theme}-${width}.png`, fullPage: width === 390 });
          }
        }
      }
    } finally {
      for (const id of fixture.users.reverse()) await cleanupFixtureUser(id);
    }
  });

  // #330 review: page two read the waiting group from offset 25 whatever
  // its size, which PostgREST refuses, so it said the offers didn't load
  // for anyone with 26 or more. One offer waits here, among 29.
  test("page two of a long list loads, after the one offer waiting led page one", async ({ browser }) => {
    const fixture = await seed();
    try {
      const spares = await fixture.admin
        .from("listings")
        .insert({ seller_id: fixture.seller, title: "Wheel spacers, 15mm", category: "wheels-tires", price_cents: 9000, shipping_cents: 0, currency: "USD", status: "active" })
        .select("id")
        .single();
      if (spares.error) throw spares.error;
      const buyer = fixture.users[1];
      const declined = await fixture.admin.from("offers").insert(
        Array.from({ length: 26 }, (_, i) => ({
          listing_id: spares.data.id,
          buyer_id: buyer,
          amount_cents: 5000 + i * 100,
          status: "declined",
          created_at: new Date(Date.now() - (i + 1) * 60_000).toISOString(),
        })),
      );
      if (declined.error) throw declined.error;

      const seller = await signedIn(browser, fixture.sellerEmail, fixture.password);
      const rows = seller.getByRole("list", { name: "Offers", exact: true }).getByRole("link");
      await seller.goto("/offers");
      await expect(rows).toHaveCount(25);
      await expect(rows.first()).toContainText("Big brake");
      await seller.goto("/offers?page=2");
      await expect(seller.getByText("Couldn't load offers")).toHaveCount(0);
      await expect(rows).toHaveCount(4);
      // Past the end: nothing to show, and nothing said to have failed.
      await seller.goto("/offers?page=99");
      await expect(seller.getByText("Couldn't load offers")).toHaveCount(0);
    } finally {
      for (const id of fixture.users.reverse()) await cleanupFixtureUser(id);
    }
  });

  // A buyer accepting a counter leaves the offer's amount at their own figure
  // and the counter where it was; the order is priced at the counter. The
  // row, the offer page and the order all say the counter.
  test("a counter the buyer accepts reads one amount on the row, the offer and the order", async ({ browser }) => {
    const fixture = await seed();
    try {
      const buyer = await signedIn(browser, fixture.buyerEmail, fixture.password);
      await buyer.goto(`/offers/${fixture.counteredId}`);
      await buyer.getByRole("button", { name: "Accept $1,400", exact: true }).click();
      // Accepting asks first: what it does, then the same words to say yes.
      const question = buyer.getByRole("dialog", { name: /^Accept the \$1,400 counter from / });
      await expect(question).toContainText("Holds the part for you at $1,400 and takes you to checkout");
      await expect(question).toContainText("You have 24 hours to pay, or the part is released");
      await question.getByRole("button", { name: "Accept $1,400", exact: true }).click();
      await buyer.waitForURL(/\/orders\/[0-9a-f-]+\/checkout/);
      await expect(buyer.getByText("$1,400").first()).toBeVisible();

      const settled = await fixture.admin.from("offers").select("status, amount_cents, counter_amount_cents").eq("id", fixture.counteredId).single();
      if (settled.error) throw settled.error;
      expect(settled.data).toEqual({ status: "accepted", amount_cents: 120000, counter_amount_cents: 140000 });
      const order = await fixture.admin.from("orders").select("subtotal_cents").eq("origin_offer_id", fixture.counteredId).single();
      if (order.error) throw order.error;
      expect(order.data.subtotal_cents).toBe(140000);

      const seller = await signedIn(browser, fixture.sellerEmail, fixture.password);
      await seller.goto("/offers");
      const row = seller.getByRole("list", { name: "Offers", exact: true }).getByRole("link").filter({ hasText: "Coilovers" });
      // The row leads with the counter; the buyer's offer only in the smaller line under it.
      await expect(row).toContainText(/\$1,400\s*Offered \$1,200 · on \$1,450 · −3%/);
      await seller.goto(`/offers/${fixture.counteredId}`);
      const offer = seller.getByRole("region", { name: /^Offer on / });
      await expect(offer.getByText("$1,400", { exact: true })).toHaveCount(1);
      await expect(offer.getByText("$1,200", { exact: true })).toHaveCount(0);
    } finally {
      for (const id of fixture.users.reverse()) await cleanupFixtureUser(id);
    }
  });
});
