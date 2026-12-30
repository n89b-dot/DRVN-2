import { expect, test, type Locator, type Page } from "@playwright/test";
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

// The results' head is words while no car is chosen: the search in quotes.
// The category is the page's title. Where a test needs how many, it counts
// the cards, or reads the range shown over several pages.
const resultsHead = (page: Page) => page.getByRole("heading", { level: 2, name: `“${title}”`, exact: true });
const pageTitle = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true });
const partCards = (page: Page) => page.getByRole("list", { name: "Parts for sale", exact: true }).getByRole("listitem");

test("result totals, Category and Part type preserve the search and budget (M-3)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`/marketplace?${query}&min=100&max=500&sort=price_asc&page=2`);
  await expect(resultsHead(page)).toBeVisible();
  // 27 parts: the second page holds the last three.
  await expect(page.getByText("Showing 25–27", { exact: true })).toBeVisible();
  await expect(partCards(page)).toHaveCount(3);
  // One row of pills over the parts. Category opens every category with its
  // part types under it; inside one, the pill is Part type.
  await page.getByRole("button", { name: "Category", exact: true }).click();
  await page.getByRole("dialog", { name: "Categories", exact: true }).getByRole("button", { name: "Engine", exact: true }).click();
  await expect(page).toHaveURL(/\/marketplace\/engine\?/);
  await expect(pageTitle(page, "Engine")).toBeVisible();
  await page.getByRole("button", { name: "Part type", exact: true }).click();
  await page.getByRole("dialog", { name: "Part type", exact: true }).getByRole("button", { name: "Internals & Rotating Assembly", exact: true }).click();
  await expect(page).toHaveURL(/\/marketplace\/engine\/internals\?/);
  expect(new URL(page.url()).searchParams.get("q")).toBe(title);
  expect(new URL(page.url()).searchParams.get("max")).toBe("500");
  expect(new URL(page.url()).searchParams.has("page")).toBe(false);
  // 25 internals parts: a full first page and more after it. The title is
  // still the category's name; the pill says the part type.
  await expect(page.getByText("Showing 1–24", { exact: true })).toBeVisible();
  await expect(partCards(page)).toHaveCount(24);
  await expect(pageTitle(page, "Engine")).toBeVisible();
  await page.getByRole("link", { name: "Clear part type", exact: true }).click();
  await expect(page).toHaveURL(/\/marketplace\/engine\?/);
  await expect(page.getByRole("button", { name: "Part type", exact: true })).toBeVisible();
  expect(new URL(page.url()).searchParams.get("sort")).toBe("price_asc");
  // The way back is the front, with nothing but the car carried.
  await page.getByRole("link", { name: "Search", exact: true }).and(page.locator("main a")).click();
  await expect(page).toHaveURL(/\/marketplace$/);
  await expect(page.getByRole("heading", { level: 2, name: "Shop by category", exact: true })).toBeVisible();
});

test("the phone's one Filters sheet applies as it is pressed; Reset, the chips and Clear take it off (M-3)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  // Used comes with the address. The sheet offers the conditions parts are
  // listed in, from totals that can be a minute and a half behind the parts
  // this file has just made; one already chosen is always offered.
  await page.goto(`/marketplace/engine?${query}&min=100&max=500&condition=used`);
  const opener = page.getByRole("button", { name: "Filters", exact: true });
  await opener.click();
  const sheet = page.getByRole("dialog", { name: "Filters", exact: true });
  // Every filter is in this one sheet.
  for (const name of ["Condition", "Price", "Brand", "Ships from"]) await expect(sheet.getByRole("region", { name, exact: true })).toBeVisible();
  await expect(sheet.getByLabel("Maximum price", { exact: true })).toHaveValue("500");
  await sheet.getByLabel("Maximum price", { exact: true }).fill("110");
  await sheet.getByLabel("Maximum price", { exact: true }).press("Enter");
  await expect(page).toHaveURL(/max=110/);
  await expect(sheet.getByRole("button", { name: "Used", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(new URL(page.url()).searchParams.get("condition")).toBe("used");
  await sheet.getByRole("button", { name: "Show parts", exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(opener).toBeFocused();
  // $100 to $110 in $1 steps: eleven parts, one page.
  await expect(partCards(page)).toHaveCount(11);
  // Sorting changes nothing else.
  await page.getByRole("combobox", { name: "Sort results", exact: true }).selectOption("price_desc");
  await expect(page).toHaveURL(/sort=price_desc/);
  expect(new URL(page.url()).searchParams.get("max")).toBe("110");
  // One chip goes, then the rest with Clear. The search and the sort stay.
  const chips = page.getByRole("group", { name: "Active filters" });
  await chips.getByRole("link", { name: "Remove filter: Used", exact: true }).click();
  await expect(page).not.toHaveURL(/condition=/);
  await chips.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(page).not.toHaveURL(/max=/);
  await expect(chips).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get("q")).toBe(title);
  expect(new URL(page.url()).searchParams.get("sort")).toBe("price_desc");
  await expect(page.getByText("Showing 1–24", { exact: true })).toBeVisible();
  // Reset, in the sheet, does the same.
  await opener.click();
  await sheet.getByRole("button", { name: "$100–$500", exact: true }).click();
  await expect(page).toHaveURL(/max=500/);
  await sheet.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page).not.toHaveURL(/max=/);
});

test("legacy category URLs resolve to the canonical category with their context", async ({ page }) => {
  await page.goto(`/marketplace?category=interior&${query}&max=500`);
  await expect(page).toHaveURL(/\/marketplace\/interior-lighting\?/);
  expect(new URL(page.url()).searchParams.get("max")).toBe("500");
  // Nothing found: the list says so, with no count, and the way out.
  await expect(page.getByText("No parts match that yet", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Clear filters", exact: true })).toBeVisible();
});

test("a price that can't be right says why and changes nothing", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`/marketplace/engine?${query}&min=100&max=500`);
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Filters", exact: true });
  const max = sheet.getByLabel("Maximum price", { exact: true });
  await max.fill("1");
  await max.press("Enter");
  // DRVN's own line under the pair, never the browser's bubble.
  await expect(sheet.getByText("Maximum price must be at least the minimum price.")).toBeVisible();
  await expect(max).toHaveAttribute("aria-invalid", "true");
  expect(new URL(page.url()).searchParams.get("max")).toBe("500");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(resultsHead(page)).toBeVisible();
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
    await page.getByRole("button", { name: "Category", exact: true }).click();
    const categories = page.getByRole("dialog", { name: "Categories", exact: true });
    const engine = categories.getByRole("button", { name: "Engine", exact: true });
    await engine.click();
    // On a phone a category unfolds first, with the whole of it on top.
    if (width <= 900) await categories.getByRole("link", { name: "All Engine", exact: true }).click();
    await expect(page).toHaveURL(/\/marketplace\/engine\?/);
    expect(new URL(page.url()).searchParams.get("q")).toBe(title);
    await expect(pageTitle(page, "Engine")).toBeVisible();
    await expect(resultsHead(page)).toBeVisible();
    await expect(partCards(page).first()).toBeVisible();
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
  await expect(resultsHead(page)).toBeVisible();
  expect(new URL(page.url()).searchParams.get("max")).toBe("500");
});

test("mobile empty and failed states remain distinct and usable", async ({ page }) => {
  test.skip(process.env.E2E_TEST_PROJECT_REF !== "local-drvn-remediation", "Fault injection is restricted to the disposable local database");
  const sql = (statement: string) => execFileSync("docker", ["exec", "supabase_db_DRVN_2", "psql", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres", "-c", statement], { stdio: "pipe" });
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/marketplace/interior-lighting?${query}&max=500`);
    await expect(page.getByText("No parts match that yet", { exact: true })).toBeVisible();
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
    await expect(resultsHead(page)).toBeVisible();
    expect(new URL(page.url()).searchParams.get("max")).toBe("500");
  }
});

test("every Marketplace menu is above the page: a press on its button reaches it, at 390 and 1280 (6.1b)", async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/marketplace?${query}`);
    await expect(resultsHead(page)).toBeVisible();
    const phone = width <= 900;

    // The car: a sheet on a phone, a panel under its pill on a wide screen.
    const pill = page.getByRole("button", { name: "Select your car", exact: true });
    await pill.click();
    const car = page.getByRole("dialog", { name: "Shopping for", exact: true });
    await expect(car).toBeVisible();
    await expectPressReaches(car.getByRole("button", { name: "Use this car", exact: true }), `Use this car at ${width}`);
    if (phone) {
      await expectTopBarCovered(page);
      // The sheet's head: its name once, and a round × that closes it.
      await expect(car.getByRole("heading", { name: "Shopping for", exact: true })).toHaveCount(1);
      await car.getByRole("button", { name: "Close", exact: true }).click();
    } else {
      await page.keyboard.press("Escape");
      await expect(pill).toBeFocused();
    }
    await expect(car).toBeHidden();

    await page.getByRole("button", { name: "Category", exact: true }).click();
    const categories = page.getByRole("dialog", { name: "Categories", exact: true });
    await expectPressReaches(categories.getByRole("button", { name: "Engine", exact: true }), `a category at ${width}`);
    if (phone) await expectTopBarCovered(page);
    await page.keyboard.press("Escape");
    await expect(categories).toBeHidden();

    // Filters is the phone's.
    if (!phone) {
      await expect(page.getByRole("button", { name: "Filters", exact: true })).toBeHidden();
      continue;
    }
    await page.getByRole("button", { name: "Filters", exact: true }).click();
    const filters = page.getByRole("dialog", { name: "Filters", exact: true });
    await expectPressReaches(filters.getByRole("button", { name: "Show parts", exact: true }), `Show parts at ${width}`);
    await expectTopBarCovered(page);
    await page.keyboard.press("Escape");
    await expect(filters).toBeHidden();
  }
});

for (const width of [360, 390]) {
  test(`a category on a phone: 40 over and under the title, 8 under the car, 24 over the parts, one row in order, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    for (const [slug, name] of [["engine", "Engine"], ["brakes-suspension", "Brakes & Suspension"]] as const) {
      await page.goto(`/marketplace/${slug}`);
      await expect(partCards(page).first()).toBeVisible();
      const main = page.getByRole("main");
      const box = async (what: Locator) => (await what.boundingBox())!;
      const search = await box(main.getByRole("search"));
      const heading = await box(pageTitle(page, name));
      const car = await box(page.getByRole("button", { name: "Select your car", exact: true }));
      const row = [page.getByRole("button", { name: "Filters", exact: true }), page.getByRole("button", { name: "Part type", exact: true }), page.getByRole("combobox", { name: "Sort results", exact: true })];
      const [filters, type, sort] = await Promise.all(row.map(box));
      const first = await box(partCards(page).first());
      const gaps = [heading.y - (search.y + search.height), car.y - (heading.y + heading.height), filters.y - (car.y + car.height), first.y - (filters.y + filters.height)];
      expect(gaps.map(Math.round), name).toEqual([40, 40, 8, 24]);
      expect([type.y, sort.y], "one line").toEqual([filters.y, filters.y]);
      expect(filters.x < type.x && type.x < sort.x, "Filters, Part type, then the sort").toBe(true);
      // The sort is at the far end, over the edge of the parts.
      expect(Math.round(width - (sort.x + sort.width))).toBe(Math.round(filters.x));
      for (const one of row) expect((await box(one)).height).toBeGreaterThanOrEqual(40);
    }
  });
}

for (const width of [320, 360, 375, 390]) {
  test(`the front on a phone: "Choose your car" is one line, and the photo stays in its card, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/marketplace");
    const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "See the parts for your car", exact: true }) });
    const choose = card.getByRole("button", { name: "Choose your car", exact: true });
    await expect(choose).toBeVisible();
    const lines = await choose.evaluate((el) => {
      const words = document.createRange();
      words.selectNodeContents(el);
      return new Set(Array.from(words.getClientRects(), (line) => Math.round(line.top))).size;
    });
    expect(lines, "one line").toBe(1);
    expect(Math.round((await choose.boundingBox())!.height)).toBe(40);
    const [whole, photo] = [(await card.boundingBox())!, (await card.locator("img").boundingBox())!];
    expect(photo.width).toBeGreaterThan(0);
    expect(photo.x + photo.width).toBeLessThanOrEqual(whole.x + whole.width + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), "nothing off the side").toBeLessThanOrEqual(0);
  });
}

test("the front: six categories, and a price range narrows Just listed where it stands (M-1)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/marketplace");
  await expect(page.getByRole("heading", { level: 2, name: "See the parts for your car", exact: true })).toBeVisible();
  await expect(page.getByRole("list", { name: "Categories", exact: true }).getByRole("link")).toHaveCount(6);
  await expect(page.getByRole("link", { name: "See all parts", exact: true })).toHaveAttribute("href", "/marketplace?sort=newest");
  const range = page.getByRole("group", { name: "Price", exact: true }).getByRole("button", { name: "$100–$500", exact: true });
  await range.click();
  await expect(range).toHaveAttribute("aria-pressed", "true");
  await expect(range).toBeFocused();
  await expect(page).toHaveURL(/\/marketplace$/);
  await page.getByRole("link", { name: "See all $100–$500", exact: true }).click();
  await expect(page).toHaveURL(/min=100&max=500/);
  await expect(pageTitle(page, "All parts")).toBeVisible();
  await expect(page.getByRole("button", { name: "Price: $100–$500. Change", exact: true })).toBeVisible();
});
