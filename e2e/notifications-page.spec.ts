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
});
