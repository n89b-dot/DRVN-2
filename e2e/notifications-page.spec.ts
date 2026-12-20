import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

import { assertAccessible } from "./accessibility";
import { cleanupFixtureUser, fixtureAdmin } from "./fixtures";

// 7.2d: Notifications on Tuner. One list grouped Today · Yesterday ·
// Earlier, the red dot named "unread", one row of filters. A notice with no
// link has nothing to open, so it is read once the list is really open:
// hovering the bell (a prefetch in the production build this runs against)
// marks nothing.
test.describe("Notifications (7.2d)", () => {
  test("the list is grouped by day; a notice with no link is read on a real open, never on a prefetch", async ({ page, baseURL }) => {
    const admin = fixtureAdmin();
    const password = `Notices-${randomUUID()}!`;
    const email = `e2e-notices-${randomUUID()}@drvn.test`;
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (created.error) throw created.error;
    const member = created.data.user.id;
    try {
      await admin.from("profiles").update({ username: `ntc${randomUUID().replaceAll("-", "").slice(0, 18)}`, display_name: "Notice Reader" }).eq("id", member).throwOnError();
      // Today a few minutes ago; yesterday late evening (UTC); a week back.
      const now = Date.now();
      const startOfToday = new Date(new Date(now).toISOString().slice(0, 10) + "T00:00:00Z").getTime();
      const iso = (ms: number) => new Date(ms).toISOString();
      const inserted = await admin
        .from("notifications")
        .insert([
          { user_id: member, kind: "offer_new", section: "marketplace", title: "New offer on Linked notice wheels", body: "$900.00", href: "/offers", created_at: iso(now - 5 * 60_000) },
          { user_id: member, kind: "report_reviewed", section: "engagement", title: "Thanks — we reviewed your report", body: "We took down the listing you reported.", created_at: iso(startOfToday - 2 * 3_600_000) },
          { user_id: member, kind: "follow", section: "engagement", title: "Old notice from last week", created_at: iso(now - 7 * 86_400_000), read_at: iso(now - 6 * 86_400_000) },
        ])
        .select("id, title");
      if (inserted.error) throw inserted.error;
      const unlinked = inserted.data.find((row) => row.title.startsWith("Thanks"))!.id;
      const linked = inserted.data.find((row) => row.title.startsWith("New offer"))!.id;
      const readAt = async (id: string) => (await admin.from("notifications").select("read_at").eq("id", id).single()).data?.read_at ?? null;

      // Days are the reader's: this reader is on UTC, as the rows above are.
      await page.context().addCookies([{ name: "drvn-tz", value: "UTC", url: baseURL ?? "http://localhost:3000" }]);
      await page.goto("/login");
      await page.getByLabel(/^email$/i).fill(email);
      await page.getByLabel(/^password$/i).fill(password);
      await page.getByRole("button", { name: /sign in/i }).click();
      await page.waitForURL(/\/home/);

      // A prefetch of the list marks nothing.
      await page.getByRole("link", { name: /^Notifications/ }).first().hover();
      await page.waitForTimeout(1500);
      expect(await readAt(unlinked), "hovering the bell marks nothing").toBeNull();

      await page.goto("/notifications");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("While you were away.");
      for (const day of ["Today", "Yesterday", "Earlier"]) await expect(page.getByRole("heading", { name: day, exact: true })).toBeVisible();
      // The dot is drawn while the member reads, then the unlinked notice is stored as read.
      await expect(page.getByLabel("unread")).toHaveCount(2);
      await expect.poll(() => readAt(unlinked), { message: "the notice with no link is read once the list is open" }).not.toBeNull();
      expect(await readAt(linked), "a notice with a link is read only when it is followed").toBeNull();
      await assertAccessible(page, "/notifications");

      await page.getByRole("link", { name: /Linked notice wheels/ }).click();
      await page.waitForURL(/\/offers/);
      await expect.poll(() => readAt(linked)).not.toBeNull();
    } finally {
      await cleanupFixtureUser(member);
    }
  });
  test("pictures: the list, Unread, Buying & selling and nothing yet, at 390 and 1440, light and dark", async ({ browser, baseURL }, testInfo) => {
    test.setTimeout(600_000);
    const admin = fixtureAdmin();
    const base = baseURL ?? "http://localhost:3000";
    const made: string[] = [];
    const member = async (name: string) => {
      const password = `Notices-${randomUUID()}!`;
      const email = `e2e-notices-${randomUUID()}@drvn.test`;
      const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (created.error) throw created.error;
      made.push(created.data.user.id);
      await admin.from("profiles").update({ username: `ntc${randomUUID().replaceAll("-", "").slice(0, 18)}`, display_name: name }).eq("id", created.data.user.id).throwOnError();
      return { id: created.data.user.id, email, password };
    };
    try {
      const reader = await member("Notice Reader");
      const quiet = await member("Nothing Yet");
      const now = Date.now();
      const startOfToday = new Date(new Date(now).toISOString().slice(0, 10) + "T00:00:00Z").getTime();
      const iso = (ms: number) => new Date(ms).toISOString();
      // Every one links somewhere, so opening the list reads none of them and
      // the unread dots stay in the pictures.
      await admin
        .from("notifications")
        .insert([
          { user_id: reader.id, kind: "offer_new", section: "marketplace", title: "New offer on KW V3 coilover kit", body: "$1,150.00 from Kaito Mori", href: "/offers", created_at: iso(now - 4 * 60_000) },
          { user_id: reader.id, kind: "order_paid", section: "marketplace", title: "Sold: Recaro Sportster CS seats", body: "Ship it by Friday. The buyer paid $1,800.00 and $95.00 shipping.", href: "/orders", created_at: iso(now - 50 * 60_000) },
          { user_id: reader.id, kind: "follow", section: "engagement", title: "Tommy Reyes followed you", href: "/profile", created_at: iso(now - 3 * 3_600_000), read_at: iso(now - 2 * 3_600_000) },
          { user_id: reader.id, kind: "question", section: "marketplace", title: "A question on Akrapovič Evolution titanium cat-back exhaust with carbon tips and the link pipe", body: "Does it come with the link pipe and the hangers?", href: "/messages", created_at: iso(startOfToday - 2 * 3_600_000) },
          { user_id: reader.id, kind: "saved_search", section: "marketplace", title: "New for your saved search: BBS wheels", body: "BBS CH-R 19in wheels, $2,400.00", href: "/marketplace", created_at: iso(startOfToday - 9 * 3_600_000), read_at: iso(startOfToday - 8 * 3_600_000) },
          { user_id: reader.id, kind: "like", section: "engagement", title: "Marisol Vega liked your 2024 Lotus Emira", href: "/garage", created_at: iso(now - 5 * 86_400_000), read_at: iso(now - 5 * 86_400_000) },
          { user_id: reader.id, kind: "offer_declined", section: "marketplace", title: "Your offer on Brembo GT front kit was declined", body: "$900.00", href: "/offers", created_at: iso(now - 40 * 86_400_000), read_at: iso(now - 39 * 86_400_000) },
        ])
        .throwOnError();

      const signedIn = async (who: { email: string; password: string }) => {
        const context = await browser.newContext({ baseURL: base });
        const page = await context.newPage();
        await page.goto("/login");
        await page.getByLabel(/^email$/i).fill(who.email);
        await page.getByLabel(/^password$/i).fill(who.password);
        await page.getByRole("button", { name: /sign in/i }).click();
        await page.waitForURL(/\/home/);
        const state = await context.storageState();
        await context.close();
        return state;
      };
      const [readerState, quietState] = [await signedIn(reader), await signedIn(quiet)];
      const shots = [
        { name: "notifications", path: "/notifications", as: readerState },
        { name: "notifications-unread", path: "/notifications?filter=unread", as: readerState },
        { name: "notifications-buying-selling", path: "/notifications?section=marketplace", as: readerState },
        { name: "notifications-empty", path: "/notifications", as: quietState },
      ];

      const failures: string[] = [];
      for (const shot of shots) {
        for (const theme of ["light", "dark"] as const) {
          for (const width of [390, 1440]) {
            const context = await browser.newContext({ baseURL: base, viewport: { width, height: 900 }, storageState: shot.as });
            try {
              await context.addCookies([{ name: "drvn-tz", value: "UTC", url: base }]);
              if (theme === "dark") await context.addCookies([{ name: "ls-theme", value: "night", url: base }]);
              const page = await context.newPage();
              await page.goto(shot.path);
              await expect(page.getByRole("heading", { level: 1 })).toHaveText("While you were away.");
              if (shot.name === "notifications-empty") await expect(page.getByText("You're all caught up")).toBeVisible();
              else await expect(page.getByLabel("unread").first()).toBeVisible();
              expect(await page.evaluate(() => document.documentElement.scrollWidth), "the page doesn't scroll sideways").toBeLessThanOrEqual(width);
              await page.setViewportSize({ width, height: Math.max(900, await page.evaluate(() => document.documentElement.scrollHeight)) });
              const file = `test-results/design/notifications/${shot.name}-${width}-${theme}.png`;
              await page.screenshot({ path: file, animations: "disabled" });
              await testInfo.attach(`${shot.name}, ${width}px, ${theme}`, { path: file, contentType: "image/png" });
            } catch (error) {
              failures.push(`${shot.name} at ${width}px, ${theme}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
            } finally {
              await context.close();
            }
          }
        }
      }
      expect(failures, failures.join("\n")).toEqual([]);
    } finally {
      for (const id of made) await cleanupFixtureUser(id);
    }
  });
});
