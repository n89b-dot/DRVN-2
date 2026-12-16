import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { assertIsolatedTestTarget } from "../tests/support/test-target";
import { assertAccessible } from "./accessibility";

/**
 * Pictures of List a part for review (6.3c), the 6.1 way: each state is
 * drawn at 390, 1024 and 1440, light and dark, kept with the run
 * (test-results/design/ is uploaded with the part's artifact) and attached
 * to the test. Not compared. A state that fails does not stop the rest: the
 * failures are reported together at the end.
 *
 *   - new: a seller with a car starts a listing (the two ways in, the band,
 *     Before you publish beside the form, the floating bar)
 *   - edit: the same seller edits a live part (one column, no checklist)
 *
 * Each also checks what the page says and where things sit: the band names
 * the five sections and turns one black when it is filled in, the bar keeps
 * to the form's column beside the panel, the fee is said once, a field
 * taken into view stops clear of the band and the bar, the band sits flush
 * under the real top bar once scrolled (a picture of that too), a short
 * screen lets both scroll away, and axe finds nothing in either theme.
 */
assertIsolatedTestTarget({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, projectRef: process.env.E2E_TEST_PROJECT_REF });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const stamp = Date.now();
const password = "sell-pictures-fixture-only";
const email = `sell-pictures-${stamp}@example.test`;
let sellerId = "";
let listingId = "";

const SECTIONS = ["Photos", "The part", "Where it came from", "Fitment", "Price, shipping & location"];

test.beforeAll(async () => {
  const made = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (made.error) throw made.error;
  sellerId = made.data.user.id;
  await admin.from("profiles").update({ username: `sellpictures${stamp}`, display_name: "Sell pictures" }).eq("id", sellerId).throwOnError();
  // A car, so Before you publish asks for a source car.
  await admin
    .from("cars")
    .insert({ owner_id: sellerId, slug: `sell-pictures-emira-${stamp}`, year: 2024, make: "Lotus", model: "Emira", is_public: true })
    .throwOnError();
  const listing = await admin
    .from("listings")
    .insert({
      seller_id: sellerId,
      title: "KW V3 coilover kit",
      category: "brakes-suspension",
      price_cents: 145000,
      shipping_cents: 6500,
      shipping_mode: "flat",
      allows_collection: false,
      condition: "used",
      status: "active",
      currency: "USD",
    })
    .select("id")
    .single()
    .throwOnError();
  listingId = listing.data!.id;
});

test.afterAll(async () => {
  if (!sellerId) return;
  await admin.from("listings").delete().eq("seller_id", sellerId).throwOnError();
  await admin.from("cars").delete().eq("owner_id", sellerId).throwOnError();
  const deleted = await admin.auth.admin.deleteUser(sellerId);
  if (deleted.error) throw deleted.error;
});

/** The focused field stands clear of the sticky band above and the floating bar below. */
async function fieldClear(page: Page, field: string) {
  await page.locator(field).focus();
  await expect.poll(async () => {
    const box = await page.locator(field).boundingBox();
    const band = await page.getByRole("navigation", { name: "Sections" }).boundingBox();
    const bar = await page.getByTestId("action-footer").boundingBox();
    return box!.y >= band!.y + band!.height - 1 && box!.y + box!.height <= bar!.y + 1;
  }).toBe(true);
}

test("sell pictures: a new listing and an edit, at 390, 1024 and 1440, light and dark (6.3c)", async ({ browser }, testInfo) => {
  test.setTimeout(600_000);
  const failures: string[] = [];
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  const login = await browser.newContext({ baseURL });
  const signIn = await login.newPage();
  await signIn.goto("/login");
  await signIn.getByLabel(/email/i).fill(email);
  await signIn.getByLabel(/^password$/i).fill(password);
  await signIn.getByRole("button", { name: /log in|sign in/i }).click();
  await expect(signIn).not.toHaveURL(/\/login/);
  const session = await login.storageState();
  await login.close();

  for (const state of ["new", "edit"] as const) {
    await test.step(state, async () => {
      for (const theme of ["light", "dark"] as const) {
        for (const width of [390, 1024, 1440]) {
          let context;
          try {
            context = await browser.newContext({ baseURL, viewport: { width, height: 900 }, storageState: session });
            if (theme === "dark") await context.addCookies([{ name: "ls-theme", value: "night", url: baseURL }]);
            const page = await context.newPage();
            await page.goto(state === "new" ? "/sell" : `/listings/${listingId}/edit`);
            const main = page.locator("main");
            await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
            if (theme === "dark") await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
            else await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");

            // The band names the five sections; the first is where you are.
            const band = page.getByRole("navigation", { name: "Sections" });
            await expect(band.getByRole("link")).toHaveText(SECTIONS.map((name) => new RegExp(`^${name.replace(/[&]/g, "\\$&")}`)));
            await expect(band.getByRole("link").first()).toHaveAttribute("aria-current", "location");

            const bar = page.getByTestId("action-footer");
            if (state === "new") {
              await expect(page.getByRole("heading", { level: 1 })).toHaveText(/List a\s*part\./);
              await expect(main.getByRole("heading", { name: "Already posted it somewhere else?" })).toBeVisible();
              await expect(main.getByRole("heading", { name: "Start from scratch" })).toBeVisible();
              const checklist = page.locator("#publish-checklist");
              await expect(checklist).toContainText("Before you publish.");
              await expect(checklist).toContainText("No source car linked.");
              await expect(bar).toContainText("Draft, not public yet");
              await expect(bar.getByRole("button", { name: "Save draft" })).toBeVisible();
              // The fee is said once, in the bar, and only where it has room.
              await expect(main.getByText("10% when it sells", { exact: false })).toHaveCount(1);
              const fee = bar.getByText(/10% when it sells/);
              if (width > 900) await expect(fee).toBeVisible();
              else await expect(fee).toBeHidden();
              // From 901px the panel stands beside the form and the bar keeps
              // to the form's column; under that the panel comes after it.
              const panel = (await checklist.boundingBox())!;
              const form = (await page.locator("#sell-sec-photos").boundingBox())!;
              const barBox = (await bar.boundingBox())!;
              if (width > 900) {
                expect(panel.x).toBeGreaterThan(form.x + form.width);
                expect(barBox.x + barBox.width).toBeLessThanOrEqual(panel.x);
              } else {
                expect(panel.y).toBeGreaterThan(form.y + form.height);
              }
            } else {
              await expect(page.locator("#publish-checklist")).toHaveCount(0);
              await expect(main.getByRole("heading", { name: "Start from scratch" })).toHaveCount(0);
              await expect(bar).toContainText("Editing a live listing");
              await expect(bar.getByRole("button", { name: "Save draft" })).toHaveCount(0);
            }

            // Nothing pushes the page sideways, and axe finds nothing.
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
            if (width === 1440) await assertAccessible(page, `/sell ${state} (${theme})`);

            // A field taken into view stops clear of the band and the bar,
            // and a filled-in section's name says so.
            if (theme === "light" && width !== 1024) {
              if (state === "new") {
                // The choices are a real radio group (6.3d): a category tile
                // brings in the part types, and an arrow key moves Condition.
                await page.getByRole("radio", { name: "Performance", exact: true }).check();
                await expect(page.getByRole("group", { name: /^Part type/ })).toBeVisible();
                const used = page.getByRole("group", { name: "Condition", exact: true }).getByRole("radio", { name: "Used", exact: true });
                await expect(used).toBeChecked();
                await used.focus();
                await page.keyboard.press("ArrowRight");
                await expect(used).not.toBeChecked();
                await page.keyboard.press("ArrowLeft");
                await expect(used).toBeChecked();
                await page.locator("#sell-price").fill("1450");
                await page.locator('input[name="shipping"]').fill("65");
                await expect(band.getByRole("link", { name: "Price, shipping & location, done" })).toBeVisible();
              }
              await page.evaluate(() => window.scrollTo(0, 0));
              await fieldClear(page, "#sell-price");
              // Scrolled, the band sits flush under the real top bar: no
              // gap, not slid under it. Drawn as the screen shows it.
              const header = (await page.getByRole("banner").first().boundingBox())!;
              const stuck = (await band.boundingBox())!;
              expect(Math.abs(stuck.y - (header.y + header.height))).toBeLessThanOrEqual(1);
              const scrolled = `test-results/design/sell/${state}-${width}-scrolled.png`;
              await page.screenshot({ path: scrolled, animations: "disabled" });
              await testInfo.attach(`sell, ${state}, ${width}px, scrolled to the price`, { path: scrolled, contentType: "image/png" });
              // On a short screen (a phone on its side) the band and the bar
              // scroll with the page, so they never cover the field.
              await page.setViewportSize({ width: width === 390 ? 844 : width, height: 390 });
              await page.locator("#sell-price").focus();
              await page.evaluate(() => window.scrollBy(0, 200));
              expect((await band.boundingBox())!.y).toBeLessThan(0);
              await expect(bar).not.toHaveCSS("position", "sticky");
              await page.setViewportSize({ width, height: 900 });
              await page.evaluate(() => window.scrollTo(0, 0));
            }

            // The window is made as tall as the page and drawn as it is (a
            // full-page capture lays the page out again without its scripts).
            await page.setViewportSize({ width, height: Math.max(900, await page.evaluate(() => document.documentElement.scrollHeight)) });
            const file = `test-results/design/sell/${state}-${width}-${theme}.png`;
            await page.screenshot({ path: file, animations: "disabled" });
            await testInfo.attach(`sell, ${state}, ${width}px, ${theme}`, { path: file, contentType: "image/png" });
          } catch (error) {
            failures.push(`${state} at ${width}px, ${theme}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
          } finally {
            await context?.close();
          }
        }
      }
    });
  }
  expect(failures, "every state's pictures").toEqual([]);
});

test("an unfinished listing is kept in this browser, picked up again, and forgotten on sign-out (6.3e)", async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await page.goto("/login");
    await page.getByLabel(/email/i).fill(email);
    await page.getByLabel(/^password$/i).fill(password);
    await page.getByRole("button", { name: /log in|sign in/i }).click();
    await expect(page).not.toHaveURL(/\/login/);
    const kept = () => page.evaluate((key) => window.localStorage.getItem(key), `drvn:sell:kept:${sellerId}`);

    await page.goto("/sell");
    await page.getByLabel(/^Title/).fill("Kept: 034 Motorsport downpipe");
    await page.locator("#sell-price").fill("450.00");
    await page.locator("#sell-offer_floor").fill("300.00");
    await expect.poll(kept, { timeout: 10_000 }).toContain("Kept: 034 Motorsport downpipe");
    expect(await kept()).not.toContain("300.00");

    await page.reload();
    const notice = page.getByRole("status").filter({ hasText: "Picked up where you left off" });
    await expect(notice).toBeVisible({ timeout: 15_000 });
    await expect(notice).toContainText("Your lowest offer is never kept on this device: type it again.");
    await expect(page.getByLabel(/^Title/)).toHaveValue("Kept: 034 Motorsport downpipe");
    await expect(page.locator("#sell-price")).toHaveValue("450.00");
    await expect(page.locator("#sell-offer_floor")).toHaveValue("");
    const file = "test-results/design/sell/kept-390-light.png";
    await page.screenshot({ path: file, animations: "disabled" });
    await testInfo.attach("sell, picked up again, 390px, light", { path: file, contentType: "image/png" });

    // The edit page keeps nothing of its own.
    await page.goto(`/listings/${listingId}/edit`);
    await page.getByLabel(/^Title/).fill("KW V3 coilover kit, boxed");
    await page.waitForTimeout(2_000);
    expect(await page.evaluate(() => Object.keys(window.localStorage).filter((key) => key.startsWith("drvn:sell:kept:")).length)).toBe(1);

    // Signing out forgets it.
    await page.evaluate(() => document.querySelector<HTMLFormElement>('form[action="/logout"]')!.requestSubmit());
    await expect(page).toHaveURL(/\/login/);
    await expect.poll(kept).toBeNull();
  } finally {
    await context.close();
  }
});
