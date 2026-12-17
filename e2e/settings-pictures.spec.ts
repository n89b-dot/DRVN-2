import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { assertIsolatedTestTarget } from "../tests/support/test-target";
import { takePicture } from "./take-picture";

/**
 * Pictures of Settings for review (7.2e), drawn at 390 and 1440, light and
 * dark, and kept with the run (test-results/design/settings/). A member with
 * a profile and parts for sale, so the rows say real values: the list (on a
 * phone alone; wide with Sign-in open beside it), Notifications' switches,
 * Your profile and Delete your account.
 *
 * Each also checks the page's one h1: "Settings." on the list; the open
 * thing's own name on its page, with "← Settings" back to the list on a
 * phone, and the open row marked wide.
 */
assertIsolatedTestTarget({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, projectRef: process.env.E2E_TEST_PROJECT_REF });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const stamp = Date.now();
const email = `settings-${stamp}@example.test`;
const password = "settings-pictures-fixture-only";
let member = "";

test.beforeAll(async () => {
  const made = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (made.error) throw made.error;
  member = made.data.user.id;
  await admin
    .from("profiles")
    .update({ username: `settings${stamp}`, display_name: "Marisol Vega", bio: "Track days and a slow Datsun restoration.", location: "Austin, TX" })
    .eq("id", member)
    .throwOnError();
  await admin
    .from("listings")
    .insert([
      { seller_id: member, title: "KW V3 coilover kit", category: "brakes-suspension", price_cents: 129000, shipping_cents: 2500, currency: "USD", status: "active", condition: "used" },
      { seller_id: member, title: "Recaro Sportster CS seats", category: "interior-lighting", price_cents: 180000, shipping_cents: 0, currency: "USD", status: "active", condition: "used" },
    ])
    .throwOnError();
});

test.afterAll(async () => {
  if (!member) return;
  await admin.from("listings").delete().eq("seller_id", member).throwOnError();
  const deleted = await admin.auth.admin.deleteUser(member);
  if (deleted.error) throw deleted.error;
});

const SHOTS = [
  { name: "list", path: "/settings", h1: "Settings." },
  { name: "notifications", path: "/settings/notifications", h1: "Notifications" },
  { name: "profile", path: "/settings/profile", h1: "Your profile" },
  { name: "delete", path: "/settings/delete", h1: "Delete your account" },
] as const;

test("settings pictures: the list, notifications, profile and delete, at 390 and 1440, light and dark (7.2e)", async ({ browser }, testInfo) => {
  test.setTimeout(600_000);
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  const login = await browser.newContext({ baseURL });
  const signIn = await login.newPage();
  await signIn.goto("/login");
  await signIn.getByLabel(/email/i).fill(email);
  await signIn.getByLabel(/^password$/i).fill(password);
  await signIn.getByRole("button", { name: /log in|sign in/i }).click();
  await expect(signIn).not.toHaveURL(/\/login/);
  const storageState = await login.storageState();
  await login.close();

  const failures: string[] = [];
  for (const shot of SHOTS) {
    for (const theme of ["light", "dark"] as const) {
      for (const width of [390, 1440]) {
        const context = await browser.newContext({ baseURL, viewport: { width, height: 900 }, storageState });
        try {
          if (theme === "dark") await context.addCookies([{ name: "ls-theme", value: "night", url: baseURL }]);
          const page = await context.newPage();
          await page.goto(shot.path);
          if (theme === "dark") await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
          const main = page.getByRole("main");
          await expect(main.getByRole("heading", { level: 1 })).toHaveCount(1);
          if (shot.name === "list") {
            // Wide, the first thing is open beside the list, its name an h2.
            await expect(main.getByRole("heading", { level: 1 })).toHaveText("Settings.");
          } else {
            await expect(main.getByRole("heading", { level: 1 })).toHaveText(shot.h1);
            if (width <= 900) await expect(main.getByRole("link", { name: /Settings/ }).first()).toBeVisible();
            else await expect(main.locator('[aria-current="page"]').first()).toBeVisible();
          }
          if (shot.name === "notifications") await expect(main.getByRole("switch").first()).toBeVisible();
          if (shot.name === "profile") await expect(main.getByRole("textbox").first()).toBeVisible();
          expect(await page.evaluate(() => document.documentElement.scrollWidth), "the page doesn't scroll sideways").toBeLessThanOrEqual(width);
          await page.setViewportSize({ width, height: Math.max(900, await page.evaluate(() => document.documentElement.scrollHeight)) });
          const file = `test-results/design/settings/${shot.name}-${width}-${theme}.png`;
          await takePicture(page, { path: file, animations: "disabled" });
          await testInfo.attach(`settings, ${shot.name}, ${width}px, ${theme}`, { path: file, contentType: "image/png" });
        } catch (error) {
          failures.push(`${shot.name} at ${width}px, ${theme}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
        } finally {
          await context.close();
        }
      }
    }
  }
  expect(failures, failures.join("\n")).toEqual([]);
});
