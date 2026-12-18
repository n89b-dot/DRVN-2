import { randomUUID } from "node:crypto";

import { expect, test, type Locator, type Page } from "@playwright/test";
import { Client } from "pg";

import { cleanupFixtureUser, fixtureAdmin } from "./fixtures";

/**
 * Both composers on a phone (6.4b): the conversation's and the agent's, at
 * 390 wide, with a photo waiting, full height and at the height left with
 * the keyboard up. Each is fully on screen with nothing over its field or
 * Send. The pictures go in test-results/design/composers/ to be looked at,
 * not compared.
 *
 * "Keyboard height" is the window made as short as a phone's view with the
 * keyboard open (390×470). A real keyboard shrinks only the visual viewport,
 * which a desktop browser can't do, so this checks the layout at that
 * height rather than the keyboard itself.
 */

const HEIGHTS = [
  ["full", 844],
  ["keyboard", 470],
] as const;

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel(/^email$/i).fill(email);
  await page.getByLabel(/^password$/i).fill(password);
  await page.getByRole("button", { name: /log in|sign in/i }).click();
  await page.waitForURL(/\/home/);
}

async function expectClear(page: Page, composer: Locator, field: Locator, when: string) {
  await expect(composer, `${when}: the whole composer is on screen`).toBeInViewport({ ratio: 1 });
  const send = composer.getByRole("button", { name: /send/i });
  for (const [name, target] of [["field", field], ["Send", send]] as const) {
    const hit = await target.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return Boolean(top && (top === element || element.contains(top)));
    });
    expect(hit, `${when}: nothing covers the ${name}`).toBe(true);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth), `${when}: nothing wider than the screen`).toBeLessThanOrEqual(390);
}

test("the conversation composer at 390, full height and at keyboard height, with a photo waiting (6.4b)", async ({ browser }, testInfo) => {
  test.setTimeout(180_000);
  const admin = fixtureAdmin();
  const users: string[] = [];
  const password = `Composer-${randomUUID()}!`;
  const email = `e2e-composer-buyer-${randomUUID()}@drvn.test`;
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  try {
    for (const [address, name] of [
      [email, "Composer Buyer"],
      [`e2e-composer-seller-${randomUUID()}@drvn.test`, "Composer Seller"],
    ]) {
      const made = await admin.auth.admin.createUser({ email: address, password, email_confirm: true });
      if (made.error) throw made.error;
      users.push(made.data.user.id);
      await admin
        .from("profiles")
        .update({ username: `comp${randomUUID().replaceAll("-", "").slice(0, 16)}`, display_name: name })
        .eq("id", made.data.user.id)
        .throwOnError();
    }
    const listing = await admin
      .from("listings")
      .insert({ seller_id: users[1], title: "Composer fixture exhaust", category: "performance", price_cents: 145000, shipping_cents: 0, currency: "USD", status: "active" })
      .select("id")
      .single();
    if (listing.error) throw listing.error;
    const offer = await admin.from("offers").insert({ listing_id: listing.data.id, buyer_id: users[0], amount_cents: 130000 }).select("id").single();
    if (offer.error) throw offer.error;

    await signIn(page, email, password);
    await page.goto(`/messages/${offer.data.id}`);
    const composer = page.getByTestId("chat-composer");
    const field = page.getByRole("textbox", { name: /^Message / });
    await expect(composer).toBeVisible();
    await expect(composer).toContainText("About");
    await composer.locator('input[type="file"]').setInputFiles("public/seed/part-exhaust.jpg");
    await expect(composer.getByRole("img", { name: "Photo to send" })).toBeVisible();
    await field.fill("Could you send a photo of the flange before you pack it?");

    for (const [name, height] of HEIGHTS) {
      await page.setViewportSize({ width: 390, height });
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await field.focus();
      await expectClear(page, composer, field, `conversation, ${name}`);
      await page.screenshot({ path: `test-results/design/composers/conversation-390-${name}.png` });
    }
  } finally {
    await context.close();
    for (const id of users.reverse()) await cleanupFixtureUser(id);
  }
});

test("the agent composer at 390, full height and at keyboard height (6.4b)", async ({ browser }, testInfo) => {
  test.skip(process.env.E2E_TEST_PROJECT_REF !== "local-drvn-remediation", "Agent fixtures are restricted to the isolated local stack");
  test.setTimeout(180_000);
  const admin = fixtureAdmin();
  const password = `Composer-${randomUUID()}!`;
  const email = `e2e-composer-agent-${randomUUID()}@drvn.test`;
  const made = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (made.error || !made.data.user) throw made.error ?? new Error("Missing composer member");
  const memberId = made.data.user.id;
  const db = new Client({ host: "127.0.0.1", port: 54322, user: "supabase_admin", password: "postgres", database: "postgres" });
  await db.connect();
  const before = await db.query<{ open: boolean }>("select open from public.agent_beta_steps where step = 'chat'");
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  try {
    await admin.from("profiles").update({ username: `compa${randomUUID().replaceAll("-", "").slice(0, 15)}`, display_name: "Composer" }).eq("id", memberId).throwOnError();
    await db.query("update public.agent_beta_steps set open = true where step = 'chat'");

    await signIn(page, email, password);
    await page.goto("/agent");
    const chat = page.locator("#main").getByRole("region", { name: "Chat with your agent" });
    const composer = chat.getByTestId("chat-composer");
    const field = page.getByLabel("Message your agent");
    await expect(composer).toBeVisible();
    await field.fill("Will a K03 fit a B5 S4?");

    for (const [name, height] of HEIGHTS) {
      await page.setViewportSize({ width: 390, height });
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await field.focus();
      await expectClear(page, composer, field, `agent, ${name}`);
      await page.screenshot({ path: `test-results/design/composers/agent-390-${name}.png` });
    }
  } finally {
    await context.close();
    if (before.rows[0]) await db.query("update public.agent_beta_steps set open = $1 where step = 'chat'", [before.rows[0].open]);
    await db.end();
    await cleanupFixtureUser(memberId);
  }
});
