import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { assertIsolatedTestTarget } from "../tests/support/test-target";
import { assertAccessible } from "./accessibility";
import { takePicture } from "./take-picture";

/**
 * Pictures of List a part for review (6.3c), the 6.1 way: each state is
 * drawn at 390, 1024 and 1440, light and dark, kept with the run
 * (test-results/design/ is uploaded with the part's artifact) and attached
 * to the test. Not compared. A state that fails does not stop the rest: the
 * failures are reported together at the end.
 *
 *   - new: a seller with a car starts a listing (the two ways in, the band,
 *     Before you publish beside the form, the floating bar)
 *   - import: the same seller checks a draft built from a post elsewhere
 *     (what came over, what to look at, no two ways in)
 *   - edit: the same seller edits a live part (one column, no checklist)
 *
 * Each also checks what the page says and where things sit: the band names
 * the five sections and turns one black when it is filled in, the bar keeps
 * to the form's column beside the panel, the fee is said once, a field
 * taken into view stops clear of the band and the bar, the band sits flush
 * under the real top bar once scrolled (pictures of that at the price and,
 * on a phone, halfway down the page), a short
 * screen lets both scroll away, and axe finds nothing in either theme.
 */
assertIsolatedTestTarget({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, projectRef: process.env.E2E_TEST_PROJECT_REF });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const stamp = Date.now();
const password = "sell-pictures-fixture-only";
const email = `sell-pictures-${stamp}@example.test`;
let sellerId = "";
let listingId = "";
let importId = "";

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
  // A draft built from a post elsewhere, as the engine leaves it ready for
  // review (status is guarded only on update). No photos came over.
  const imported = await admin
    .from("listing_imports")
    .insert({
      user_id: sellerId,
      source_mode: "url",
      source_adapter: "generic",
      source_url: "https://forum.example.com/t/akrapovic-slip-on",
      source_domain: "forum.example.com",
      status: "ready",
      normalized_source: {
        sourceType: "generic",
        text: "Akrapovič titanium slip-on for the Emira, used for one season. $1,850 shipped in the lower 48.",
      },
      extracted: {
        isSalePost: true,
        multipleItems: false,
        title: "Akrapovič titanium slip-on exhaust",
        category: "exhaust",
        condition: "used",
        priceCents: 185000,
        shippingIncluded: true,
        description: "Used for one season. No dents, tips polished.",
        needsReview: [{ field: "price", message: "The post says $1,850 shipped: check the price and shipping." }],
      },
      imported_images: [],
    })
    .select("id")
    .single()
    .throwOnError();
  importId = imported.data!.id;
});

test.afterAll(async () => {
  if (!sellerId) return;
  await admin.from("listing_imports").delete().eq("user_id", sellerId).throwOnError();
  await admin.from("listings").delete().eq("seller_id", sellerId).throwOnError();
  await admin.from("cars").delete().eq("owner_id", sellerId).throwOnError();
  const deleted = await admin.auth.admin.deleteUser(sellerId);
  if (deleted.error) throw deleted.error;
});

/** A failure in one line, naming what it looked for: Playwright's first
 *  line only says what kind of check failed. */
function failure(error: unknown): string {
  // Playwright colours its messages; the colour codes go.
  const lines = (error instanceof Error ? error.message : String(error)).replace(/\u001b\[[0-9;]*m/g, "").split("\n");
  const looked = lines.find((line) => /^\s*Locator:/.test(line))?.trim();
  const got = lines.find((line) => /^\s*(Received|Error):/.test(line) && line !== lines[0])?.trim();
  return [lines[0], looked, got].filter(Boolean).join(" · ");
}

/** The focused field stands clear of the sticky band above and the floating bar below. */
/** The seller, signed in once: the session every picture's context starts from. */
async function signedInState(browser: Browser, baseURL: string) {
  const login = await browser.newContext({ baseURL });
  try {
    const signIn = await login.newPage();
    await signIn.goto("/login");
    await signIn.getByLabel(/email/i).fill(email);
    await signIn.getByLabel(/^password$/i).fill(password);
    await signIn.getByRole("button", { name: /log in|sign in/i }).click();
    await expect(signIn).not.toHaveURL(/\/login/);
    return await login.storageState();
  } finally {
    await login.close();
  }
}

async function fieldClear(page: Page, field: string) {
  await page.locator(field).focus();
  await expect.poll(async () => {
    const box = await page.locator(field).boundingBox();
    const band = await page.getByRole("navigation", { name: "Sections", exact: true }).boundingBox();
    const bar = await page.getByTestId("action-footer").boundingBox();
    return box!.y >= band!.y + band!.height - 1 && box!.y + box!.height <= bar!.y + 1;
  }).toBe(true);
}

test("sell pictures: a new listing, an imported draft and an edit, at 390, 1024 and 1440, light and dark (6.3c)", async ({ browser }, testInfo) => {
  test.setTimeout(600_000);
  const failures: string[] = [];
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  const session = await signedInState(browser, baseURL);

  for (const state of ["new", "import", "edit"] as const) {
    await test.step(state, async () => {
      for (const theme of ["light", "dark"] as const) {
        for (const width of [390, 1024, 1440]) {
          let context;
          try {
            context = await browser.newContext({ baseURL, viewport: { width, height: 900 }, storageState: session });
            if (theme === "dark") await context.addCookies([{ name: "ls-theme", value: "night", url: baseURL }]);
            const page = await context.newPage();
            await page.goto(state === "new" ? "/sell" : state === "import" ? `/sell?import=${importId}` : `/listings/${listingId}/edit`);
            const main = page.locator("main");
            await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
            if (theme === "dark") await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
            else await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");

            // The band names the five sections; the first is where you are.
            const band = page.getByRole("navigation", { name: "Sections", exact: true });
            await expect(band.getByRole("link")).toHaveText(SECTIONS.map((name) => new RegExp(`^${name.replace(/[&]/g, "\\$&")}`)));
            await expect(band.getByRole("link").first()).toHaveAttribute("aria-current", "location");

            const bar = page.getByTestId("action-footer");
            if (state !== "edit") {
              if (state === "new") {
                await expect(page.getByRole("heading", { level: 1 })).toHaveText(/List a\s*part\./);
                await expect(main.getByRole("heading", { name: "Already listed it somewhere else?", exact: true })).toBeVisible();
                await expect(main.getByRole("heading", { name: "Start from scratch", exact: true })).toBeVisible();
              } else {
                // An imported draft has chosen its way in: it says where it
                // came from and what to look at, and the two ways in are gone.
                await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Check your\s*listing\./);
                await expect(main.getByText("Imported from forum.example.com — check the details before publishing.")).toBeVisible();
                // Said in the import's list, and again under the price it is about.
                await expect(main.getByRole("status").getByText("The post says $1,850 shipped: check the price and shipping.", { exact: true })).toBeVisible();
                await expect(main.getByRole("heading", { name: "Start from scratch", exact: true })).toHaveCount(0);
                await expect(page.locator("#sell-title")).toHaveValue("Akrapovič titanium slip-on exhaust");
              }
              const checklist = page.locator("#publish-checklist");
              await expect(checklist).toContainText("Before you publish.");
              await expect(checklist).toContainText("No source car linked.");
              await expect(bar).toContainText("Draft, not public yet");
              await expect(bar.getByRole("button", { name: "Save draft", exact: true })).toBeVisible();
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
              await expect(main.getByRole("heading", { name: "Start from scratch", exact: true })).toHaveCount(0);
              await expect(bar).toContainText("Changes show on the market as soon as you save.");
              await expect(bar.getByRole("button", { name: "Save draft", exact: true })).toHaveCount(0);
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
                await expect(page.getByRole("radiogroup", { name: /^Part type/ })).toBeVisible();
                const used = page.getByRole("radiogroup", { name: "Condition", exact: true }).getByRole("radio", { name: "Used", exact: true });
                await expect(used).toBeChecked();
                await used.focus();
                await page.keyboard.press("ArrowRight");
                await expect(used).not.toBeChecked();
                await page.keyboard.press("ArrowLeft");
                await expect(used).toBeChecked();
                await page.locator("#sell-price").fill("1450");
                await page.locator('input[name="shipping"]').fill("65");
                await expect(band.getByRole("link", { name: /^Price, shipping & location\s*, done$/ })).toBeVisible();
              }
              await page.evaluate(() => window.scrollTo(0, 0));
              await fieldClear(page, "#sell-price");
              // Scrolled, the band sits flush under the real top bar: no
              // gap, not slid under it. Drawn as the screen shows it.
              const header = (await page.getByRole("banner").first().boundingBox())!;
              const stuck = (await band.boundingBox())!;
              expect(Math.abs(stuck.y - (header.y + header.height))).toBeLessThanOrEqual(1);
              const scrolled = `test-results/design/sell/${state}-${width}-scrolled.png`;
              await takePicture(page, { path: scrolled, animations: "disabled" });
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
              // The checks leave the price focused; the pictures show the
              // form at rest, so its ring doesn't read as a filled field's.
              await page.locator("#sell-price").blur();
            }

            // On a phone, halfway down the page: the band sits flush under the
            // real top bar, drawn as the screen shows it.
            if (width === 390) {
              await page.evaluate(() => window.scrollTo(0, Math.round((document.documentElement.scrollHeight - window.innerHeight) / 2)));
              await expect.poll(async () => {
                const header = (await page.getByRole("banner").first().boundingBox())!;
                const stuck = (await band.boundingBox())!;
                return Math.abs(stuck.y - (header.y + header.height));
              }).toBeLessThanOrEqual(1);
              const halfway = `test-results/design/sell/${state}-390-halfway-${theme}.png`;
              await takePicture(page, { path: halfway, animations: "disabled" });
              await testInfo.attach(`sell, ${state}, 390px, halfway down, ${theme}`, { path: halfway, contentType: "image/png" });
              await page.evaluate(() => window.scrollTo(0, 0));
            }

            // The window is made as tall as the page and drawn as it is (a
            // full-page capture lays the page out again without its scripts).
            await page.setViewportSize({ width, height: Math.max(900, await page.evaluate(() => document.documentElement.scrollHeight)) });
            // The taller window moves the band's needle; let it stand still
            // first, so the needle and the tall ticks beside it are drawn in
            // one place (a capture mid-swing showed them apart at 390).
            await page.waitForFunction(() =>
              document.getAnimations().every((motion) => motion.playState !== "running" || motion.effect?.getTiming().iterations === Infinity),
            );
            await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
            const file = `test-results/design/sell/${state}-${width}-${theme}.png`;
            await takePicture(page, { path: file, animations: "disabled" });
            await testInfo.attach(`sell, ${state}, ${width}px, ${theme}`, { path: file, contentType: "image/png" });
          } catch (error) {
            failures.push(`${state} at ${width}px, ${theme}: ${failure(error)}`);
          } finally {
            await context?.close();
          }
        }
      }
    });
  }
  expect(failures, "every state's pictures").toEqual([]);
});

test("the pieces 6.3e changed, close up: the grades with their meanings, the no-car row, the band at 390, and what the form says as it saves and when a save fails (6.3e)", async ({ browser }, testInfo) => {
  test.setTimeout(180_000);
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  const session = await signedInState(browser, baseURL);
  for (const theme of ["light", "dark"] as const) {
    const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, storageState: session });
    try {
      if (theme === "dark") await context.addCookies([{ name: "ls-theme", value: "night", url: baseURL }]);
      const page = await context.newPage();
      await page.goto("/sell");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const shoot = async (name: string, what: Locator) => {
        await what.scrollIntoViewIfNeeded();
        await page.waitForFunction(() =>
          document.getAnimations().every((motion) => motion.playState !== "running" || motion.effect?.getTiming().iterations === Infinity),
        );
        const file = `test-results/design/sell/${name}-390-${theme}.png`;
        await takePicture(what, { path: file, animations: "disabled" });
        await testInfo.attach(`sell, ${name}, 390px, ${theme}`, { path: file, contentType: "image/png" });
      };

      // The band at the top: the needle under Photos, where the page is.
      await shoot("band", page.getByRole("navigation", { name: "Sections", exact: true }));

      // Every grade with what it means, before one is chosen ("Not graded" is the start).
      const grades = page.getByRole("radiogroup", { name: /^Grade/ });
      await expect(grades.getByRole("radio", { name: /^Not graded/ })).toBeChecked();
      await shoot("grades", grades);

      // The source car: the no-car row first, its words at the field's text start.
      const source = page.getByRole("radiogroup", { name: "Source car" });
      await expect(source.getByRole("radio", { name: /^Bought spare/ })).toBeVisible();
      await shoot("source-car", source);

      if (theme === "light") {
        // As it saves: the draft's own button says so, and Publish stays as it is.
        await page.getByLabel(/^Title/).fill("Close-up: Recaro Pole Position seat");
        await page.locator('input[type="radio"][name="category"]').first().check();
        await page.locator("#sell-price").fill("640.00");
        let release: (how: "abort") => void = () => {};
        const held = new Promise<"abort">((done) => (release = done));
        await page.route("**/sell", async (route) => {
          if (route.request().method() !== "POST") return route.continue();
          await held;
          await route.abort("failed");
        });
        const bar = page.getByTestId("action-footer");
        await bar.getByRole("button", { name: "Save draft" }).click();
        await expect(bar.getByRole("button", { name: "Saving…" })).toBeVisible();
        await expect(bar.getByRole("button", { name: "Publish" })).toBeVisible();
        await shoot("saving", bar);
        // The save fails: the bar says so, and the draft is still in the form.
        release("abort");
        await expect(bar).toContainText("Couldn’t confirm the save. Your draft is still here; try again.");
        await expect(page.getByLabel(/^Title/)).toHaveValue("Close-up: Recaro Pole Position seat");
        await shoot("save-failed", bar);
      }
    } finally {
      await context.close();
    }
  }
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
    const kept = () => page.evaluate((key) => window.localStorage.getItem(key), `drvn:sell:kept:${sellerId}/new`);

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
    // The reload would put the member back mid-form; a picked-up form opens at the top, at its notice.
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    const shootKept = async (name: string, label: string) => {
      await page.waitForFunction(() =>
        document.getAnimations().every((motion) => motion.playState !== "running" || motion.effect?.getTiming().iterations === Infinity),
      );
      const file = `test-results/design/sell/${name}.png`;
      await takePicture(page, { path: file, animations: "disabled" });
      await testInfo.attach(label, { path: file, contentType: "image/png" });
    };
    await shootKept("kept-390-light", "sell, picked up again, 390px, light");

    // A fresh visit, dark.
    await context.addCookies([{ name: "ls-theme", value: "night", url: baseURL }]);
    await page.goto("/sell");
    await expect(notice).toBeVisible({ timeout: 15_000 });
    await shootKept("kept-390-dark", "sell, picked up again, 390px, dark");
    await context.clearCookies({ name: "ls-theme" });

    // A photo the server couldn't check: it stays kept, the form says so, with Try again.
    await page.evaluate((key) => {
      const copy = JSON.parse(window.localStorage.getItem(key)!);
      copy.photos = [{ url: `${window.location.origin}/storage/v1/object/public/listing-images/kept/front.jpg`, alt: "Front" }];
      window.localStorage.setItem(key, JSON.stringify(copy));
    }, `drvn:sell:kept:${sellerId}/new`);
    const refuseActions = (route: import("@playwright/test").Route) =>
      route.request().method() === "POST" && route.request().headers()["next-action"] ? route.abort("failed") : route.continue();
    await page.route("**/sell", refuseActions);
    await page.goto("/sell");
    await expect(notice).toContainText("Your photo couldn't be loaded just now. It's still kept on this device.", { timeout: 15_000 });
    await expect(notice.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(await kept()).toContain("kept/front.jpg");
    await shootKept("kept-photo-unread-390-light", "sell, a kept photo that couldn't be loaded, 390px, light");
    await page.unroute("**/sell", refuseActions);

    // The edit page keeps nothing of its own.
    await page.goto(`/listings/${listingId}/edit`);
    await page.getByLabel(/^Title/).fill("KW V3 coilover kit, boxed");
    await page.waitForTimeout(2_000);
    expect(await page.evaluate(() => Object.keys(window.localStorage).filter((key) => key.startsWith("drvn:sell:kept:")).length)).toBe(1);

    // Signing out forgets it.
    await page.getByRole("button", { name: "Open the menu" }).click();
    await page.getByRole("dialog", { name: "Menu", exact: true }).getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login/);
    await expect.poll(kept).toBeNull();
  } finally {
    await context.close();
  }
});
