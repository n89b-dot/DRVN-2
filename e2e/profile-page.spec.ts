import { expect, test, type Browser } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { assertIsolatedTestTarget } from "../tests/support/test-target";
import { assertAccessible } from "./accessibility";

/**
 * A member's profile (P-11, 6.2d). Who they are in a raised block beside
 * their main car's photo, with nothing in the photo; their facts as a line
 * that never counts parts for sale; Overview with the main car as a row and
 * their parts as the Marketplace's cards; the Garage as rows. Then axe on it,
 * light and night, and pictures at 390 and 1440 for review (kept in
 * test-results/design/, attached, not compared).
 */
assertIsolatedTestTarget({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, projectRef: process.env.E2E_TEST_PROJECT_REF });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const stamp = Date.now();
const password = "profile-page-fixture-only";
const people = { seller: "", visitor: "", bare: "", plain: "" };
const files: [string, string][] = [];
const NAME = "Profile Page Seller";
const LONG = "Aleksandra Wiśniewska-Nowakowska";
const PLAIN = "Profile Page Plain";
const GIULIA = "2019 Alfa Romeo Giulia Quadrifoglio Verde Carbon Ceramic Edition";
const handle = (who: keyof typeof people) => `profpage${who}${stamp}`;

test.beforeAll(async () => {
  for (const who of ["seller", "visitor", "bare", "plain"] as const) {
    const made = await admin.auth.admin.createUser({ email: `profile-page-${who}-${stamp}@example.test`, password, email_confirm: true });
    if (made.error) throw made.error;
    people[who] = made.data.user.id;
    await admin
      .from("profiles")
      .update({
        username: handle(who),
        display_name: who === "seller" ? NAME : who === "bare" ? LONG : who === "plain" ? PLAIN : "Profile Page Visitor",
        ...(who === "seller"
          ? { headline: "SR20 lifer. If it doesn't rev to 8k I'm not interested.", bio: "Selling what comes off the cars, with the miles it did.", location: "Portland, OR" }
          : {}),
      })
      .eq("id", made.data.user.id)
      .throwOnError();
  }
  const car = async (fields: Record<string, unknown>, at: number, owner = people.seller) => {
    const row = await admin
      .from("cars")
      .insert({ owner_id: owner, slug: `profile-page-${at}-${stamp}`, is_public: true, created_at: new Date(Date.UTC(2026, 0, 1 + at)).toISOString(), ...fields })
      .select("id")
      .single()
      .throwOnError();
    return row.data.id as string;
  };
  const main = await car({ make: "Volkswagen", model: "Golf R", year: 2019 }, 0);
  await car({ make: "Alfa Romeo", model: "Giulia Quadrifoglio Verde Carbon Ceramic Edition", year: 2019 }, 1);
  // A third car, so the Garage shows how two across wraps.
  const third = await car({ make: "Toyota", model: "MR2 Turbo", year: 1991 }, 3);
  await admin.from("profiles").update({ main_car_id: main }).eq("id", people.seller).throwOnError();
  // One car with the long name and no photo, and nothing for sale.
  const plainCar = await car({ make: "Alfa Romeo", model: "Giulia Quadrifoglio Verde Carbon Ceramic Edition", year: 2019 }, 2, people.plain);
  await admin.from("profiles").update({ main_car_id: plainCar }).eq("id", people.plain).throwOnError();

  const { default: sharp } = await import("sharp");
  const upload = async (bucket: string, path: string, seed: string) => {
    const done = await admin.storage.from(bucket).upload(path, await sharp(`public/seed/${seed}`).resize(1200, 900, { fit: "cover" }).jpeg().toBuffer(), { contentType: "image/jpeg", upsert: true });
    if (done.error) throw done.error;
    files.push([bucket, path]);
    return `${process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, "")}/storage/v1/object/public/${bucket}/${path}`;
  };
  for (const [carId, seed] of [[main, "golf-r-1.jpg"], [third, "mr2-1.jpg"]] as const) {
    const url = await upload("car-images", `${people.seller}/${carId}/0.jpg`, seed);
    await admin.from("car_images").insert({ car_id: carId, position: 0, url }).throwOnError();
    await admin.from("cars").update({ cover_image_url: url }).eq("id", carId).throwOnError();
  }
  // What is on the main car: the row's grey line names three, then "+N more".
  await admin
    .from("mod_items")
    .insert(
      [["Cusco", "Strut bar"], ["HKS", "Hi-Power exhaust"], ["Apexi", "Intake"], ["Tein", "Coilovers"], ["Bride", "Seat"]].map(([brand, product], position) => ({
        car_id: main,
        group_label: "Other",
        brand,
        product,
        raw_text: `${brand} ${product}`,
        position,
        status: "installed",
      })),
    )
    .throwOnError();

  const part = (title: string, status: string, price: number) => ({
    seller_id: people.seller,
    source_car_id: main,
    title: `${title} ${stamp}`,
    category: "performance",
    price_cents: price,
    shipping_cents: 0,
    currency: "USD",
    status,
  });
  const parts = await admin
    .from("listings")
    .insert([part("Profile page downpipe", "active", 32000), part("Profile page intake", "active", 18000), part("Profile page wheels", "sold", 90000)])
    .select("id, title")
    .throwOnError();
  // One part with a photo, so the cards show both.
  const downpipe = parts.data!.find((p) => p.title.startsWith("Profile page downpipe"))!;
  const partPhoto = await upload("listing-images", `${people.seller}/profile-page-${stamp}-${downpipe.id}.jpg`, "part-exhaust.jpg");
  await admin.from("listing_images").insert({ listing_id: downpipe.id, position: 0, url: partPhoto, alt: "Downpipe", width: 1200, height: 900 }).throwOnError();
});

test.afterAll(async () => {
  for (const id of Object.values(people)) {
    if (!id) continue;
    await admin.from("follows").delete().eq("follower_id", id).throwOnError();
    await admin.from("listings").delete().eq("seller_id", id).throwOnError();
    await admin.from("profiles").update({ main_car_id: null }).eq("id", id).throwOnError();
    await admin.from("cars").delete().eq("owner_id", id).throwOnError();
    const deleted = await admin.auth.admin.deleteUser(id);
    if (deleted.error) throw deleted.error;
  }
  for (const [bucket, path] of files) await admin.storage.from(bucket).remove([path]);
});

type Session = Awaited<ReturnType<import("@playwright/test").BrowserContext["storageState"]>>;
const sessions: Partial<Record<"seller" | "visitor", Session>> = {};
/** Each member signs in once; every later page reuses the session. */
async function session(browser: Browser, baseURL: string, who: "seller" | "visitor") {
  if (sessions[who]) return sessions[who];
  const context = await browser.newContext({ baseURL });
  try {
    const page = await context.newPage();
    await page.goto("/login");
    await page.getByLabel(/email/i).fill(`profile-page-${who}-${stamp}@example.test`);
    await page.getByLabel(/^password$/i).fill(password);
    await page.getByRole("button", { name: /log in|sign in/i }).click();
    await expect(page).not.toHaveURL(/\/login/);
    sessions[who] = await context.storageState();
    return sessions[who];
  } finally {
    await context.close();
  }
}

test("a visitor sees who they are beside the main car, the facts as a line, and the cars and parts (P-11)", async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 }, storageState: await session(browser, baseURL, "visitor") });
  try {
    const page = await context.newPage();
    await page.goto(`/u/${handle("seller")}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(NAME);
    await expect(page.getByText(`@${handle("seller")} · Portland, OR · Member since`)).toBeVisible();
    await expect(page.getByText("SR20 lifer.")).toBeVisible();

    // Nothing in the car's photo's box, and the photo is the main car's.
    const photo = page.getByTestId("profile-photo");
    expect(await photo.evaluate((el) => (el.textContent ?? "").trim())).toBe("");
    await expect(photo.locator("a, button")).toHaveCount(0);
    await expect(photo.locator("img")).toHaveAttribute("src", /car-images|_next\/image/);

    // Follow is the one black button; Share beside it; the hint under them.
    await expect(page.getByRole("button", { name: "Follow", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Share" })).toBeVisible();
    await expect(page.getByText("Follow Profile and their new parts show up on your Home.")).toBeVisible();

    // The facts are a line; three cars, and no count of parts for sale.
    const head = page.getByRole("region", { name: NAME, exact: true });
    await expect(head.getByText("3 cars")).toBeVisible();
    await expect(head).not.toContainText(/for sale/);
    await expect(page.locator("main dl")).toHaveCount(0);

    // Overview: the main car as a row (what is on it, and its parts off
    // it), the way to every car, then its parts for sale as cards.
    const mainCar = page.getByRole("region", { name: "Main car", exact: true });
    await expect(mainCar.getByRole("link", { name: /2019 Volkswagen Golf R/ })).toBeVisible();
    await expect(mainCar).toContainText("Cusco · HKS · Apexi +2 more");
    await expect(mainCar).toContainText("2 parts off it for sale");
    await mainCar.getByRole("link", { name: "All 3 cars →" }).click();
    await expect(page.getByRole("tab", { name: "Garage" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("list", { name: "Cars" }).getByRole("listitem")).toHaveCount(3);
    await expect(page.getByRole("link", { name: "Manage them in your Garage →" })).toHaveCount(0);

    await page.goto(`/u/${handle("seller")}`);
    const forSale = page.getByRole("list", { name: "For sale", exact: true });
    await expect(forSale.getByRole("listitem")).toHaveCount(2);
    await expect(forSale).not.toContainText("Profile page wheels");

    // Reviews: none yet, in the drawing's words.
    await page.getByRole("tab", { name: "Reviews" }).click();
    await expect(page.getByText("Reviews appear here after Profile completes a sale.")).toBeVisible();
  } finally {
    await context.close();
  }
});

test("the member sees Edit profile, Share and View public on their own profile, and Manage them in the Garage tab", async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 }, storageState: await session(browser, baseURL, "seller") });
  try {
    const page = await context.newPage();
    await page.goto("/profile");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(NAME);
    await expect(page.getByRole("button", { name: "Edit profile" })).toBeVisible();
    await expect(page.getByRole("link", { name: "View public" })).toHaveAttribute("href", `/u/${handle("seller")}`);
    await expect(page.getByRole("button", { name: "Follow", exact: true })).toHaveCount(0);
    await expect(page.getByText(/new parts show up on your Home/)).toHaveCount(0);
    await page.getByRole("tab", { name: "Garage" }).click();
    await expect(page.getByRole("link", { name: "Manage them in your Garage →" })).toHaveAttribute("href", "/garage");
    // Your own parts offer Edit, not Save.
    await page.getByRole("tab", { name: "Overview" }).click();
    await expect(page.getByRole("list", { name: "For sale", exact: true }).getByRole("link", { name: /^Edit / }).first()).toBeVisible();
  } finally {
    await context.close();
  }
});

for (const theme of ["light", "night"] as const) {
  test(`axe (${theme}): a member's profile`, async ({ page, baseURL }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    if (theme === "night") await page.context().addCookies([{ name: "ls-theme", value: "night", url: baseURL ?? "http://localhost:3000" }]);
    await page.goto(`/u/${handle("seller")}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(NAME);
    await page.waitForLoadState("networkidle");
    await assertAccessible(page, `/u/[username] (${theme})`);
    await page.getByRole("tab", { name: "Garage" }).click();
    await expect(page.getByRole("list", { name: "Cars" })).toBeVisible();
    await assertAccessible(page, `/u/[username]?view=garage (${theme})`);
  });
}

test("profile pictures: a visitor, the member, no cars, a long car name with no photo and nothing for sale, at 390, 1024 and 1440, light and dark (6.2d)", async ({ browser }, testInfo) => {
  test.setTimeout(600_000);
  const failures: string[] = [];
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  type Page = import("@playwright/test").Page;
  type Shot = { name: string; as: "seller" | "visitor" | null; path: () => string; title: string; photos: number; check?: (page: Page) => Promise<void> };
  const shots: Shot[] = [
    // The banner, the main car's row and the one part with a photo.
    { name: "visitor", as: "visitor", path: () => `/u/${handle("seller")}`, title: NAME, photos: 3 },
    {
      // Three cars: two across from 1024, the third wrapping under them.
      name: "visitor-garage",
      as: "visitor",
      path: () => `/u/${handle("seller")}?view=garage`,
      title: NAME,
      photos: 3,
      check: async (page) => {
        await expect(page.getByRole("list", { name: "Cars" }).getByRole("listitem")).toHaveCount(3);
      },
    },
    { name: "visitor-reviews", as: "visitor", path: () => `/u/${handle("seller")}?view=reviews`, title: NAME, photos: 1 },
    {
      name: "member",
      as: "seller",
      path: () => "/profile",
      title: NAME,
      photos: 1,
      check: async (page) => {
        await expect(page.getByRole("button", { name: "Edit profile" })).toBeVisible();
        // View public is the way to the public page; no second link at the foot.
        await expect(page.getByText(/Your public profile/)).toHaveCount(0);
      },
    },
    {
      name: "no-cars",
      as: "visitor",
      path: () => `/u/${handle("bare")}`,
      title: LONG,
      photos: 0,
      check: async (page) => {
        await expect(page.getByText("Nothing here yet")).toBeVisible();
        // No car photo, so no empty box above their name.
        await expect(page.getByTestId("profile-photo")).toHaveCount(0);
      },
    },
    {
      name: "long-car-no-photo-nothing-for-sale",
      as: "visitor",
      path: () => `/u/${handle("plain")}`,
      title: PLAIN,
      photos: 0,
      check: async (page) => {
        await expect(page.getByRole("region", { name: "Car", exact: true }).getByRole("link", { name: new RegExp(GIULIA) })).toBeVisible();
        await expect(page.getByRole("region", { name: "For sale", exact: true })).toHaveCount(0);
        // A car with no photo: the grey block with the garage mark leads.
        await expect(page.getByTestId("profile-photo").getByTestId("no-photo")).toBeVisible();
        await expect(page.getByRole("button", { name: "Report this member" })).toBeVisible();
      },
    },
    { name: "signed-out-nothing", as: null, path: () => `/u/${handle("bare")}`, title: LONG, photos: 0 },
  ];
  for (const shot of shots) {
    await test.step(shot.name, async () => {
      for (const theme of ["light", "dark"] as const) {
        for (const width of [390, 1024, 1440]) {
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
            if (shot.check) await shot.check(page);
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
            const file = `test-results/design/profile/${shot.name}-${width}-${theme}.png`;
            await page.screenshot({ path: file, animations: "disabled" });
            await testInfo.attach(`profile, ${shot.name}, ${width}px, ${theme}`, { path: file, contentType: "image/png" });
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
