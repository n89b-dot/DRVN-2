import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { assertIsolatedTestTarget } from "../tests/support/test-target";
import { fixtureHandle, fixturePassword } from "./helpers";
import { takePicture } from "./take-picture";

/**
 * Pictures of the sign-in pages for review (7.2f), at 390 and 1440, light
 * and dark, kept with the run (test-results/design/sign-in/): sign in, sign
 * up and the reset under the front door's bar with "For sale now" beside
 * them from 1024 (four parts are listed first so it has real rows), then
 * onboarding's two steps for a new member: the handle, then the car.
 *
 * "Check your email" after sign-up is not pictured: the test stack signs a
 * new member straight in (email confirmation is off), so the page never
 * shows it; its unit test covers it.
 */
assertIsolatedTestTarget({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, projectRef: process.env.E2E_TEST_PROJECT_REF });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const stamp = Date.now();
let seller = "";
let newcomer = "";
const uploaded: string[] = [];

const PARTS = [
  { title: "Titanium cat-back exhaust", category: "performance", photo: "part-exhaust.jpg", cents: 184000 },
  { title: "18x9.5 forged wheels, set of four", category: "wheels-tires", photo: "part-wheels.jpg", cents: 210000 },
  { title: "Forged monoblock wheels with Michelin Pilot Sport 4S tires, barely used", category: "wheels-tires", photo: "part-wheels-upright.jpg", cents: 345000 },
  { title: "Short shifter", category: "interior-lighting", photo: null, cents: 18500 },
];

test.beforeAll(async () => {
  const user = await admin.auth.admin.createUser({ email: `signin-seller-${stamp}@example.test`, email_confirm: true });
  if (user.error) throw user.error;
  seller = user.data.user.id;
  await admin.from("profiles").update({ username: `signin${stamp}`, display_name: "Sign-in pictures seller" }).eq("id", seller).throwOnError();
  const { default: sharp } = await import("sharp");
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, "");
  for (const [index, part] of [...PARTS].reverse().entries()) {
    const listing = await admin
      .from("listings")
      .insert({ seller_id: seller, title: part.title, category: part.category, condition: "used", price_cents: part.cents, shipping_cents: 2500, currency: "USD", status: "active" })
      .select("id")
      .single();
    if (listing.error) throw listing.error;
    if (!part.photo) continue;
    const path = `${seller}/signin-${stamp}-${index}.jpg`;
    const bytes = await sharp(`public/seed/${part.photo}`).resize({ width: 1200, withoutEnlargement: true }).jpeg().toBuffer();
    const put = await admin.storage.from("listing-images").upload(path, bytes, { contentType: "image/jpeg", upsert: true });
    if (put.error) throw put.error;
    uploaded.push(path);
    await admin.from("listing_images").insert({ listing_id: listing.data.id, url: `${base}/storage/v1/object/public/listing-images/${path}`, position: 0 }).throwOnError();
  }
});

test.afterAll(async () => {
  if (uploaded.length) await admin.storage.from("listing-images").remove(uploaded);
  for (const id of [seller, newcomer]) {
    if (!id) continue;
    await admin.from("listings").delete().eq("seller_id", id).throwOnError();
    const removed = await admin.auth.admin.deleteUser(id);
    if (removed.error) throw removed.error;
  }
});

test("sign-in pictures: sign in, sign up, the reset and onboarding's two steps, at 390 and 1440, light and dark (7.2f)", async ({ browser }, testInfo) => {
  test.setTimeout(600_000);
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  const failures: string[] = [];

  type State = Awaited<ReturnType<import("@playwright/test").BrowserContext["storageState"]>>;
  const draw = async (name: string, path: string, storageState?: State, check?: (page: import("@playwright/test").Page) => Promise<void>) => {
    for (const theme of ["light", "dark"] as const) {
      for (const width of [390, 1440]) {
        const context = await browser.newContext({ baseURL, viewport: { width, height: 900 }, storageState });
        try {
          if (theme === "dark") await context.addCookies([{ name: "ls-theme", value: "night", url: baseURL }]);
          const page = await context.newPage();
          await page.goto(path);
          if (theme === "dark") await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
          await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
          await check?.(page);
          expect(await page.evaluate(() => document.documentElement.scrollWidth), "the page doesn't scroll sideways").toBeLessThanOrEqual(width);
          await page.waitForLoadState("networkidle").catch(() => undefined);
          await page.setViewportSize({ width, height: Math.max(900, await page.evaluate(() => document.documentElement.scrollHeight)) });
          const file = `test-results/design/sign-in/${name}-${width}-${theme}.png`;
          await takePicture(page, { path: file, animations: "disabled" });
          await testInfo.attach(`sign-in, ${name}, ${width}px, ${theme}`, { path: file, contentType: "image/png" });
        } catch (error) {
          failures.push(`${name} at ${width}px, ${theme}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
        } finally {
          await context.close();
        }
      }
    }
  };

  await draw("login", "/login");
  await draw("signup", "/signup");
  await draw("forgot", "/login/forgot");

  // A new member, signed up through the form, on onboarding's first step.
  // A 40-character address, so the bar's "Not …? Sign out" is tested long.
  const email = `signin-newbie-${stamp}@example.test`;
  expect(email).toHaveLength(40);
  // The bar stays one line at every width: the address ends in an ellipsis
  // if it must, Sign out whole beside it, and nothing above the screen.
  const oneLineBar = async (page: import("@playwright/test").Page) => {
    const out = page.getByRole("button", { name: "Sign out" });
    await expect(out).toBeVisible();
    const bar = await out.locator("xpath=..").boundingBox();
    const button = await out.boundingBox();
    expect(bar!.y, "the bar starts on the screen").toBeGreaterThanOrEqual(0);
    expect(bar!.height, "Not …? Sign out is one line").toBeLessThanOrEqual(button!.height + 1);
  };
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await page.goto("/signup");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/^password$/i).fill(fixturePassword());
  await page.getByLabel(/18 or over/i).check();
  await page.getByRole("button", { name: /sign up|create account/i }).click();
  await page.waitForURL(/\/onboarding/);
  await draw("onboarding-handle", "/onboarding", await context.storageState(), oneLineBar);
  // Then the car: the handle chosen, "What do you drive?".
  const handle = fixtureHandle("signinnew", stamp);
  await page.getByLabel(/handle|username/i).fill(handle);
  await page.getByLabel(/display name|keeper name/i).fill("Sign-in pictures newcomer");
  await page.getByRole("button", { name: "Next: your car" }).click();
  await page.waitForURL(/\/onboarding\/car/);
  newcomer = (await admin.from("profiles").select("id").eq("username", handle).single().throwOnError()).data!.id;
  await draw("onboarding-car", "/onboarding/car", await context.storageState(), oneLineBar);
  await context.close();

  expect(failures, failures.join("\n")).toEqual([]);
});
