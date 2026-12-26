import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { execFileSync } from "node:child_process";
import { assertIsolatedTestTarget } from "../tests/support/test-target";
import { expectPressReaches, expectTopBarCovered } from "./helpers";

assertIsolatedTestTarget({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, projectRef: process.env.E2E_TEST_PROJECT_REF });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const title = `MarketplaceBrowse ${Date.now()}`;
const query = `q=${encodeURIComponent(title)}`;
// Fault injection: the page reads through marketplace_page (its argument
// list as of 20261216100000),
// and marketplace_browse_rows is its fallback. Revoking both fails the read
// either way.
const PAGE_READ_FUNCTIONS = [
  "public.marketplace_page(text,text,text,text,text,text,integer,integer,text,integer,integer,integer,boolean,text,timestamp with time zone,integer,uuid,boolean,integer,integer,uuid[],text,uuid)",
  "public.marketplace_browse_rows(text,text,int,int,int,boolean,uuid)",
];
const email = `marketplace-browse-${Date.now()}@example.test`;
const password = "marketplace-browser-fixture-only";
let seller = "";

test.beforeAll(async () => {
  const user = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (user.error) throw user.error;
  seller = user.data.user.id;
  await admin.from("profiles").update({ username: `mkt${Date.now()}`, display_name: "Marketplace test seller" }).eq("id", seller).throwOnError();
  await admin.from("listings").insert(Array.from({ length: 27 }, (_, i) => ({
    seller_id: seller, title: `${title} Part ${i + 1}`, category: i === 26 ? "brakes-suspension" : "engine",
    subcategory: i === 26 ? "coilovers" : i === 25 ? "drivetrain" : "internals",
    condition: "used", price_cents: 10000 + i * 100, shipping_cents: 1200, status: "active", currency: "USD",
  }))).throwOnError();
});

test.afterAll(async () => {
  if (!seller) return;
  await admin.from("listings").delete().eq("seller_id", seller).throwOnError();
  const result = await admin.auth.admin.deleteUser(seller);
  if (result.error) throw result.error;
});

// The results' head is words while no vehicle is chosen (6.1 ruling 1): the
// search in quotes, and "in" the category or part type. Where a test needs
// how many, it counts the cards, or reads the range shown over several pages.
const searched = (where?: string) => `“${title}”${where ? ` in ${where}` : ""}`;
const resultsHead = (page: Page, where?: string) => page.getByRole("heading", { level: 2, name: searched(where), exact: true });
const partCards = (page: Page) => page.getByRole("list", { name: "Parts for sale", exact: true }).getByRole("listitem");

test("result totals, category navigation and the statement's links preserve the search and budget", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`/marketplace?${query}&min=100&max=500&sort=price_asc&page=2`);
  await expect(resultsHead(page)).toBeVisible();
  // 27 parts: the second page holds the last three.
  await expect(page.getByText("Showing 25–27", { exact: true })).toBeVisible();
  await expect(partCards(page)).toHaveCount(3);
  // M-3: at this width the categories are the left column's tiles. A
  // category opens to its part types in place, and both steps carry the
  // search with them. The column sits inside the search form; the
  // Categories sheet's copy is closed, so it is not shown.
  const side = page.getByRole("search");
  await side.getByRole("navigation", { name: "Browse by category" }).getByRole("link", { name: "Engine", exact: true }).click();
  await expect(page).toHaveURL(/\/marketplace\/engine\?/);
  await side.getByRole("navigation", { name: "Engine part types" }).getByRole("link", { name: "Internals & Rotating Assembly", exact: true }).click();
  await expect(page).toHaveURL(/\/marketplace\/engine\/internals\?/);
  expect(new URL(page.url()).searchParams.get("q")).toBe(title);
  expect(new URL(page.url()).searchParams.get("max")).toBe("500");
  expect(new URL(page.url()).searchParams.has("page")).toBe(false);
  // 25 internals parts: a full first page and more after it.
  await expect(resultsHead(page, "Internals & Rotating Assembly")).toBeVisible();
  await expect(page.getByText("Showing 1–24", { exact: true })).toBeVisible();
  await expect(partCards(page)).toHaveCount(24);
  // The statement's grey words are the way back: "Marketplace Engine
  // Internals…", with the category a link.
  await page.getByRole("heading", { level: 1 }).getByRole("link", { name: "Engine", exact: true }).click();
  await expect(resultsHead(page, "Engine")).toBeVisible();
  await expect(page.getByText("Showing 1–24", { exact: true })).toBeVisible();
  expect(new URL(page.url()).searchParams.get("sort")).toBe("price_asc");
});

test("Cancel discards draft filters; sort only changes applied state", async ({ page }) => {
  // The filter panel is inline from 1024px (WS9, M-3), so the sheet and its
  // draft/Cancel semantics — which are what this test is about — live below
  // that width.
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`/marketplace/engine?${query}&min=100&max=500`);
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Filters", exact: true });
  await sheet.getByLabel("Maximum price", { exact: true }).fill("1");
  // Every sheet has the same head: its name and a round × (DESIGN.md,
  // "Dialogs and sheets"). The ×, like Escape and the scrim, drops the draft
  // and returns focus.
  await expect(sheet.getByRole("heading", { name: "Filters", exact: true })).toBeVisible();
  await sheet.getByRole("button", { name: "Close", exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("button", { name: "Filters", exact: true })).toBeFocused();
  expect(new URL(page.url()).searchParams.get("max")).toBe("500");
  // The sort in the sticky row (the results' own is drawn from 1024px).
  await page.getByRole("combobox", { name: "Sort results", exact: true }).selectOption("price_desc");
  await expect(page).toHaveURL(/sort=price_desc/);
  expect(new URL(page.url()).searchParams.get("max")).toBe("500");
  await expect(resultsHead(page, "Engine")).toBeVisible();
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await expect(sheet.getByLabel("Maximum price", { exact: true })).toHaveValue("500");
  await sheet.getByLabel("Maximum price", { exact: true }).fill("110");
  await sheet.getByRole("button", { name: /Apply filters/ }).click();
  // $100 to $110 in $1 steps: eleven parts, one page.
  await expect(page).toHaveURL(/max=110/);
  await expect(partCards(page)).toHaveCount(11);
  await page.getByRole("group", { name: "Active filters" }).getByRole("link", { name: "Clear filters", exact: true }).click();
  expect(new URL(page.url()).searchParams.get("q")).toBe(title);
  expect(new URL(page.url()).searchParams.get("sort")).toBe("price_desc");
  await expect(resultsHead(page, "Engine")).toBeVisible();
  await expect(page.getByText("Showing 1–24", { exact: true })).toBeVisible();
});

test("legacy category URLs resolve to the canonical category with their context", async ({ page }) => {
  await page.goto(`/marketplace?category=interior&${query}&max=500`);
  await expect(page).toHaveURL(/\/marketplace\/interior-lighting\?/);
  expect(new URL(page.url()).searchParams.get("max")).toBe("500");
  // Nothing found: the empty state says so, and the head draws no count.
  await expect(page.getByRole("heading", { name: "No parts match this search" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /parts? found/ })).toHaveCount(0);
});

test("invalid draft prices explain the problem and Cancel restores a usable search", async ({ page }) => {
  // The filter panel is inline from 1024px (WS9, M-3), so the sheet and its
  // draft/Cancel semantics — which are what this test is about — live below
  // that width.
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`/marketplace/engine?${query}&min=100&max=500`);
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Filters", exact: true });
  const max = sheet.getByLabel("Maximum price", { exact: true });
  await max.fill("1");
  await sheet.getByRole("button", { name: /Apply filters/ }).click();
  // DRVN's own line under the pair, never the browser's bubble.
  await expect(sheet.getByText("Maximum price must be at least the minimum price.")).toBeVisible();
  await expect(max).toHaveAttribute("aria-invalid", "true");
  expect(new URL(page.url()).searchParams.get("max")).toBe("500");
  await page.keyboard.press("Escape");
  // The page's own field: the bar's has the same label and is not drawn at
  // this width.
  await page.getByRole("main").getByLabel("Search parts", { exact: true }).press("Enter");
  await expect(resultsHead(page, "Engine")).toBeVisible();
  await expect(partCards(page).first()).toBeVisible();
});

for (const width of [320, 390, 768, 1440]) {
  test(`inventory stays legible and category access survives filtering at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/marketplace?${query}`);
    await expect(resultsHead(page)).toBeVisible();
    const card = partCards(page).first();
    await expect(card).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
    if (width < 640) expect((await card.boundingBox())!.y).toBeLessThan(600);
    if (width < 1024) {
      // Below 1024px the categories are the sticky row's Categories sheet.
      await page.getByRole("button", { name: /Browse categories/ }).click();
      const sheet = page.getByRole("dialog", { name: "Browse by category" });
      await sheet.getByRole("link", { name: "Engine", exact: true }).click();
      await expect(page).toHaveURL(/\/marketplace\/engine\?/);
      expect(new URL(page.url()).searchParams.get("q")).toBe(title);
      await expect(resultsHead(page, "Engine")).toBeVisible();
      await expect(partCards(page).first()).toBeVisible();
    } else {
      await expect(page.getByRole("navigation", { name: "Browse by category", exact: true })).toBeVisible();
    }
    await page.screenshot({ path: test.info().outputPath(`marketplace-${width}.png`), fullPage: false });
  });
}

test("RPC failure shows Retry, retains context and recovers without a false zero count", async ({ page }) => {
  test.skip(process.env.E2E_TEST_PROJECT_REF !== "local-drvn-remediation", "Fault injection is restricted to the disposable local database");
  const sql = (statement: string) => execFileSync("docker", ["exec", "supabase_db_DRVN_2", "psql", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres", "-c", statement], { stdio: "pipe" });
  try {
    for (const signature of PAGE_READ_FUNCTIONS) sql(`revoke execute on function ${signature} from anon;`);
    await page.goto(`/marketplace/engine?${query}&max=500`);
    await expect(page.getByRole("heading", { name: "Parts couldn’t be loaded" })).toBeVisible();
    await expect(page.getByRole("heading", { name: /^0 parts/ })).toHaveCount(0);
  } finally {
    for (const signature of PAGE_READ_FUNCTIONS) sql(`grant execute on function ${signature} to anon;`);
  }
  await page.getByRole("button", { name: /Retry/ }).click();
  await expect(resultsHead(page, "Engine")).toBeVisible();
  expect(new URL(page.url()).searchParams.get("max")).toBe("500");
});

test("mobile empty and failed states remain distinct and usable", async ({ page }) => {
  test.skip(process.env.E2E_TEST_PROJECT_REF !== "local-drvn-remediation", "Fault injection is restricted to the disposable local database");
  const sql = (statement: string) => execFileSync("docker", ["exec", "supabase_db_DRVN_2", "psql", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres", "-c", statement], { stdio: "pipe" });
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/marketplace/interior-lighting?${query}&max=500`);
    await expect(page.getByRole("heading", { name: "No parts match this search" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
    await page.screenshot({ path: test.info().outputPath(`marketplace-empty-${width}.png`) });
    try {
      for (const signature of PAGE_READ_FUNCTIONS) sql(`revoke execute on function ${signature} from anon;`);
      await page.goto(`/marketplace/engine?${query}&max=500`);
      await expect(page.getByRole("heading", { name: "Parts couldn’t be loaded" })).toBeVisible();
      await expect(page.getByRole("heading", { name: /^0 parts/ })).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
      await page.screenshot({ path: test.info().outputPath(`marketplace-error-${width}.png`) });
    } finally {
      for (const signature of PAGE_READ_FUNCTIONS) sql(`grant execute on function ${signature} to anon;`);
    }
    await page.getByRole("button", { name: /Retry/ }).click();
    await expect(resultsHead(page, "Engine")).toBeVisible();
    expect(new URL(page.url()).searchParams.get("max")).toBe("500");
  }
});

test("every Marketplace sheet is above the page: a press on its button reaches it, at 390 and 1280 (6.1b)", async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/marketplace?${query}`);
    await expect(resultsHead(page)).toBeVisible();

    // The vehicle sheet, at every width.
    await page.getByRole("button", { name: /Choose vehicle/ }).click();
    const vehicle = page.getByRole("dialog", { name: "Choose a vehicle", exact: true });
    await expect(vehicle).toBeVisible();
    await expectPressReaches(vehicle.getByRole("button", { name: /Use vehicle/ }), `Use vehicle at ${width}`);
    await expectTopBarCovered(page);
    // The sheet's head: its name once, and a round × that closes it. No
    // word under the form closes it too.
    await expect(vehicle.getByRole("heading", { name: "Choose a vehicle", exact: true })).toHaveCount(1);
    await expect(vehicle.getByRole("button", { name: "Cancel", exact: true })).toHaveCount(0);
    await vehicle.getByRole("button", { name: "Close", exact: true }).click();
    await expect(vehicle).toBeHidden();

    // Filters and Categories are sheets only below 1024px.
    if (width >= 1024) continue;
    await page.getByRole("button", { name: /^Filters/ }).click();
    const filters = page.getByRole("dialog", { name: "Filters", exact: true });
    await expect(filters).toBeVisible();
    await expectPressReaches(filters.getByRole("button", { name: /Apply filters/ }), `Apply filters at ${width}`);
    await expectTopBarCovered(page);
    await page.keyboard.press("Escape");
    await expect(filters).toBeHidden();

    await page.getByRole("button", { name: /browse categories/i }).click();
    const categories = page.getByRole("dialog", { name: "Browse by category" });
    await expect(categories).toBeVisible();
    await expectPressReaches(categories.getByRole("link", { name: "Engine", exact: true }), `a category at ${width}`);
    await expectTopBarCovered(page);
    await categories.getByRole("button", { name: "Close", exact: true }).click();
    await expect(categories).toBeHidden();
  }
});

