import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { cleanupFixtureUser, fixtureAdmin } from "./fixtures";
import { takePicture } from "./take-picture";

/**
 * Pictures of Saved for review (7.2d), at 390 and 1440, light and dark,
 * kept with the run (test-results/design/saved/).
 *
 * One member who keeps an eye on a lot: six saved parts (one sold), two
 * saves of parts nobody can see any more, two searches (one switched on),
 * two saved cars, and two sellers followed (one a shop). One who has only a
 * search, so the Parts block says it is empty in a line. And one with
 * nothing at all.
 */
const admin = fixtureAdmin();
const stamp = Date.now();
const password = `Saved-pictures-${randomUUID()}!`;
const users = { keeper: "", searcher: "", nobody: "", seller: "", shop: "" };
const email = (who: string) => `e2e-saved-pictures-${who}-${stamp}@drvn.test`;
const files: [string, string][] = [];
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
  for (const who of Object.keys(users) as (keyof typeof users)[]) {
    const made = await admin.auth.admin.createUser({ email: email(who), password, email_confirm: true });
    if (made.error) throw made.error;
    users[who] = made.data.user.id;
  }
  const names: Record<keyof typeof users, [string, string]> = {
    keeper: ["savekeep", "Marisol Vega"],
    searcher: ["savesearch", "Tommy Reyes"],
    nobody: ["savenone", "Kaito Mori"],
    seller: ["lenatts", "Lena Park"],
    shop: ["kumarisgarage", "Kumari Silva"],
  };
  for (const [who, [handle, name]] of Object.entries(names)) {
    await admin.from("profiles").update({ username: `${handle}${stamp}`, display_name: name, ...(who === "shop" ? { profile_type: "shop" } : {}) }).eq("id", users[who as keyof typeof users]).throwOnError();
  }

  // The parts, newest saved first as the page shows them.
  const parts: [string, number, string, string][] = [
    ["Akrapovič Evolution titanium exhaust for the Huracán Performante, with the carbon tips", 890000, "part-exhaust.jpg", "active"],
    ["Porsche 992 GT3 full bucket seats, carbon, pair", 590000, "part-wheels-upright.jpg", "active"],
    ["Big brake kit, 355 mm rotors, 4-pot calipers", 189000, "part-wheels.jpg", "sold"],
    ["KW Variant 2 coilovers", 110000, "part-wheels.jpg", "active"],
    ["Huracán Performante forged carbon rear wing", 620000, "part-exhaust.jpg", "active"],
    ["Sabelt bucket seat, driver side", 42000, "part-wheels-upright.jpg", "active"],
  ];
  const saves: { user_id: string; target_type: string; target_id: string; created_at: string }[] = [];
  let minute = 0;
  for (const [i, [title, cents, seed, status]] of parts.entries()) {
    const row = await admin
      .from("listings")
      .insert({ seller_id: users.seller, title, category: "performance", condition: "used", price_cents: cents, shipping_cents: 2500, currency: "USD", status: "draft" })
      .select("id")
      .single()
      .throwOnError();
    const url = await upload("listing-images", `${users.seller}/saved-pictures-${stamp}-${i}.jpg`, seed);
    await admin.from("listing_images").insert({ listing_id: row.data.id, url, position: 0 }).throwOnError();
    await admin.from("listings").update({ status: "active" }).eq("id", row.data.id).throwOnError();
    if (status === "sold") await admin.from("listings").update({ status: "sold" }).eq("id", row.data.id).throwOnError();
    saves.push({ user_id: users.keeper, target_type: "listing", target_id: row.data.id, created_at: new Date(Date.now() - (minute += 60) * 60_000).toISOString() });
  }
  // Two saves of parts nobody can see now: back to drafts.
  for (const i of [0, 1]) {
    const gone = await admin
      .from("listings")
      .insert({ seller_id: users.seller, title: `Saved pictures ${stamp} gone ${i}`, category: "performance", price_cents: 1000, status: "draft" })
      .select("id")
      .single()
      .throwOnError();
    saves.push({ user_id: users.keeper, target_type: "listing", target_id: gone.data.id, created_at: new Date(Date.now() - (minute += 60) * 60_000).toISOString() });
  }
  // Two cars, each with its owner's photo.
  for (const [i, [make, model, year, seed]] of ([["Porsche", "911 GT3", 2022, "golf-r-2.jpg"], ["Audi", "TTS", 2016, "mr2-1.jpg"]] as const).entries()) {
    const car = await admin
      .from("cars")
      .insert({ owner_id: users.seller, slug: `saved-pictures-${i}-${stamp}`, make, model, year, is_public: true })
      .select("id")
      .single()
      .throwOnError();
    const url = await upload("car-images", `${users.seller}/${car.data.id}/0.jpg`, seed);
    await admin.from("car_images").insert({ car_id: car.data.id, position: 0, url }).throwOnError();
    await admin.from("cars").update({ cover_image_url: url }).eq("id", car.data.id).throwOnError();
    saves.push({ user_id: users.keeper, target_type: "car", target_id: car.data.id, created_at: new Date(Date.now() - (minute += 60) * 60_000).toISOString() });
  }
  await admin.from("saves").insert(saves).throwOnError();
  await admin
    .from("follows")
    .insert([
      { follower_id: users.keeper, target_type: "profile", target_id: users.seller },
      { follower_id: users.keeper, target_type: "profile", target_id: users.shop },
    ])
    .throwOnError();
  const search = (user: string, name: string, params: Record<string, string>, alert: boolean) => ({ user_id: user, name, params: { ...params, _version: "2" }, alert });
  await admin
    .from("saved_searches")
    .insert([
      search(users.keeper, "Coilovers", { q: "coilovers", condition: "used", max: "2500", sort: "newest" }, true),
      search(users.keeper, "bbs", { q: "bbs" }, false),
      search(users.searcher, "Coilovers", { q: "coilovers", condition: "used", max: "2500", sort: "newest" }, true),
    ])
    .throwOnError();
});

test.afterAll(async () => {
  for (const [bucket, path] of files) await admin.storage.from(bucket).remove([path]);
  for (const id of Object.values(users)) if (id) await cleanupFixtureUser(id);
});

type Shot = { name: string; as: "keeper" | "searcher" | "nobody"; path: string; then: (page: Page) => Promise<void> };

const SHOTS: Shot[] = [
  {
    name: "saved",
    as: "keeper",
    path: "/saved",
    then: async (page) => {
      const parts = page.getByRole("region", { name: "Parts" });
      await expect(parts.getByText("KW Variant 2 coilovers")).toBeVisible();
      await expect(parts.getByText(/^sold$/i)).toBeVisible();
      await expect(page.getByText("2 saved parts are no longer for sale.")).toBeVisible();
      const searches = page.getByRole("region", { name: "Searches" });
      await expect(searches.getByRole("switch", { name: /Tell me/ })).toHaveCount(2);
      await expect(searches).toContainText("once a day by email unless you turn emails off in Settings.");
      const cars = page.getByRole("region", { name: "Cars" });
      // Each car has the bookmark a saved part has, on (B16).
      await expect(cars.getByRole("button", { name: /^Unsave \d{4} /, pressed: true })).toHaveCount(2);
      // No counts in the head.
      await expect(page.getByText(/\d+ parts? ·/)).toHaveCount(0);
    },
  },
  {
    name: "saved-following",
    as: "keeper",
    path: "/saved?tab=following",
    then: async (page) => {
      const follows = page.getByRole("region", { name: "Sellers you follow" });
      // Each seller has a profile's own Follow, on (B16).
      await expect(follows.getByRole("button", { name: "Following", exact: true, pressed: true })).toHaveCount(2);
      await expect(follows).toContainText("Shop");
      // Who they are, never how many parts.
      await expect(follows.getByText(/parts? for sale/)).toHaveCount(0);
      await expect(follows).toContainText("A seller you follow listing a new part sends you a notice.");
    },
  },
  {
    name: "saved-nothing-parts",
    as: "searcher",
    path: "/saved",
    then: async (page) => {
      await expect(page.getByRole("region", { name: "Parts" })).toContainText("You haven't saved a part yet.");
      await expect(page.getByRole("region", { name: "Searches" }).getByRole("switch", { name: /Tell me/ })).toBeChecked();
    },
  },
  {
    name: "saved-empty",
    as: "nobody",
    path: "/saved",
    then: async (page) => {
      await expect(page.getByText("Nothing saved yet")).toBeVisible();
      await expect(page.getByRole("link", { name: "Browse parts" })).toHaveAttribute("href", "/marketplace");
      await expect(page.getByRole("region", { name: "Parts" })).toHaveCount(0);
    },
  },
];

test("saved pictures: Saved, Following, nothing but a search, and nothing at all, at 390 and 1440, light and dark (7.2d)", async ({ browser }, testInfo) => {
  test.skip(process.env.E2E_TEST_PROJECT_REF !== "local-drvn-remediation", "Fixtures are restricted to the isolated local stack");
  test.setTimeout(900_000);
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";

  const sessions: Partial<Record<Shot["as"], Awaited<ReturnType<BrowserContext["storageState"]>>>> = {};
  const session = async (who: Shot["as"]) => {
    if (sessions[who]) return sessions[who];
    const login = await browser.newContext({ baseURL });
    try {
      const page = await login.newPage();
      await page.goto("/login");
      await page.getByLabel(/^email$/i).fill(email(who));
      await page.getByLabel(/^password$/i).fill(password);
      await page.getByRole("button", { name: /log in|sign in/i }).click();
      await expect(page).not.toHaveURL(/\/login/);
      sessions[who] = await login.storageState();
      return sessions[who];
    } finally {
      await login.close();
    }
  };

  const failures: string[] = [];
  for (const shot of SHOTS) {
    for (const theme of ["light", "dark"] as const) {
      for (const width of [390, 1440]) {
        const context = await browser.newContext({ baseURL, viewport: { width, height: 900 }, storageState: await session(shot.as) });
        try {
          if (theme === "dark") await context.addCookies([{ name: "ls-theme", value: "night", url: baseURL }]);
          const page = await context.newPage();
          await page.goto(shot.path);
          if (theme === "dark") await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
          await expect(page.getByRole("heading", { level: 1 })).toHaveText("Everything you're keeping an eye on.");
          await shot.then(page);
          expect(await page.evaluate(() => document.documentElement.scrollWidth), "the page doesn't scroll sideways").toBeLessThanOrEqual(width);
          await page.setViewportSize({ width, height: Math.max(900, await page.evaluate(() => document.documentElement.scrollHeight)) });
          const file = `test-results/design/saved/${shot.name}-${width}-${theme}.png`;
          await takePicture(page, { path: file, animations: "disabled" });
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
});

// B16: letting go from Saved is a toggle in place, for a part, a car and a
// member alike. The row stays where it is with its button off, the page does
// not reload, and a second tap takes it back. Last in the file, and it puts
// back everything it lets go of.
test("Saved lets go of a part, a car and a seller in place, and a second tap takes each back (B16)", async ({ browser }, testInfo) => {
  test.skip(process.env.E2E_TEST_PROJECT_REF !== "local-drvn-remediation", "Fixtures are restricted to the isolated local stack");
  test.setTimeout(180_000);
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto("/login");
    await page.getByLabel(/^email$/i).fill(email("keeper"));
    await page.getByLabel(/^password$/i).fill(password);
    await page.getByRole("button", { name: /log in|sign in/i }).click();
    await expect(page).not.toHaveURL(/\/login/);

    const kept = async (table: "saves" | "follows", type: string) => {
      const mine = table === "saves" ? "user_id" : "follower_id";
      const rows = await admin.from(table).select("target_id", { count: "exact", head: true }).eq(mine, users.keeper).eq("target_type", type);
      return rows.count;
    };

    await page.goto("/saved");
    // A reload would lose this mark: the page that was opened is the page that stays.
    await page.evaluate(() => ((window as unknown as { e2eSamePage?: boolean }).e2eSamePage = true));
    const samePage = () => page.evaluate(() => (window as unknown as { e2eSamePage?: boolean }).e2eSamePage === true);

    // What a block lists, in order: its links' words. A row that left, or moved, changes it.
    const listed = (block: ReturnType<Page["getByRole"]>) => block.getByRole("link").allTextContents();

    // A car: the bookmark goes off, the row stays, and a second tap saves it again.
    const cars = page.getByRole("region", { name: "Cars" });
    const carsAsDrawn = await listed(cars);
    const carRow = cars.getByRole("link", { name: "2022 Porsche 911 GT3" }).first();
    await cars.getByRole("button", { name: "Unsave 2022 Porsche 911 GT3", exact: true }).click();
    const saveCar = cars.getByRole("button", { name: "Save 2022 Porsche 911 GT3", exact: true });
    await expect(saveCar).toHaveAttribute("aria-pressed", "false");
    await expect.poll(() => kept("saves", "car"), "the car's save is gone").toBe(1);
    await expect(carRow, "the car's row stays where it is").toBeVisible();
    await expect(cars.getByRole("button", { name: /^(Uns|S)ave \d{4} / }), "both cars are still listed").toHaveCount(2);
    expect(await listed(cars), "the cars are where they were").toEqual(carsAsDrawn);
    await saveCar.click();
    await expect(cars.getByRole("button", { name: "Unsave 2022 Porsche 911 GT3", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => kept("saves", "car"), "the car is saved again").toBe(2);
    expect(await listed(cars), "the cars are where they were").toEqual(carsAsDrawn);

    // A part: the same bookmark, the same way.
    const parts = page.getByRole("region", { name: "Parts" });
    const title = "KW Variant 2 coilovers";
    const before = await kept("saves", "listing");
    const partsAsDrawn = await listed(parts);
    await parts.getByRole("button", { name: `Unsave ${title}`, exact: true }).click();
    const savePart = parts.getByRole("button", { name: `Save ${title}`, exact: true });
    await expect(savePart).toHaveAttribute("aria-pressed", "false");
    await expect.poll(() => kept("saves", "listing"), "the part's save is gone").toBe((before ?? 0) - 1);
    await expect(parts.getByText(title).first(), "the part's card stays where it is").toBeVisible();
    expect(await listed(parts), "the parts are where they were").toEqual(partsAsDrawn);
    await savePart.click();
    await expect(parts.getByRole("button", { name: `Unsave ${title}`, exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => kept("saves", "listing"), "the part is saved again").toBe(before);
    expect(await listed(parts), "the parts are where they were").toEqual(partsAsDrawn);
    expect(await samePage(), "Saved did not reload").toBe(true);

    // A seller: a profile's own Follow, Following until tapped.
    await page.goto("/saved?tab=following");
    await page.evaluate(() => ((window as unknown as { e2eSamePage?: boolean }).e2eSamePage = true));
    const follows = page.getByRole("region", { name: "Sellers you follow" });
    await expect(follows.getByRole("button", { name: "Following", exact: true })).toHaveCount(2);
    const sellersAsDrawn = await listed(follows);
    await follows.getByRole("button", { name: "Following", exact: true }).first().click();
    const follow = follows.getByRole("button", { name: "Follow", exact: true });
    await expect(follow).toHaveCount(1);
    await expect(follow).toHaveAttribute("aria-pressed", "false");
    await expect.poll(() => kept("follows", "profile"), "the follow is gone").toBe(1);
    await expect(follows.getByText("Lena Park").first(), "the seller's row stays where it is").toBeVisible();
    await expect(follows.getByText("Kumari Silva").first()).toBeVisible();
    expect(await listed(follows), "the sellers are where they were").toEqual(sellersAsDrawn);
    await follow.click();
    await expect(follows.getByRole("button", { name: "Following", exact: true })).toHaveCount(2);
    await expect.poll(() => kept("follows", "profile"), "the seller is followed again").toBe(2);
    expect(await samePage(), "Saved did not reload").toBe(true);
  } finally {
    await context.close();
  }
});
