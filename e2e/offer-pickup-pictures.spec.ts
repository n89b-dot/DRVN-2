import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

import { assertAccessible } from "./accessibility";
import { cleanupFixtureUser, fixtureAdmin } from "./fixtures";

/**
 * Pictures of paying for an accepted offer and of the pickup landing, for
 * review (7.1e), the 6.1 way: at 390 and 1440, light and dark, kept with the
 * run (test-results/design/ is uploaded with the part's artifact) and
 * attached to the test. Not compared. A state that fails does not stop the
 * rest: the failures are reported together at the end.
 *
 *   - offer-pay: the buyer, an accepted offer held for 21 hours
 *   - pickup: the seller, after scanning the buyer's pass
 *
 * Each also checks the page's one black button, the top's words, that the
 * page is never pushed sideways, and axe at 1440 in either theme.
 *
 * Order placed isn't drawn here: it is for a guest who has just paid, and
 * only a real guest checkout signs its cookie.
 */
function failure(error: unknown): string {
  // Playwright colours its messages; the colour codes go.
  const lines = (error instanceof Error ? error.message : String(error)).replace(/\u001b\[[0-9;]*m/g, "").split("\n");
  const looked = lines.find((line) => /^\s*Locator:/.test(line))?.trim();
  const got = lines.find((line) => /^\s*(Received|Error):/.test(line) && line !== lines[0])?.trim();
  return [lines[0], looked, got].filter(Boolean).join(" · ");
}

test.describe("offer and pickup pictures (7.1e)", () => {
  test.skip(process.env.E2E_TEST_PROJECT_REF !== "local-drvn-remediation", "Order fixtures are restricted to the isolated local stack");

  let admin: ReturnType<typeof fixtureAdmin>;
  const password = `Offer-pictures-${randomUUID()}!`;
  const people = { buyer: "", seller: "" };
  const emails = {
    buyer: `e2e-offer-pictures-buyer-${randomUUID()}@drvn.test`,
    seller: `e2e-offer-pictures-seller-${randomUUID()}@drvn.test`,
  };
  const orders = { offer: "", pickup: "" };
  const HOUR = 3_600_000;

  type State = { name: string; as: "buyer" | "seller"; path: () => string; black: string; says: string[] };
  const STATES: State[] = [
    { name: "offer-pay", as: "buyer", path: () => `/orders/${orders.offer}/checkout`, black: "Continue to payment", says: ["Held for you", "left on the hold"] },
    { name: "pickup", as: "seller", path: () => `/orders/${orders.pickup}/pickup?token=scanned-pass`, black: "Confirm handoff", says: ["Pass scanned — confirm the part changed hands to complete the order.", "Or type the buyer's code"] },
  ];

  test.beforeAll(async () => {
    admin = fixtureAdmin();
    for (const who of ["buyer", "seller"] as const) {
      const created = await admin.auth.admin.createUser({ email: emails[who], password, email_confirm: true });
      if (created.error || !created.data.user) throw created.error ?? new Error("Missing offer-pictures user");
      people[who] = created.data.user.id;
      await admin
        .from("profiles")
        .update({ username: `offpic${randomUUID().replaceAll("-", "").slice(0, 15)}`, display_name: who === "buyer" ? "Alex Moreno" : "Sam Okoro" })
        .eq("id", people[who])
        .throwOnError();
    }
    const fixtures = [
      { key: "offer", title: "Recaro Pole Position carbon fibre seat, FIA dated to 2029", listing: { status: "reserved", reserved_until: new Date(Date.now() + 21.5 * HOUR).toISOString(), allows_collection: false }, order: { status: "pending", subtotal_cents: 115000, shipping_cents: 6000, platform_fee_cents: 12100, total_cents: 121000 } },
      { key: "pickup", title: "Set of four BBS FI-R forged centre caps, gold, 70 mm", listing: { status: "sold", allows_collection: true }, order: { status: "paid", is_collection: true, available_by: new Date(Date.now() + 72 * HOUR).toISOString(), pickup_ready_at: new Date().toISOString(), subtotal_cents: 14000, shipping_cents: 0, platform_fee_cents: 1400, total_cents: 14000 } },
    ] as const;
    for (const fixture of fixtures) {
      const listing = await admin
        .from("listings")
        .insert({ seller_id: people.seller, title: fixture.title, category: "brakes-suspension", price_cents: fixture.order.subtotal_cents, shipping_cents: fixture.order.shipping_cents, currency: "USD", ...fixture.listing })
        .select("id")
        .single()
        .throwOnError();
      const order = await admin
        .from("orders")
        .insert({ buyer_id: people.buyer, seller_id: people.seller, currency: "USD", ...fixture.order })
        .select("id")
        .single()
        .throwOnError();
      await admin
        .from("order_items")
        .insert({ order_id: order.data.id, listing_id: listing.data.id, title: fixture.title, price_cents: fixture.order.subtotal_cents, shipping_cents: fixture.order.shipping_cents })
        .throwOnError();
      orders[fixture.key] = order.data.id;
    }
  });

  test.afterAll(async () => {
    for (const id of [people.buyer, people.seller]) if (id) await cleanupFixtureUser(id);
  });

  /** The words of every black (ink-filled) button or link in the page's
   *  content, the family nav aside: DESIGN.md allows one to a view. */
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

  test("paying for an accepted offer and the pickup landing, at 390 and 1440, light and dark (7.1e)", async ({ browser }, testInfo) => {
    test.setTimeout(600_000);
    const failures: string[] = [];
    const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
    const sessions: Record<"buyer" | "seller", Awaited<ReturnType<Awaited<ReturnType<typeof browser.newContext>>["storageState"]>>> = {} as never;
    for (const who of ["buyer", "seller"] as const) {
      const context = await browser.newContext({ baseURL });
      const page = await context.newPage();
      await page.goto("/login");
      await page.getByLabel(/^email$/i).fill(emails[who]);
      await page.getByLabel(/^password$/i).fill(password);
      await page.getByRole("button", { name: /log in|sign in/i }).click();
      await page.waitForURL(/\/home/);
      sessions[who] = await context.storageState();
      await context.close();
    }

    for (const state of STATES) {
      await test.step(state.name, async () => {
        for (const theme of ["light", "dark"] as const) {
          for (const width of [390, 1440]) {
            let context;
            try {
              context = await browser.newContext({ baseURL, viewport: { width, height: 900 }, storageState: sessions[state.as] });
              if (theme === "dark") await context.addCookies([{ name: "ls-theme", value: "night", url: baseURL }]);
              const page = await context.newPage();
              await page.goto(state.path());
              const main = page.locator("main");
              await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
              for (const words of state.says) await expect(main.getByText(words, { exact: true }).first()).toBeVisible();
              await expect.poll(() => blackButtons(page)).toEqual([state.black]);
              await expect(main.getByRole("button", { name: state.black, exact: true })).toBeVisible();

              expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
              if (width === 1440) await assertAccessible(page, `${state.name} (${theme})`);

              await page.setViewportSize({ width, height: Math.max(900, await page.evaluate(() => document.documentElement.scrollHeight)) });
              const file = `test-results/design/offer-pickup/${state.name}-${width}-${theme}.png`;
              await page.screenshot({ path: file, animations: "disabled" });
              await testInfo.attach(`${state.name}, ${width}px, ${theme}`, { path: file, contentType: "image/png" });
            } catch (error) {
              failures.push(`${state.name} at ${width}px, ${theme}: ${failure(error)}`);
            } finally {
              await context?.close();
            }
          }
        }
      });
    }
    expect(failures, "every state's pictures").toEqual([]);
  });
});
