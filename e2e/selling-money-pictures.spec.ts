import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext } from "@playwright/test";

import { cleanupFixtureUser, fixtureAdmin } from "./fixtures";

/**
 * Pictures of Payouts and My listings for review (7.2b), at 390 and 1440,
 * light and dark, kept with the run (test-results/design/selling-money/).
 *
 * One seller with real rows: five sales (clearing on a date, awaiting
 * delivery, cleared, on hold in a dispute, paid out), each with its part's
 * photo, and a listing in every state: under offer (with a question to
 * answer), live, draft, paused, withdrawn, reserved, removed and sold. A
 * second seller has nothing, for the two empty pages.
 *
 * Drawn: Payouts with sales and empty; My listings with every state, under
 * Under offer, filtered to nothing, nothing listed, a row's More open (each
 * row saying what it does) and Mark sold's question.
 *
 * The test stack runs payments as a stub, so Payouts shows its account as
 * test mode; the Stripe states are covered by the page's unit tests.
 */
const admin = fixtureAdmin();
const stamp = Date.now();
const password = `Selling-money-${randomUUID()}!`;
const users: { seller: string; empty: string; buyer: string } = { seller: "", empty: "", buyer: "" };
const email = (who: string) => `e2e-selling-money-${who}-${stamp}@drvn.test`;
const uploaded: string[] = [];
const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

const SOLD = [
  { title: "992 GT3 carbon front lip", category: "exterior-body", photo: "part-exhaust.jpg", cents: 124000, order: { status: "delivered", shipped_at: ago(4), delivered_at: ago(1) } },
  { title: "Titanium cat-back exhaust", category: "performance", photo: "part-exhaust.jpg", cents: 184000, order: { status: "shipped", shipped_at: ago(1) } },
  { title: "18x9.5 forged wheels, set of four", category: "wheels-tires", photo: "part-wheels.jpg", cents: 210000, order: { status: "delivered", shipped_at: ago(30), delivered_at: ago(26) } },
  { title: "Recaro Sportster CS seats", category: "interior-lighting", photo: null, cents: 180000, order: { status: "disputed", pre_dispute_status: "delivered", dispute_category: "wrong_item", disputed_at: ago(1), shipped_at: ago(6), delivered_at: ago(2) } },
  { title: "Forged monoblock wheels with Michelin Pilot Sport 4S tires, barely used", category: "wheels-tires", photo: "part-wheels-upright.jpg", cents: 345000, order: { status: "delivered", shipped_at: ago(40), delivered_at: ago(36), transfer_reference: `tr_pictures_${stamp}` } },
] as const;

const LISTED = [
  { key: "offer", title: "992 GT3 centre-lock wheels", category: "wheels-tires", photo: "part-wheels-upright.jpg", cents: 740000, status: "active" },
  { key: "live", title: "KW V3 coilover kit", category: "brakes-suspension", photo: "part-wheels.jpg", cents: 129000, status: "active" },
  { key: "draft", title: "Short shifter", category: "interior-lighting", photo: null, cents: 18500, status: "draft" },
  { key: "paused", title: "Akrapovic slip-on exhaust", category: "performance", photo: "part-exhaust.jpg", cents: 96000, status: "paused" },
  { key: "withdrawn", title: "Brembo GT six-piston front kit", category: "brakes-suspension", photo: null, cents: 310000, status: "archived" },
  { key: "reserved", title: "Garrett G25-660 turbo", category: "performance", photo: null, cents: 215000, status: "active" },
  { key: "removed", title: "Replica wheels, set of four", category: "wheels-tires", photo: null, cents: 60000, status: "active" },
] as const;

async function photo(listingId: string, file: string, index: number) {
  const { default: sharp } = await import("sharp");
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, "");
  const path = `${users.seller}/selling-money-${stamp}-${index}.jpg`;
  const bytes = await sharp(`public/seed/${file}`).resize({ width: 1200, withoutEnlargement: true }).jpeg().toBuffer();
  const put = await admin.storage.from("listing-images").upload(path, bytes, { contentType: "image/jpeg", upsert: true });
  if (put.error) throw put.error;
  uploaded.push(path);
  await admin.from("listing_images").insert({ listing_id: listingId, url: `${base}/storage/v1/object/public/listing-images/${path}`, position: 0 }).throwOnError();
}

test.beforeAll(async () => {
  if (process.env.E2E_TEST_PROJECT_REF !== "local-drvn-remediation") return;
  for (const who of ["seller", "empty", "buyer"] as const) {
    const made = await admin.auth.admin.createUser({ email: email(who), password, email_confirm: true });
    if (made.error) throw made.error;
    users[who] = made.data.user.id;
  }
  await admin.from("profiles").update({ username: `money${stamp}`, display_name: "Marisol Vega" }).eq("id", users.seller).throwOnError();
  await admin.from("profiles").update({ username: `moneyempty${stamp}`, display_name: "Tommy Reyes" }).eq("id", users.empty).throwOnError();
  await admin.from("profiles").update({ username: `moneybuyer${stamp}`, display_name: "Lena Park" }).eq("id", users.buyer).throwOnError();

  let index = 0;
  // The sales, oldest first so the newest leads the list.
  for (const part of [...SOLD].reverse()) {
    const listing = await admin
      .from("listings")
      .insert({ seller_id: users.seller, title: part.title, category: part.category, condition: "used", price_cents: part.cents, shipping_cents: 0, currency: "USD", status: "active" })
      .select("id")
      .single()
      .throwOnError();
    if (part.photo) await photo(listing.data.id, part.photo, index++);
    await admin.from("listings").update({ status: "sold" }).eq("id", listing.data.id).throwOnError();
    const fee = Math.round(part.cents / 10);
    const order = await admin
      .from("orders")
      .insert({ buyer_id: users.buyer, seller_id: users.seller, subtotal_cents: part.cents, shipping_cents: 0, platform_fee_cents: fee, total_cents: part.cents, currency: "USD", ...part.order })
      .select("id")
      .single()
      .throwOnError();
    // Inserting the line copies the listing's photo onto the order.
    await admin.from("order_items").insert({ order_id: order.data.id, listing_id: listing.data.id, title: part.title, price_cents: part.cents, shipping_cents: 0 }).throwOnError();
  }

  const ids: Record<string, string> = {};
  for (const part of [...LISTED].reverse()) {
    const listing = await admin
      .from("listings")
      .insert({ seller_id: users.seller, title: part.title, category: part.category, condition: "used", price_cents: part.cents, shipping_cents: 2500, currency: "USD", status: part.status })
      .select("id")
      .single()
      .throwOnError();
    ids[part.key] = listing.data.id;
    if (part.photo) await photo(listing.data.id, part.photo, index++);
  }
  // Under offer, with a question nobody has answered yet.
  await admin.from("offers").insert({ listing_id: ids.offer, buyer_id: users.buyer, amount_cents: 690000, expires_at: new Date(Date.now() + 21 * 3_600_000).toISOString() }).throwOnError();
  await admin.from("listing_questions").insert({ listing_id: ids.offer, author_id: users.buyer, body: "Do these fit a 991.2 GT3 with the stock brakes?" }).throwOnError();
  // Withdrawn after an offer: its offer ended with it.
  await admin.from("offers").insert({ listing_id: ids.withdrawn, buyer_id: users.buyer, amount_cents: 280000, status: "withdrawn", ended_reason: "listing_withdrawn" }).throwOnError();
  // Reserved and removed are set the way checkout and moderation set them.
  await admin.from("listings").update({ status: "reserved", reserved_until: new Date(Date.now() + 15 * 60_000).toISOString() }).eq("id", ids.reserved).throwOnError();
  await admin.from("listings").update({ status: "removed", removed_at: ago(1), removed_reason: "Replica wheels are not allowed" }).eq("id", ids.removed).throwOnError();
});

test.afterAll(async () => {
  if (uploaded.length) await admin.storage.from("listing-images").remove(uploaded);
  for (const id of Object.values(users)) if (id) await cleanupFixtureUser(id);
});

type Shot = { name: string; who: "seller" | "empty"; path: string; h1: RegExp; then?: (page: import("@playwright/test").Page) => Promise<void> };

const openMore = async (page: import("@playwright/test").Page) => {
  await page.getByRole("button", { name: "More for KW V3 coilover kit" }).click();
  const menu = page.getByRole("menu", { name: "More for KW V3 coilover kit" });
  await expect(menu.getByRole("menuitem", { name: /^Mark sold/ })).toBeVisible();
  await expect(menu.getByText("Ends its offers and tells the buyers")).toBeVisible();
};

const SHOTS: Shot[] = [
  {
    name: "payouts",
    who: "seller",
    path: "/payouts",
    h1: /Where the money\s*stands\./,
    then: async (page) => {
      const main = page.getByRole("main");
      await expect(main.getByText("Coming next")).toBeVisible();
      await expect(main.getByRole("heading", { name: "Every sale" })).toBeVisible();
      for (const word of ["Clearing", "On hold", "Paid out"]) await expect(main.getByText(word, { exact: true }).first()).toBeVisible();
    },
  },
  { name: "payouts-empty", who: "empty", path: "/payouts", h1: /Where the money\s*stands\./, then: async (page) => void (await expect(page.getByText("Nothing to pay out yet")).toBeVisible()) },
  {
    name: "listings",
    who: "seller",
    path: "/listings",
    h1: /Every part\s*you've listed\./,
    then: async (page) => {
      const main = page.getByRole("main");
      await expect(main.getByText("1 question to answer")).toBeVisible();
      for (const word of ["Under offer", "Live", "Draft", "Paused", "Withdrawn", "Reserved", "Removed by DRVN", "Sold"]) {
        await expect(main.getByRole("listitem").getByText(word, { exact: true }).first()).toBeVisible();
      }
      await expect(main.getByText(/Top offer/).first()).toBeVisible();
    },
  },
  { name: "listings-under-offer", who: "seller", path: "/listings?register=offer", h1: /Every part/, then: async (page) => void (await expect(page.getByRole("link", { name: "See the offer" })).toBeVisible()) },
  { name: "listings-filter-empty", who: "empty", path: "/listings?register=live", h1: /Every part/, then: async (page) => void (await expect(page.getByText("Nothing live")).toBeVisible()) },
  { name: "listings-empty", who: "empty", path: "/listings", h1: /Every part/, then: async (page) => void (await expect(page.getByText("Nothing listed yet")).toBeVisible()) },
  { name: "listings-more", who: "seller", path: "/listings?register=live", h1: /Every part/, then: openMore },
  {
    name: "listings-mark-sold",
    who: "seller",
    path: "/listings?register=live",
    h1: /Every part/,
    then: async (page) => {
      await openMore(page);
      await page.getByRole("menuitem", { name: /^Mark sold/ }).click();
      const dialog = page.getByRole("dialog", { name: "Mark it sold?" });
      await expect(dialog.getByText("The KW V3 coilover kit.")).toBeVisible();
      await expect(dialog.getByRole("button", { name: "Keep it listed" })).toBeVisible();
    },
  },
];

test("selling pictures: Payouts and My listings in every state, at 390 and 1440, light and dark (7.2b)", async ({ browser }, testInfo) => {
  test.skip(process.env.E2E_TEST_PROJECT_REF !== "local-drvn-remediation", "Order and payout fixtures are restricted to the isolated local stack");
  test.setTimeout(900_000);
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";

  const states: Record<"seller" | "empty", Awaited<ReturnType<BrowserContext["storageState"]>>> = {} as never;
  for (const who of ["seller", "empty"] as const) {
    const login = await browser.newContext({ baseURL });
    const page = await login.newPage();
    await page.goto("/login");
    await page.getByLabel(/^email$/i).fill(email(who));
    await page.getByLabel(/^password$/i).fill(password);
    await page.getByRole("button", { name: /log in|sign in/i }).click();
    await expect(page).not.toHaveURL(/\/login/);
    states[who] = await login.storageState();
    await login.close();
  }

  const failures: string[] = [];
  for (const shot of SHOTS) {
    for (const theme of ["light", "dark"] as const) {
      for (const width of [390, 1440]) {
        const context = await browser.newContext({ baseURL, viewport: { width, height: 900 }, storageState: states[shot.who] });
        try {
          if (theme === "dark") await context.addCookies([{ name: "ls-theme", value: "night", url: baseURL }]);
          const page = await context.newPage();
          await page.goto(shot.path);
          if (theme === "dark") await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
          const main = page.getByRole("main");
          await expect(main.getByRole("heading", { level: 1 })).toHaveCount(1);
          await expect(main.getByRole("heading", { level: 1 })).toHaveText(shot.h1);
          expect(await page.evaluate(() => document.documentElement.scrollWidth), "the page doesn't scroll sideways").toBeLessThanOrEqual(width);
          // A menu or a dialog is drawn in the window; a page is drawn whole.
          if (!shot.name.startsWith("listings-m")) {
            await page.setViewportSize({ width, height: Math.max(900, await page.evaluate(() => document.documentElement.scrollHeight)) });
          }
          await shot.then?.(page);
          const file = `test-results/design/selling-money/${shot.name}-${width}-${theme}.png`;
          await page.screenshot({ path: file, animations: "disabled" });
          await testInfo.attach(`${shot.name}, ${width}px, ${theme}`, { path: file, contentType: "image/png" });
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
