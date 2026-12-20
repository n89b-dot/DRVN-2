import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { assertIsolatedTestTarget } from "../tests/support/test-target";
import { takePicture } from "./take-picture";

/**
 * Pictures of the Garage for review (6.2b), the 6.1 way: each state is made,
 * then drawn at 390 and 1440, light and dark, and kept with the run
 * (test-results/design/ is uploaded with the part's artifact) and attached to
 * the test. Not compared. Each member signs in once and every picture reuses
 * the session. A state that fails does not stop the rest: the failures are
 * reported together at the end.
 *
 *   - the Garage with one car, which the catalogue knows and a part is
 *     listed for
 *   - the Garage with four cars: photos and none, the long name, a car the
 *     catalogue doesn't know
 *   - Manage on the long name with no photo, and on a car with photos
 */
assertIsolatedTestTarget({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, projectRef: process.env.E2E_TEST_PROJECT_REF });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const stamp = Date.now();
const password = "garage-pictures-fixture-only";
const people = { one: "", many: "", seller: "" };
const createdMakes: number[] = [];
const createdModels: number[] = [];
const files: [string, string][] = [];
const cars: Record<string, string> = {};

async function identity(make: string, model: string) {
  const knownMake = await admin.from("catalog_makes").select("id").eq("name", make).maybeSingle().throwOnError();
  const makeId = knownMake.data?.id ?? (await admin.from("catalog_makes").insert({ name: make }).select("id").single().throwOnError()).data.id;
  if (!knownMake.data) createdMakes.push(makeId);
  const knownModel = await admin.from("catalog_models").select("id").eq("make_id", makeId).eq("name", model).maybeSingle().throwOnError();
  const modelId = knownModel.data?.id ?? (await admin.from("catalog_models").insert({ make_id: makeId, name: model }).select("id").single().throwOnError()).data.id;
  if (!knownModel.data) createdModels.push(modelId);
  return { make, model, catalog_make_id: makeId, catalog_model_id: modelId };
}

test.beforeAll(async () => {
  for (const who of ["one", "many", "seller"] as const) {
    const made = await admin.auth.admin.createUser({ email: `garage-${who}-${stamp}@example.test`, password, email_confirm: true });
    if (made.error) throw made.error;
    people[who] = made.data.user.id;
    await admin.from("profiles").update({ username: `garage${who}${stamp}`, display_name: `Garage ${who}` }).eq("id", made.data.user.id).throwOnError();
  }
  const { default: sharp } = await import("sharp");
  const photo = async (owner: string, carId: string, seed: string, position: number) => {
    const path = `${owner}/${carId}/${position}.jpg`;
    const done = await admin.storage.from("car-images").upload(path, await sharp(`public/seed/${seed}`).jpeg().toBuffer(), { contentType: "image/jpeg", upsert: true });
    if (done.error) throw done.error;
    files.push(["car-images", path]);
    const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, "")}/storage/v1/object/public/car-images/${path}`;
    await admin.from("car_images").insert({ car_id: carId, position, url }).throwOnError();
    if (position === 0) await admin.from("cars").update({ cover_image_url: url }).eq("id", carId).throwOnError();
  };
  const car = async (key: string, owner: string, fields: Record<string, unknown>, created: number) => {
    const row = await admin
      .from("cars")
      .insert({ owner_id: owner, slug: `garage-pictures-${key}-${stamp}`, is_public: true, created_at: new Date(Date.UTC(2026, 0, created)).toISOString(), ...fields })
      .select("id")
      .single()
      .throwOnError();
    cars[key] = row.data.id;
    return row.data.id;
  };
  const golf = await identity("Volkswagen", "Golf R");
  // The long name Home's pictures use, on a card and on Manage.
  const giulia = await identity("Alfa Romeo", "Giulia Quadrifoglio Verde Carbon Ceramic Edition");

  // One car the catalogue knows, and a part another seller lists for it.
  await photo(people.one, await car("one", people.one, { ...golf, year: 2019, color: "Lapiz Blue", tags: ["mk7.5"] }, 1), "golf-r-1.jpg", 0);
  const part = await admin
    .from("listings")
    .insert({ seller_id: people.seller, title: `Garage pictures ${stamp} Golf R downpipe`, category: "performance", price_cents: 32000, shipping_cents: 0, shipping_mode: "flat", allows_collection: false, condition: "used", status: "active", currency: "USD" })
    .select("id")
    .single()
    .throwOnError();
  await admin.from("listing_fitments").insert({ listing_id: part.data.id, make: golf.make, model: golf.model, year_start: 2017, year_end: 2021 }).throwOnError();

  // Four cars: the main one with photos, the long name with none, a car
  // typed by hand the catalogue doesn't know, and another with a photo.
  const main = await car("main", people.many, { ...golf, year: 2019, color: "Lapiz Blue", tags: ["mk7.5", "ea888"] }, 1);
  await photo(people.many, main, "golf-r-1.jpg", 0);
  await photo(people.many, main, "golf-r-2.jpg", 1);
  await photo(people.many, main, "golf-r-3.jpg", 2);
  await car("long", people.many, { ...giulia, year: 2019 }, 2);
  await photo(people.many, await car("typed", people.many, { make: "Toyota", model: "MR2 Turbo hand built", year: 1991 }, 3), "mr2-1.jpg", 0);
  await car("bare", people.many, { make: "Datsun", model: "240Z", year: 1972 }, 4);
  await admin.from("profiles").update({ main_car_id: main }).eq("id", people.many).throwOnError();
});

test.afterAll(async () => {
  for (const id of Object.values(people)) {
    if (!id) continue;
    await admin.from("listings").delete().eq("seller_id", id).throwOnError();
    await admin.from("cars").delete().eq("owner_id", id).throwOnError();
    const deleted = await admin.auth.admin.deleteUser(id);
    if (deleted.error) throw deleted.error;
  }
  for (const [bucket, path] of files) await admin.storage.from(bucket).remove([path]);
  if (createdModels.length) await admin.from("catalog_models").delete().in("id", createdModels).throwOnError();
  if (createdMakes.length) await admin.from("catalog_makes").delete().in("id", createdMakes).throwOnError();
});

test("garage pictures: one car and many, Manage with and without a photo, at 390 and 1440, light and dark (6.2b)", async ({ browser }, testInfo) => {
  test.setTimeout(600_000);
  const failures: string[] = [];
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  type Session = Awaited<ReturnType<import("@playwright/test").BrowserContext["storageState"]>>;
  const sessions: Partial<Record<"one" | "many", Session>> = {};
  const session = async (who: "one" | "many") => {
    if (sessions[who]) return sessions[who];
    const context = await browser.newContext({ baseURL });
    try {
      const page = await context.newPage();
      await page.goto("/login");
      await page.getByLabel(/email/i).fill(`garage-${who}-${stamp}@example.test`);
      await page.getByLabel(/^password$/i).fill(password);
      await page.getByRole("button", { name: /log in|sign in/i }).click();
      await expect(page).not.toHaveURL(/\/login/);
      sessions[who] = await context.storageState();
      return sessions[who];
    } finally {
      await context.close();
    }
  };
  type Shot = { name: string; as: "one" | "many"; path: () => string; title: string; check?: string; photos: number };
  const shots: Shot[] = [
    { name: "garage-one-car", as: "one", path: () => "/garage", title: "Your cars, and the parts for them.", check: "1 part listed for it", photos: 1 },
    { name: "garage-four-cars", as: "many", path: () => "/garage", title: "Your cars, and the parts for them.", check: "in DRVN's list of cars", photos: 2 },
    { name: "manage-long-name-no-photo", as: "many", path: () => `/garage?car=${cars.long}`, title: "2019 Alfa Romeo Giulia Quadrifoglio Verde Carbon Ceramic Edition", photos: 0 },
    { name: "manage-photos", as: "many", path: () => `/garage?car=${cars.main}`, title: "2019 Volkswagen Golf R", photos: 1 },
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
            await page.goto(shot.path());
            await expect(page.getByRole("heading", { level: 1 })).toHaveText(shot.title);
            if (theme === "dark") await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
            else await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");
            if (shot.check) await expect(page.getByText(shot.check).first()).toBeVisible();
            // Nothing pushes the page sideways.
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
            // The window is made as tall as the page and drawn as it is: a
            // full-page capture slides the main column under the fixed rail
            // in the picture only (seen on Manage at 1440). It is made tall
            // first, so a lazy photo below the fold is asked to load before
            // anything waits on it.
            await page.setViewportSize({ width, height: await page.evaluate(() => document.documentElement.scrollHeight) });
            // The photos the state made have loaded: a photo that fails draws
            // the no-photo mark too, so the count of loaded ones is checked.
            if (shot.photos) {
              await expect
                .poll(() => page.locator("main img").evaluateAll((imgs) => imgs.filter((img) => (img as HTMLImageElement).naturalWidth > 0).length), { timeout: 15_000 })
                .toBeGreaterThanOrEqual(shot.photos);
            }
            // Every photo that loads is decoded before the picture, but no
            // longer than 10s: decode() on a photo that is never asked to
            // load waits for ever, and one did, on Manage.
            await page
              .locator("main img")
              .evaluateAll((imgs) =>
                Promise.race([
                  Promise.all(imgs.map((img) => (img as HTMLImageElement).decode().catch(() => null))),
                  new Promise((resolve) => setTimeout(resolve, 10_000)),
                ]),
              );
            const file = `test-results/design/garage/${shot.name}-${width}-${theme}.png`;
            await takePicture(page, { path: file, animations: "disabled" });
            await testInfo.attach(`garage, ${shot.name}, ${width}px, ${theme}`, { path: file, contentType: "image/png" });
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
