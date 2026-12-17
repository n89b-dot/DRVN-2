import { randomUUID } from "node:crypto";

import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { assertIsolatedTestTarget } from "../tests/support/test-target";

/**
 * The phone menu on a short phone (round 9). With the browser's own bars
 * showing, a phone leaves about 664px for the page. The moon (the members'
 * only theme control, DESIGN.md) sits at the foot of the menu, beside Sign
 * out when signed in; the foot never scrolls, so both are in view at 390 x
 * 664 and 320 x 568, signed in and out. The choice survives a reload. A long
 * name is cut, never pushing Close out. Runs in all three browser engines,
 * in both themes.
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

async function visit(
  browser: Browser,
  baseURL: string,
  size: { width: number; height: number },
  night: boolean,
  member: boolean
) {
  const context = await browser.newContext({ baseURL, viewport: size });
  if (night) await context.addCookies([{ name: "ls-theme", value: "night", url: baseURL }]);
  const page = await context.newPage();
  if (member) {
    await page.goto("/login");
    await page.getByLabel(/email/i).fill(email);
    await page.getByLabel(/^password$/i).fill(password);
    await page.getByRole("button", { name: /log in|sign in/i }).click();
    await expect(page).not.toHaveURL(/\/login/);
  }
  await page.goto(member ? "/home" : "/marketplace");
  return { context, page };
}

async function openMenu(page: Page) {
  const menu = page.getByRole("dialog", { name: "Menu", exact: true });
  // A press before the page has hydrated does nothing (seen once in
  // Firefox): press again until the menu opens.
  await expect(async () => {
    if (!(await menu.isVisible())) await page.getByRole("button", { name: "Open the menu" }).click();
    await expect(menu).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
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

const SIZES = [
  { width: 390, height: 664 },
  { width: 320, height: 568 },
];

for (const night of [false, true]) {
  const theme = night ? "dark" : "light";

  for (const member of [true, false]) {
    for (const size of SIZES) {
      const who = member ? "signed in" : "signed out";
      test(`${who}, on a ${size.width} x ${size.height} phone the menu's moon${member ? " and Sign out are" : " is"} in view (${theme})`, async ({ browser }, testInfo) => {
        const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
        const { context, page } = await visit(browser, baseURL, size, night, member);
        try {
          const menu = await openMenu(page);
          const moon = menu.getByRole("button", { name: night ? "Switch to light theme" : "Switch to dark theme" });
          const box = await expectInView(page, moon, "the moon");
          // A finger-sized target.
          expect(box.width).toBeGreaterThanOrEqual(44);
          expect(box.height).toBeGreaterThanOrEqual(44);
          await expectInView(page, menu.getByRole("button", { name: "Close the menu" }), "Close");
          if (member) {
            const signOut = await expectInView(page, menu.getByRole("button", { name: "Sign out" }), "Sign out");
            // On one line with the moon.
            expect(Math.abs(signOut.y + signOut.height / 2 - (box.y + box.height / 2))).toBeLessThan(4);
            await expect(menu.getByText("Log out")).toHaveCount(0);
          }
          // The list scrolls clear of the foot: its last row can be brought
          // wholly above the moon.
          const rows = menu.getByRole("navigation", { name: "All sections" }).getByRole("link");
          const last = rows.last();
          await last.scrollIntoViewIfNeeded();
          const lastBox = (await last.boundingBox())!;
          expect(lastBox.y + lastBox.height, "the list's last row, above the foot").toBeLessThanOrEqual(box.y + 0.5);
        } finally {
          await context.close();
        }
      });
    }

    test(`${member ? "signed in" : "signed out"}, the menu's moon turns the page over, and the choice survives a reload (${theme})`, async ({ browser }, testInfo) => {
      const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
      const { context, page } = await visit(browser, baseURL, SIZES[0], night, member);
      try {
        const html = page.locator("html");
        const menu = await openMenu(page);
        const moon = menu.getByRole("button", { name: night ? "Switch to light theme" : "Switch to dark theme" });
        await expect(moon).toHaveAttribute("aria-pressed", String(night));
        await moon.click();
        if (night) await expect(html).not.toHaveAttribute("data-theme", "dark");
        else await expect(html).toHaveAttribute("data-theme", "dark");
        const turned = menu.getByRole("button", { name: night ? "Switch to dark theme" : "Switch to light theme" });
        await expect(turned).toHaveAttribute("aria-pressed", String(!night));
        expect((await context.cookies()).find((c) => c.name === "ls-theme")?.value).toBe(night ? "day" : "night");

        // A reload keeps it, and the menu's moon agrees with the page.
        await page.reload();
        if (night) await expect(html).not.toHaveAttribute("data-theme", "dark");
        else await expect(html).toHaveAttribute("data-theme", "dark");
        const again = await openMenu(page);
        await expect(again.getByRole("button", { name: night ? "Switch to dark theme" : "Switch to light theme" })).toHaveAttribute(
          "aria-pressed",
          String(!night)
        );

        if (member) {
          // Sign out signs out.
          await again.getByRole("button", { name: "Sign out" }).click();
          await expect(page).toHaveURL(/\/login/);
        }
      } finally {
        await context.close();
      }
    });
  }
}
