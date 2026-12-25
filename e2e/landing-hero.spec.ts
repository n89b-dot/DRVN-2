import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { assertIsolatedTestTarget } from "../tests/support/test-target";

/**
 * The front door (`/`), on the unmodified page (PRD F-1; Tuner 6.5).
 *
 * At each width and theme the first screen says what DRVN is, offers exactly
 * one search field (the page's own where the top bar has only an icon, the
 * bar's where it draws a field), Shop all parts and Sell my parts, and the
 * first row of categories; nothing covers them and nothing scrolls
 * sideways. "What do you drive?" follows as its own section, then the
 * parts for sale. Ten parts are listed first (photos, long titles, one
 * with no photo), so "For sale now" is drawn and pictured at every width.
 */

assertIsolatedTestTarget({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, projectRef: process.env.E2E_TEST_PROJECT_REF });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const stamp = Date.now();
let seller = "";
const uploaded: string[] = [];

/** Ten parts, in the order the page shows them: real photos (the repo's
 *  seed pictures), two long titles that must wrap, and one with no photo,
 *  third, so it is in the first two rows on a phone. */
const FOR_SALE: { title: string; category: string; subcategory: string; photo: string | null; cents: number }[] = [
  { title: "Titanium cat-back exhaust", category: "performance", subcategory: "exhaust", photo: "part-exhaust.jpg", cents: 184000 },
  { title: "18x9.5 forged wheels, set of four", category: "wheels-tires", subcategory: "wheels", photo: "part-wheels.jpg", cents: 210000 },
  { title: "Short shifter", category: "interior-lighting", subcategory: "interior-trim", photo: null, cents: 18500 },
  { title: "Forged monoblock wheels with Michelin Pilot Sport 4S tires, barely used, centre caps included", category: "wheels-tires", subcategory: "wheels", photo: "part-wheels-upright.jpg", cents: 345000 },
  { title: "Front lip splitter", category: "exterior-body", subcategory: "aero", photo: "golf-r-1.jpg", cents: 42000 },
  { title: "Rear diffuser", category: "exterior-body", subcategory: "aero", photo: "golf-r-2.jpg", cents: 38000 },
  { title: "Coilover kit with adjustable damping and camber plates, fronts and rears, fifteen thousand miles", category: "brakes-suspension", subcategory: "coilovers", photo: "golf-r-3.jpg", cents: 129000 },
  { title: "Carbon mirror caps", category: "exterior-body", subcategory: "mirrors-trim", photo: "golf-r-4.jpg", cents: 26000 },
  { title: "Rear wing", category: "exterior-body", subcategory: "spoilers", photo: "mr2-1.jpg", cents: 61000 },
  { title: "Carbon bonnet", category: "exterior-body", subcategory: "hoods", photo: "mr2-2.jpg", cents: 95000 },
];

test.beforeAll(async () => {
  const user = await admin.auth.admin.createUser({ email: `door-${stamp}@example.test`, email_confirm: true });
  if (user.error) throw user.error;
  seller = user.data.user.id;
  await admin.from("profiles").update({ username: `door${stamp}`, display_name: "Front door seller" }).eq("id", seller).throwOnError();
  const { default: sharp } = await import("sharp");
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, "");
  // Listed one after another, the first last, so the page (newest first)
  // shows them in this order.
  for (const [index, part] of [...FOR_SALE].reverse().entries()) {
    const listing = await admin
      .from("listings")
      .insert({ seller_id: seller, title: part.title, category: part.category, subcategory: part.subcategory, condition: "used", price_cents: part.cents, shipping_cents: 2500, currency: "USD", status: "active" })
      .select("id")
      .single();
    if (listing.error) throw listing.error;
    if (!part.photo) continue;
    const path = `${seller}/door-${stamp}-${index}.jpg`;
    const bytes = await sharp(`public/seed/${part.photo}`).resize({ width: 1200, withoutEnlargement: true }).jpeg().toBuffer();
    const put = await admin.storage.from("listing-images").upload(path, bytes, { contentType: "image/jpeg", upsert: true });
    if (put.error) throw put.error;
    uploaded.push(path);
    await admin.from("listing_images").insert({ listing_id: listing.data.id, url: `${base}/storage/v1/object/public/listing-images/${path}`, position: 0 }).throwOnError();
  }
});

test.afterAll(async () => {
  if (!seller) return;
  if (uploaded.length) await admin.storage.from("listing-images").remove(uploaded);
  await admin.from("listings").delete().eq("seller_id", seller).throwOnError();
  const removed = await admin.auth.admin.deleteUser(seller);
  if (removed.error) throw removed.error;
});

const WIDTHS = [
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
] as const;

const THEMES = ["light", "dark"] as const;
type Theme = (typeof THEMES)[number];

async function openDoor(page: Page, theme: Theme) {
  const baseURL = test.info().project.use.baseURL ?? "http://localhost:3000";
  await page.context().addCookies([{ name: "ls-theme", value: theme === "dark" ? "night" : "day", url: baseURL }]);
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
  await page.goto("/");
  const html = page.locator("html");
  if (theme === "dark") await expect(html).toHaveAttribute("data-theme", "dark");
  else await expect(html).not.toHaveAttribute("data-theme", "dark");
  await page.evaluate(() => document.fonts.ready);
}

/** Every search field a visitor can see, the top bar's and the page's. */
const visibleSearchFields = (page: Page) => page.getByRole("combobox", { name: "Search parts", exact: true }).filter({ visible: true });

/** True when the element is on the first screen and nothing is drawn over its middle. */
async function onFirstScreenUncovered(page: Page, name: string, locator: ReturnType<Page["locator"]>) {
  const seen = await locator.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return {
      top: rect.top,
      bottom: rect.bottom,
      height: window.innerHeight,
      uncovered: !!hit && (element === hit || element.contains(hit)),
    };
  });
  expect(seen.bottom, `${name} ends on the first screen`).toBeLessThanOrEqual(seen.height);
  expect(seen.uncovered, `${name} is not covered`).toBe(true);
}

for (const viewport of WIDTHS) {
  const size = `${viewport.width}x${viewport.height}`;

  test.describe(`front door @ ${size}`, () => {
    test.use({ viewport });

    for (const theme of THEMES) {
      test(`first screen: statement, one search, two buttons, the first categories; then the picker and the parts (${theme})`, async ({ page }) => {
        await openDoor(page, theme);
        const main = page.getByRole("main");

        await expect(main.getByRole("heading", { level: 1 })).toHaveText("The parts marketplace for modified cars.");

        // One search field at every width.
        await expect(visibleSearchFields(page)).toHaveCount(1);
        const pageSearch = main.getByRole("search");
        if (viewport.width <= 900) await expect(pageSearch).toBeVisible();
        else await expect(pageSearch).toBeHidden();
        await onFirstScreenUncovered(page, "the search field", visibleSearchFields(page).first());

        // On a phone the signed-out bar is there (PRD N-7): Search (the
        // Marketplace), Sell, Join.
        const bar = page.getByRole("navigation", { name: "Main", exact: true });
        if (viewport.width <= 900) {
          await expect(bar).toBeVisible();
          for (const name of ["Search", "Sell", "Join"]) await expect(bar.getByRole("link", { name, exact: true })).toBeVisible();
          await expect(bar.getByRole("link", { name: "Search", exact: true })).toHaveAttribute("href", "/marketplace");
        } else {
          await expect(bar).toBeHidden();
        }

        // The two buttons and the first row of categories, on the first
        // screen and uncovered.
        await onFirstScreenUncovered(page, "Shop all parts", main.getByRole("link", { name: "Shop all parts", exact: true }));
        await onFirstScreenUncovered(page, "Sell my parts", main.getByRole("link", { name: "Sell my parts", exact: true }).first());
        const categoryLinks = main.getByRole("list", { name: "Categories", exact: true }).getByRole("link");
        const categoryTops = await categoryLinks.evaluateAll((links) => links.map((link) => Math.round(link.getBoundingClientRect().top)));
        for (const [index, top] of categoryTops.entries()) {
          if (top !== categoryTops[0]) break;
          await onFirstScreenUncovered(page, `category ${index + 1} of the first row`, categoryLinks.nth(index));
        }

        // Then "What do you drive?", a section of its own, before the parts
        // for sale.
        const drive = main.getByRole("heading", { level: 2, name: "What do you drive?", exact: true });
        await expect(drive).toBeVisible();
        const parts = main.getByRole("region", { name: "For sale now", exact: true });
        await expect(parts).toBeVisible();
        const [driveBox, partsBox] = [await drive.boundingBox(), await parts.boundingBox()];
        expect(partsBox!.y, "For sale now follows What do you drive?").toBeGreaterThan(driveBox!.y);

        // Nothing here counts parts or claims a fit.
        await expect(main).not.toContainText(/\bfits your\b/i);
        await expect(main).not.toContainText(/\b\d[\d,]* parts\b/i);

        const { scrollWidth, clientWidth } = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        }));
        expect(scrollWidth, "no sideways scroll").toBeLessThanOrEqual(clientWidth + 1);

        // The categories' photographs are not preloaded, but wide they are
        // on the first screen and load at once, without a scroll.
        const tilePhotos = main.getByRole("list", { name: "Categories", exact: true }).locator("img");
        await expect(tilePhotos).toHaveCount(6);
        await expect(tilePhotos.first()).not.toHaveAttribute("fetchpriority", "high");
        if (viewport.width >= 1440) {
          await expect
            .poll(() => tilePhotos.evaluateAll((images) => images.every((image) => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0)), {
              message: "the six category photos have loaded without a scroll",
            })
            .toBe(true);
        }

        // Wide, Show parts stands as tall as the fields beside it, the words
        // and the fields of What do you drive? end level, and Selling and
        // Buying line up: label, heading and buttons level.
        if (viewport.width >= 1440) {
          const picker = main.getByRole("form", { name: "What do you drive?", exact: true });
          // The field is the box around the words typed and the car chosen.
          const fieldHeight = await picker.getByRole("combobox", { name: "Car" }).evaluate((element) => element.parentElement!.getBoundingClientRect().height);
          const showParts = picker.getByRole("button", { name: "Show parts", exact: true });
          const buttonHeight = await showParts.evaluate((element) => element.getBoundingClientRect().height);
          expect(Math.abs(buttonHeight - fieldHeight), "Show parts is as tall as the field").toBeLessThanOrEqual(1);
          const wordsEnd = await main.getByText(/^Tell us the car/).evaluate((element) => element.getBoundingClientRect().bottom);
          const fieldsEnd = await showParts.evaluate((element) => element.getBoundingClientRect().bottom);
          expect(Math.abs(wordsEnd - fieldsEnd), "the words and the fields end level").toBeLessThanOrEqual(2);
          const tops = async (lane: string) =>
            main.locator(`[aria-labelledby="${lane}"]`).evaluate((element) =>
              [element.querySelector("p"), element.querySelector("h3"), [...element.querySelectorAll("a")].at(-1)].map((part) => Math.round(part?.getBoundingClientRect().top ?? -1)),
            );
          const [selling, buying] = [await tops("door-selling"), await tops("door-buying")];
          for (const [index, what] of ["label", "heading", "buttons"].entries()) {
            expect(Math.abs(selling[index] - buying[index]), `Selling's and Buying's ${what} line up`).toBeLessThanOrEqual(1);
          }
        }

        // On a phone each footer link is a full touch target tall.
        if (viewport.width <= 639) {
          const heights = await page
            .getByRole("navigation", { name: "Site", exact: true })
            .getByRole("link")
            .evaluateAll((links) => links.map((link) => link.getBoundingClientRect().height));
          expect(heights.length).toBeGreaterThan(0);
          for (const height of heights) expect(height, "a footer link's touch height").toBeGreaterThanOrEqual(40);
        }

        // The whole page for review, signed out, at each width and theme.
        // Scrolled through first, so the photos further down have loaded.
        await page.evaluate(async () => {
          for (let y = 0; y < document.documentElement.scrollHeight; y += window.innerHeight) {
            window.scrollTo(0, y);
            await new Promise((resolve) => setTimeout(resolve, 150));
          }
          window.scrollTo(0, 0);
        });
        await page.waitForLoadState("networkidle").catch(() => undefined);
        await page.screenshot({ path: `test-results/design/landing/landing-${viewport.width}-${theme}.png`, fullPage: true });
      });
    }
  });
}

test.describe("front door picker", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("Show parts with no car chosen opens the Marketplace", async ({ page }) => {
    await openDoor(page, "light");
    await page.getByRole("main").getByRole("button", { name: "Show parts", exact: true }).click();
    await expect(page).toHaveURL(/\/marketplace(\?|$)/);
  });

  test("the categories open the Marketplace narrowed to that category", async ({ page }) => {
    await openDoor(page, "light");
    const categories = page.getByRole("main").getByRole("list", { name: "Categories", exact: true });
    await expect(categories.getByRole("link")).toHaveCount(6);
    await categories.getByRole("link", { name: "Wheels & Tires", exact: true }).click();
    await expect(page).toHaveURL(/\/marketplace.*wheels-tires/);
  });
});
