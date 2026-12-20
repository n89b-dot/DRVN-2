import { createHmac, randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page, type TestInfo } from "@playwright/test";

import { assertAccessible } from "./accessibility";
import { cleanupFixtureUser, confirmAdminAuthenticator, fixtureAdmin } from "./fixtures";
import { takePicture } from "./take-picture";

/**
 * Pictures of the console for review (7.3a, 7.3b), the 6.1 way: each page drawn at
 * 390 and 1440, light and dark, kept with the run (test-results/design/ is
 * uploaded with the part's artifact) and attached to the test. Not compared.
 * A page that fails does not stop the rest: the failures are reported
 * together at the end.
 *
 *   - overview, disputes, orders, listings, users, settings: the frame (the side menu
 *     wide, the wordmark and "Console" fixed over the pills on a phone) and
 *     each page's rows, from real records
 *   - users-suspend: the confirm step, drawn open (light)
 *   - users-viewonly: a view-only login: no controls, said once
 *   - (7.3b) the order and user records, cases, reports, copyright,
 *     payments, products, audit, the agent and one member's agent; the
 *     order's Force refund, the agent's Pause and the chat's gate drawn open
 *
 * Each also checks the page has no black button of its own, is never pushed
 * sideways, and at 1440 that axe finds nothing.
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

/** A failure in one line, naming what it looked for. */
function failure(error: unknown): string {
  const lines = (error instanceof Error ? error.message : String(error)).replace(/\u001b\[[0-9;]*m/g, "").split("\n");
  const looked = lines.find((line) => /^\s*Locator:/.test(line))?.trim();
  const got = lines.find((line) => /^\s*(Received|Error):/.test(line) && line !== lines[0])?.trim();
  // A deep-equality failure says what differed only in its diff lines: keep
  // them (the black button's words, the axe rule and its element).
  const diff = lines
    .filter((line) => /^\s*[+-]\s/.test(line) && !/^\s*[+-] (Expected|Received)\b/.test(line))
    .map((line) => line.trim())
    .slice(0, 12);
  return [lines[0], looked, got, ...diff].filter(Boolean).join(" · ");
}

test.describe("console pictures (7.3a)", () => {
  test.skip(process.env.E2E_TEST_PROJECT_REF !== "local-drvn-remediation", "Console fixtures are restricted to the isolated local stack");

  let admin: ReturnType<typeof fixtureAdmin>;
  const stamp = randomUUID().replaceAll("-", "").slice(0, 12);
  const password = `Console-pictures-${randomUUID()}!`;
  const ids: Record<string, string> = {};
  const DAY = 86_400_000;
  const at = (days: number) => new Date(Date.now() + days * DAY).toISOString();

  async function person(key: string, name: string, extra: Record<string, unknown> = {}) {
    const made = await admin.auth.admin.createUser({ email: `e2e-console-${key}-${stamp}@drvn.test`, password, email_confirm: true });
    if (made.error || !made.data.user) throw made.error ?? new Error(`Missing console fixture ${key}`);
    ids[key] = made.data.user.id;
    await admin
      .from("profiles")
      .update({ username: `${key}${stamp}`.slice(0, 24), display_name: name, ...extra })
      .eq("id", ids[key])
      .throwOnError();
  }

  test.beforeAll(async () => {
    admin = fixtureAdmin();
    await person("operator", "Priya Natarajan");
    await person("viewer", "Dana Whitfield");
    await person("buyer", "Marisol Reyes");
    await person("seller", "Rui Matsuda", { payouts_enabled: true });
    await person("banned", "Sam Okoro");
    await admin.from("admin_users").insert([{ user_id: ids.operator, role: "admin" }, { user_id: ids.viewer, role: "viewer" }]).throwOnError();

    const listings = await admin
      .from("listings")
      // Every row names every key: in one insert PostgREST writes null, not
      // the column's default, for a key a row leaves out.
      .insert([
        { seller_id: ids.seller, title: "KW V3 coilover kit, Golf R Mk7", category: "brakes-suspension", price_cents: 189500, shipping_cents: 4000, currency: "USD", status: "sold", removed_at: null, removed_reason: null },
        { seller_id: ids.seller, title: "034 Motorsport downpipe, catted", category: "performance", price_cents: 45000, shipping_cents: 2500, currency: "USD", status: "sold", removed_at: null, removed_reason: null },
        { seller_id: ids.seller, title: "Recaro Sportster CS seats, pair", category: "interior-lighting", price_cents: 210000, shipping_cents: 15000, currency: "USD", status: "active", removed_at: null, removed_reason: null },
        { seller_id: ids.banned, title: "Replica steering wheel, airbag delete", category: "interior-lighting", price_cents: 9000, shipping_cents: 1500, currency: "USD", status: "removed", removed_at: at(-2), removed_reason: "Prohibited item: airbag delete (terms §4)" },
      ])
      .select("id, title, price_cents")
      .throwOnError();
    const [coilovers, downpipe] = listings.data!;
    const orders: { listing: typeof coilovers; order: Record<string, unknown> }[] = [
      { listing: coilovers, order: { status: "disputed", pre_dispute_status: "shipped", shipped_at: at(-9), dispute_category: "item_not_as_described", dispute_reason: "The left strut is bent and the box was open when it came.", disputed_at: at(-6), dispute_respond_by: at(-3), created_at: at(-12) } },
      { listing: downpipe, order: { status: "disputed", pre_dispute_status: "paid", dispute_category: "item_not_received", dispute_reason: "Nothing has arrived and the tracking hasn't moved in a week.", disputed_at: at(-2), dispute_respond_by: at(1), created_at: at(-14) } },
    ];
    for (const [index, { listing, order }] of orders.entries()) {
      const total = listing.price_cents + 4000;
      const made = await admin
        .from("orders")
        .insert({ buyer_id: ids.buyer, seller_id: ids.seller, subtotal_cents: listing.price_cents, shipping_cents: 4000, platform_fee_cents: Math.round(listing.price_cents / 10), total_cents: total, currency: "USD", ...order })
        .select("id")
        .single()
        .throwOnError();
      if (index === 0) ids.order = made.data.id;
      await admin.from("order_items").insert({ order_id: made.data.id, listing_id: listing.id, title: listing.title, price_cents: listing.price_cents, shipping_cents: 4000 }).throwOnError();
      await admin.from("payments").insert({ order_id: made.data.id, provider: "stub", provider_reference: `stub_${randomUUID()}`, status: "succeeded", amount_cents: total, currency: "USD" }).throwOnError();
    }
    await admin.from("profiles").update({ suspended_at: at(-1), suspended_reason: "Listed a counterfeit Recaro after a warning." }).eq("id", ids.banned).throwOnError();
    await admin.from("cars").insert({ owner_id: ids.seller, slug: `e2e-console-unlisted-${stamp}`, make: "Zastava", model: "Florida In", year: 1989, identity_source: "manual" }).throwOnError();
    await admin.from("reports").insert({ reporter_id: ids.buyer, subject_type: "user", subject_id: ids.banned, reason: "other", detail: "Sells replica parts as genuine." }).throwOnError();
  });

  test.afterAll(async () => {
    for (const id of Object.values(ids)) {
      if (!id) continue;
      try {
        await cleanupFixtureUser(id);
      } catch (error) {
        // A user already gone (a test removed it, or a retry ran) is clean.
        if (!/user not found/i.test(error instanceof Error ? error.message : String(error))) throw error;
      }
    }
  });

  /** Signs a console member in and through the authenticator step, and
   *  keeps the session. */
  async function session(browser: Browser, baseURL: string, who: "operator" | "viewer") {
    const context = await browser.newContext({ baseURL });
    const page = await context.newPage();
    await page.goto("/login");
    await page.getByLabel(/^email$/i).fill(`e2e-console-${who}-${stamp}@drvn.test`);
    await page.getByLabel(/^password$/i).fill(password);
    await page.getByRole("button", { name: /log in|sign in/i }).click();
    await page.waitForURL(/\/home/);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin-verify/);
    await page.getByRole("button", { name: "Set up authenticator" }).click();
    const secret = page.locator("code");
    await expect(secret).toBeVisible();
    await page.getByLabel("Authenticator code").fill(totp((await secret.textContent())!));
    await page.getByRole("button", { name: /verify/i }).click();
    await confirmAdminAuthenticator(page, admin, ids[who], "/admin");
    await expect(page).toHaveURL(/\/admin$/);
    const state = await context.storageState();
    await context.close();
    return state;
  }

  /** The words of every black (ink-filled) button or link in the page's
   *  content, the frame aside. */
  async function blackButtons(page: Page): Promise<string[]> {
    return page.evaluate(() => {
      const probe = document.createElement("span");
      probe.style.background = "var(--ink)";
      document.body.append(probe);
      const ink = getComputedStyle(probe).backgroundColor;
      probe.remove();
      // A chosen filter (aria-current) is the black pill by design, not a
      // button: until the page hydrates it is filled ink itself, and then a
      // piece slides behind it. Only buttons and links that act count.
      return Array.from(document.querySelectorAll<HTMLElement>("main button, main a"))
        .filter((el) => !el.closest("nav") && !el.hasAttribute("aria-current") && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden")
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

  test("the console's frame and every page, at 390 and 1440, light and dark (7.3a, 7.3b)", async ({ browser }, testInfo) => {
    test.setTimeout(1_500_000);
    const failures: string[] = [];
    const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
    const sessions = { operator: await session(browser, baseURL, "operator"), viewer: await session(browser, baseURL, "viewer") };

    type View = { name: string; path: string; as: "operator" | "viewer"; shows: string | RegExp; dialog?: { open: string | RegExp; named: RegExp; row?: string } };
    const VIEWS: View[] = [
      { name: "overview", path: "/admin", as: "operator", shows: "Last seven days" },
      { name: "disputes", path: "/admin/disputes", as: "operator", shows: "KW V3 coilover kit, Golf R Mk7" },
      { name: "orders", path: "/admin/orders", as: "operator", shows: "034 Motorsport downpipe, catted" },
      { name: "listings", path: `/admin/listings?q=${encodeURIComponent("airbag delete")}`, as: "operator", shows: "Removed" },
      { name: "users", path: `/admin/users?q=${stamp}`, as: "operator", shows: "Suspended", dialog: { open: "Suspend", named: /^Suspend / } },
      { name: "settings", path: "/admin/settings", as: "operator", shows: "Background jobs" },
      { name: "users-viewonly", path: `/admin/users?q=${stamp}`, as: "viewer", shows: "This is a view-only account" },
      // 7.3b
      { name: "order", path: `/admin/orders/${ids.order}`, as: "operator", shows: "What support can do", dialog: { open: "Force refund", named: /^Force refund/ } },
      { name: "user", path: `/admin/users/${ids.banned}`, as: "operator", shows: "Listed a counterfeit Recaro after a warning." },
      { name: "cases", path: "/admin/cases", as: "operator", shows: /open,|is open\./ },
      { name: "reports", path: "/admin/reports", as: "operator", shows: "Sells replica parts as genuine." },
      { name: "copyright", path: "/admin/copyright", as: "operator", shows: "Notices from rights holders" },
      { name: "payments", path: "/admin/payments", as: "operator", shows: "Recovery cases:" },
      { name: "products", path: "/admin/products", as: "operator", shows: "Listings with a product" },
      { name: "cars", path: "/admin/cars", as: "operator", shows: "Zastava Florida In", dialog: { row: "unlisted-car", open: "Add to the list", named: /^Add .+ to the list$/ } },
      { name: "audit", path: "/admin/audit", as: "operator", shows: "Every admin action and every CSV export" },
      { name: "agent", path: "/admin/agent", as: "operator", shows: "Everyone and each side", // One named row, Pause or Lift: the stack may be paused already.
        dialog: { row: "agent-switch-all", open: /^(Pause|Lift)$/, named: /^(Pause|Lift the pause on) every agent/ } },
      { name: "agent-member", path: `/admin/agent/members/${ids.seller}`, as: "operator", shows: "No agent limits set.", dialog: { open: "Open the chat", named: /agent chat/ } },
    ];

    for (const view of VIEWS) {
      await test.step(view.name, async () => {
        for (const theme of ["light", "dark"] as const) {
          for (const width of [390, 1440]) {
            let context;
            try {
              context = await browser.newContext({ baseURL, viewport: { width, height: 900 }, storageState: sessions[view.as] });
              if (theme === "dark") await context.addCookies([{ name: "ls-theme", value: "night", url: baseURL }]);
              const page = await context.newPage();
              await page.goto(view.path);
              const main = page.locator("main");
              await expect(main.getByText(view.shows).first()).toBeVisible();
              // The console says where it is at every width.
              // The visible one: on a phone the rail's own label is hidden.
              await expect(page.getByText("Console", { exact: true }).filter({ visible: true }).first()).toBeVisible();
              // On a phone the row of sections scrolls sideways: the one you are on is in view.
              if (width === 390) {
                const pills = page.getByRole("navigation", { name: "Console sections" }).filter({ visible: true });
                await expect(pills.locator('[aria-current="page"]')).toBeInViewport({ ratio: 1 });
              }
              expect(await blackButtons(page)).toEqual([]);
              if (view.as === "viewer") {
                await expect(main.getByRole("button", { name: /suspend|unsuspend|take down|restore/i })).toHaveCount(0);
              }
              expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
              if (width === 1440) await assertAccessible(page, `${view.path} (${theme})`);
              await shoot(page, `test-results/design/console/${view.name}-${width}-${theme}.png`, `console, ${view.name}, ${width}px, ${theme}`, testInfo);

              if (view.dialog && theme === "light") {
                await page.setViewportSize({ width, height: 900 });
                await page.evaluate(() => window.scrollTo(0, 0));
                const dialog = page.getByRole("dialog", { name: view.dialog.named });
                const { open, row } = view.dialog;
                const within = row ? main.getByTestId(row) : main;
                const press = within.getByRole("button", { name: open, exact: typeof open === "string" }).first();
                await expect(async () => {
                  // A dialog left open by an earlier try would block the next.
                  if (await page.getByRole("dialog").count()) await page.keyboard.press("Escape");
                  await press.click({ timeout: 2_000 });
                  await expect(dialog).toBeVisible({ timeout: 2_000 });
                }).toPass({ timeout: 30_000 });
                await expect(dialog.getByRole("button", { name: "Cancel" })).toBeVisible();
                const file = `test-results/design/console/${view.name}-dialog-${width}-${theme}.png`;
                await takePicture(page, { path: file, animations: "disabled" });
                await testInfo.attach(`console, ${view.name}, the dialog, ${width}px`, { path: file, contentType: "image/png" });
              }
            } catch (error) {
              failures.push(`${view.name} at ${width}px, ${theme}: ${failure(error)}`);
            } finally {
              await context?.close();
            }
          }
        }
      });
    }
    expect(failures, "every page's pictures").toEqual([]);
  });
});
