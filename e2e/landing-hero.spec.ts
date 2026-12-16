import { expect, test, type Page } from "@playwright/test";

/**
 * The front door (`/`), on the unmodified page (PRD F-1; Tuner 6.5).
 *
 * At each width and theme the first screen says what DRVN is, offers exactly
 * one search field (the page's own where the top bar has only an icon, the
 * bar's where it draws a field), offers "What do you drive?", and starts the
 * parts for sale before the fold; nothing covers the controls and nothing
 * scrolls sideways. The parts depend on what the stack has listed, so their
 * place is checked whenever they are drawn.
 */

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
      test(`first screen: statement, one search, the picker, the first parts (${theme})`, async ({ page }) => {
        await openDoor(page, theme);
        const main = page.getByRole("main");

        await expect(main.getByRole("heading", { level: 1 })).toHaveText("The parts marketplace for modified cars.");

        // One search field at every width.
        await expect(visibleSearchFields(page)).toHaveCount(1);
        const pageSearch = main.getByRole("search");
        if (viewport.width <= 900) await expect(pageSearch).toBeVisible();
        else await expect(pageSearch).toBeHidden();
        await onFirstScreenUncovered(page, "the search field", visibleSearchFields(page).first());

        // On a phone the signed-out bar is there (PRD N-7): Marketplace,
        // Sell, Join.
        const bar = page.getByRole("navigation", { name: "Main", exact: true });
        if (viewport.width <= 900) {
          await expect(bar).toBeVisible();
          for (const name of ["Marketplace", "Sell", "Join"]) await expect(bar.getByRole("link", { name, exact: true })).toBeVisible();
        } else {
          await expect(bar).toBeHidden();
        }

        // "What do you drive?" and its button, on the first screen.
        await expect(main.getByRole("heading", { name: "What do you drive?", exact: true })).toBeVisible();
        await onFirstScreenUncovered(page, "Show parts", main.getByRole("button", { name: "Show parts", exact: true }));

        // The parts for sale start before the fold whenever there are any.
        const parts = main.getByRole("region", { name: "For sale now", exact: true });
        if (await parts.count()) {
          const first = parts.getByRole("list", { name: "Parts for sale now", exact: true }).getByRole("listitem").first();
          const top = await first.evaluate((element) => element.getBoundingClientRect().top);
          expect(top, "the first part starts on the first screen").toBeLessThan(viewport.height);
          // On a phone the first row of photos shows whole, above the bar.
          if (viewport.width <= 900) {
            const photoBottom = await first.getByRole("img").first().evaluate((element) => element.getBoundingClientRect().bottom);
            const barTop = await bar.evaluate((element) => element.getBoundingClientRect().top);
            expect(photoBottom, "the first photos clear the bottom bar").toBeLessThanOrEqual(barTop);
          }
        }

        // Nothing here counts parts or claims a fit.
        await expect(main).not.toContainText(/\bfits your\b/i);
        await expect(main).not.toContainText(/\b\d[\d,]* parts\b/i);

        const { scrollWidth, clientWidth } = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        }));
        expect(scrollWidth, "no sideways scroll").toBeLessThanOrEqual(clientWidth + 1);

        // The categories' photographs are not preloaded (on a phone they sit
        // under the first parts), but wide they are on the first screen and
        // load at once, without a scroll.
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
