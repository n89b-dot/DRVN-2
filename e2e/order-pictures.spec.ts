import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";

import { assertAccessible } from "./accessibility";
import { cleanupFixtureUser, fixtureAdmin } from "./fixtures";
import { takePicture } from "./take-picture";

/**
 * Pictures of one order for review (7.1c), the 6.1 way: each state is drawn
 * at 390 and 1440, light and dark, kept with the run (test-results/design/
 * is uploaded with the part's artifact) and attached to the test. Not
 * compared. A state that fails does not stop the rest: the failures are
 * reported together at the end.
 *
 *   - seller-dispatch: paid, to dispatch (and Mark dispatched's dialog)
 *   - buyer-shipped: on its way, Mark as received
 *   - buyer-late: past the latest delivery date, never dispatched
 *   - seller-dispute: a problem reported (and Offer a refund's dialog)
 *   - buyer-refunded: nothing left to do
 *   - seller-pickup / buyer-pickup: a collection, to make ready and to show
 *   - buyer-pickup-late: marked ready, past its date: the pass, and Report
 *     it never arrived in grey
 *   - buyer-offer / seller-offer: a refund offer standing, Accept black
 *     for the buyer, nothing black for the seller
 *   - seller-escalated: DRVN support deciding, nothing black
 *   - buyer-return / seller-return: a part to send back; the buyer's black
 *     button is the return tile's own
 *
 * Each also checks what the top says: the state's word, at most one black
 * button and it is the one drawn, the page never pushed sideways, and axe
 * finds nothing at 1440 in either theme.
 */
/** A failure in one line, naming what it looked for: Playwright's first
 *  line only says what kind of check failed. */
function failure(error: unknown): string {
  // Playwright colours its messages; the colour codes go.
  const lines = (error instanceof Error ? error.message : String(error)).replace(/\u001b\[[0-9;]*m/g, "").split("\n");
  const looked = lines.find((line) => /^\s*Locator:/.test(line))?.trim();
  const got = lines.find((line) => /^\s*(Received|Error):/.test(line) && line !== lines[0])?.trim();
  return [lines[0], looked, got].filter(Boolean).join(" · ");
}

test.describe("order pictures (7.1c)", () => {
  test.skip(process.env.E2E_TEST_PROJECT_REF !== "local-drvn-remediation", "Order fixtures are restricted to the isolated local stack");

  let admin: ReturnType<typeof fixtureAdmin>;
  const password = `Order-pictures-${randomUUID()}!`;
  const people = { buyer: "", seller: "" };
  const emails = {
    buyer: `e2e-order-pictures-buyer-${randomUUID()}@drvn.test`,
    seller: `e2e-order-pictures-seller-${randomUUID()}@drvn.test`,
  };
  const DAY = 86_400_000;
  const at = (days: number) => new Date(Date.now() + days * DAY).toISOString();

  type State = {
    name: string;
    as: "buyer" | "seller";
    word: string;
    black: string | null;
    dialog?: { open: string; named: string };
    /** The black button sits in a tile below the top, not in it. */
    blackBelow?: boolean;
    order: Record<string, unknown>;
    /** A return under way on the order (0055). */
    ret?: Record<string, unknown>;
    paid?: Record<string, unknown>;
  };
  const STATES: State[] = [
    { name: "seller-dispatch", as: "seller", word: "Paid", black: "Mark dispatched", dialog: { open: "Mark dispatched", named: "Mark this order as dispatched?" }, order: { status: "paid", dispatch_by: at(2), deliver_by: at(9), ship_name: "Alex Moreno", ship_line1: "2417 Larkspur Avenue", ship_city: "Portland", ship_state: "OR", ship_postcode: "97214", ship_country: "US" } },
    { name: "buyer-shipped", as: "buyer", word: "Shipped", black: "Mark as received", order: { status: "shipped", shipped_at: at(-2), deliver_by: at(6), carrier: "UPS", tracking_number: "1Z999AA10123456784" } },
    { name: "buyer-late", as: "buyer", word: "Late", black: "Report it never arrived", order: { status: "paid", dispatch_by: at(-6), deliver_by: at(-1) } },
    { name: "seller-dispute", as: "seller", word: "Disputed", black: "Offer a refund", dialog: { open: "Offer a refund", named: "Offer a refund" }, order: { status: "disputed", pre_dispute_status: "shipped", shipped_at: at(-6), dispute_category: "wrong_item", dispute_reason: "The caps are 68 mm, not 70.", disputed_at: at(0), dispute_respond_by: at(3) } },
    { name: "buyer-refunded", as: "buyer", word: "Refunded", black: null, order: { status: "refunded", pre_dispute_status: "shipped", refunded_cents: 15200, refunded_at: at(-4) }, paid: { status: "refunded", refunded_cents: 15200 } },
    { name: "seller-pickup", as: "seller", word: "Paid", black: "Mark ready for pickup", order: { status: "paid", is_collection: true, available_by: at(3), shipping_cents: 0 } },
    { name: "buyer-pickup", as: "buyer", word: "Paid", black: "Show pickup pass", order: { status: "paid", is_collection: true, available_by: at(3), pickup_ready_at: at(0), shipping_cents: 0 } },
  ];
  const dispute = { status: "disputed", pre_dispute_status: "shipped", shipped_at: at(-6), dispute_category: "wrong_item", dispute_reason: "The caps are 68 mm, not 70.", disputed_at: at(-1), dispute_respond_by: at(2) };
  const offer = { ...dispute, refund_offer_cents: 5000, refund_offered_at: at(0), refund_offer_expires_at: at(2) };
  const sendBack = { return_type: "protection", responsibility: "seller", status: "awaiting_shipment", ship_by: at(5), refund_amount_cents: 14000 };
  STATES.push(
    { name: "buyer-pickup-late", as: "buyer", word: "Late", black: "Show pickup pass", order: { status: "paid", is_collection: true, available_by: at(-2), pickup_ready_at: at(-3), shipping_cents: 0 } },
    { name: "buyer-offer", as: "buyer", word: "Disputed", black: "Accept $50 refund", order: offer },
    { name: "seller-offer", as: "seller", word: "Disputed", black: null, order: offer },
    { name: "seller-escalated", as: "seller", word: "Disputed", black: null, order: { ...dispute, disputed_at: at(-5), dispute_respond_by: at(-2), dispute_escalated_at: at(-1) } },
    { name: "buyer-return", as: "buyer", word: "Disputed", black: "Get a prepaid return label", blackBelow: true, order: dispute, ret: sendBack },
    { name: "seller-return", as: "seller", word: "Disputed", black: null, order: dispute, ret: sendBack },
  );
  const orderIds = new Map<string, string>();

  test.beforeAll(async () => {
    admin = fixtureAdmin();
    for (const who of ["buyer", "seller"] as const) {
      const created = await admin.auth.admin.createUser({ email: emails[who], password, email_confirm: true });
      if (created.error || !created.data.user) throw created.error ?? new Error("Missing order-pictures user");
      people[who] = created.data.user.id;
      await admin
        .from("profiles")
        .update({ username: `ordpic${randomUUID().replaceAll("-", "").slice(0, 15)}`, display_name: who === "buyer" ? "Alex Moreno" : "Rui Matsuda" })
        .eq("id", people[who])
        .throwOnError();
    }
    for (const state of STATES) {
      const listing = await admin
        .from("listings")
        .insert({ seller_id: people.seller, title: `Order pictures ${randomUUID()}`, category: "brakes-suspension", price_cents: 14000, shipping_cents: 1200, currency: "USD", status: "sold" })
        .select("id")
        .single()
        .throwOnError();
      const order = await admin
        .from("orders")
        .insert({ buyer_id: people.buyer, seller_id: people.seller, subtotal_cents: 14000, shipping_cents: 1200, platform_fee_cents: 1520, total_cents: 15200, currency: "USD", ...state.order })
        .select("id")
        .single()
        .throwOnError();
      await admin
        .from("order_items")
        .insert({ order_id: order.data.id, listing_id: listing.data.id, title: "Brembo GT six-piston front big brake kit, 380 mm two-piece rotors, red calipers", price_cents: 14000, shipping_cents: 1200 })
        .throwOnError();
      await admin
        .from("payments")
        .insert({ order_id: order.data.id, provider: "stub", provider_reference: `stub_${randomUUID()}`, status: "succeeded", amount_cents: 15200, currency: "USD", ...state.paid })
        .throwOnError();
      if (state.ret) await admin.from("returns").insert({ order_id: order.data.id, ...state.ret }).throwOnError();
      orderIds.set(state.name, order.data.id);
    }
  });

  test.afterAll(async () => {
    for (const id of [people.buyer, people.seller]) if (id) await cleanupFixtureUser(id);
  });

  async function session(browser: Browser, baseURL: string, who: "buyer" | "seller") {
    const context = await browser.newContext({ baseURL });
    const page = await context.newPage();
    await page.goto("/login");
    await page.getByLabel(/^email$/i).fill(emails[who]);
    await page.getByLabel(/^password$/i).fill(password);
    await page.getByRole("button", { name: /log in|sign in/i }).click();
    await page.waitForURL(/\/home/);
    const state = await context.storageState();
    await context.close();
    return state;
  }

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

  async function shoot(page: Page, file: string, label: string, testInfo: { attach: (name: string, options: { path: string; contentType: string }) => Promise<void> }) {
    const width = page.viewportSize()!.width;
    // The window is made as tall as the page and drawn as it is.
    await page.setViewportSize({ width, height: Math.max(900, await page.evaluate(() => document.documentElement.scrollHeight)) });
    await takePicture(page, { path: file, animations: "disabled" });
    await testInfo.attach(label, { path: file, contentType: "image/png" });
  }

  test("one order, in each of its states, at 390 and 1440, light and dark (7.1c)", async ({ browser }, testInfo) => {
    test.setTimeout(600_000);
    const failures: string[] = [];
    const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
    const sessions = { buyer: await session(browser, baseURL, "buyer"), seller: await session(browser, baseURL, "seller") };

    for (const state of STATES) {
      await test.step(state.name, async () => {
        for (const theme of ["light", "dark"] as const) {
          for (const width of [390, 1440]) {
            let context;
            try {
              context = await browser.newContext({ baseURL, viewport: { width, height: 900 }, storageState: sessions[state.as] });
              if (theme === "dark") await context.addCookies([{ name: "ls-theme", value: "night", url: baseURL }]);
              const page = await context.newPage();
              await page.goto(`/orders/${orderIds.get(state.name)}`);
              const main = page.locator("main");
              await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

              // The top (a region named by its sentence) says the state.
              const top = main.getByRole("region").first();
              await expect(top).toBeVisible();
              await expect(top.getByText(state.word, { exact: true }).first()).toBeVisible();
              // At most one black button on the page, and it is the drawn one,
              // on screen without scrolling.
              await expect.poll(() => blackButtons(page)).toEqual(state.black ? [state.black] : []);
              if (state.black && !state.blackBelow) await expect(top.getByRole("button", { name: state.black, exact: true })).toBeInViewport();
              if (state.black && state.blackBelow) await expect(main.getByRole("button", { name: state.black, exact: true })).toBeVisible();
              const message = top.getByRole("link", { name: state.as === "buyer" ? "Message the seller" : "Message the buyer", exact: true });
              await expect(message).toBeVisible();
              // The black button comes first: never below the grey ones.
              if (state.black && !state.blackBelow) {
                const black = (await top.getByRole("button", { name: state.black, exact: true }).boundingBox())!;
                const grey = (await message.boundingBox())!;
                expect(black.y, `${state.black} comes before Message`).toBeLessThanOrEqual(grey.y);
              }

              // The steps sit at least 16px under the last button above them
              // (Message the seller or buyer), never touching it.
              const steps = top.getByRole("list", { name: "Where this order is" });
              if (await steps.count()) {
                const [list, last] = [(await steps.boundingBox())!, (await message.boundingBox())!];
                expect(list.y - (last.y + last.height), "the space between Message and the steps").toBeGreaterThanOrEqual(16);
              }

              // The buyer's return: Carrier and Tracking number are in the
              // picture, drawn white on their grey block, not the block's grey.
              if (state.name === "buyer-return") {
                for (const label of ["Carrier", "Tracking number"]) {
                  const field = main.getByLabel(label, { exact: true });
                  await expect(field).toBeVisible();
                  const drawn = await field.evaluate((el) => {
                    const probe = document.createElement("span");
                    probe.style.background = "var(--raised)";
                    document.body.append(probe);
                    const raised = getComputedStyle(probe).backgroundColor;
                    probe.remove();
                    return { field: getComputedStyle(el).backgroundColor, raised };
                  });
                  expect(drawn.field, `${label} is drawn white`).toBe(drawn.raised);
                }
              }
              expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
              if (width === 1440) await assertAccessible(page, `/orders/[id] ${state.name} (${theme})`);

              await shoot(page, `test-results/design/order/${state.name}-${width}-${theme}.png`, `order, ${state.name}, ${width}px, ${theme}`, testInfo);

              // The dialog the black button opens, drawn open from the top.
              if (state.dialog && theme === "light") {
                await page.setViewportSize({ width, height: 900 });
                await page.evaluate(() => window.scrollTo(0, 0));
                const dialog = page.getByRole("dialog", { name: state.dialog.named });
                await expect(async () => {
                  await page.getByRole("button", { name: state.dialog!.open, exact: true }).first().click({ timeout: 2_000 });
                  await expect(dialog).toBeVisible({ timeout: 2_000 });
                }).toPass({ timeout: 30_000 });
                const file = `test-results/design/order/${state.name}-dialog-${width}-${theme}.png`;
                await takePicture(page, { path: file, animations: "disabled" });
                await testInfo.attach(`order, ${state.name}, the dialog, ${width}px`, { path: file, contentType: "image/png" });
              }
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
