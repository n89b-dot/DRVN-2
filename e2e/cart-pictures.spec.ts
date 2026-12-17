import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

import { assertAccessible } from "./accessibility";
import { cleanupFixtureUser, fixtureAdmin } from "./fixtures";
import { takePicture } from "./take-picture";

/**
 * Pictures of the cart and checkout for review (7.1d), the 6.1 way: each
 * state is drawn at 390 and 1440, light and dark, kept with the run
 * (test-results/design/ is uploaded with the part's artifact) and attached
 * to the test. Not compared. A state that fails does not stop the rest: the
 * failures are reported together at the end.
 *
 *   - cart: three parts from two sellers
 *   - cart-sold: one part to buy and one already sold
 *   - cart-payment-failed: sent back from a payment that didn't go through
 *   - cart-empty: nothing in it
 *   - checkout: the address step
 *
 * Each also checks that the page has one black button and it is the one
 * drawn, that the total is said once where you can see it (in the summary
 * from 1024px wide, in the bar at the foot below that), that the page is
 * never pushed sideways, and that axe finds nothing at 1440 in either theme.
 *
 * The payment step can't be drawn here: with payments stubbed, the address
 * step settles the order at once.
 */
function failure(error: unknown): string {
  // Playwright colours its messages; the colour codes go.
  const lines = (error instanceof Error ? error.message : String(error)).replace(/\u001b\[[0-9;]*m/g, "").split("\n");
  const looked = lines.find((line) => /^\s*Locator:/.test(line))?.trim();
  const got = lines.find((line) => /^\s*(Received|Error):/.test(line) && line !== lines[0])?.trim();
  // An accessibility failure names axe's rules and where, not only the page.
  const rules = [...new Set([...lines.join("\n").matchAll(/"id": "([a-z0-9-]+)"/g)].map(([, id]) => id))];
  const where = [...new Set([...lines.join("\n").matchAll(/"target": \[\s*"([^"]+)"/g)].map(([, at]) => at))].slice(0, 4);
  return [lines[0], looked, got, rules.length ? `axe: ${rules.join(", ")} at ${where.join(", ")}` : null].filter(Boolean).join(" · ");
}

test.describe("cart and checkout pictures (7.1d)", () => {
  test.skip(process.env.E2E_TEST_PROJECT_REF !== "local-drvn-remediation", "Cart fixtures are restricted to the isolated local stack");

  let admin: ReturnType<typeof fixtureAdmin>;
  const password = `Cart-pictures-${randomUUID()}!`;
  const people = { buyer: "", dana: "", rui: "" };
  const emails = {
    buyer: `e2e-cart-pictures-buyer-${randomUUID()}@drvn.test`,
    dana: `e2e-cart-pictures-dana-${randomUUID()}@drvn.test`,
    rui: `e2e-cart-pictures-rui-${randomUUID()}@drvn.test`,
  };
  const ids = { exhaust: "", brakes: "", caps: "", sold: "" };
  const files: string[] = [];

  /** A real photo for a part, as the order pictures give theirs. */
  async function photo(listingId: string, seller: string, seed: string) {
    const { default: sharp } = await import("sharp");
    const path = `${seller}/cart-pictures-${listingId}.jpg`;
    const body = await sharp(`public/seed/${seed}`).resize(1200, 900, { fit: "cover" }).jpeg().toBuffer();
    const done = await admin.storage.from("listing-images").upload(path, body, { contentType: "image/jpeg", upsert: true });
    if (done.error) throw done.error;
    files.push(path);
    const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, "")}/storage/v1/object/public/listing-images/${path}`;
    await admin.from("listing_images").insert({ listing_id: listingId, position: 0, url, alt: "A part's photo", width: 1200, height: 900 }).throwOnError();
  }

  type State = {
    name: string;
    path: string;
    cart: (keyof typeof ids)[];
    black: string;
    /** Words the page must show, exactly. */
    says: string[];
    /** The page says its total: in the summary from 1024px, the bar below. */
    total?: boolean;
  };
  const STATES: State[] = [
    { name: "cart", path: "/cart", cart: ["exhaust", "brakes", "caps"], black: "Proceed to checkout", says: ["+ $85 shipping", "Subtotal $3,540 · shipping $132"], total: true },
    { name: "cart-sold", path: "/cart", cart: ["exhaust", "sold"], black: "Proceed to checkout", says: ["Already sold"], total: true },
    { name: "cart-payment-failed", path: "/cart?error=payment-failed", cart: ["exhaust"], black: "Proceed to checkout", says: ["Payment didn't go through"], total: true },
    { name: "cart-empty", path: "/cart", cart: [], black: "Browse the marketplace", says: ["Your cart is empty."] },
    { name: "checkout", path: "/checkout", cart: ["exhaust", "brakes", "caps"], black: "Continue to payment", says: ["Nearly yours."] },
  ];

  test.beforeAll(async () => {
    admin = fixtureAdmin();
    const names = { buyer: "Alex Moreno", dana: "Dana Whitfield", rui: "Rui Matsuda" };
    for (const who of ["buyer", "dana", "rui"] as const) {
      const created = await admin.auth.admin.createUser({ email: emails[who], password, email_confirm: true });
      if (created.error || !created.data.user) throw created.error ?? new Error("Missing cart-pictures user");
      people[who] = created.data.user.id;
      await admin
        .from("profiles")
        .update({ username: `cartpic${randomUUID().replaceAll("-", "").slice(0, 15)}`, display_name: names[who] })
        .eq("id", people[who])
        .throwOnError();
    }
    const parts = [
      { key: "exhaust", seller: people.dana, title: "Akrapovič Slip-On Line titanium exhaust with carbon fibre tips, for 2019–2023 Giulia Quadrifoglio", price_cents: 215000, shipping_cents: 8500, status: "active", seed: "part-exhaust.jpg" },
      { key: "brakes", seller: people.rui, title: "Brembo GT six-piston front big brake kit, 380 mm two-piece rotors, red calipers", price_cents: 340000, shipping_cents: 12000, status: "active" },
      { key: "caps", seller: people.rui, title: "Set of four BBS FI-R forged centre caps, gold, 70 mm", price_cents: 14000, shipping_cents: 1200, status: "active" },
      // The sold part has a photo, faded; the brakes and the caps have none.
      { key: "sold", seller: people.rui, title: "BBS CH-R 19in wheels, set of four, with centre caps and bolts", price_cents: 98000, shipping_cents: 6000, status: "sold", seed: "part-wheels.jpg" },
    ] as const;
    for (const part of parts) {
      const listing = await admin
        .from("listings")
        .insert({ seller_id: part.seller, title: part.title, category: "brakes-suspension", price_cents: part.price_cents, shipping_cents: part.shipping_cents, currency: "USD", status: part.status })
        .select("id")
        .single()
        .throwOnError();
      ids[part.key] = listing.data.id;
      if ("seed" in part) await photo(listing.data.id, part.seller, part.seed);
    }
  });

  test.afterAll(async () => {
    if (files.length) await admin.storage.from("listing-images").remove(files);
    for (const id of [people.buyer, people.dana, people.rui]) if (id) await cleanupFixtureUser(id);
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

  test("the cart and checkout, in each state, at 390 and 1440, light and dark (7.1d)", async ({ browser }, testInfo) => {
    test.setTimeout(600_000);
    const failures: string[] = [];
    const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";

    const login = await browser.newContext({ baseURL });
    const loginPage = await login.newPage();
    await loginPage.goto("/login");
    await loginPage.getByLabel(/^email$/i).fill(emails.buyer);
    await loginPage.getByLabel(/^password$/i).fill(password);
    await loginPage.getByRole("button", { name: /log in|sign in/i }).click();
    await loginPage.waitForURL(/\/home/);
    const signedIn = await login.storageState();
    await login.close();

    for (const state of STATES) {
      await test.step(state.name, async () => {
        for (const theme of ["light", "dark"] as const) {
          for (const width of [390, 1440]) {
            let context;
            try {
              context = await browser.newContext({ baseURL, viewport: { width, height: 900 }, storageState: signedIn });
              const cookies = [];
              if (theme === "dark") cookies.push({ name: "ls-theme", value: "night", url: baseURL });
              if (state.cart.length) cookies.push({ name: "drvn_cart", value: JSON.stringify(state.cart.map((key) => ids[key])), url: baseURL, httpOnly: true, sameSite: "Lax" as const });
              await context.addCookies(cookies);
              const page = await context.newPage();
              await page.goto(state.path);
              const main = page.locator("main");
              await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
              for (const words of state.says) await expect(main.getByText(words, { exact: true }).first()).toBeVisible();
              // Nothing to buy, no count: "0 parts" would say the empty cart twice.
              if (state.cart.length === 0) await expect(main.getByText(/\b0 parts\b/)).toHaveCount(0);

              // One black button, and it is the drawn one, on screen.
              await expect.poll(() => blackButtons(page)).toEqual([state.black]);
              const black = main.getByRole(state.black === "Continue to payment" ? "button" : "link", { name: state.black, exact: true });
              await expect(black).toBeVisible();

              // The total, said once where it can be seen: beside the black
              // button in the bar on a phone, at the top of the summary on a
              // wide screen.
              if (state.total) {
                const bar = page.getByTestId("action-bar");
                const summary = page.getByRole("complementary", { name: "Order summary" });
                if (width < 1024) {
                  await expect(bar.getByText("You pay", { exact: true })).toBeVisible();
                  await expect(summary.getByText("You pay", { exact: true })).toBeHidden();
                } else {
                  await expect(bar).toBeHidden();
                  await expect(summary.getByText("You pay", { exact: true })).toBeVisible();
                }
              }

              expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
              // A line that can't be bought is checked at every width: only
              // its photo fades, never its words or its Remove.
              if (width === 1440 || state.name === "cart-sold") await assertAccessible(page, `${state.path} ${state.name} at ${width} (${theme})`);
              if (state.name === "cart-sold") {
                const faded = await main.getByText("Already sold", { exact: true }).evaluate((word) => {
                  const row = word.closest("li, [role=listitem], div:has(> img), div:has(form)") ?? word.parentElement!;
                  const strength = (el: Element) => {
                    let opacity = 1;
                    for (let at: Element | null = el; at; at = at.parentElement) opacity *= Number(getComputedStyle(at).opacity);
                    return opacity;
                  };
                  const remove = Array.from(row.querySelectorAll("button")).find((b) => b.innerText.trim() === "Remove");
                  return { word: strength(word), remove: remove ? strength(remove) : null };
                });
                expect(faded, "the sold line's words and Remove at full strength").toEqual({ word: 1, remove: 1 });
              }

              // Remove's word starts at the name's left edge, within 1px.
              const named = { cart: "Akrapovič Slip-On Line titanium exhaust with carbon fibre tips, for 2019–2023 Giulia Quadrifoglio", "cart-sold": "BBS CH-R 19in wheels, set of four, with centre caps and bolts" }[state.name];
              if (named) {
                const edges = await main.getByText(named, { exact: true }).first().evaluate((name) => {
                  const textLeft = (el: Element) => {
                    const range = document.createRange();
                    range.selectNodeContents(el);
                    return range.getBoundingClientRect().left;
                  };
                  let row: Element | null = name.parentElement;
                  let remove: HTMLButtonElement | undefined;
                  while (row && !remove) {
                    remove = Array.from(row.querySelectorAll("button")).find((b) => b.innerText.trim() === "Remove");
                    row = row.parentElement;
                  }
                  return { name: textLeft(name), remove: remove ? textLeft(remove) : null };
                });
                expect(edges.remove, "a Remove in the line").not.toBeNull();
                expect(Math.abs(edges.remove! - edges.name), "Remove starts at the name's edge").toBeLessThanOrEqual(1);
              }

              // Checkout's summary: a row without a Remove keeps its foot, so
              // its seller's name doesn't sit on the rule under it.
              if (state.name === "checkout" && width === 1440) {
                const foot = await page.getByRole("complementary", { name: "Order summary" }).getByText("From Dana Whitfield", { exact: true }).evaluate((seller) => {
                  let row: Element | null = seller;
                  while (row && !row.nextElementSibling?.textContent?.includes("From Rui Matsuda")) row = row.parentElement;
                  const next = row?.nextElementSibling;
                  return next ? next.getBoundingClientRect().top - seller.getBoundingClientRect().bottom : null;
                });
                expect(foot, "the space under a summary row's seller").toBeGreaterThanOrEqual(12);
              }

              // The phone's bar: the figure 16px clear of the black button,
              // and a five-figure total still fits beside it at 390 and 360.
              if (state.name === "cart" && width === 390) {
                const bar = page.getByTestId("action-bar");
                const figure = bar.getByText(/^\$[\d,]+/);
                const button = bar.getByRole("link", { name: state.black, exact: true });
                for (const narrow of [390, 360]) {
                  await page.setViewportSize({ width: narrow, height: 900 });
                  await figure.evaluate((el) => { el.textContent = "$12,345.50"; });
                  const [f, b] = [await figure.boundingBox(), await button.boundingBox()];
                  expect(b!.x - (f!.x + f!.width), `the bar's gap at ${narrow}`).toBeGreaterThanOrEqual(16);
                  expect(b!.x + b!.width, `the bar's button inside the screen at ${narrow}`).toBeLessThanOrEqual(narrow);
                  expect(await button.evaluate((el) => el.scrollWidth <= el.clientWidth), `the button's words whole at ${narrow}`).toBe(true);
                  const shot = `test-results/design/cart/cart-bar-five-figures-${narrow}-${theme}.png`;
                  await takePicture(bar, { path: shot, animations: "disabled" });
                  await testInfo.attach(`the bar with $12,345.50, ${narrow}px, ${theme}`, { path: shot, contentType: "image/png" });
                }
                await page.setViewportSize({ width, height: 900 });
                await page.reload();
                await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
              }

              await page.setViewportSize({ width, height: Math.max(900, await page.evaluate(() => document.documentElement.scrollHeight)) });
              const file = `test-results/design/cart/${state.name}-${width}-${theme}.png`;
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
