import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page, type TestInfo } from "@playwright/test";

import { assertAccessible } from "./accessibility";
import { cleanupFixtureUser, fixtureAdmin } from "./fixtures";

/**
 * Pictures for review (7.3f), the 6.1 way: each view at 390 and 1440, light
 * and dark, kept with the run (test-results/design/states/) and attached to
 * the test. Not compared. A view that fails does not stop the rest.
 *
 *   - nf-public: an address with nothing at it, signed out (the root 404)
 *   - nf-part: a part that isn't there, signed out (the public pages' 404)
 *   - nf-member: an order that isn't there, signed in ("Not here, or not yours.")
 *   - loading, errors: a page can't be made to load slowly or fail on cue,
 *     so these are drawn from /docs/components, where every example of
 *     SkeletonPage, SkeletonTable and PageProblem is drawn with the real
 *     component (global-error runs without the stylesheet and has none).
 */

function failure(error: unknown): string {
  const lines = (error instanceof Error ? error.message : String(error)).replace(/\u001b\[[0-9;]*m/g, "").split("\n");
  const looked = lines.find((line) => /^\s*Locator:/.test(line))?.trim();
  return [lines[0], looked].filter(Boolean).join(" · ");
}

/** The words of every black button or link in the page's content, the nav aside. */
async function blackButtons(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.background = "var(--ink)";
    document.body.append(probe);
    const ink = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return Array.from(document.querySelectorAll<HTMLElement>("main button, main a"))
      .filter((el) => !el.closest("nav") && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden")
      .filter((el) => getComputedStyle(el).backgroundColor === ink)
      .map((el) => el.innerText.trim());
  });
}

async function shoot(page: Page, file: string, label: string, testInfo: TestInfo) {
  const width = page.viewportSize()!.width;
  await page.setViewportSize({ width, height: Math.max(900, await page.evaluate(() => document.documentElement.scrollHeight)) });
  await page.screenshot({ path: file, animations: "disabled" });
  await testInfo.attach(label, { path: file, contentType: "image/png" });
}

const MISSING = "00000000-0000-4000-8000-000000000000";

test.describe("loading, error and not-found pictures (7.3f)", () => {
  test("the not-found pages, at 390 and 1440, light and dark (7.3f)", async ({ browser }, testInfo) => {
    test.skip(process.env.E2E_TEST_PROJECT_REF !== "local-drvn-remediation", "The signed-in 404 needs a fixture member on the isolated local stack");
    test.setTimeout(600_000);
    const baseURL = String(testInfo.project.use.baseURL);
    const admin = fixtureAdmin();
    const email = `e2e-states-pictures-${randomUUID()}@drvn.test`;
    const password = `States-pictures-${randomUUID()}!`;
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (created.error || !created.data.user) throw created.error ?? new Error("Missing states-pictures user");
    const member = created.data.user.id;
    const failures: string[] = [];
    try {
      const signedIn = await signIn(browser, baseURL, email, password);
      const VIEWS = [
        { name: "nf-public", path: "/no-such-page-7-3f", member: false, words: "Nothing at this address.", black: "Shop parts" },
        { name: "nf-part", path: `/listings/${MISSING}`, member: false, words: "Nothing at this address.", black: "Shop parts" },
        { name: "nf-member", path: `/orders/${MISSING}`, member: true, words: "Not here, or not yours.", black: "Your orders" },
      ];
      for (const view of VIEWS) {
        for (const theme of ["light", "dark"] as const) {
          for (const width of [390, 1440]) {
            const context = await browser.newContext({ baseURL, viewport: { width, height: 900 }, storageState: view.member ? signedIn : undefined });
            if (theme === "dark") await context.addCookies([{ name: "ls-theme", value: "night", url: baseURL }]);
            const page = await context.newPage();
            try {
              // Not the status: a page with a loading file may have begun to
              // stream before it found nothing, and then says so with 200.
              await page.goto(view.path);
              await expect(page).toHaveTitle("Not found - DRVN");
              await expect(page.getByRole("heading", { level: 1, name: view.words })).toBeVisible();
              // One way on, and it is the one black button.
              await expect.poll(() => blackButtons(page)).toEqual([view.black]);
              // One search a width: in the page on a phone, in the bar wider.
              if (!view.member) {
                const own = page.locator("main").getByRole("search");
                if (width === 390) await expect(own).toBeVisible();
                else await expect(own).toBeHidden();
              }
              expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
              if (width === 1440) await assertAccessible(page, `${view.path} (${theme})`);
              await shoot(page, `test-results/design/states/${view.name}-${width}-${theme}.png`, `${view.name}, ${width}px, ${theme}`, testInfo);
            } catch (error) {
              failures.push(`${view.name} at ${width}px, ${theme}: ${failure(error)}`);
            } finally {
              await context.close();
            }
          }
        }
      }
    } finally {
      await cleanupFixtureUser(member);
    }
    expect(failures, "every view's pictures").toEqual([]);
  });

  test("loading and error states from their examples, at 390 and 1440, light and dark (7.3f)", async ({ browser }, testInfo) => {
    test.setTimeout(600_000);
    const baseURL = String(testInfo.project.use.baseURL);
    const failures: string[] = [];
    for (const component of ["SkeletonPage", "SkeletonTable", "PageProblem"]) {
      for (const theme of ["light", "dark"] as const) {
        for (const width of [390, 1440]) {
          const context = await browser.newContext({ baseURL, viewport: { width, height: 900 } });
          if (theme === "dark") await context.addCookies([{ name: "ls-theme", value: "night", url: baseURL }]);
          const page = await context.newPage();
          try {
            await page.goto("/docs/components");
            const tile = page.getByRole("region", { name: component, exact: true });
            await tile.scrollIntoViewIfNeeded();
            await expect(tile).toBeVisible();
            // A loading example reads its label out and nothing else.
            if (component !== "PageProblem") await expect(tile.getByRole("status").first()).toHaveText(/^Loading.*…$/);
            else await expect(tile.getByRole("heading", { level: 1, name: "This page didn't load." })).toBeVisible();
            const file = `test-results/design/states/${component}-${width}-${theme}.png`;
            await tile.screenshot({ path: file, animations: "disabled" });
            await testInfo.attach(`${component}, ${width}px, ${theme}`, { path: file, contentType: "image/png" });
          } catch (error) {
            failures.push(`${component} at ${width}px, ${theme}: ${failure(error)}`);
          } finally {
            await context.close();
          }
        }
      }
    }
    expect(failures, "every example's pictures").toEqual([]);
  });
});

async function signIn(browser: Browser, baseURL: string, email: string, password: string) {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel(/^email$/i).fill(email);
  await page.getByLabel(/^password$/i).fill(password);
  await page.getByRole("button", { name: /log in|sign in/i }).click();
  await page.waitForURL(/\/home|\/onboarding/);
  const state = await context.storageState();
  await context.close();
  return state;
}
