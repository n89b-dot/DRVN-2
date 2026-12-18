import { randomUUID } from "node:crypto";

import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { assertIsolatedTestTarget } from "../tests/support/test-target";

/**
 * Home's sentence is two lines at every width (round 9), so choosing whose
 * parts to show never moves what is below it: the top of the band of cars
 * stays put for All parts, a car and Following, before and after the
 * server's count arrives, at 390, 768 and 1440 wide; for a car with a name
 * as long as "2022 BMW M4 Competition"; and for a car and a kind together
 * ("4 Engine parts for your"), the most ordinary second tap. Runs in all
 * three browser engines.
 */
assertIsolatedTestTarget({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, projectRef: process.env.E2E_TEST_PROJECT_REF });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const stamp = randomUUID().slice(0, 6);
// A make of this test's own, as short as "BMW", so no other test's
// catalogue rows are touched.
const make = `X${stamp.slice(0, 2)}`;
const password = "home-sentence-fixture-only";
const email = `home-sentence-${stamp}@example.test`;
const made = { member: "", seller: "", make: 0, models: [] as number[] };
// The long one is as long as "2022 BMW M4 Competition".
const short = `2003 ${make} M3`;
const long = `2022 ${make} M4 Competition`;

test.beforeAll(async () => {
  const user = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (user.error) throw user.error;
  made.member = user.data.user.id;
  const seller = await admin.auth.admin.createUser({ email: `home-sentence-seller-${stamp}@example.test`, password, email_confirm: true });
  if (seller.error) throw seller.error;
  made.seller = seller.data.user.id;
  await admin.from("profiles").update({ username: `homesentence${stamp}`, display_name: "Home sentence" }).eq("id", made.member).throwOnError();
  const makeRow = await admin.from("catalog_makes").insert({ name: make }).select("id").single().throwOnError();
  made.make = makeRow.data.id;
  for (const [slug, model, year, parts] of [
    [`m3-${stamp}`, "M3", 2003, 4],
    [`m4-${stamp}`, "M4 Competition", 2022, 1],
  ] as const) {
    const modelRow = await admin.from("catalog_models").insert({ make_id: made.make, name: model }).select("id").single().throwOnError();
    made.models.push(modelRow.data.id);
    await admin
      .from("cars")
      .insert({ owner_id: made.member, slug, make, model, catalog_make_id: made.make, catalog_model_id: modelRow.data.id, year, is_public: false })
      .throwOnError();
    // Engine parts for each car, so its sentence has its count: four for
    // the short name ("4 Engine parts for your"), one for the long.
    for (let n = 0; n < parts; n++) {
      const part = await admin
        .from("listings")
        .insert({
          seller_id: made.seller,
          title: `Home sentence ${stamp} ${model} ${n}`,
          category: "engine",
          subcategory: "internals",
          condition: "used",
          price_cents: 20000,
          shipping_cents: 1200,
          status: "active",
          currency: "USD",
        })
        .select("id")
        .single()
        .throwOnError();
      await admin.from("listing_fitments").insert({ listing_id: part.data.id, make, model, year_start: year - 2, year_end: year + 2 }).throwOnError();
    }
  }
});

test.afterAll(async () => {
  if (made.seller) {
    await admin.from("listings").delete().eq("seller_id", made.seller).throwOnError();
    const deleted = await admin.auth.admin.deleteUser(made.seller);
    if (deleted.error) throw deleted.error;
  }
  if (made.member) {
    await admin.from("cars").delete().eq("owner_id", made.member).throwOnError();
    const deleted = await admin.auth.admin.deleteUser(made.member);
    if (deleted.error) throw deleted.error;
  }
  if (made.models.length) await admin.from("catalog_models").delete().in("id", made.models).throwOnError();
  if (made.make) await admin.from("catalog_makes").delete().eq("id", made.make).throwOnError();
});

async function signedIn(browser: Browser, baseURL: string, width: number) {
  const context = await browser.newContext({ baseURL, viewport: { width, height: 900 } });
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/^password$/i).fill(password);
  await page.getByRole("button", { name: /log in|sign in/i }).click();
  await expect(page).not.toHaveURL(/\/login/);
  await page.goto("/home");
  return { context, page };
}

const band = (page: Page) => page.getByRole("group", { name: "Whose parts to show" });

/** Where the band sits on the page, as laid out: a slide in progress (a
 *  transform) does not count, only where it has been put. */
const bandTop = (page: Page) =>
  band(page).evaluate((el) => {
    let top = 0;
    for (let at: HTMLElement | null = el as HTMLElement; at; at = at.offsetParent as HTMLElement | null) top += at.offsetTop;
    return top;
  });

/** Nothing in the head is still sliding. */
const settled = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(
        () => document.querySelector("header h1")?.closest("header")?.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length ?? 0
      )
    )
    .toBe(0);

const kinds = (page: Page) => page.getByRole("group", { name: "What kind of part" });

/** Press a choice, and read the band's top at once, before the server's
 *  sentence (the count) is in, and again once it is. */
async function choose(page: Page, where: "whose" | "kind" | "clear", name: string, final: RegExp) {
  if (where === "clear") {
    await page.getByRole("button", { name: "Clear", exact: true }).click();
  } else {
    const button = (where === "whose" ? band(page) : kinds(page)).getByRole("button", { name, exact: true });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
  }
  const before = await bandTop(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(final);
  await settled(page);
  return { before, after: await bandTop(page) };
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const forCar = (car: string) => new RegExp(`^(?:\\d+\\+? (?:\\S+ )?parts? for your ${escape(car)}|Nothing listed for your ${escape(car)} yet)$`);

for (const width of [390, 768, 1440]) {
  test(`at ${width} wide, the band of cars stays put as whose changes, before and after the count (round 9)`, async ({ browser }, testInfo) => {
    const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
    const { context, page } = await signedIn(browser, baseURL, width);
    try {
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Parts for sale, yours first");
      await settled(page);
      const start = await bandTop(page);
      const steps: [where: "whose" | "kind" | "clear", name: string, final: RegExp][] = [
        ["whose", short, forCar(short)],
        ["whose", long, forCar(long)],
        ["whose", "Following", /^You follow no one yet$/],
        ["whose", "All parts", /^Parts for sale, yours first$/],
        ["whose", short, forCar(short)],
        ["kind", "Engine", new RegExp(`^4 Engine parts for your ${escape(short)}$`)],
        ["clear", "Clear", /^Parts for sale, yours first$/],
      ];
      for (const [where, name, final] of steps) {
        const { before, after } = await choose(page, where, name, final);
        expect(Math.abs(before - start), `${name}: the band moved before the count, from ${start} to ${before}`).toBeLessThanOrEqual(1);
        expect(Math.abs(after - start), `${name}: the band moved once the count was in, from ${start} to ${after}`).toBeLessThanOrEqual(1);
      }
    } finally {
      await context.close();
    }
  });
}
