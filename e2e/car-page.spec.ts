import { expect, test, type Browser } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { assertIsolatedTestTarget } from "../tests/support/test-target";
import { assertAccessible } from "./accessibility";

/**
 * A car's own page (W-9, 6.2c). A visitor sees who built it, Save and Like
 * and no Follow, nothing drawn inside the photo, and three tabs: On the car,
 * Parts off it, Photos. Parts off it holds the parts for sale off it as the
 * Marketplace's cards, those sold, and what came off it and isn't listed.
 * Then axe on it, light and night, and pictures at 390 and 1440 for review
 * (kept in test-results/design/, attached, not compared).
 */
assertIsolatedTestTarget({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, projectRef: process.env.E2E_TEST_PROJECT_REF });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const stamp = Date.now();
const password = "car-page-fixture-only";
const people = { owner: "", visitor: "" };
const files: string[] = [];
const cars: Record<"built" | "bare", { id: string; slug: string }> = { built: { id: "", slug: "" }, bare: { id: "", slug: "" } };
const TITLE = "2019 Volkswagen Golf R";
const BARE = "1972 Datsun 240Z";

test.beforeAll(async () => {
  for (const who of ["owner", "visitor"] as const) {
    const made = await admin.auth.admin.createUser({ email: `car-page-${who}-${stamp}@example.test`, password, email_confirm: true });
    if (made.error) throw made.error;
    people[who] = made.data.user.id;
    await admin.from("profiles").update({ username: `carpage${who}${stamp}`, display_name: who === "owner" ? "Car Page Owner" : "Car Page Visitor" }).eq("id", made.data.user.id).throwOnError();
  }
  const car = async (key: "built" | "bare", fields: Record<string, unknown>) => {
    const slug = `car-page-${key}-${stamp}`;
    const row = await admin.from("cars").insert({ owner_id: people.owner, slug, is_public: true, ...fields }).select("id").single().throwOnError();
    cars[key] = { id: row.data.id, slug };
    return row.data.id;
  };
  const built = await car("built", {
    make: "Volkswagen",
    model: "Golf R",
    year: 2019,
    color: "Lapiz Blue",
    tags: ["mk7.5", "ea888"],
    about: "Daily driven, tracked twice a year. Stage two on pump fuel.",
  });
  await car("bare", { make: "Datsun", model: "240Z", year: 1972 });

  const { default: sharp } = await import("sharp");
  for (const [position, seed] of ["golf-r-1.jpg", "golf-r-2.jpg", "golf-r-3.jpg"].entries()) {
    const path = `${people.owner}/${built}/${position}.jpg`;
    const done = await admin.storage.from("car-images").upload(path, await sharp(`public/seed/${seed}`).jpeg().toBuffer(), { contentType: "image/jpeg", upsert: true });
    if (done.error) throw done.error;
    files.push(path);
    const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, "")}/storage/v1/object/public/car-images/${path}`;
    await admin.from("car_images").insert({ car_id: built, position, url }).throwOnError();
    if (position === 0) await admin.from("cars").update({ cover_image_url: url }).eq("id", built).throwOnError();
  }

  const part = (title: string, status: string, price: number) => ({
    seller_id: people.owner,
    source_car_id: built,
    title: `${title} ${stamp}`,
    category: "performance",
    price_cents: price,
    shipping_cents: 0,
    currency: "USD",
    status,
  });
  await admin
    .from("listings")
    .insert([part("Car page downpipe", "active", 32000), part("Car page intake", "active", 18000), part("Car page wheels", "sold", 90000)])
    .throwOnError();
  await admin
    .from("mod_items")
    .insert([
      { car_id: built, group_label: "Performance", brand: "APR", product: "Stage 2 tune", raw_text: "APR Stage 2 tune", position: 0, status: "installed" },
      { car_id: built, group_label: "Performance", brand: "Akrapovič", product: "Slip-on exhaust", raw_text: "Akrapovič Slip-on exhaust", position: 1, status: "installed" },
      { car_id: built, group_label: "Suspension", brand: "KW", product: "V3 coilovers", raw_text: "KW V3 coilovers", position: 2, status: "installed" },
      { car_id: built, group_label: "Wheels & Tires", brand: "Volkswagen", product: "Pretoria wheels", raw_text: "Volkswagen Pretoria wheels", position: 3, status: "removed", removed_at: new Date().toISOString() },
    ])
    .throwOnError();
});

test.afterAll(async () => {
  for (const id of Object.values(people)) {
    if (!id) continue;
    await admin.from("likes").delete().eq("user_id", id).throwOnError();
    await admin.from("listings").delete().eq("seller_id", id).throwOnError();
    await admin.from("cars").delete().eq("owner_id", id).throwOnError();
    const deleted = await admin.auth.admin.deleteUser(id);
    if (deleted.error) throw deleted.error;
  }
  if (files.length) await admin.storage.from("car-images").remove(files);
});

type Session = Awaited<ReturnType<import("@playwright/test").BrowserContext["storageState"]>>;
const sessions: Partial<Record<"owner" | "visitor", Session>> = {};
/** Each member signs in once; every later page reuses the session. */
async function session(browser: Browser, baseURL: string, who: "owner" | "visitor") {
  if (sessions[who]) return sessions[who];
  const context = await browser.newContext({ baseURL });
  try {
    const page = await context.newPage();
    await page.goto("/login");
    await page.getByLabel(/email/i).fill(`car-page-${who}-${stamp}@example.test`);
    await page.getByLabel(/^password$/i).fill(password);
    await page.getByRole("button", { name: /log in|sign in/i }).click();
    await expect(page).not.toHaveURL(/\/login/);
    sessions[who] = await context.storageState();
    return sessions[who];
  } finally {
    await context.close();
  }
}

test("a visitor sees who built it, Save and Like, no Follow, and the three tabs (W-9)", async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 }, storageState: await session(browser, baseURL, "visitor") });
  try {
    const page = await context.newPage();
    await page.goto(`/cars/${cars.built.slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(TITLE);

    // Who built it, linked to them; a car is never followed (P-10).
    await expect(page.getByRole("link", { name: /Built by Car Page Owner/ })).toHaveAttribute("href", `/u/carpageowner${stamp}`);
    await expect(page.getByRole("button", { name: /^Follow/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Save\b/ })).toBeVisible();
    // Nothing is drawn inside the photo: the photo's box holds the photo.
    const photo = page.getByTestId("car-photo");
    await expect(photo.locator("a, button")).toHaveCount(0);
    await expect(photo).toHaveText("");
    // The facts leave nothing out but zeros.
    await expect(page.getByText("3 mods on it")).toBeVisible();
    await expect(page.getByText("2 parts off it for sale")).toBeVisible();
    await expect(page.getByText("3 photos")).toBeVisible();

    // Like: pressed, stored, and kept after a reload.
    const like = page.getByRole("button", { name: `Like ${TITLE}` });
    await expect(like).toHaveAttribute("aria-pressed", "false");
    await like.click();
    await expect(like).toHaveAttribute("aria-pressed", "true");
    await expect
      .poll(async () => (await admin.from("likes").select("target_id").eq("user_id", people.visitor).eq("target_type", "car").eq("target_id", cars.built.id)).data?.length ?? 0)
      .toBe(1);
    await page.reload();
    await expect(page.getByRole("button", { name: `Like ${TITLE}` })).toHaveAttribute("aria-pressed", "true");

    // The three tabs, by the drawing's names.
    const tabs = page.getByRole("tablist", { name: /build sections$/ }).getByRole("tab");
    await expect(tabs).toHaveText(["On the car", "Parts off it", "Photos"]);

    // On the car: the owner's words, and the mods by group, the brand first.
    const onTheCar = page.getByRole("tabpanel");
    await expect(onTheCar.getByText("Daily driven, tracked twice a year.", { exact: false })).toBeVisible();
    await expect(onTheCar.getByRole("region", { name: "Suspension" }).getByText("KW V3 coilovers")).toBeVisible();
    await expect(onTheCar.getByText("Pretoria wheels")).toHaveCount(0);

    // Parts off it: the cards for sale, then sold, then what came off unlisted.
    await page.getByRole("tab", { name: "Parts off it" }).click();
    await expect(page).toHaveURL(/[?&]view=forsale/);
    const forSale = page.getByRole("list", { name: "For sale", exact: true }).getByRole("listitem");
    await expect(forSale).toHaveCount(2);
    await expect(page.getByRole("list", { name: "Sold", exact: true }).getByRole("listitem")).toHaveCount(1);
    await expect(page.getByText(`Car page wheels ${stamp}`)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Taken off, not listed" })).toBeVisible();
    await expect(page.getByText("Pretoria wheels")).toBeVisible();

    await page.getByRole("tab", { name: "Photos" }).click();
    await expect(page).toHaveURL(/[?&]view=gallery/);
    // Every photo is a tile; a tap opens the larger view.
    const tiles = page.getByRole("list", { name: "Photos", exact: true }).getByRole("button");
    await expect(tiles).toHaveCount(3);
    await tiles.first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // The foot: report it, and the builder's shop.
    await expect(page.getByRole("button", { name: "Report this car" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Car's shop →" })).toHaveAttribute("href", `/u/carpageowner${stamp}?view=parts`);
  } finally {
    await context.close();
  }
});

test("the owner sees List a part off it and Manage, not Save or Like, and the way back to the Garage (W-9)", async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 }, storageState: await session(browser, baseURL, "owner") });
  try {
    const page = await context.newPage();
    await page.goto(`/cars/${cars.built.slug}`);
    await expect(page.getByText("Your car", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "List a part off it" })).toHaveAttribute("href", `/sell?car=${cars.built.id}`);
    // Manage opens the Garage's view of the car, as the Garage card's does.
    await expect(page.getByRole("link", { name: "Manage", exact: true })).toHaveAttribute("href", `/garage?car=${cars.built.id}`);
    // Said once: Manage opens the Garage, so there is no second way there at the foot.
    await expect(page.locator('main a[href="/garage"]')).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Save\b/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Like / })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Report this car" })).toHaveCount(0);
  } finally {
    await context.close();
  }
});

for (const theme of ["light", "night"] as const) {
  test(`axe (${theme}): a car's page`, async ({ page, baseURL }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    if (theme === "night") await page.context().addCookies([{ name: "ls-theme", value: "night", url: baseURL ?? "http://localhost:3000" }]);
    await page.goto(`/cars/${cars.built.slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(TITLE);
    await page.waitForLoadState("networkidle");
    await assertAccessible(page, `/cars/[slug] (${theme})`);
    await page.getByRole("tab", { name: "Parts off it" }).click();
    await expect(page.getByRole("list", { name: "For sale", exact: true })).toBeVisible();
    await assertAccessible(page, `/cars/[slug]?view=forsale (${theme})`);
  });
}

test("car page pictures: a visitor and the owner, a car with no photo, at 390 and 1440, light and dark (6.2c)", async ({ browser }, testInfo) => {
  test.setTimeout(600_000);
  const failures: string[] = [];
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  type Shot = { name: string; as: "owner" | "visitor" | null; path: () => string; title: string; photos: number };
  const shots: Shot[] = [
    { name: "visitor", as: "visitor", path: () => `/cars/${cars.built.slug}`, title: TITLE, photos: 1 },
    { name: "visitor-parts-off-it", as: "visitor", path: () => `/cars/${cars.built.slug}?view=forsale`, title: TITLE, photos: 1 },
    { name: "visitor-photos", as: "visitor", path: () => `/cars/${cars.built.slug}?view=gallery`, title: TITLE, photos: 3 },
    { name: "owner", as: "owner", path: () => `/cars/${cars.built.slug}`, title: TITLE, photos: 1 },
    { name: "signed-out-no-photo", as: null, path: () => `/cars/${cars.bare.slug}`, title: BARE, photos: 0 },
  ];
  for (const shot of shots) {
    await test.step(shot.name, async () => {
      for (const theme of ["light", "dark"] as const) {
        for (const width of [390, 1440]) {
          let context;
          try {
            context = await browser.newContext({
              baseURL,
              viewport: { width, height: 900 },
              ...(shot.as ? { storageState: await session(browser, baseURL, shot.as) } : {}),
            });
            if (theme === "dark") await context.addCookies([{ name: "ls-theme", value: "night", url: baseURL }]);
            const page = await context.newPage();
            await page.goto(shot.path());
            await expect(page.getByRole("heading", { level: 1 })).toHaveText(shot.title);
            if (theme === "dark") await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
            else await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
            // The window as tall as the page, drawn as it is: a full-page
            // capture slides the main column under the fixed rail. It is made
            // tall first, so a lazy photo below the fold is asked to load
            // before anything waits on it.
            await page.setViewportSize({ width, height: await page.evaluate(() => document.documentElement.scrollHeight) });
            if (shot.photos) {
              await expect
                .poll(() => page.locator("main img").evaluateAll((imgs) => imgs.filter((img) => (img as HTMLImageElement).naturalWidth > 0).length), { timeout: 15_000 })
                .toBeGreaterThanOrEqual(shot.photos);
            }
            // decode() on a photo never asked to load waits for ever: 10s at most.
            await page
              .locator("main img")
              .evaluateAll((imgs) =>
                Promise.race([
                  Promise.all(imgs.map((img) => (img as HTMLImageElement).decode().catch(() => null))),
                  new Promise((resolve) => setTimeout(resolve, 10_000)),
                ]),
              );
            if (shot.name === "visitor-photos") {
              // No photo tile is wider than 4:3: a wide photo at 4:3, a
              // square or upright one square.
              const sizes = await page
                .getByRole("list", { name: "Photos", exact: true })
                .getByRole("button")
                .evaluateAll((tiles) => tiles.map((tile) => tile.getBoundingClientRect()).map((box) => ({ w: box.width, h: box.height })));
              expect(sizes).toHaveLength(shot.photos);
              for (const { w, h } of sizes) expect(w / h, `a photo tile ${Math.round(w)}×${Math.round(h)}`).toBeLessThanOrEqual(1.34);
            }
            const file = `test-results/design/car-page/${shot.name}-${width}-${theme}.png`;
            await page.screenshot({ path: file, animations: "disabled" });
            await testInfo.attach(`car page, ${shot.name}, ${width}px, ${theme}`, { path: file, contentType: "image/png" });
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
