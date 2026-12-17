import { createHmac, randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Browser, type BrowserContext, type Page, type TestInfo } from "@playwright/test";

import { assertAccessible } from "./accessibility";
import { cleanupFixtureUser, confirmAdminAuthenticator, fixtureAdmin } from "./fixtures";
import { takePicture } from "./take-picture";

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
 *   - share-*: the four share images (7.3e) as the app serves them: a part
 *     and a car with no photo and a long name, a member with that car, and
 *     DRVN's own.
 */

/** A failure in one line, naming what it looked for and what it got. */
function failure(error: unknown): string {
  const lines = (error instanceof Error ? error.message : String(error)).replace(/\u001b\[[0-9;]*m/g, "").split("\n");
  const looked = lines.find((line) => /^\s*Locator:/.test(line))?.trim();
  const got = lines.find((line) => /^\s*(Received|Error):/.test(line) && line !== lines[0])?.trim();
  // A deep-equality failure says what differed only in its diff lines: keep them.
  const diff = lines
    .filter((line) => /^\s*[+-]\s/.test(line) && !/^\s*[+-] (Expected|Received)\b/.test(line))
    .map((line) => line.trim())
    .slice(0, 12);
  return [lines[0], looked, got, ...diff].filter(Boolean).join(" · ");
}

function totp(secret: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret.toUpperCase().replaceAll("=", "")]
    .map((character) => alphabet.indexOf(character).toString(2).padStart(5, "0"))
    .join("");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", key).update(counter).digest();
  return ((digest.readUInt32BE(digest[19] & 15) & 0x7fffffff) % 1_000_000).toString().padStart(6, "0");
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
  await takePicture(page, { path: file, animations: "disabled" });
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
      // A member who has finished joining: with no handle, a member's page
      // sends them to Welcome instead.
      await admin
        .from("profiles")
        .update({ username: `statespics${randomUUID().replaceAll("-", "").slice(0, 10)}`, display_name: "States pictures" })
        .eq("id", member)
        .throwOnError();
      const signedIn = await signIn(browser, baseURL, email, password);
      const VIEWS = [
        // The title is each page's own: a part and an order name themselves
        // in their generateMetadata before they find nothing.
        { name: "nf-public", path: "/no-such-page-7-3f", member: false, title: "Not found - DRVN", words: "Nothing at this address.", black: "Shop parts" },
        { name: "nf-part", path: `/listings/${MISSING}`, member: false, title: "Listing not found - DRVN", words: "Nothing at this address.", black: "Shop parts" },
        { name: "nf-member", path: `/orders/${MISSING}`, member: true, title: `Order ${MISSING.slice(0, 8)} - DRVN`, words: "Not here, or not yours.", black: "Your orders" },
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
              await expect(page).toHaveTitle(view.title);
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

  test("the four share images, with no photo and a long name (7.3e)", async ({ page, request }, testInfo) => {
    test.skip(process.env.E2E_TEST_PROJECT_REF !== "local-drvn-remediation", "The part, car and member need fixtures on the isolated local stack");
    test.setTimeout(300_000);
    const baseURL = String(testInfo.project.use.baseURL);
    const admin = fixtureAdmin();
    const token = randomUUID().slice(0, 8);
    const created = await admin.auth.admin.createUser({ email: `e2e-share-pictures-${randomUUID()}@drvn.test`, password: `Share-pictures-${randomUUID()}!`, email_confirm: true });
    if (created.error || !created.data.user) throw created.error ?? new Error("Missing share-pictures user");
    const member = created.data.user.id;
    const username = `share${token}`;
    const slug = `share-pictures-${token}`;
    const failures: string[] = [];
    try {
      await admin.from("profiles").update({ username, display_name: "Rui Matsuda" }).eq("id", member).throwOnError();
      await admin
        .from("cars")
        .insert({ owner_id: member, slug, year: 2004, make: "Mercedes-Benz", model: "E 55 AMG Estate 4MATIC with the Designo Edition package", is_public: true })
        .throwOnError();
      const listing = await admin
        .from("listings")
        .insert({
          seller_id: member,
          title: "Akrapovič Evolution Line titanium exhaust with carbon tailpipes for the 2004 Mercedes-Benz E 55 AMG Estate",
          category: "performance",
          price_cents: 215000,
          shipping_cents: 0,
          currency: "USD",
          status: "active",
        })
        .select("id")
        .single()
        .throwOnError();
      // Inside a route group Next adds a hash to an image's address, so a
      // part's, a car's and a member's image are found the way a chat finds
      // them: the page's own og:image, which also proves the page points at
      // it. Its path is fetched here, in case metadataBase names another host.
      // DRVN's own sits at the root, at a plain address.
      const IMAGES = [
        { name: "share-part", page: `/listings/${listing.data!.id}` },
        { name: "share-car", page: `/cars/${slug}` },
        { name: "share-member", page: `/u/${username}` },
        { name: "share-drvn", path: "/opengraph-image" },
      ];
      mkdirSync("test-results/design/states", { recursive: true });
      for (const image of IMAGES) {
        try {
          let path = image.path;
          if (!path) {
            await page.goto(`${baseURL}${image.page}`);
            const said = await page.locator('meta[property="og:image"]').first().getAttribute("content");
            expect(said, `${image.page} names its share image`).toBeTruthy();
            const url = new URL(said!, baseURL);
            path = `${url.pathname}${url.search}`;
            expect(path, `${image.page}'s share image is its own`).toContain(`${image.page}/opengraph-image`);
          }
          const response = await request.get(`${baseURL}${path}`);
          expect(response.status(), path).toBe(200);
          expect(response.headers()["content-type"], path).toContain("image/png");
          const file = `test-results/design/states/${image.name}.png`;
          writeFileSync(file, await response.body());
          await testInfo.attach(image.name, { path: file, contentType: "image/png" });
        } catch (error) {
          failures.push(`${image.name}: ${failure(error)}`);
        }
      }
    } finally {
      await cleanupFixtureUser(member);
    }
    expect(failures, "every share image").toEqual([]);
  });

  test("loading and error states from their examples, at 390 and 1440, light and dark (7.3f)", async ({ browser }, testInfo) => {
    test.skip(process.env.E2E_TEST_PROJECT_REF !== "local-drvn-remediation", "Staff fixtures are restricted to the isolated local stack");
    test.setTimeout(600_000);
    const baseURL = String(testInfo.project.use.baseURL);
    // /docs is a 404 to anyone but an admin through the authenticator step.
    const admin = fixtureAdmin();
    const stamp = randomUUID();
    const password = `States-docs-${stamp}!`;
    const made = await admin.auth.admin.createUser({ email: `e2e-states-docs-${stamp}@drvn.test`, password, email_confirm: true });
    if (made.error || !made.data.user) throw made.error ?? new Error("Missing staff fixture");
    const staffId = made.data.user.id;
    const failures: string[] = [];
    try {
      await admin.from("admin_users").insert({ user_id: staffId, role: "admin" }).throwOnError();
      const staff = await staffSession(browser, baseURL, made.data.user.email!, password, staffId, admin);
      for (const component of ["SkeletonPage", "SkeletonTable", "PageProblem"]) {
        for (const theme of ["light", "dark"] as const) {
          for (const width of [390, 1440]) {
            const context = await browser.newContext({ baseURL, viewport: { width, height: 900 }, storageState: staff });
            if (theme === "dark") await context.addCookies([{ name: "ls-theme", value: "night", url: baseURL }]);
            const page = await context.newPage();
            try {
              await page.goto("/docs/components");
              const tile = page.getByRole("region", { name: component, exact: true });
              // A miss fails at once, not when the test's time runs out.
              await expect(tile).toBeVisible({ timeout: 15_000 });
              await tile.scrollIntoViewIfNeeded({ timeout: 5_000 });
              // A loading example reads its label out and nothing else.
              if (component !== "PageProblem") await expect(tile.getByRole("status").first()).toHaveText(/^Loading.*…$/);
            // A loading row draws its text lines beside its photo box at every
            // width (a phone once hid them with a rule for a lost third column).
            if (component !== "PageProblem") {
              const lines = tile.getByTestId("ghost-lines");
              await expect(lines.first()).toBeVisible();
              const boxes = await lines.evaluateAll((all) => all.map((el) => el.getBoundingClientRect().width));
              expect(boxes.filter((w) => w < 40), "every loading row's text lines have room").toEqual([]);
            }
              else await expect(tile.getByRole("heading", { level: 1, name: "This page didn't load." })).toBeVisible();
              // Every ghost stays inside the loading shape it belongs to: the
              // order shape's two pills once ran 22px past it at 390.
              const outside = await tile.evaluate((root) =>
                [...root.querySelectorAll<HTMLElement>('[aria-hidden="true"] *')]
                  .filter((el) => {
                    const box = el.closest('[aria-hidden="true"]')!;
                    return el.getBoundingClientRect().right > box.getBoundingClientRect().right + 1;
                  })
                  .map((el) => `${el.tagName.toLowerCase()} (${Math.round(el.getBoundingClientRect().width)}px wide)`)
              );
              expect(outside, "no loading shape runs past its block").toEqual([]);
              expect(await page.evaluate(() => document.documentElement.scrollWidth), "the page doesn't scroll sideways").toBeLessThanOrEqual(width);
              const file = `test-results/design/states/${component}-${width}-${theme}.png`;
              await takePicture(tile, { path: file, animations: "disabled" });
              await testInfo.attach(`${component}, ${width}px, ${theme}`, { path: file, contentType: "image/png" });
            } catch (error) {
              failures.push(`${component} at ${width}px, ${theme}: ${failure(error)}`);
            } finally {
              await context.close();
            }
          }
        }
      }
    } finally {
      await cleanupFixtureUser(staffId);
    }
    expect(failures, "every example's pictures").toEqual([]);
  });
});

/** Signs an admin in and through the authenticator step, and keeps the session. */
async function staffSession(
  browser: Browser,
  baseURL: string,
  email: string,
  password: string,
  staffId: string,
  admin: ReturnType<typeof fixtureAdmin>,
): Promise<Awaited<ReturnType<BrowserContext["storageState"]>>> {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel(/^email$/i).fill(email);
  await page.getByLabel(/^password$/i).fill(password);
  await page.getByRole("button", { name: /log in|sign in/i }).click();
  await expect(page).not.toHaveURL(/\/login/);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin-verify/);
  await page.getByRole("button", { name: "Set up authenticator" }).click();
  const secret = page.locator("code");
  await expect(secret).toBeVisible();
  await page.getByLabel("Authenticator code").fill(totp((await secret.textContent())!));
  await page.getByRole("button", { name: /verify/i }).click();
  await confirmAdminAuthenticator(page, admin, staffId, "/docs");
  await expect(page).toHaveURL(/\/docs$/);
  const state = await context.storageState();
  await context.close();
  return state;
}

async function signIn(browser: Browser, baseURL: string, email: string, password: string) {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel(/^email$/i).fill(email);
  await page.getByLabel(/^password$/i).fill(password);
  await page.getByRole("button", { name: /log in|sign in/i }).click();
  await page.waitForURL(/\/home/);
  const state = await context.storageState();
  await context.close();
  return state;
}
