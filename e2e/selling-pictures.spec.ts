import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { assertIsolatedTestTarget } from "../tests/support/test-target";

/**
 * Pictures of Selling for review (6.3a), the 6.1 way: each state is made,
 * then drawn at 390 and 1440, light and dark, and kept with the run
 * (test-results/design/ is uploaded with the part's artifact) and attached to
 * the test. Not compared. A state that fails does not stop the rest: the
 * failures are reported together at the end.
 *
 *   - a new seller: nothing listed, nothing sold, nothing waiting
 *   - a shop: four parts for sale, a draft, one sold, two offers waiting
 *
 * Each also checks what the page says: counts in words with the plural
 * right, the fee said once, and no second way to New listing.
 */
assertIsolatedTestTarget({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, projectRef: process.env.E2E_TEST_PROJECT_REF });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const stamp = Date.now();
const password = "selling-pictures-fixture-only";
const people = { fresh: "", shop: "", buyer: "" };
const files: string[] = [];

test.beforeAll(async () => {
  for (const who of ["fresh", "shop", "buyer"] as const) {
    const made = await admin.auth.admin.createUser({ email: `selling-${who}-${stamp}@example.test`, password, email_confirm: true });
    if (made.error) throw made.error;
    people[who] = made.data.user.id;
    await admin.from("profiles").update({ username: `selling${who}${stamp}`, display_name: `Selling ${who}` }).eq("id", made.data.user.id).throwOnError();
  }
  const part = (title: string, status: string, category: string) => ({
    seller_id: people.shop,
    title: `Selling pictures ${stamp} ${title}`,
    category,
    price_cents: 32000,
    shipping_cents: 0,
    shipping_mode: "flat",
    allows_collection: false,
    condition: "used",
    status,
    currency: "USD",
  });
  const rows = await admin
    .from("listings")
    .insert([
      part("Golf R downpipe", "active", "performance"),
      part("KW V3 coilover kit", "active", "brakes-suspension"),
      part("BBS CH-R 19in wheels", "active", "wheels-tires"),
      part("Recaro Sportster CS seats", "active", "interior-lighting"),
      part("Akrapovic slip-on", "draft", "performance"),
      part("Brembo GT front kit", "sold", "brakes-suspension"),
    ])
    .select("id, status")
    .throwOnError();
  const live = rows.data!.filter((row) => row.status === "active");
  // Two parts under offer: still for sale, and counted so.
  for (const listing of live.slice(0, 2)) {
    await admin.from("offers").insert({ listing_id: listing.id, buyer_id: people.buyer, amount_cents: 28000 }).throwOnError();
  }
  // Two parts with a photo, so Your parts shows rows with one and without.
  const { default: sharp } = await import("sharp");
  for (const [listing, seed] of [
    [live[0], "part-exhaust.jpg"],
    [live[2], "part-wheels.jpg"],
  ] as const) {
    const path = `${people.shop}/selling-${stamp}-${listing.id}.jpg`;
    const body = await sharp(`public/seed/${seed}`).resize(1200, 900, { fit: "cover" }).jpeg().toBuffer();
    const done = await admin.storage.from("listing-images").upload(path, body, { contentType: "image/jpeg", upsert: true });
    if (done.error) throw done.error;
    files.push(path);
    const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, "")}/storage/v1/object/public/listing-images/${path}`;
    await admin.from("listing_images").insert({ listing_id: listing.id, position: 0, url, alt: "A part's photo", width: 1200, height: 900 }).throwOnError();
  }
});

test.afterAll(async () => {
  for (const id of Object.values(people)) {
    if (!id) continue;
    await admin.from("offers").delete().eq("buyer_id", id).throwOnError();
    await admin.from("listings").delete().eq("seller_id", id).throwOnError();
    const deleted = await admin.auth.admin.deleteUser(id);
    if (deleted.error) throw deleted.error;
  }
  if (files.length) await admin.storage.from("listing-images").remove(files);
});

test("selling pictures: a new seller and a shop, at 390 and 1440, light and dark (6.3a)", async ({ browser }, testInfo) => {
  test.setTimeout(600_000);
  const failures: string[] = [];
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  type Session = Awaited<ReturnType<import("@playwright/test").BrowserContext["storageState"]>>;
  const sessions: Partial<Record<"fresh" | "shop", Session>> = {};
  const session = async (who: "fresh" | "shop") => {
    if (sessions[who]) return sessions[who];
    const context = await browser.newContext({ baseURL });
    try {
      const page = await context.newPage();
      await page.goto("/login");
      await page.getByLabel(/email/i).fill(`selling-${who}-${stamp}@example.test`);
      await page.getByLabel(/^password$/i).fill(password);
      await page.getByRole("button", { name: /log in|sign in/i }).click();
      await expect(page).not.toHaveURL(/\/login/);
      sessions[who] = await context.storageState();
      return sessions[who];
    } finally {
      await context.close();
    }
  };
  type Shot = { name: string; as: "fresh" | "shop"; says: (string | RegExp)[]; links: RegExp[] };
  const shots: Shot[] = [
    {
      name: "new-seller",
      as: "fresh",
      says: ["Nothing is waiting on you.", "Nothing for sale yet.", "Your first sale shows up here."],
      links: [],
    },
    {
      name: "shop",
      as: "shop",
      says: [/^4 parts for sale\.$/, /^1 part sold\.$/, /1 draft/],
      links: [/^2 offers waiting on you$/],
    },
  ];
  for (const shot of shots) {
    await test.step(shot.name, async () => {
      for (const theme of ["light", "dark"] as const) {
        for (const width of [390, 1440]) {
          let context;
          try {
            context = await browser.newContext({ baseURL, viewport: { width, height: 900 }, storageState: await session(shot.as) });
            if (theme === "dark") await context.addCookies([{ name: "ls-theme", value: "night", url: baseURL }]);
            const page = await context.newPage();
            await page.goto("/selling");
            const main = page.locator("main");
            await expect(page.getByRole("heading", { level: 1 })).toHaveText("Run the stall.");
            if (theme === "dark") await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
            else await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");
            await expect(main.getByText("Needs you", { exact: true })).toBeVisible();
            for (const words of shot.says) await expect(main.getByText(words).first()).toBeVisible();
            for (const name of shot.links) await expect(main.getByRole("link", { name })).toBeVisible();
            // The fee is said once, in Sold. No second New listing: List a
            // part is in the menu.
            await expect(main.getByText("10% when it sells")).toHaveCount(1);
            await expect(main.getByRole("link", { name: /^new listing$/i })).toHaveCount(0);
            // No count is drawn as a large figure: under the page's own
            // sentence, no words on the page are larger than 32px.
            const largest = await main.evaluate((root) => {
              let px = 0;
              for (const el of root.querySelectorAll("*")) {
                if (el.closest("h1")) continue;
                const own = [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim());
                if (own) px = Math.max(px, parseFloat(getComputedStyle(el).fontSize));
              }
              return px;
            });
            expect(largest).toBeLessThanOrEqual(32);
            // Nothing pushes the page sideways.
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
            // The window is made as tall as the page and drawn as it is (a
            // full-page capture lays the page out again without its scripts).
            await page.setViewportSize({ width, height: Math.max(900, await page.evaluate(() => document.documentElement.scrollHeight)) });
            const file = `test-results/design/selling/${shot.name}-${width}-${theme}.png`;
            await page.screenshot({ path: file, animations: "disabled" });
            await testInfo.attach(`selling, ${shot.name}, ${width}px, ${theme}`, { path: file, contentType: "image/png" });
          } catch (error) {
            failures.push(`${shot.name} at ${width}px, ${theme}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
          } finally {
            await context?.close();
          }
        }
      }
    });
  }
  expect(failures, "every state's pictures").toEqual([]);
});
