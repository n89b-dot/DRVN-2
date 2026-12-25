import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

import { assertAccessible } from "./accessibility";
import { cleanupFixtureUser, fixtureAdmin } from "./fixtures";

// 6.4c: Messages on Tuner. The list's statement is the page's one h1; with
// a conversation open the person's name is, and the statement is a
// paragraph. Profile, Report and Block sit behind one More. Hovering the
// rows (Link prefetches them in the production build this runs against)
// never marks anything read: only opening a conversation does.

async function seed() {
  const admin = fixtureAdmin();
  const users: string[] = [];
  const password = `Messages-${randomUUID()}!`;
  const sellerEmail = `e2e-msgs-seller-${randomUUID()}@drvn.test`;
  for (const [address, name] of [
    [sellerEmail, "Rae Seller"],
    [`e2e-msgs-buyer-${randomUUID()}@drvn.test`, "Sam Buyer"],
  ]) {
    const result = await admin.auth.admin.createUser({ email: address, password, email_confirm: true });
    if (result.error) throw result.error;
    users.push(result.data.user.id);
    const named = await admin
      .from("profiles")
      .update({ username: `msg${randomUUID().replaceAll("-", "").slice(0, 18)}`, display_name: name })
      .eq("id", result.data.user.id);
    if (named.error) throw named.error;
  }
  const [seller, buyer] = users;
  const listing = await admin
    .from("listings")
    .insert({ seller_id: seller, title: "Big brake kit, 355mm rotors", category: "performance", price_cents: 145000, shipping_cents: 0, currency: "USD", status: "active" })
    .select("id")
    .single();
  if (listing.error) throw listing.error;
  // An open offer on the seller's part: the decision waits on the seller.
  const offer = await admin.from("offers").insert({ listing_id: listing.data.id, buyer_id: buyer, amount_cents: 130000 }).select("id").single();
  if (offer.error) throw offer.error;
  const sent = await admin.from("messages").insert(
    ["Would you take $1,300?", "Happy to collect this weekend."].map((body, i) => ({
      offer_id: offer.data.id,
      listing_id: listing.data.id,
      sender_id: buyer,
      recipient_id: seller,
      body,
      created_at: new Date(Date.now() - (10 - i) * 60_000).toISOString(),
    })),
  );
  if (sent.error) throw sent.error;
  const notice = await admin.from("notifications").insert({
    user_id: seller,
    kind: "offer",
    section: "marketplace",
    title: "Sam Buyer offered $1,300",
    href: `/offers/${offer.data.id}`,
  });
  if (notice.error) throw notice.error;
  return { admin, users, seller, sellerEmail, password, offerId: offer.data.id };
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel(/^email$/i).fill(email);
  await page.getByLabel(/^password$/i).fill(password);
  await page.getByRole("button", { name: /log in|sign in/i }).click();
  await page.waitForURL(/\/home/);
}

const SHOTS = "test-results/design/messages";
const WIDTHS = [390, 1024, 1180, 1440] as const;

test.describe("Messages (6.4c)", () => {
  test("one h1 per route, hovering never marks read, and More opens Report and Block", async ({ page }) => {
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
          .eq("href", `/offers/${fixture.offerId}`),
      ]);
      if (messages.error) throw messages.error;
      if (notices.error) throw notices.error;
      return { messages: (messages.data ?? []).reduce((n, r) => n + r.unread_count, 0), notices: notices.count ?? 0 };
    };
    try {
      await signIn(page, fixture.sellerEmail, fixture.password);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/messages");

      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("1 unread conversation.");
      // No counts on controls: the Unread chip has no number.
      await expect(page.getByRole("link", { name: "Unread", exact: true })).toBeVisible();
      await assertAccessible(page, "/messages");

      const before = await unread();
      expect(before.messages, "the seeded messages are unread").toBeGreaterThan(0);
      expect(before.notices, "the seeded notice is unread").toBeGreaterThan(0);
      const row = page.getByRole("navigation", { name: "Conversations" }).getByRole("link").filter({ hasText: "Sam Buyer" });
      await row.scrollIntoViewIfNeeded();
      await row.hover();
      await page.waitForTimeout(2_000);
      await page.mouse.move(0, 0);
      await page.waitForTimeout(500);
      expect(await unread(), "hovering a row reads nothing").toEqual(before);

      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(300);
        await page.screenshot({ path: `${SHOTS}/list-${width}.png`, fullPage: width === 390 });
      }
      // Dark is the theme cookie; each picture waits for the page to say so.
      const darkShots = async (name: string) => {
        const origin = new URL(page.url()).origin;
        await page.context().addCookies([{ name: "ls-theme", value: "night", url: origin }]);
        await page.reload();
        await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
        for (const width of [390, 1440]) {
          await page.setViewportSize({ width, height: 900 });
          await page.waitForTimeout(300);
          await page.screenshot({ path: `${SHOTS}/${name}-dark-${width}.png`, fullPage: width === 390 });
        }
        await page.context().clearCookies({ name: "ls-theme" });
        await page.reload();
        await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");
        await page.setViewportSize({ width: 1440, height: 900 });
      };
      await darkShots("list");

      await page.setViewportSize({ width: 1440, height: 900 });
      await row.click();
      await page.waitForURL(/\/messages\/[^/?]+/);
      const h1 = page.getByRole("heading", { level: 1 });
      await expect(h1).toHaveCount(1);
      await expect(h1).toHaveText("Sam Buyer");
      // The list's statement is a paragraph here.
      const statement = page.getByText("Nothing unread.", { exact: true });
      await expect(statement).toBeVisible();
      expect(await statement.evaluate((node) => node.tagName)).toBe("P");
      expect((await unread()).messages, "opening the conversation reads it").toBe(0);

      // The decision is the view's black button, so Send is grey.
      const accept = page.getByRole("button", { name: /^Accept/ });
      await expect(accept).toBeVisible();
      const fill = (button: typeof accept) => button.evaluate((node) => getComputedStyle(node).backgroundColor);
      expect(await fill(page.getByRole("button", { name: "Send", exact: true })), "Send is not the black button").not.toBe(await fill(accept));
      await assertAccessible(page, "a conversation");

      // The amount is said once, in the deal card: its label is the state,
      // and the composer's line names only the part.
      const pane = page.getByRole("region", { name: "Conversation with Sam Buyer" });
      await expect(pane.getByText("Selling · Offer", { exact: true })).toBeVisible();
      const about = pane.getByText(/^About /);
      await expect(about).toBeVisible();
      await expect(about).not.toContainText("$");
      await expect(about).not.toContainText("Selling");

      // Writing, one ring: round the pill, none round the field inside it.
      const field = page.getByLabel(/^Message Sam/);
      await field.focus();
      expect(await field.evaluate((node) => getComputedStyle(node).outlineStyle), "no ring on the field").toBe("none");
      expect(
        await field.evaluate((node) => getComputedStyle(node.parentElement!).outlineStyle),
        "the pill's ring",
      ).toBe("solid");

      // The pictures before the dialogs, so a failure there can't cost them.
      await field.blur();
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(300);
        await page.screenshot({ path: `${SHOTS}/conversation-${width}.png`, fullPage: width === 390 });
      }
      await page.setViewportSize({ width: 1440, height: 900 });
      await darkShots("conversation");

      const more = page.getByRole("button", { name: "More about Sam Buyer" });
      await more.click();
      await expect(page.getByRole("menuitem", { name: "Profile" })).toBeVisible();
      await page.getByRole("menuitem", { name: "Block" }).click();
      const block = page.getByRole("dialog", { name: "Block Sam Buyer" });
      await expect(block).toBeVisible();
      await expect(block.getByRole("button", { name: "Block Sam Buyer", exact: true })).toBeVisible();
      await page.screenshot({ path: `${SHOTS}/block-1440.png` });
      await block.getByRole("button", { name: "Cancel" }).click();
      await expect(block).toBeHidden();
      await expect(more).toBeFocused();

      await more.click();
      await page.getByRole("menuitem", { name: "Report" }).click();
      const report = page.getByRole("dialog");
      await expect(report).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(report).toBeHidden();
      await expect(more).toBeFocused();

      // On a phone the list goes and the way back to it is one link.
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(page.getByRole("link", { name: "← All conversations" })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Conversations" })).toBeHidden();
      // Only the conversation shows, so the list's statement goes with the list.
      await expect(page.getByText("Nothing unread.", { exact: true })).toBeHidden();
      // More stays on the name's line.
      const nameBox = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
      const moreBox = (await page.getByRole("button", { name: "More about Sam Buyer" }).boundingBox())!;
      expect(moreBox.y, "More sits on the name's line").toBeLessThan(nameBox.y + nameBox.height);
    } finally {
      for (const id of fixture.users.reverse()) await cleanupFixtureUser(id);
    }
  });

  // The list of conversations keeps the phone's bottom bar (PRD N-7). The
  // newest conversation is in the page for a wide screen, composer and all,
  // and a phone never draws it: that hidden composer once took the bar away.
  test("on a phone the list keeps the bottom bar, and the top bar has no search button", async ({ page }) => {
    test.setTimeout(120_000);
    const fixture = await seed();
    try {
      await page.setViewportSize({ width: 390, height: 844 });
      await signIn(page, fixture.sellerEmail, fixture.password);
      const bar = page.getByRole("navigation", { name: "Main", exact: true });
      const topbar = page.getByRole("banner");
      // The top bar is the same on every page: the wordmark, notifications,
      // saved, the cart and the menu, and nothing that opens a search (N-2).
      const topControls = async () => {
        const names: string[] = [];
        const shown = topbar.getByRole("link").or(topbar.getByRole("button")).filter({ visible: true });
        // A count on the bell or the cart is part of its name: left off here.
        for (const control of await shown.all()) names.push(((await control.getAttribute("aria-label")) ?? "").replace(/ \(\d+\+?\)$/, ""));
        return names;
      };
      // Polled: the bar arrives in the page's stream, so for a moment there
      // can be two copies of it, or none.
      const same = ["DRVN home", "Notifications", "Saved", "Cart", "Open the menu"];
      await expect.poll(topControls, "the top bar on Home").toEqual(same);
      await expect(topbar.getByRole("combobox")).toHaveCount(0);

      await page.goto("/messages");
      const rows = page.getByRole("navigation", { name: "Conversations" });
      await expect(rows.getByRole("link").filter({ hasText: "Sam Buyer" })).toBeVisible();
      // The wide screen's conversation is in the page, and not drawn here.
      const composer = page.getByRole("main").getByTestId("chat-composer");
      await expect(composer).toHaveCount(1);
      await expect(composer).toBeHidden();
      await expect(bar).toBeVisible();
      await expect(bar.getByRole("link", { name: /^Messages/ })).toHaveAttribute("aria-current", "page");
      await expect.poll(topControls, "the top bar on Messages").toEqual(same);

      // Opened, the conversation keeps the bar (it hides on checkout and
      // the sell form only), and the reply box sits whole above it. The
      // page lands on its newest message by itself, which is not the
      // reader scrolling, so the bar has not slid away.
      await rows.getByRole("link").filter({ hasText: "Sam Buyer" }).click();
      await page.waitForURL(/\/messages\/[^/?]+/);
      await expect(composer).toBeVisible();
      await expect(bar).toBeVisible();
      await expect(bar).not.toHaveAttribute("data-away");
      await expect
        .poll(async () => {
          const box = await composer.boundingBox();
          const nav = await bar.boundingBox();
          return box && nav ? Math.round(nav.y - (box.y + box.height)) : null;
        }, "the reply box ends at the top of the bar, or above it")
        .toBeGreaterThanOrEqual(0);
      await expect.poll(topControls, "the top bar on a conversation").toEqual(same);
      await page.getByRole("link", { name: "← All conversations" }).click();
      await page.waitForURL(/\/messages(\?.*)?$/);
      await expect(rows.getByRole("link").filter({ hasText: "Sam Buyer" })).toBeVisible();
      await expect(bar).toBeVisible();

      for (const path of ["/garage", "/selling"]) {
        await page.goto(path);
        await expect(bar).toBeVisible();
        await expect.poll(topControls, `the top bar on ${path}`).toEqual(same);
      }
    } finally {
      for (const id of fixture.users.reverse()) await cleanupFixtureUser(id);
    }
  });
});

// The browser's half of review finding 2: the page is opened without a peek
// and the browser puts it in the address; what is asked for after that is
// the same conversation, whoever writes next.
test("a newer message elsewhere leaves the conversation being replied to where it is", async ({ page }) => {
  test.setTimeout(120_000);
  const fixture = await seed();
  const { admin, seller, users } = fixture;
  const buyer = users[1];
  try {
    const other = await admin.auth.admin.createUser({ email: `e2e-msgs-other-${randomUUID()}@drvn.test`, password: fixture.password, email_confirm: true });
    if (other.error) throw other.error;
    users.push(other.data.user.id);
    const named = await admin.from("profiles").update({ username: `msg${randomUUID().replaceAll("-", "").slice(0, 18)}`, display_name: "Kit Newer" }).eq("id", other.data.user.id);
    if (named.error) throw named.error;
    const theirs = await admin.from("offers").select("listing_id").eq("id", fixture.offerId).single();
    if (theirs.error) throw theirs.error;
    const offer = await admin.from("offers").insert({ listing_id: theirs.data.listing_id, buyer_id: other.data.user.id, amount_cents: 120000 }).select("id").single();
    if (offer.error) throw offer.error;
    // Sam's is the newest when the page opens.
    const latest = await admin.from("messages").insert({ offer_id: fixture.offerId, listing_id: theirs.data.listing_id, sender_id: buyer, recipient_id: seller, body: "Still there?" });
    if (latest.error) throw latest.error;

    await signIn(page, fixture.sellerEmail, fixture.password);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/messages");
    await expect(page).toHaveURL(/[?&]peek=/);
    const pinned = page.url();
    const pane = page.getByRole("region", { name: "Conversation with Sam Buyer" });
    const field = pane.getByRole("textbox", { name: /^Message Sam/ });
    await field.fill("Half a reply");

    const newer = await admin.from("messages").insert({ offer_id: offer.data.id, listing_id: theirs.data.listing_id, sender_id: other.data.user.id, recipient_id: seller, body: "Would you take less?" });
    if (newer.error) throw newer.error;
    // Live delivery, or the 20-second refresh, brings it into the list.
    await expect(page.getByRole("navigation", { name: "Conversations" }).getByRole("link").first()).toContainText("Kit Newer", { timeout: 35_000 });
    await expect(pane).toBeVisible();
    expect(page.url()).toBe(pinned);
    await expect(field).toHaveValue("Half a reply");
  } finally {
    for (const id of users.reverse()) await cleanupFixtureUser(id);
  }
});

// Second review, finding 17.
test("messages tied across the history boundary are each reachable and read once", async ({ page }) => {
  test.setTimeout(120_000);
  const fixture = await seed();
  const { admin, seller, users } = fixture;
  const buyer = users[1];
  try {
    const offer = await admin.from("offers").select("listing_id").eq("id", fixture.offerId).single();
    if (offer.error) throw offer.error;
    // What the seed and its offer wrote is out of the way: this conversation
    // is the two tied messages and the 99 after them.
    const cleared = await admin.from("messages").delete().eq("offer_id", fixture.offerId);
    if (cleared.error) throw cleared.error;
    const tied = new Date(Date.now() - 5 * 60 * 60_000).toISOString().replace("Z", "456Z");
    const ids = [randomUUID(), randomUUID()].sort();
    const message = (over: object) => ({ offer_id: fixture.offerId, listing_id: offer.data.listing_id, sender_id: buyer, recipient_id: seller, ...over });
    const seeded = await admin.from("messages").insert([
      message({ id: ids[0], body: "Tied, first", created_at: tied }),
      message({ id: ids[1], body: "Tied, second", created_at: tied }),
      ...Array.from({ length: 99 }, (_, i) => message({ id: randomUUID(), body: `Later ${i + 1}`, created_at: new Date(Date.now() - 4 * 60 * 60_000 + i * 1000).toISOString() })),
    ]);
    if (seeded.error) throw seeded.error;
    const readAt = async () => {
      const rows = await admin.from("messages").select("id, read_at").in("id", ids).order("id");
      if (rows.error) throw rows.error;
      return rows.data.map((r) => Boolean(r.read_at));
    };

    await signIn(page, fixture.sellerEmail, fixture.password);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/messages/${fixture.offerId}`);
    const thread = page.getByTestId("conversation");
    await expect(thread.getByText("Later 99", { exact: true })).toBeAttached();
    await expect(thread.getByText("Tied, second")).toHaveCount(1);
    await expect(thread.getByText("Tied, first")).toHaveCount(0);
    await expect.poll(readAt).toEqual([false, true]);

    await thread.getByRole("link", { name: /Earlier messages/ }).click();
    await expect(thread.getByText("Tied, first")).toHaveCount(1);
    await expect(thread.getByText("Tied, second")).toHaveCount(0);
    await expect.poll(readAt).toEqual([true, true]);
    const unread = await admin.from("conversation_unreads").select("unread_count").eq("user_id", seller);
    if (unread.error) throw unread.error;
    expect((unread.data ?? []).reduce((n, r) => n + r.unread_count, 0)).toBe(0);
  } finally {
    for (const id of users.reverse()) await cleanupFixtureUser(id);
  }
});
