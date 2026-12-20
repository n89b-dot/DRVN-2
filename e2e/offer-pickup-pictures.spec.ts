import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

import { assertAccessible } from "./accessibility";
import { cleanupFixtureUser, fixtureAdmin } from "./fixtures";
import { takePicture } from "./take-picture";

/**
 * Pictures of paying for an accepted offer and of the pickup landing, for
 * review (7.1e), the 6.1 way: at 390 and 1440, light and dark, kept with the
 * run (test-results/design/ is uploaded with the part's artifact) and
 * attached to the test. Not compared. A state that fails does not stop the
 * rest: the failures are reported together at the end.
 *
 *   - offer-pay: the buyer, an accepted offer held for 21 hours
 *   - offer-ended: the buyer, an accepted offer whose hold ended an hour
 *     ago: no form, no black button
 *   - pickup: the seller, after scanning the buyer's pass, with the two
 *     parts the order carries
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
  const orders = { offer: "", ended: "", pickup: "" };
  const HOUR = 3_600_000;

  type State = { name: string; as: "buyer" | "seller"; path: () => string; black: string | null; says: string[]; absent?: string[] };
  const STATES: State[] = [
    { name: "offer-pay", as: "buyer", path: () => `/orders/${orders.offer}/checkout`, black: "Continue to payment", says: ["Held for you", "left on the hold"] },
    { name: "offer-ended", as: "buyer", path: () => `/orders/${orders.ended}/checkout`, black: null, says: ["Hold ended", "We're checking whether a payment went through.", "See the part"], absent: ["left on the hold", "Continue to payment"] },
    { name: "pickup", as: "seller", path: () => `/orders/${orders.pickup}/pickup?token=scanned-pass`, black: "Confirm handoff", says: ["Pass scanned — confirm the part changed hands to complete the order.", "Or type the buyer's code", "Set of four BBS FI-R forged centre caps, gold, 70 mm", "Ferodo DS2500 front pads for Brembo GT six-piston calipers"] },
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
      // Ended an hour ago. The release job runs every five minutes and needs
      // the worker to finish it, which this run doesn't start, so the order
      // stays pending while it is drawn.
      { key: "ended", title: "Öhlins Road & Track coilovers, BMW E46 M3", listing: { status: "reserved", reserved_until: new Date(Date.now() - HOUR).toISOString(), allows_collection: false }, order: { status: "pending", subtotal_cents: 180000, shipping_cents: 4000, platform_fee_cents: 18400, total_cents: 184000 } },
      // One collection, two parts from the same seller: both are handed over.
      { key: "pickup", title: "Set of four BBS FI-R forged centre caps, gold, 70 mm", listing: { status: "sold", allows_collection: true }, second: { title: "Ferodo DS2500 front pads for Brembo GT six-piston calipers", price_cents: 6000 }, order: { status: "paid", is_collection: true, available_by: new Date(Date.now() + 72 * HOUR).toISOString(), pickup_ready_at: new Date().toISOString(), subtotal_cents: 20000, shipping_cents: 0, platform_fee_cents: 2000, total_cents: 20000 } },
    ] as const;
    for (const fixture of fixtures) {
      const second = "second" in fixture ? fixture.second : null;
      const parts = [
        { title: fixture.title, price_cents: fixture.order.subtotal_cents - (second?.price_cents ?? 0) },
        ...(second ? [second] : []),
      ];
      const order = await admin
        .from("orders")
        .insert({ buyer_id: people.buyer, seller_id: people.seller, currency: "USD", ...fixture.order })
        .select("id")
        .single()
        .throwOnError();
      for (const part of parts) {
        const listing = await admin
          .from("listings")
          .insert({ seller_id: people.seller, title: part.title, category: "brakes-suspension", price_cents: part.price_cents, shipping_cents: fixture.order.shipping_cents, currency: "USD", ...fixture.listing })
          .select("id")
          .single()
          .throwOnError();
        await admin
          .from("order_items")
          .insert({ order_id: order.data.id, listing_id: listing.data.id, title: part.title, price_cents: part.price_cents, shipping_cents: part === parts[0] ? fixture.order.shipping_cents : 0 })
          .throwOnError();
      }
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
              for (const words of state.absent ?? []) await expect(main.getByText(words, { exact: true })).toHaveCount(0);
              await expect.poll(() => blackButtons(page)).toEqual(state.black ? [state.black] : []);
              if (state.black) await expect(main.getByRole("button", { name: state.black, exact: true })).toBeVisible();

              expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
              if (width === 1440) await assertAccessible(page, `${state.name} (${theme})`);

              await page.setViewportSize({ width, height: Math.max(900, await page.evaluate(() => document.documentElement.scrollHeight)) });
              const file = `test-results/design/offer-pickup/${state.name}-${width}-${theme}.png`;
              await takePicture(page, { path: file, animations: "disabled" });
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
