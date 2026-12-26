import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { assertIsolatedTestTarget } from "../tests/support/test-target";
import { takePicture } from "./take-picture";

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
const LONG = "Akrapovič Evolution titanium cat-back exhaust with carbon tips and the link pipe, off a Mk7.5 Golf R";

test.beforeAll(async () => {
  for (const who of ["fresh", "shop", "buyer"] as const) {
    const made = await admin.auth.admin.createUser({ email: `selling-${who}-${stamp}@example.test`, password, email_confirm: true });
    if (made.error) throw made.error;
    people[who] = made.data.user.id;
    await admin.from("profiles").update({ username: `selling${who}${stamp}`, display_name: `Selling ${who}` }).eq("id", made.data.user.id).throwOnError();
  }
  // The seller's car, so a row says which car a part came off.
  const car = await admin
    .from("cars")
    .insert({ owner_id: people.shop, slug: `selling-emira-${stamp}`, year: 2024, make: "Lotus", model: "Emira", is_public: true })
    .select("id")
    .single()
    .throwOnError();
  const part = (title: string, status: string, category: string, more: Record<string, unknown> = {}) => ({
    seller_id: people.shop,
    title,
    category,
    price_cents: 32000,
    shipping_cents: 0,
    shipping_mode: "flat",
    allows_collection: false,
    condition: "used",
    status,
    currency: "USD",
    ...more,
  });
  const fromCar = { source_car_id: car.data!.id };
  const rows = await admin
    .from("listings")
    .insert([
      part(LONG, "active", "performance", { shipping_cents: 8500, allows_collection: true, ...fromCar }),
      part("KW V3 coilover kit", "active", "brakes-suspension", { shipping_mode: "pickup_only", allows_collection: true, ...fromCar }),
      part("BBS CH-R 19in wheels", "active", "wheels-tires", { shipping_cents: 12000 }),
      part("Recaro Sportster CS seats", "active", "interior-lighting"),
      part("Akrapovic slip-on", "draft", "performance"),
      part("Brembo GT front kit", "sold", "brakes-suspension"),
    ])
    .select("id, status")
    .throwOnError();
  const live = rows.data!.filter((row) => row.status === "active");
  // Two parts under offer: still for sale, and counted so. Each offer
  // lapses, so Needs you says when the oldest does.
  for (const [i, listing] of live.slice(0, 2).entries()) {
    const expires_at = new Date(Date.now() + (20 + i * 20) * 3_600_000).toISOString();
    await admin.from("offers").insert({ listing_id: listing.id, buyer_id: people.buyer, amount_cents: 28000, expires_at }).throwOnError();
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
    await admin.from("cars").delete().eq("owner_id", id).throwOnError();
    const deleted = await admin.auth.admin.deleteUser(id);
    if (deleted.error) throw deleted.error;
  }
  if (files.length) await admin.storage.from("listing-images").remove(files);
});

test("selling pictures: a new seller and a shop, at 390, 1024 and 1440, light and dark (6.3a)", async ({ browser }, testInfo) => {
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
      says: [
        /^4 parts for sale\.$/,
        /^1 part sold\.$/,
        /1 draft/,
        // The time left in words, with a number, never a dash.
        /^Answer these first: the oldest offer lapses in \d+ (hours?|minutes?|days?)\.$/,
        /2 offers waiting on you/,
        LONG,
      ],
      // Each thing waiting is its own link, the phrase itself (review finding 20).
      links: [/^2 offers waiting on you$/],
    },
  ];
  for (const shot of shots) {
    await test.step(shot.name, async () => {
      for (const theme of ["light", "dark"] as const) {
        for (const width of [390, 1024, 1440]) {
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
            // From 901px the head's buttons sit at the right, level with the
            // line under the sentence; on a phone, under it.
            const lede = await main.getByText("What needs you first").boundingBox();
            const button = await main.getByRole("link", { name: "Import a listing" }).boundingBox();
            if (width > 900) {
              expect(button!.x).toBeGreaterThan(lede!.x + lede!.width);
              expect(Math.abs(button!.y + button!.height - (lede!.y + lede!.height))).toBeLessThanOrEqual(8);
            } else {
              expect(button!.y).toBeGreaterThan(lede!.y + lede!.height);
            }
            // The fee is said once, in Sold. No second New listing: List a
            // part is in the menu.
            await expect(main.getByText("10% when it sells")).toHaveCount(1);
            // A part's row does not say how it ships (Neil, 26 December 2026).
            await expect(main.getByText(/\+ \$\d+ shipping|^Pickup only$/)).toHaveCount(0);
            await expect(main.getByText(/lapses in —/)).toHaveCount(0);
            await expect(main.getByRole("link", { name: /^new listing$/i })).toHaveCount(0);
            // No count is drawn as a large figure: under the page's own
            // sentence, nothing is larger than Needs you's lead statement
            // (32, then 40 wide).
            const largest = await main.evaluate((root) => {
              let px = 0;
              for (const el of root.querySelectorAll("*")) {
                if (el.closest("h1")) continue;
                const own = [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim());
                if (own) px = Math.max(px, parseFloat(getComputedStyle(el).fontSize));
              }
              return px;
            });
            expect(largest).toBeLessThanOrEqual(40);
            // Nothing pushes the page sideways.
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
            // The window is made as tall as the page and drawn as it is (a
            // full-page capture lays the page out again without its scripts).
            await page.setViewportSize({ width, height: Math.max(900, await page.evaluate(() => document.documentElement.scrollHeight)) });
            const file = `test-results/design/selling/${shot.name}-${width}-${theme}.png`;
            await takePicture(page, { path: file, animations: "disabled" });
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

test("the Selling sections on a phone: one row of chips, no counts; Offers pictured with offers waiting (7.2a)", async ({ browser }, testInfo) => {
  test.setTimeout(300_000);
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  const login = await browser.newContext({ baseURL });
  const signIn = await login.newPage();
  await signIn.goto("/login");
  await signIn.getByLabel(/email/i).fill(`selling-shop-${stamp}@example.test`);
  await signIn.getByLabel(/^password$/i).fill(password);
  await signIn.getByRole("button", { name: /log in|sign in/i }).click();
  await expect(signIn).not.toHaveURL(/\/login/);
  const storageState = await login.storageState();
  await login.close();

  for (const theme of ["light", "dark"] as const) {
    for (const width of [390, 1440]) {
      const context = await browser.newContext({ baseURL, viewport: { width, height: 900 }, storageState });
      try {
        if (theme === "dark") await context.addCookies([{ name: "ls-theme", value: "night", url: baseURL }]);
        const page = await context.newPage();
        await page.goto("/offers");
        if (theme === "dark") await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
        const sections = page.getByRole("navigation", { name: "Selling sections", exact: true });
        if (width <= 900) {
          // Five chips, Offers the one you are on, in one row, with no count
          // on any (the two waiting offers are said on the page).
          await expect(sections).toBeVisible();
          const chips = sections.getByRole("link");
          await expect(chips).toHaveCount(5);
          await expect(sections.getByRole("link", { name: "Offers", exact: true })).toHaveAttribute("aria-current", "page");
          await expect(sections).not.toContainText(/\d/);
          const tops = await chips.evaluateAll((links) => links.map((link) => Math.round(link.getBoundingClientRect().top)));
          expect(new Set(tops).size, "the chips are one row").toBe(1);
          expect(await page.evaluate(() => document.documentElement.scrollWidth), "the page doesn't scroll sideways").toBeLessThanOrEqual(width);
        } else {
          // Wide, the rail lists the same five and the strip stands down.
          await expect(sections).toBeHidden();
        }
        // Real rows: the two parts under offer.
        await expect(page.getByRole("main").getByText("KW V3 coilover kit").first()).toBeVisible();
        await page.setViewportSize({ width, height: Math.max(900, await page.evaluate(() => document.documentElement.scrollHeight)) });
        const file = `test-results/design/selling/offers-${width}-${theme}.png`;
        await takePicture(page, { path: file, animations: "disabled" });
        await testInfo.attach(`selling, offers, ${width}px, ${theme}`, { path: file, contentType: "image/png" });
      } finally {
        await context.close();
      }
    }
  }
});
