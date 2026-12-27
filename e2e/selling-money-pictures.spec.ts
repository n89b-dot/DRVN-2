import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { expect, test, type BrowserContext } from "@playwright/test";

import { cleanupFixtureUser, fixtureAdmin } from "./fixtures";
import { takePicture } from "./take-picture";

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
 * Drawn: Payouts with sales and empty; My listings with every state (one
 * part with a long name, several with no photo), under Under offer, filtered
 * to nothing, nothing listed, a row's More open (each row saying what it
 * does) and Mark sold's question.
 *
 * The suite's server runs payments as a stub, where Payouts says test mode.
 * Payouts with Stripe is drawn from a second server on the same build, set
 * up as launch is (Stripe mode, which refuses to boot without its keys,
 * webhook secrets and monitoring): payouts not set up, on with something
 * Stripe asks for, on with nothing due. Its keys only have Stripe's shape:
 * drawing the page never calls Stripe. A third server, whose database
 * secret key is refused, draws the account that couldn't be read; the same
 * key signs photos, so there the sales show the no-photo plate.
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
  { key: "paused", title: "Akrapovic Slip-On Line titanium exhaust with carbon tips and link pipe, for the 992 Carrera S and 4S", category: "performance", photo: "part-exhaust.jpg", cents: 96000, status: "paused" },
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

type Shot = {
  name: string;
  who: "seller" | "empty";
  path: string;
  h1: RegExp;
  /** Which server draws it: the suite's (stub payments), Stripe mode, or Stripe mode with the account unreadable. */
  server?: "stripe" | "unread";
  /** The seller's payout account as Stripe left it, written before the picture. */
  account?: { stripe_account_id: string | null; payouts_enabled: boolean; payout_details_submitted: boolean; payout_requirements_due: boolean | null };
  then?: (page: import("@playwright/test").Page) => Promise<void>;
};

const ACCOUNT = `acct_pictures${stamp}`;
const payoutsShows = (label: string, chip?: string) => async (page: import("@playwright/test").Page) => {
  const main = page.getByRole("main");
  await expect(main.getByText(label, { exact: true }).first()).toBeVisible();
  if (chip) await expect(main.getByText(chip, { exact: true }).first()).toBeVisible();
  await expect(main.getByText("Test mode", { exact: true })).toHaveCount(0);
};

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
      // The alert's own heading: the questioned row says the same words in its facts.
      await expect(main.getByRole("heading", { name: "1 question to answer" })).toBeVisible();
      for (const word of ["Under offer", "Live", "Draft", "Paused", "Withdrawn", "Reserved", "Removed by DRVN", "Sold"]) {
        await expect(main.getByRole("listitem").getByText(word, { exact: true }).first()).toBeVisible();
      }
      await expect(main.getByRole("listitem").getByText(/Top offer/).first()).toBeVisible();
      // Sort is the dropdown every member list uses (B15), on the order the list opens in.
      await expect(main.getByLabel("Sort", { exact: true })).toHaveValue("top_offer");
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
  // Stripe mode, last: these change the seller's payout account.
  {
    name: "payouts-stripe-not-set-up",
    who: "seller",
    path: "/payouts",
    h1: /Where the money\s*stands\./,
    server: "stripe",
    account: { stripe_account_id: null, payouts_enabled: false, payout_details_submitted: false, payout_requirements_due: null },
    then: async (page) => void (await expect(page.getByRole("main").getByRole("button", { name: "Set up payouts" })).toBeVisible()),
  },
  {
    name: "payouts-stripe-needs-more",
    who: "seller",
    path: "/payouts",
    h1: /Where the money\s*stands\./,
    server: "stripe",
    account: { stripe_account_id: ACCOUNT, payouts_enabled: true, payout_details_submitted: true, payout_requirements_due: true },
    then: payoutsShows("Coming next", "Stripe needs more"),
  },
  {
    name: "payouts-stripe-all-clear",
    who: "seller",
    path: "/payouts",
    h1: /Where the money\s*stands\./,
    server: "stripe",
    account: { stripe_account_id: ACCOUNT, payouts_enabled: true, payout_details_submitted: true, payout_requirements_due: false },
    then: payoutsShows("Coming next", "Payouts on"),
  },
  {
    name: "payouts-stripe-unread",
    who: "seller",
    path: "/payouts",
    h1: /Where the money\s*stands\./,
    server: "unread",
    then: payoutsShows("Coming next", "Not checked"),
  },
];

/**
 * A second `next start` on the suite's build, on its own port, with the
 * environment changed as given. Stopped by its process id.
 */
async function startServer(port: number, change: (env: NodeJS.ProcessEnv) => void): Promise<ChildProcess> {
  const env: NodeJS.ProcessEnv = { ...process.env, PORT: String(port) };
  change(env);
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], { env, stdio: ["ignore", "ignore", "pipe"] });
  let stderr = "";
  server.stderr?.on("data", (chunk) => void (stderr = (stderr + chunk).slice(-2000)));
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`The second server stopped on start: ${stderr}`);
    const up = await fetch(`http://127.0.0.1:${port}/login`).then((response) => response.status < 500, () => false);
    if (up) return server;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  server.kill();
  throw new Error(`The second server did not answer in a minute: ${stderr}`);
}

/** Stripe mode as launch has it, with keys of Stripe's shape that are never sent. */
function stripeMode(siteUrl: string) {
  const secret = () => randomBytes(32).toString("hex");
  return (env: NodeJS.ProcessEnv) => {
    for (const name of ["PAYMENTS_MODE", "PAYMENTS_ALLOW_STUB_IN_PRODUCTION", "AGENTS_BETA"]) delete env[name];
    Object.assign(env, {
      STRIPE_SECRET_KEY: "sk_test_pictures_never_sent",
      NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "pk_test_pictures_never_sent",
      STRIPE_WEBHOOK_SECRET: `whsec_pictures_${secret()}`,
      STRIPE_CONNECT_WEBHOOK_SECRET: `whsec_pictures_connect_${secret()}`,
      SENTRY_DSN: "https://pictures@sentry.invalid/1",
      ADMIN_ALERT_WEBHOOK_URL: "https://alerts.invalid/drvn-pictures",
      CRON_SECRET: secret(),
      GUEST_RECEIPT_SECRET: secret(),
      NEXT_PUBLIC_SITE_URL: siteUrl,
    });
  };
}

test("selling pictures: Payouts and My listings in every state, at 390 and 1440, light and dark (7.2b)", async ({ browser }, testInfo) => {
  test.skip(process.env.E2E_TEST_PROJECT_REF !== "local-drvn-remediation", "Order and payout fixtures are restricted to the isolated local stack");
  test.setTimeout(1_200_000);
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  // Cookies don't keep to a port, so the sign-in on the suite's server holds on the others.
  const origin = (port: number) => {
    const url = new URL(baseURL);
    url.port = String(port);
    return url.origin;
  };
  const PORTS = { stripe: 3017, unread: 3018 } as const;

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
  const servers: Partial<Record<"stripe" | "unread", ChildProcess>> = {};
  const serverFor = async (kind: "stripe" | "unread") => {
    for (const [other, running] of Object.entries(servers)) {
      if (other !== kind && running) {
        running.kill();
        delete servers[other as "stripe" | "unread"];
      }
    }
    servers[kind] ??= await startServer(
      PORTS[kind],
      kind === "stripe"
        ? stripeMode(origin(PORTS.stripe))
        : (env) => {
            stripeMode(origin(PORTS.unread))(env);
            // The database refuses this key: the payout account can't be read.
            delete env.SUPABASE_SERVICE_ROLE_KEY;
            env.SUPABASE_SECRET_KEY = "sb_secret_pictures_refused";
          },
    );
    return origin(PORTS[kind]);
  };
  try {
    for (const shot of SHOTS) {
      let at = baseURL;
      try {
        if (shot.account) await admin.from("profiles").update(shot.account).eq("id", users.seller).throwOnError();
        if (shot.server) at = await serverFor(shot.server);
      } catch (error) {
        failures.push(`${shot.name}: ${error instanceof Error ? error.message : String(error)}`);
        continue;
      }
      for (const theme of ["light", "dark"] as const) {
        for (const width of [390, 1440]) {
          const context = await browser.newContext({ baseURL: at, viewport: { width, height: 900 }, storageState: states[shot.who] });
          try {
            if (theme === "dark") await context.addCookies([{ name: "ls-theme", value: "night", url: at }]);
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
            await takePicture(page, { path: file, animations: "disabled" });
            await testInfo.attach(`${shot.name}, ${width}px, ${theme}`, { path: file, contentType: "image/png" });
          } catch (error) {
            failures.push(`${shot.name} at ${width}px, ${theme}: ${error instanceof Error ? error.message : String(error)}`);
          } finally {
            await context.close();
          }
        }
      }
    }
  } finally {
    for (const running of Object.values(servers)) running?.kill();
  }
  expect(failures, failures.join("\n")).toEqual([]);
});
