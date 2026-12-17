import { randomUUID } from "node:crypto";

import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { assertIsolatedTestTarget } from "../tests/support/test-target";

/**
 * The phone menu on a short phone (round 9). With the browser's own bars
 * showing, a phone leaves about 664px for the page: the theme switch sits at
 * the top of the menu, beside the member and Close, and Sign out is in view
 * without scrolling. A long name is cut, never pushing the switch out. Runs
 * in all three browser engines, in both themes.
 */
assertIsolatedTestTarget({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, projectRef: process.env.E2E_TEST_PROJECT_REF });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const tag = randomUUID().slice(0, 8);
const password = "phone-menu-fixture-only";
const email = `phone-menu-${tag}@example.test`;
let memberId = "";

test.beforeAll(async () => {
  const made = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (made.error) throw made.error;
  memberId = made.data.user.id;
  await admin
    .from("profiles")
    .update({ username: `phonemenu${tag}`, display_name: "Alexandrina Konstantinopoulou-Fitzwilliam" })
    .eq("id", memberId)
    .throwOnError();
});

test.afterAll(async () => {
  if (!memberId) return;
  const deleted = await admin.auth.admin.deleteUser(memberId);
  if (deleted.error) throw deleted.error;
});

async function signedIn(browser: Browser, baseURL: string, size: { width: number; height: number }, night: boolean) {
  const context = await browser.newContext({ baseURL, viewport: size });
  if (night) await context.addCookies([{ name: "ls-theme", value: "night", url: baseURL }]);
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/^password$/i).fill(password);
  await page.getByRole("button", { name: /log in|sign in/i }).click();
  await expect(page).not.toHaveURL(/\/login/);
  await page.goto("/home");
  return { context, page };
}

async function openMenu(page: Page) {
  await page.getByRole("button", { name: "Open the menu" }).click();
  const menu = page.getByRole("dialog", { name: "Menu", exact: true });
  await expect(menu).toBeVisible();
  return menu;
}

/** Wholly inside the screen, with nothing to scroll first. */
async function expectInView(page: Page, target: Locator, what: string) {
  await expect(target, what).toBeVisible();
  const box = await target.boundingBox();
  const screen = page.viewportSize()!;
  expect(box, what).not.toBeNull();
  expect(box!.x, `${what}: left edge`).toBeGreaterThanOrEqual(0);
  expect(box!.y, `${what}: top edge`).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width, `${what}: right edge`).toBeLessThanOrEqual(screen.width + 0.5);
  expect(box!.y + box!.height, `${what}: bottom edge`).toBeLessThanOrEqual(screen.height + 0.5);
  return box!;
}

for (const night of [false, true]) {
  const theme = night ? "dark" : "light";

  test(`on a 390 x 664 phone the menu's theme switch and Sign out are in view, and work (${theme})`, async ({ browser }, testInfo) => {
    const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
    const { context, page } = await signedIn(browser, baseURL, { width: 390, height: 664 }, night);
    try {
      const menu = await openMenu(page);
      const switchTo = (to: boolean) => menu.getByRole("button", { name: to ? "Switch to dark theme" : "Switch to light theme" });

      const button = switchTo(!night);
      const box = await expectInView(page, button, "the theme switch");
      // A finger-sized target.
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      await expectInView(page, menu.getByRole("button", { name: "Close the menu" }), "Close");
      await expectInView(page, menu.getByRole("button", { name: "Sign out" }), "Sign out");
      await expect(menu.getByText("Log out")).toHaveCount(0);

      // The switch turns the page over and keeps it in the cookie.
      await expect(button).toHaveAttribute("aria-pressed", String(night));
      await button.click();
      if (night) await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");
      else await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await expect(switchTo(night)).toHaveAttribute("aria-pressed", String(!night));
      const cookie = (await context.cookies()).find((c) => c.name === "ls-theme");
      expect(cookie?.value).toBe(night ? "day" : "night");

      // Sign out signs out.
      await menu.getByRole("button", { name: "Sign out" }).click();
      await expect(page).toHaveURL(/\/login/);
    } finally {
      await context.close();
    }
  });

  test(`on a 320 x 568 phone the menu's theme switch is in view (${theme})`, async ({ browser }, testInfo) => {
    const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
    const { context, page } = await signedIn(browser, baseURL, { width: 320, height: 568 }, night);
    try {
      const menu = await openMenu(page);
      await expectInView(page, menu.getByRole("button", { name: night ? "Switch to light theme" : "Switch to dark theme" }), "the theme switch");
      await expectInView(page, menu.getByRole("button", { name: "Close the menu" }), "Close");
    } finally {
      await context.close();
    }
  });
}
