import { createHmac, randomUUID } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { cleanupFixtureUser, confirmAdminAuthenticator, fixtureAdmin } from "./fixtures";
import { takePicture } from "./take-picture";

/**
 * Pictures of the policies and the docs index for review (7.3c), at 390 and
 * 1440, light and dark, kept with the run (test-results/design/legal-docs/).
 *
 * Drawn: the five policies signed out, whole page; Terms with its contents
 * list open on a phone, and on a wide screen read down to section 6 (the
 * list held in view, section 6 the black pill); the docs index as a staff
 * member with the authenticator confirmed.
 */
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

type Shot = {
  name: string;
  path: string;
  h1: RegExp;
  staff?: boolean;
  /** Draw the window as it stands after `then`, not the whole page. */
  window?: boolean;
  widths?: number[];
  then?: (page: Page, width: number) => Promise<void>;
};

const SHOTS: Shot[] = [
  {
    name: "terms",
    path: "/terms",
    h1: /The ground rules\./,
    then: async (page, width) => {
      const main = page.getByRole("main");
      if (width >= 1024) await expect(main.getByRole("navigation", { name: "Contents" }).getByRole("link", { name: "1. What DRVN is" })).toHaveAttribute("aria-current", "location");
      else await expect(main.getByText("14 sections")).toBeVisible();
      await expect(main.getByRole("navigation", { name: "Policies" }).getByRole("link", { name: "Terms" })).toHaveAttribute("aria-current", "page");
    },
  },
  {
    name: "terms-contents-open",
    path: "/terms",
    h1: /The ground rules\./,
    widths: [390],
    window: true,
    then: async (page) => {
      await page.getByRole("main").getByText("14 sections").click();
      await expect(page.getByRole("main").getByRole("link", { name: "14. Contact" })).toBeVisible();
    },
  },
  {
    name: "terms-reading",
    path: "/terms",
    h1: /The ground rules\./,
    widths: [1440],
    window: true,
    then: async (page) => {
      const contents = page.getByRole("main").getByRole("navigation", { name: "Contents" });
      await contents.getByRole("link", { name: "6. Fees and payouts" }).click();
      await expect(contents.getByRole("link", { name: "6. Fees and payouts" })).toHaveAttribute("aria-current", "location");
      await expect(contents).toBeInViewport();
    },
  },
  { name: "privacy", path: "/privacy", h1: /What we hold, and why\./ },
  { name: "fees", path: "/fees", h1: /of the sale\./ },
  { name: "protection", path: "/protection", h1: /Used parts, honestly sold\./ },
  {
    name: "copyright",
    path: "/copyright",
    h1: /Copyright notices\./,
    then: async (page) => void (await expect(page.getByRole("button", { name: "Send notice" })).toBeVisible()),
  },
  {
    name: "docs-index",
    path: "/docs",
    h1: /How DRVN\s*is drawn\./,
    staff: true,
    then: async (page) => {
      const main = page.getByRole("main");
      await expect(main.getByRole("link", { name: /Components.*Current/ })).toBeVisible();
      await expect(main.getByRole("link", { name: /Implementation.*Mentions removed pages/ })).toBeVisible();
    },
  },
];

test("legal and docs pictures: the five policies and the docs index, at 390 and 1440, light and dark (7.3c)", async ({ browser }, testInfo) => {
  test.skip(process.env.E2E_TEST_PROJECT_REF !== "local-drvn-remediation", "Staff fixtures are restricted to the isolated local stack");
  test.setTimeout(600_000);
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  const admin = fixtureAdmin();
  const stamp = randomUUID();
  const password = `Docs-pictures-${stamp}!`;
  const made = await admin.auth.admin.createUser({ email: `e2e-docs-pictures-${stamp}@drvn.test`, password, email_confirm: true });
  if (made.error || !made.data.user) throw made.error ?? new Error("Missing staff fixture");
  const staffId = made.data.user.id;

  let staff: Awaited<ReturnType<BrowserContext["storageState"]>> | null = null;
  const failures: string[] = [];
  try {
    await admin.from("profiles").update({ username: `docspics${stamp.replaceAll("-", "").slice(0, 10)}` }).eq("id", staffId).throwOnError();
    await admin.from("admin_users").insert({ user_id: staffId, role: "admin" }).throwOnError();
    const login = await browser.newContext({ baseURL });
    const page = await login.newPage();
    await page.goto("/login");
    await page.getByLabel(/^email$/i).fill(made.data.user.email!);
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
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/How DRVN\s*is drawn\./);
    staff = await login.storageState();
    await login.close();

    for (const shot of SHOTS) {
      for (const theme of ["light", "dark"] as const) {
        for (const width of shot.widths ?? [390, 1440]) {
          const context = await browser.newContext({ baseURL, viewport: { width, height: 900 }, ...(shot.staff && staff ? { storageState: staff } : {}) });
          try {
            if (theme === "dark") await context.addCookies([{ name: "ls-theme", value: "night", url: baseURL }]);
            const page = await context.newPage();
            await page.goto(shot.path);
            if (theme === "dark") await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
            const main = page.getByRole("main");
            await expect(main.getByRole("heading", { level: 1 })).toHaveCount(1);
            await expect(main.getByRole("heading", { level: 1 })).toHaveText(shot.h1);
            expect(await page.evaluate(() => document.documentElement.scrollWidth), "the page doesn't scroll sideways").toBeLessThanOrEqual(width);
            if (!shot.window) {
              await page.setViewportSize({ width, height: Math.max(900, await page.evaluate(() => document.documentElement.scrollHeight)) });
            }
            await shot.then?.(page, width);
            const file = `test-results/design/legal-docs/${shot.name}-${width}-${theme}.png`;
            await takePicture(page, { path: file, animations: "disabled" });
            await testInfo.attach(`${shot.name}, ${width}px, ${theme}`, { path: file, contentType: "image/png" });
          } catch (error) {
            failures.push(`${shot.name} at ${width}px, ${theme}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
          } finally {
            await context.close();
          }
        }
      }
    }
  } finally {
    await cleanupFixtureUser(staffId);
  }
  expect(failures, failures.join("\n")).toEqual([]);
});
