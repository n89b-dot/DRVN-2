import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { cleanupFixtureUser, fixtureAdmin } from "./fixtures";
import { takePicture } from "./take-picture";

/**
 * Pictures of Edit a listing and Edit a car for review (7.2c), at 390 and
 * 1440, light and dark, kept with the run (test-results/design/edit/).
 *
 * One seller with a live listing that has an offer, off one of their cars;
 * a draft nobody has made an offer on, just saved; a sold one with its
 * order; and one DRVN removed. Two cars: one with photos, a long name and
 * lines on it, the seller's main car; and one with no photo, a very long
 * name, nothing on it and DRVN's hold.
 */
const admin = fixtureAdmin();
const stamp = Date.now();
const password = `Edit-pictures-${randomUUID()}!`;
const users = { seller: "", buyer: "" };
const email = (who: string) => `e2e-edit-pictures-${who}-${stamp}@drvn.test`;
const files: [string, string][] = [];
const ids: Record<string, string> = {};
const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const base = () => process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, "");

async function upload(bucket: "listing-images" | "car-images", path: string, seed: string): Promise<string> {
  const { default: sharp } = await import("sharp");
  const bytes = await sharp(`public/seed/${seed}`).resize({ width: 1200, withoutEnlargement: true }).jpeg().toBuffer();
  const put = await admin.storage.from(bucket).upload(path, bytes, { contentType: "image/jpeg", upsert: true });
  if (put.error) throw put.error;
  files.push([bucket, path]);
  return `${base()}/storage/v1/object/public/${bucket}/${path}`;
}

test.beforeAll(async () => {
  if (process.env.E2E_TEST_PROJECT_REF !== "local-drvn-remediation") return;
  for (const who of ["seller", "buyer"] as const) {
    const made = await admin.auth.admin.createUser({ email: email(who), password, email_confirm: true });
    if (made.error) throw made.error;
    users[who] = made.data.user.id;
  }
  await admin.from("profiles").update({ username: `editpics${stamp}`, display_name: "Marisol Vega" }).eq("id", users.seller).throwOnError();
  await admin.from("profiles").update({ username: `editbuyer${stamp}`, display_name: "Lena Park" }).eq("id", users.buyer).throwOnError();

  // The cars.
  const m3 = await admin
    .from("cars")
    .insert({ owner_id: users.seller, slug: `edit-pictures-m3-${stamp}`, make: "BMW", model: "M3 Coupé Competition Package", year: 2003, color: "Phoenix Yellow", tags: ["Track car", "Daily"], about: "Bought in 2019 with 61k miles. Track days at Laguna Seca and Thunderhill.", is_public: true })
    .select("id")
    .single()
    .throwOnError();
  ids.car = m3.data.id;
  for (const [position, seed] of ["golf-r-1.jpg", "golf-r-2.jpg", "golf-r-3.jpg"].entries()) {
    const url = await upload("car-images", `${users.seller}/${ids.car}/${position}.jpg`, seed);
    await admin.from("car_images").insert({ car_id: ids.car, position, url }).throwOnError();
    if (position === 0) await admin.from("cars").update({ cover_image_url: url }).eq("id", ids.car).throwOnError();
  }
  // Every row names the same keys: PostgREST writes null, not the default, for one a row leaves out.
  await admin
    .from("mod_items")
    .insert([
      { car_id: ids.car, position: 0, group_label: "Suspension", brand: "Öhlins", product: "Road & Track coilovers", part_number: "BMR MI00", raw_text: "Öhlins Road & Track coilovers", status: "installed", removed_at: null },
      { car_id: ids.car, position: 1, group_label: "Exhaust", brand: "Akrapovič", product: "Evolution line, titanium", part_number: "S-BM/T/2H", raw_text: "Akrapovič Evolution line, titanium", status: "installed", removed_at: null },
      { car_id: ids.car, position: 2, group_label: "Interior", brand: "Recaro", product: "Pole Position, driver side", part_number: null, raw_text: "Recaro Pole Position, driver side", status: "installed", removed_at: null },
      { car_id: ids.car, position: 3, group_label: "Exhaust", brand: "BMW", product: "Stock mufflers", part_number: null, raw_text: "BMW Stock mufflers", status: "removed", removed_at: ago(40) },
    ])
    .throwOnError();
  await admin.from("profiles").update({ main_car_id: ids.car }).eq("id", users.seller).throwOnError();

  const held = await admin
    .from("cars")
    .insert({ owner_id: users.seller, slug: `edit-pictures-e55-${stamp}`, make: "Mercedes-Benz", model: "E 55 AMG Estate 4MATIC with the Designo Edition package", year: 2004, tags: [], is_public: false })
    .select("id")
    .single()
    .throwOnError();
  ids.held = held.data.id;
  await admin.from("car_moderation_holds").insert({ car_id: ids.held, reason: "the photos show a number plate" }).throwOnError();

  // The listings.
  const listing = async (key: string, title: string, status: string, cents: number, seed: string | null, extra: Record<string, unknown> = {}) => {
    const row = await admin
      .from("listings")
      .insert({ seller_id: users.seller, title, category: "wheels-tires", condition: "used", price_cents: cents, shipping_cents: 2500, currency: "USD", status: "draft", ...extra })
      .select("id")
      .single()
      .throwOnError();
    ids[key] = row.data.id;
    if (seed) {
      const url = await upload("listing-images", `${users.seller}/edit-pictures-${stamp}-${key}.jpg`, seed);
      await admin.from("listing_images").insert({ listing_id: row.data.id, url, position: 0 }).throwOnError();
    }
    if (status !== "draft") await admin.from("listings").update({ status }).eq("id", row.data.id).throwOnError();
    return row.data.id;
  };
  await listing("live", "992 GT3 centre-lock wheels with Michelin Cup 2, set of four", "active", 740000, "part-wheels-upright.jpg", { source_car_id: ids.car });
  await admin.from("offers").insert({ listing_id: ids.live, buyer_id: users.buyer, amount_cents: 690000, expires_at: new Date(Date.now() + 21 * 3_600_000).toISOString() }).throwOnError();
  await listing("draft", "Garrett GT2871R turbo, 40k km, shaft play in spec", "draft", 74000, "part-exhaust.jpg");
  await listing("sold", "E46 M3 front sport seats, black leather, pair", "active", 130000, "part-wheels.jpg");
  await admin.from("listings").update({ status: "sold" }).eq("id", ids.sold).throwOnError();
  const order = await admin
    .from("orders")
    .insert({ buyer_id: users.buyer, seller_id: users.seller, subtotal_cents: 130000, shipping_cents: 0, platform_fee_cents: 13000, total_cents: 130000, currency: "USD", status: "delivered", shipped_at: ago(13), delivered_at: ago(10) })
    .select("id")
    .single()
    .throwOnError();
  await admin.from("order_items").insert({ order_id: order.data.id, listing_id: ids.sold, title: "E46 M3 front sport seats, black leather, pair", price_cents: 130000, shipping_cents: 0 }).throwOnError();
  await listing("removed", "Set of four BBS centre caps, gold, 70 mm", "active", 14000, null);
  await admin.from("listings").update({ status: "removed", removed_at: ago(2), removed_reason: "Replica parts are not allowed" }).eq("id", ids.removed).throwOnError();
});

test.afterAll(async () => {
  for (const [bucket, path] of files) await admin.storage.from(bucket).remove([path]);
  for (const id of Object.values(users)) if (id) await cleanupFixtureUser(id);
});

type Shot = { name: string; path: () => string; h1: RegExp; then: (page: Page) => Promise<void> };

const SHOTS: Shot[] = [
  {
    name: "listing-edit",
    path: () => `/listings/${ids.live}/edit`,
    h1: /^992 GT3 centre-lock wheels/,
    then: async (page) => {
      const main = page.getByRole("main");
      await expect(main.getByText("Live", { exact: true })).toBeVisible();
      await expect(main.getByText("on the market · off your 2003 BMW M3 Coupé Competition Package")).toBeVisible();
      const down = page.getByRole("region", { name: "Take it down" });
      await expect(down.getByRole("button", { name: "Withdraw it" })).toBeVisible();
      const bar = page.getByTestId("action-footer");
      await expect(bar.getByRole("button", { name: "Save changes" })).toBeVisible();
      await expect(bar.getByRole("button", { name: "Save draft" })).toHaveCount(0);
      await expect(bar).toContainText("Changes show on the market as soon as you save.");
    },
  },
  {
    name: "listing-edit-draft",
    path: () => `/listings/${ids.draft}/edit?saved=draft`,
    h1: /^Garrett GT2871R turbo/,
    then: async (page) => {
      await expect(page.getByText("Draft saved")).toBeVisible();
      const remove = page.getByRole("region", { name: "Remove it" });
      await expect(remove.getByRole("button", { name: "Delete this draft" })).toBeVisible();
      const bar = page.getByTestId("action-footer");
      await expect(bar.getByRole("button", { name: "Publish" })).toBeVisible();
      await expect(bar.getByRole("button", { name: "Save draft" })).toBeVisible();
      await expect(bar).toContainText("Saving keeps it a draft. Publishing puts it on the market.");
    },
  },
  {
    name: "listing-edit-sold",
    path: () => `/listings/${ids.sold}/edit`,
    h1: /^E46 M3 front sport seats/,
    then: async (page) => {
      const main = page.getByRole("main");
      await expect(main.getByText(/A sold listing can't be edited/)).toBeVisible();
      await expect(main.getByRole("link", { name: "List another part" })).toHaveAttribute("href", "/sell");
      await expect(main.getByRole("link", { name: "See the order" })).toBeVisible();
      await expect(page.locator("#sell-title")).toHaveCount(0);
    },
  },
  {
    name: "listing-edit-removed",
    path: () => `/listings/${ids.removed}/edit`,
    h1: /^Set of four BBS centre caps/,
    then: async (page) => {
      const main = page.getByRole("main");
      await expect(main.getByText("Removed by DRVN", { exact: true })).toBeVisible();
      await expect(main.getByText(/so it can't be edited or relisted/)).toBeVisible();
      await expect(main.getByRole("link", { name: "Read the notice" })).toBeVisible();
      // Locked: no form, no Save.
      await expect(page.locator("#sell-title")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Save changes" })).toHaveCount(0);
    },
  },
  {
    name: "car-edit",
    path: () => `/garage/${ids.car}/edit`,
    h1: /^Manage$/,
    then: async (page) => {
      const main = page.getByRole("main");
      await expect(main.getByRole("heading", { level: 2, name: "2003 BMW M3 Coupé Competition Package" })).toBeVisible();
      await expect(main.getByText("Your main car", { exact: true })).toBeVisible();
      await expect(page.getByRole("region", { name: "What's on it" }).getByTestId("mod-line")).toHaveCount(3);
      // One Save for the details and the lines.
      await expect(page.getByRole("button", { name: "Save changes" })).toHaveCount(1);
      await expect(page.getByRole("button", { name: "Save the build" })).toHaveCount(0);
      await expect(page.getByRole("switch", { name: /My main car/ })).toBeChecked();
    },
  },
  {
    name: "car-edit-nophoto",
    path: () => `/garage/${ids.held}/edit`,
    h1: /^Manage$/,
    then: async (page) => {
      // The alert's own heading: the Public switch's hint says it too.
      await expect(page.getByTestId("alert").getByRole("heading", { name: "DRVN has hidden this car" })).toBeVisible();
      await expect(page.getByRole("main").getByText("Hidden by DRVN", { exact: true })).toBeVisible();
      const pub = page.getByRole("switch", { name: /^Public/ });
      await expect(pub).not.toBeChecked();
      await expect(pub).toBeDisabled();
    },
  },
];

/** A picture's failure with what it looked for and what it found, not only
 *  Playwright's first line. */
function failure(error: unknown): string {
  // Playwright colours its messages; the colour codes go.
  const lines = (error instanceof Error ? error.message : String(error)).replace(/\u001b\[[0-9;]*m/g, "").split("\n");
  const looked = lines.find((line) => /^\s*Locator:/.test(line))?.trim();
  const got = lines.find((line) => /^\s*(Received|Error):/.test(line) && line !== lines[0])?.trim();
  return [lines[0], looked, got].filter(Boolean).join(" · ");
}

test("edit pictures: Edit a listing in four states and Edit a car with and without a photo, at 390 and 1440, light and dark (7.2c)", async ({ browser }, testInfo) => {
  test.skip(process.env.E2E_TEST_PROJECT_REF !== "local-drvn-remediation", "Order fixtures are restricted to the isolated local stack");
  test.setTimeout(900_000);
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";

  const login = await browser.newContext({ baseURL });
  const signIn = await login.newPage();
  await signIn.goto("/login");
  await signIn.getByLabel(/^email$/i).fill(email("seller"));
  await signIn.getByLabel(/^password$/i).fill(password);
  await signIn.getByRole("button", { name: /log in|sign in/i }).click();
  await expect(signIn).not.toHaveURL(/\/login/);
  const state: Awaited<ReturnType<BrowserContext["storageState"]>> = await login.storageState();
  await login.close();

  const failures: string[] = [];
  for (const shot of SHOTS) {
    for (const theme of ["light", "dark"] as const) {
      for (const width of [390, 1440]) {
        const context = await browser.newContext({ baseURL, viewport: { width, height: 900 }, storageState: state });
        try {
          if (theme === "dark") await context.addCookies([{ name: "ls-theme", value: "night", url: baseURL }]);
          const page = await context.newPage();
          await page.goto(shot.path());
          if (theme === "dark") await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
          const main = page.getByRole("main");
          await expect(main.getByRole("heading", { level: 1 })).toHaveCount(1);
          await expect(main.getByRole("heading", { level: 1 })).toHaveText(shot.h1);
          await shot.then(page);
          expect(await page.evaluate(() => document.documentElement.scrollWidth), "the page doesn't scroll sideways").toBeLessThanOrEqual(width);
          await page.setViewportSize({ width, height: Math.max(900, await page.evaluate(() => document.documentElement.scrollHeight)) });
          const file = `test-results/design/edit/${shot.name}-${width}-${theme}.png`;
          await takePicture(page, { path: file, animations: "disabled" });
          await testInfo.attach(`${shot.name}, ${width}px, ${theme}`, { path: file, contentType: "image/png" });
        } catch (error) {
          failures.push(`${shot.name} at ${width}px, ${theme}: ${failure(error)}`);
        } finally {
          await context.close();
        }
      }
    }
  }
  expect(failures, failures.join("\n")).toEqual([]);
});
