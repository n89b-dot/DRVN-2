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
});
