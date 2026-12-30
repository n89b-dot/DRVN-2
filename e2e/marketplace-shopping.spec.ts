import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createClient } from "@supabase/supabase-js";
import { assertIsolatedTestTarget } from "../tests/support/test-target";
import { expectPressReaches } from "./helpers";

assertIsolatedTestTarget({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, projectRef: process.env.E2E_TEST_PROJECT_REF });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const stamp = Date.now();
const prefix = `ShoppingJourney ${stamp}`;
const email = `shopping-buyer-${stamp}@example.test`;
const password = "shopping-fixture-password-only";
let seller = "", buyer = "", primary = "", sourceSlug = "";
let bmw = "", toyota = "";
const createdMakes: number[] = [], createdModels: number[] = [];
const primaryTitle = `${prefix} BMW turbo assembly with manifold, bracket and all mounting hardware`;
/** The Marketplace's part cards: the items of its "Parts for sale" list. */
const partCards = (page: Page) => page.getByRole("list", { name: "Parts for sale", exact: true }).getByRole("listitem");
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
async function identity(make: string, model: string) {
  const knownMake = await admin.from("catalog_makes").select("id").eq("name", make).maybeSingle().throwOnError();
  const makeId = knownMake.data?.id ?? (await admin.from("catalog_makes").insert({ name: make }).select("id").single().throwOnError()).data.id;
  if (!knownMake.data) createdMakes.push(makeId);
  const knownModel = await admin.from("catalog_models").select("id").eq("make_id", makeId).eq("name", model).maybeSingle().throwOnError();
  const modelId = knownModel.data?.id ?? (await admin.from("catalog_models").insert({ make_id: makeId, name: model }).select("id").single().throwOnError()).data.id;
  if (!knownModel.data) createdModels.push(modelId);
  return { make, model, catalog_make_id: makeId, catalog_model_id: modelId };
}
async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel(/email/i).fill(email); await page.getByLabel(/^password$/i).fill(password);
  await page.getByRole("button", { name: /log in|sign in/i }).click(); await page.waitForURL(/\/home/);
}
test.beforeAll(async () => {
  const s = await admin.auth.admin.createUser({ email: `shopping-seller-${stamp}@example.test`, password, email_confirm: true });
  if (s.error) throw s.error; seller = s.data.user.id;
  const b = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (b.error) throw b.error; buyer = b.data.user.id;
  for (const [id, name] of [[seller, "seller"], [buyer, "buyer"]]) await admin.from("profiles").update({ username: `shop${name}${stamp}`, display_name: `Shopping ${name}` }).eq("id", id).throwOnError();
  const first = await identity("BMW", "330i"), second = await identity("Toyota", "Supra");
  bmw = `${first.catalog_make_id}-${first.catalog_model_id}`; toyota = `${second.catalog_make_id}-${second.catalog_model_id}`;
  sourceSlug = `shopping-source-${stamp}`;
  const source = await admin.from("cars").insert({ owner_id: seller, slug: sourceSlug, ...first, year: 2018, is_public: true }).select("id").single().throwOnError();
  await admin.from("cars").insert([
    { owner_id: buyer, slug: `shopping-bmw-${stamp}`, ...first, year: 2018, is_public: false },
    { owner_id: buyer, slug: `shopping-toyota-${stamp}`, ...second, year: 2019, is_public: false },
  ]).throwOnError();
  const parts = await admin.from("listings").insert([
    { seller_id: seller, title: primaryTitle, part_number: `MKT-${stamp}-A`, category: "performance", subcategory: "turbo", price_cents: 45000, shipping_cents: 1500, shipping_mode: "flat", condition: "used", location: "New York", source_car_id: source.data.id, status: "active", currency: "USD" },
    { seller_id: seller, title: `${prefix} Toyota intake`, category: "performance", subcategory: "intake", price_cents: 22000, shipping_cents: 0, shipping_mode: "pickup_only", allows_collection: true, condition: "used", status: "active", currency: "USD" },
    { seller_id: seller, title: `${prefix} sold part`, category: "performance", price_cents: 10000, status: "sold", currency: "USD" },
  ].map(part => ({ shipping_mode: "flat", shipping_cents: 0, allows_collection: false, ...part }))).select("id,title").throwOnError();
  primary = parts.data.find(p => p.title === primaryTitle)!.id;
  const other = parts.data.find(p => p.title.endsWith("Toyota intake"))!.id;
  await admin.from("listing_fitments").insert([
    { listing_id: primary, make: first.make, model: first.model, year_start: 2017, year_end: 2020 },
    { listing_id: other, make: second.make, model: second.model, year_start: 2018, year_end: 2021 },
  ]).throwOnError();
});
test.afterAll(async () => {
  for (const id of [buyer, seller]) {
    if (!id) continue;
    await admin.from("listings").delete().eq("seller_id", id).throwOnError();
    await admin.from("cars").delete().eq("owner_id", id).throwOnError();
    const deleted = await admin.auth.admin.deleteUser(id); if (deleted.error) throw deleted.error;
  }
  if (createdModels.length) await admin.from("catalog_models").delete().in("id", createdModels).throwOnError();
  if (createdMakes.length) await admin.from("catalog_makes").delete().in("id", createdMakes).throwOnError();
});

test("guest exact identifier, complete card facts, detail and source-build return", async ({ page }) => {
  const path = `/marketplace/performance/turbo?q=MKT${stamp}A&min=400&max=500&sort=price_asc`;
  await page.goto(path);
  // No vehicle chosen, so the head is words, not a count (6.1 ruling 1):
  // how many is the cards themselves.
  await expect(page.getByRole("heading", { level: 2, name: new RegExp(`^“MKT${stamp}A” in `) })).toBeVisible();
  await expect(partCards(page)).toHaveCount(1);
  const card = partCards(page).first();
  await expect(card.getByText(primaryTitle, { exact: true })).toBeVisible();
  // No photo: the card shows the no-photo mark where the photo would be (M-14).
  await expect(card.getByTestId("no-photo")).toBeVisible();
  await expect(card.getByText("$15 shipping", { exact: true })).toBeVisible();
  // The title, by its name: the card's first link is the car it came off.
  await card.getByRole("link", { name: primaryTitle, exact: true }).click();
  // The card's own title is a heading too, so wait for the part's address
  // first, then its page title (the page's h1).
  await expect(page).toHaveURL(new RegExp(`/listings/${primary}\\?`));
  await expect(page.getByRole("heading", { level: 1, name: primaryTitle, exact: true })).toBeVisible();
  expect(new URL(page.url()).searchParams.get("from")).toBe(path);
  await page.locator(`a[href^="/cars/${sourceSlug}?"]`).click();
  await expect(page).toHaveURL(new RegExp(`/cars/${sourceSlug}\\?`));
  await expect(page.getByRole("link", { name: /Back to the part/ })).toBeVisible();
  await page.getByRole("link", { name: /Back to the part/ }).click();
  await expect(page).toHaveURL(new RegExp(`/listings/${primary}(\\?|$)`));
  await page.getByRole("navigation", { name: "Return to results" }).getByRole("link").click();
  await expect(page).toHaveURL(path);
});

test("guest chooses a vehicle and unknown years stay uncertain", async ({ page }, testInfo) => {
  await page.goto(`/marketplace?q=${prefix}`);
  await page.getByRole("button", { name: "Select your car", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Shopping for", exact: true });
  await sheet.getByRole("combobox", { name: "Car", exact: true }).fill("BMW");
  await sheet.getByRole("option", { name: "BMW", exact: true }).click();
  await sheet.getByRole("combobox", { name: "Car", exact: true }).fill("330i");
  await sheet.getByRole("option", { name: "330i", exact: true }).click();
  await expect(sheet.getByRole("button", { name: "330i, change the model", exact: true })).toBeVisible();
  // The panel is above everything on the page: the parts' photos once drew
  // over the button.
  await expectPressReaches(sheet.getByRole("button", { name: "Use this car", exact: true }), "Use this car");
  await sheet.getByRole("button", { name: "Use this car", exact: true }).click();
  await expect(page.getByRole("heading", { name: "1 part for a BMW 330i", exact: true })).toBeVisible();
  await expect(partCards(page).getByText("Add your car's year to check", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^Car: .+\. Change$/ }).click();
  await sheet.getByLabel(/^Year/).fill("2018");
  await sheet.getByRole("button", { name: "Use this car", exact: true }).click();
  await expect(partCards(page).getByText("Fits your 2018 BMW 330i", { exact: true })).toBeVisible();
  // A picture of the card with a seller-stated fit on the real Marketplace
  // page, for review: kept with the run (test-results/design/ is uploaded in
  // the part's e2e-part artifact) and attached to the test. Not compared.
  const fitCard = partCards(page).filter({ hasText: "Fits your 2018 BMW 330i" }).first();
  const viewport = page.viewportSize();
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await fitCard.scrollIntoViewIfNeeded();
    await fitCard.locator("img").evaluateAll((imgs) => Promise.all(imgs.map((img) => (img as HTMLImageElement).decode().catch(() => null))));
    const path = `test-results/design/part-card-stated-fit-${width}.png`;
    await fitCard.screenshot({ path, animations: "disabled" });
    await testInfo.attach(`part card with a stated fit, ${width}px`, { path, contentType: "image/png" });
  }
  if (viewport) await page.setViewportSize(viewport);
  await page.getByRole("button", { name: /^Car: .+\. Change$/ }).click();
  await sheet.getByLabel(/^Year/).fill("2022");
  await sheet.getByRole("button", { name: "Use this car", exact: true }).click();
  // Nothing for that year: the page says so for the car, and the car's own
  // pill lets it go. The search words stay.
  await expect(page.getByRole("heading", { name: "Nothing for a 2022 BMW 330i yet", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Clear the car", exact: true }).click();
  // With no vehicle the head is the search in words, and the cards are the count.
  await expect(page.getByRole("heading", { level: 2, name: `“${prefix}”`, exact: true })).toBeVisible();
  await expect(partCards(page)).toHaveCount(2);
});

test("a buyer with two garage cars can select each explicitly", async ({ page }) => {
  await login(page); await page.goto(`/marketplace?q=${prefix}&min=100&sort=price_asc`);
  for (const [label, vehicle, title] of [["2018 BMW 330i", bmw, primaryTitle], ["2019 Toyota Supra", toyota, `${prefix} Toyota intake`]]) {
    await page.getByRole("button", { name: /^(Select your car|Car: .+\. Change)$/ }).click();
    await page.getByRole("dialog", { name: "Shopping for", exact: true }).getByRole("button", { name: label, exact: true }).click();
    await expect(page.getByRole("heading", { name: `1 part for your ${label}`, exact: true })).toBeVisible();
    await expect.poll(() => new URL(page.url()).searchParams.get("vehicle")).toBe(vehicle);
    expect(new URL(page.url()).searchParams.get("min")).toBe("100");
    // One card, and it is this part.
    await expect(partCards(page)).toHaveText([new RegExp(escapeRegExp(title))]);
  }
});

test("a leaf search saves all criteria, reopens from page one, and leaves alerts off", async ({ page }) => {
  await login(page);
  const path = `/marketplace/performance/turbo?q=${prefix}&vehicle=${bmw}&vyear=2018&condition=used&min=400&max=500&location=New+York&ymin=2010&ymax=2020&sort=price_desc`;
  await page.goto(path);
  await expect(page.getByRole("heading", { name: "1 part for your 2018 BMW 330i", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Save search", exact: true }).click();
  await expect(page.getByText(/Saved — find it under Saved/)).toBeVisible();
  const saved = await admin.from("saved_searches").select("name,params,alert").eq("user_id", buyer).single().throwOnError();
  expect(saved.data.alert).toBe(false); expect(saved.data.params._version).toBe("2");
  expect(saved.data.params.vyear).toBe("2018"); expect(saved.data.params.sort).toBe("price_desc");
  await page.goto("/saved");
  // The list shows the persisted name (vehicle · “query” · subcategory).
  expect(saved.data.name).toContain(`“${prefix}”`);
  // Open it, from the search's More.
  await page.getByRole("button", { name: `More for ${saved.data.name}`, exact: true }).click();
  await page.getByRole("menuitem", { name: "Open it" }).click();
  await expect(page).toHaveURL(/\/marketplace\/performance\/turbo\?/);
  const restored = new URL(page.url());
  expect(restored.pathname).toBe("/marketplace/performance/turbo");
  for (const [key, value] of new URL(path, "http://localhost").searchParams) expect(restored.searchParams.get(key)).toBe(value);
  expect(restored.searchParams.has("page")).toBe(false);
});

test("guest Save resumes after sign-in without opening a different part", async ({ page }) => {
  await page.goto(`/marketplace?q=MKT${stamp}A&max=500`);
  await page.getByRole("button", { name: `Save ${primaryTitle}`, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: /sign in to save/i });
  await dialog.getByRole("link", { name: /sign in/i }).click();
  await page.getByLabel(/email/i).fill(email); await page.getByLabel(/^password$/i).fill(password);
  await page.getByRole("button", { name: /log in|sign in/i }).click();
  await expect(page).toHaveURL(new RegExp(`/listings/${primary}`));
  await expect(page.getByRole("button", { name: /^unsave/i }).first()).toBeVisible();
  expect(new URL(page.url()).searchParams.get("from")).toContain(`q=MKT${stamp}A`);
  const saves = await admin.from("saves").select("target_id").eq("user_id", buyer).eq("target_id", primary).throwOnError();
  expect(saves.data).toHaveLength(1);
  const alreadySaved = new URL(page.url()); alreadySaved.searchParams.set("action", "save");
  await page.goto(alreadySaved.toString());
  await expect.poll(() => new URL(page.url()).searchParams.has("action")).toBe(false);
  await page.getByRole("button", { name: /^unsave/i }).first().click();
  await expect(page.getByRole("button", { name: `Save ${primaryTitle}`, exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: `Save ${primaryTitle}`, exact: true })).toBeVisible();
});

test("guest Like on a card finishes on the part page after sign-in, once", async ({ page }) => {
  await page.goto(`/marketplace?q=MKT${stamp}A&max=500`);
  await page.getByRole("button", { name: `Like ${primaryTitle}`, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: /sign in to like/i });
  await dialog.getByRole("link", { name: /sign in/i }).click();
  await page.getByLabel(/email/i).fill(email); await page.getByLabel(/^password$/i).fill(password);
  await page.getByRole("button", { name: /log in|sign in/i }).click();
  // The part's own page, not the wall: nothing on the wall knows which part it was.
  await expect(page).toHaveURL(new RegExp(`/listings/${primary}`));
  const like = page.getByTestId("listing-rail").getByRole("button", { name: `Like ${primaryTitle}`, exact: true });
  await expect(like).toHaveAttribute("aria-pressed", "true");
  expect(new URL(page.url()).searchParams.get("from")).toContain(`q=MKT${stamp}A`);
  // The intent is used up, so a reload doesn't like it again.
  await expect.poll(() => new URL(page.url()).searchParams.has("action")).toBe(false);
  const likes = () => admin.from("likes").select("target_id").eq("user_id", buyer).eq("target_id", primary).throwOnError();
  await expect.poll(async () => (await likes()).data?.length).toBe(1);
  await page.reload();
  await expect(like).toHaveAttribute("aria-pressed", "true");
  expect((await likes()).data).toHaveLength(1);
  await admin.from("likes").delete().eq("user_id", buyer).eq("target_id", primary).throwOnError();
});

test("a shared link with ?action=like or ?action=save does nothing for a member who didn't ask (6.1)", async ({ page }) => {
  // Signed in the ordinary way: nothing was pressed before signing in.
  await page.goto("/login");
  await page.getByLabel(/email/i).fill(email); await page.getByLabel(/^password$/i).fill(password);
  await page.getByRole("button", { name: /log in|sign in/i }).click();
  await expect(page).not.toHaveURL(/\/login/);
  const rail = page.getByTestId("listing-rail");
  for (const action of ["like", "save"] as const) {
    await page.goto(`/listings/${primary}?action=${action}`);
    await expect(page.getByRole("heading", { level: 1, name: primaryTitle })).toBeVisible();
    // The action comes off the address, and nothing is pressed.
    await expect.poll(() => new URL(page.url()).searchParams.has("action")).toBe(false);
    await expect(rail.getByRole("button", { name: `Like ${primaryTitle}`, exact: true })).toHaveAttribute("aria-pressed", "false");
    await expect(rail.getByRole("button", { name: `Save ${primaryTitle}`, exact: true })).toHaveAttribute("aria-pressed", "false");
  }
  const likes = await admin.from("likes").select("target_id").eq("user_id", buyer).eq("target_id", primary).throwOnError();
  const saves = await admin.from("saves").select("target_id").eq("user_id", buyer).eq("target_id", primary).throwOnError();
  expect(likes.data).toHaveLength(0);
  expect(saves.data).toHaveLength(0);
});

test("catalog failure is recoverable, and keyboard focus returns to the vehicle control", async ({ page }) => {
  await page.route("**/api/vehicles/catalog/makes", route => route.fulfill({ status: 503, body: "unavailable" }));
  await page.goto(`/marketplace?q=${prefix}`);
  const choose = page.getByRole("button", { name: "Select your car", exact: true });
  await choose.click();
  const car = page.getByRole("combobox", { name: "Car", exact: true });
  await car.click();
  await expect(page.getByRole("alert").filter({ hasText: "The list of cars couldn’t be loaded." })).toBeVisible();
  await page.unroute("**/api/vehicles/catalog/makes");
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await car.fill("BMW");
  await expect(page.getByRole("option", { name: "BMW", exact: true })).toBeVisible();
  await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
  await expect(choose).toBeFocused();
});

for (const scheme of ["light", "dark"] as const) {
  test(`shopping accessibility, long titles and 200% text at 320px in ${scheme}`, async ({ page, baseURL }) => {
    // Dark is the theme cookie, not the browser's colour scheme: the page
    // is checked dark only once it says it is.
    await page.context().addCookies([{ name: "ls-theme", value: scheme === "dark" ? "night" : "day", url: baseURL ?? "http://localhost:3000" }]);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto(`/marketplace?q=${prefix}`);
    await expect(partCards(page).first()).toBeVisible();
    if (scheme === "dark") await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    else await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");
    const audit = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(audit.violations).toEqual([]);
    await page.screenshot({ path: test.info().outputPath(`shopping-${scheme}-320.png`), fullPage: true });
    // Double computed text, including pixel-based design tokens. Root rem
    // scaling alone would leave those labels unchanged.
    await page.evaluate(() => {
      const text = [...document.querySelectorAll<HTMLElement>("main, main *")].map(element => {
        const style = getComputedStyle(element);
        return { element, size: parseFloat(style.fontSize), line: parseFloat(style.lineHeight) };
      });
      for (const { element, size, line } of text) {
        element.style.setProperty("font-size", `${size * 2}px`, "important");
        if (Number.isFinite(line)) element.style.setProperty("line-height", `${line * 2}px`, "important");
      }
    });
    const overflow = await page.evaluate(() => ({
      page: document.documentElement.scrollWidth > window.innerWidth,
      elements: [...document.querySelectorAll<HTMLElement>("main *")].filter(element => {
        const box = element.getBoundingClientRect();
        return box.width > 0 && box.right > window.innerWidth + 1;
      }).map(element => `${element.tagName.toLowerCase()} "${(element.textContent ?? "").trim().slice(0, 40)}"`).slice(0, 12),
    }));
    expect(overflow, JSON.stringify(overflow.elements)).toMatchObject({ page: false });
    await expect(page.getByText(primaryTitle, { exact: true })).toBeVisible();
    await page.screenshot({ path: test.info().outputPath(`shopping-${scheme}-320-text200.png`), fullPage: true });
  });
}

test("guest Save search resumes the complete search after authentication", async ({ page }) => {
  await page.goto(`/marketplace/performance/intake?q=${encodeURIComponent(prefix)}&max=300&sort=price_asc`);
  await page.getByRole("button", { name: "Save search", exact: true }).click();
  await page.getByRole("dialog", { name: "Sign in to save this search", exact: true }).getByRole("link", { name: /^\[?\s*Sign in\s*\]?$/ }).click();
  await page.getByLabel(/email/i).fill(email); await page.getByLabel(/^password$/i).fill(password);
  await page.getByRole("button", { name: /log in|sign in/i }).click();
  await expect(page).toHaveURL(/\/marketplace\/performance\/intake\?/);
  await expect(page.getByText(/Saved — find it under Saved/)).toBeVisible();
  await expect.poll(() => new URL(page.url()).searchParams.has("action")).toBe(false);
  const saved = await admin.from("saved_searches").select("params,alert").eq("user_id", buyer).eq("params->>subcategory", "intake").single().throwOnError();
  expect(saved.data.alert).toBe(false); expect(saved.data.params.max).toBe("300"); expect(saved.data.params.sort).toBe("price_asc");
});

test("sold and unavailable saved parts stay understandable and can be removed", async ({ page }) => {
  const sold = await admin.from("listings").select("id").eq("seller_id", seller).eq("status", "sold").single().throwOnError();
  // A save of a part the buyer can no longer see (back to draft). A save of
  // a part that no longer exists can't be made at all (N61).
  const hidden = await admin.from("listings")
    .insert({ seller_id: seller, title: `${prefix} withdrawn part`, category: "performance", price_cents: 1000, status: "draft" })
    .select("id").single().throwOnError();
  const unavailable = hidden.data.id;
  await admin.from("saves").insert([
    { user_id: buyer, target_type: "listing", target_id: sold.data.id },
    { user_id: buyer, target_type: "listing", target_id: unavailable },
  ]).throwOnError();
  await login(page); await page.goto("/saved");
  await expect(page.getByText(`${prefix} sold part`, { exact: true })).toBeVisible();
  await expect(page.getByText(/^sold$/i).first()).toBeVisible();
  // C1: a sold part's bookmark stays once it is emptied, as every other row's
  // does on Saved, so a slip can be taken back with a second tap.
  const soldSave = { user_id: buyer, target_type: "listing", target_id: sold.data.id };
  const soldKept = async () => (await admin.from("saves").select("target_id", { count: "exact", head: true }).match(soldSave).throwOnError()).count;
  const unsaveSold = page.getByRole("button", { name: `Unsave ${prefix} sold part`, exact: true });
  await expect(unsaveSold).toHaveAttribute("aria-pressed", "true");
  await unsaveSold.click();
  const saveSold = page.getByRole("button", { name: `Save ${prefix} sold part`, exact: true });
  await expect(saveSold, "the bookmark stays, emptied").toHaveAttribute("aria-pressed", "false");
  await expect.poll(soldKept, "the sold part's save is gone").toBe(0);
  await expect(page.getByText(`${prefix} sold part`, { exact: true }), "its card stays where it is").toBeVisible();
  await saveSold.click();
  await expect(unsaveSold, "a second tap takes it back").toHaveAttribute("aria-pressed", "true");
  await expect.poll(soldKept, "the sold part is saved again").toBe(1);
  // One line, not a row per gone part; Clear them lets go of them all.
  await expect(page.getByText("1 saved part is no longer for sale.")).toBeVisible();
  await page.getByRole("button", { name: "Clear them" }).click();
  await expect(page.getByText("1 saved part is no longer for sale.")).toHaveCount(0);
  await expect.poll(async () => (await admin.from("saves").select("target_id").eq("user_id", buyer).eq("target_id", unavailable)).data?.length).toBe(0);
});

// B16: letting go from Saved is a toggle in place, for a part, a car and a
// seller alike. The row stays where it is with its button off, the page does
// not reload, and a second tap takes it back.
test("Saved lets go of a part, a car and a seller in place, and a second tap takes each back (B16)", async ({ page }) => {
  const car = await admin.from("cars").select("id").eq("slug", sourceSlug).single().throwOnError();
  const mine = [
    { user_id: buyer, target_type: "listing", target_id: primary },
    { user_id: buyer, target_type: "car", target_id: car.data.id },
  ];
  for (const save of mine) await admin.from("saves").delete().match(save).throwOnError();
  await admin.from("saves").insert(mine).throwOnError();
  const follow = { follower_id: buyer, target_type: "profile", target_id: seller };
  await admin.from("follows").delete().match(follow).throwOnError();
  await admin.from("follows").insert(follow).throwOnError();
  const kept = async (table: "saves" | "follows", row: Record<string, string>) =>
    (await admin.from(table).select("target_id", { count: "exact", head: true }).match(row).throwOnError()).count;
  // What a block lists, in order: its links' words. A row that left, or moved, changes it.
  const listed = (block: ReturnType<Page["getByRole"]>) => block.getByRole("link").allTextContents();
  // A reload would lose this mark: the page that was opened is the page that stays.
  const mark = () => page.evaluate(() => { (window as unknown as { e2eSamePage?: boolean }).e2eSamePage = true; });
  const samePage = () => page.evaluate(() => (window as unknown as { e2eSamePage?: boolean }).e2eSamePage === true);

  await login(page); await page.goto("/saved"); await mark();

  // A car: the bookmark a part has. It goes off, the row stays, and a second tap saves it again.
  const cars = page.getByRole("region", { name: "Cars" });
  const unsaveCar = cars.getByRole("button", { name: "Unsave 2018 BMW 330i", exact: true });
  // Read the order only once the block is drawn (reading it does not wait).
  await expect(unsaveCar).toHaveAttribute("aria-pressed", "true");
  const carsAsDrawn = await listed(cars);
  expect(carsAsDrawn, "the car is listed").toContain("2018 BMW 330i");
  await unsaveCar.click();
  const saveCar = cars.getByRole("button", { name: "Save 2018 BMW 330i", exact: true });
  await expect(saveCar).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => kept("saves", mine[1]), "the car's save is gone").toBe(0);
  await expect(cars.getByRole("link", { name: "2018 BMW 330i" }).first(), "the car's row stays where it is").toBeVisible();
  expect(await listed(cars), "the cars are where they were").toEqual(carsAsDrawn);
  await saveCar.click();
  await expect(cars.getByRole("button", { name: "Unsave 2018 BMW 330i", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => kept("saves", mine[1]), "the car is saved again").toBe(1);
  expect(await listed(cars), "the cars are where they were").toEqual(carsAsDrawn);

  // A part: the same bookmark, the same way.
  const parts = page.getByRole("region", { name: "Parts" });
  const unsavePart = parts.getByRole("button", { name: `Unsave ${primaryTitle}`, exact: true });
  await expect(unsavePart).toHaveAttribute("aria-pressed", "true");
  const partsAsDrawn = await listed(parts);
  expect(partsAsDrawn.length, "the parts are listed").toBeGreaterThan(0);
  await unsavePart.click();
  const savePart = parts.getByRole("button", { name: `Save ${primaryTitle}`, exact: true });
  await expect(savePart).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => kept("saves", mine[0]), "the part's save is gone").toBe(0);
  await expect(parts.getByText(primaryTitle).first(), "the part's card stays where it is").toBeVisible();
  expect(await listed(parts), "the parts are where they were").toEqual(partsAsDrawn);
  await savePart.click();
  await expect(parts.getByRole("button", { name: `Unsave ${primaryTitle}`, exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => kept("saves", mine[0]), "the part is saved again").toBe(1);
  expect(await listed(parts), "the parts are where they were").toEqual(partsAsDrawn);
  expect(await samePage(), "Saved did not reload").toBe(true);

  // A seller: a profile's own Follow, Following until tapped.
  await page.goto("/saved?tab=following"); await mark();
  const follows = page.getByRole("region", { name: "Sellers you follow" });
  const following = follows.getByRole("button", { name: "Following", exact: true });
  await expect(following).toHaveAttribute("aria-pressed", "true");
  const sellersAsDrawn = await listed(follows);
  expect(sellersAsDrawn.length, "the seller is listed").toBeGreaterThan(0);
  await following.click();
  const followAgain = follows.getByRole("button", { name: "Follow", exact: true });
  await expect(followAgain).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => kept("follows", follow), "the follow is gone").toBe(0);
  await expect(follows.getByText("Shopping seller").first(), "the seller's row stays where it is").toBeVisible();
  expect(await listed(follows), "the sellers are where they were").toEqual(sellersAsDrawn);
  await followAgain.click();
  await expect(follows.getByRole("button", { name: "Following", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => kept("follows", follow), "the seller is followed again").toBe(1);
  expect(await samePage(), "Saved did not reload").toBe(true);

  for (const save of mine) await admin.from("saves").delete().match(save).throwOnError();
  await admin.from("follows").delete().match(follow).throwOnError();
});

// Pictures of the part page for review (Tuner 6.1a), kept with the run in
// test-results/design/part-page/ (uploaded in the part's e2e-part artifact)
// and attached to the test. Not compared. The primary part has a stated fit
// for a 2018 BMW 330i, no photo, and the car it came off; the sold part lists
// no fitment. Made here: a part with four photos (one upright) off a car with
// a photo, with a description and a grade with its checklist; a part with one
// square photo; and a part with the longest title a member can give (140
// characters) off a car with a long name. The photo parts are taken signed in
// as a buyer, so Ask and the agent button show where they are on.
//
// Dark is the theme cookie (`ls-theme=night`, as e2e/a11y.spec.ts sets it),
// not the browser's colour scheme, and each picture waits for the page to
// say it is dark.
//
// Each state is its own step, and a state that fails does not stop the rest:
// the failures are reported together at the end, so one bad state never costs
// the other pictures. The two photo states go first, so nothing before
// them can cost those pictures.
test("part page pictures: every state, at 390 and 1440, light and dark (6.1a)", async ({ browser }, testInfo) => {
  test.setTimeout(900_000);
  const failures: string[] = [];
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  const storage = process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, "");
  const from = encodeURIComponent(`/marketplace?vehicle=${bmw}&vyear=2018`);
  type Shot = { name: string; path: () => string; title: () => string; as?: "seller" | "buyer"; check?: string; photos?: number };
  // Each person signs in once and every picture reuses the session: the
  // app limits how often one email may sign in, and a sign-in per picture
  // ran into it.
  type Session = Awaited<ReturnType<import("@playwright/test").BrowserContext["storageState"]>>;
  const sessions: Partial<Record<"seller" | "buyer", Session>> = {};
  const session = async (who: "seller" | "buyer") => {
    if (sessions[who]) return sessions[who];
    const context = await browser.newContext({ baseURL });
    try {
      const page = await context.newPage();
      await page.goto("/login");
      await page.getByLabel(/email/i).fill(who === "seller" ? `shopping-seller-${stamp}@example.test` : email);
      await page.getByLabel(/^password$/i).fill(password);
      await page.getByRole("button", { name: /log in|sign in/i }).click();
      await expect(page).not.toHaveURL(/\/login/);
      sessions[who] = await context.storageState();
      return sessions[who];
    } finally {
      await context.close();
    }
  };
  const picture = async (shot: Shot) => {
    for (const theme of ["light", "dark"] as const) {
      for (const width of [390, 1440]) {
        let context;
        try {
          context = await browser.newContext({ baseURL, viewport: { width, height: 900 }, storageState: shot.as ? await session(shot.as) : undefined });
          if (theme === "dark") await context.addCookies([{ name: "ls-theme", value: "night", url: baseURL }]);
          const page = await context.newPage();
          await page.goto(shot.path());
          await expect(page.getByRole("heading", { level: 1, name: shot.title() })).toBeVisible();
          if (theme === "dark") await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
          else await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");
          if (shot.check) await expect(page.getByTestId("listing-rail").getByText(shot.check, { exact: true })).toBeVisible();
          if (shot.as === "seller") await expect(page.getByTestId("listing-rail").getByRole("link", { name: "Edit listing", exact: true })).toBeVisible();
          if (shot.photos) {
            // This part's own photos: its gallery, not the other parts on
            // the page (More from this seller has none). The main photo has
            // loaded, since a photo that fails draws the no-photo mark too.
            const gallery = page.getByTestId("listing-gallery");
            await expect(gallery.getByTestId("no-photo")).toHaveCount(0);
            await expect.poll(() => gallery.locator("img").first().evaluate((img) => (img as HTMLImageElement).naturalWidth), { timeout: 15_000 }).toBeGreaterThan(0);
            // Every photo on the page drawn before the picture is taken.
            await page.locator("main img").evaluateAll((imgs) => Promise.all(imgs.map((img) => (img as HTMLImageElement).decode().catch(() => null))));
          }
          const file = `test-results/design/part-page/${shot.name}-${width}-${theme}.png`;
          await page.screenshot({ path: file, fullPage: true, animations: "disabled" });
          await testInfo.attach(`part page, ${shot.name}, ${width}px, ${theme}`, { path: file, contentType: "image/png" });
        } catch (error) {
          failures.push(`${shot.name} at ${width}px, ${theme}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
        } finally {
          await context?.close();
        }
      }
    }
  };
  // Data a state makes is its own: if it can't be made, that state fails and
  // the next one is still taken.
  const made: { listings: string[]; cars: string[]; files: [string, string][] } = { listings: [], cars: [], files: [] };
  const upload = async (bucket: string, path: string, bytes: Buffer) => {
    const done = await admin.storage.from(bucket).upload(path, bytes, { contentType: "image/jpeg", upsert: true });
    if (done.error) throw done.error;
    made.files.push([bucket, path]);
    return `${storage}/storage/v1/object/public/${bucket}/${path}`;
  };
  const state = (name: string, make: () => Promise<Shot>) =>
    test.step(name, async () => {
      let shot: Shot;
      try {
        shot = await make();
      } catch (error) {
        failures.push(`${name}: its data couldn't be made: ${error instanceof Error ? error.message : String(error)}`);
        return;
      }
      await picture(shot);
    });

  try {
    const { default: sharp } = await import("sharp");
    const seed = (file: string) => `public/seed/${file}`;
    await state("four-photos-graded", async () => {
      const car = await admin.from("cars").insert({ owner_id: seller, slug: `shopping-photo-car-${stamp}`, make: "Volkswagen", model: "Golf R", year: 2017, is_public: true }).select("id").single().throwOnError();
      made.cars.push(car.data.id);
      const carPhoto = await upload("car-images", `${seller}/${car.data.id}/0.jpg`, await sharp(seed("golf-r-1.jpg")).jpeg().toBuffer());
      await admin.from("car_images").insert({ car_id: car.data.id, position: 0, url: carPhoto, alt: "The Golf R" }).throwOnError();
      await admin.from("cars").update({ cover_image_url: carPhoto }).eq("id", car.data.id).throwOnError();
      const title = `${prefix} 18-inch forged wheels, set of four`;
      const part = await admin.from("listings").insert({
        seller_id: seller, title, category: "wheels-tires", subcategory: "wheels", condition: "used", grade: "b",
        condition_checklist: { photos_actual: "yes", complete: "yes", straight: "yes", no_curb: "no", tread_stated: "unknown" },
        description: "Off my Golf R after two seasons. Straight and true, balanced last spring.\nCurb rash on two of the four, shown in the photos. Centre caps and bolts included.",
        price_cents: 120000, shipping_cents: 6500, shipping_mode: "flat", allows_collection: true, location: "Leeds", source_car_id: car.data.id, status: "active", currency: "USD",
      }).select("id").single().throwOnError();
      made.listings.push(part.data.id);
      // Four photos: wide, upright, and two crops of the wide one.
      const wide = await sharp(seed("part-wheels.jpg")).jpeg().toBuffer();
      const photos = [
        { bytes: wide, width: 1280, height: 853 },
        { bytes: await sharp(seed("part-wheels-upright.jpg")).jpeg().toBuffer(), width: 600, height: 800 },
        { bytes: await sharp(seed("part-wheels.jpg")).extract({ left: 160, top: 100, width: 960, height: 640 }).jpeg().toBuffer(), width: 960, height: 640 },
        { bytes: await sharp(seed("part-wheels.jpg")).extract({ left: 0, top: 213, width: 1280, height: 640 }).jpeg().toBuffer(), width: 1280, height: 640 },
      ];
      const rows = [];
      for (const [position, photo] of photos.entries()) {
        const url = await upload("listing-images", `${seller}/wheels-${stamp}-${position}.jpg`, photo.bytes);
        rows.push({ listing_id: part.data.id, position, url, alt: `Wheels, photo ${position + 1}`, width: photo.width, height: photo.height });
      }
      await admin.from("listing_images").insert(rows).throwOnError();
      return { name: "four-photos-graded", path: () => `/listings/${part.data.id}`, title: () => title, as: "buyer", photos: 4 };
    });
    await state("one-square-photo", async () => {
      const title = `${prefix} stainless cat-back exhaust`;
      const part = await admin.from("listings").insert({ seller_id: seller, title, category: "performance", subcategory: "exhaust", condition: "used", price_cents: 64000, shipping_cents: 4500, shipping_mode: "flat", allows_collection: false, location: "Bristol", status: "active", currency: "USD" }).select("id").single().throwOnError();
      made.listings.push(part.data.id);
      const url = await upload("listing-images", `${seller}/exhaust-${stamp}-0.jpg`, await sharp(seed("part-exhaust.jpg")).resize(800, 800, { fit: "cover" }).jpeg().toBuffer());
      await admin.from("listing_images").insert({ listing_id: part.data.id, position: 0, url, alt: "The exhaust", width: 800, height: 800 }).throwOnError();
      return { name: "one-square-photo", path: () => `/listings/${part.data.id}`, title: () => title, as: "buyer", photos: 1 };
    });
    await state("for-sale-stated-fit-no-photo", async () => ({ name: "for-sale-stated-fit-no-photo", path: () => `/listings/${primary}?from=${from}`, title: () => primaryTitle, check: "Fits your 2018 BMW 330i" }));
    await state("for-sale-no-fit-line", async () => ({ name: "for-sale-no-fit-line", path: () => `/listings/${primary}`, title: () => primaryTitle }));
    await state("your-own-part", async () => ({ name: "your-own-part", path: () => `/listings/${primary}`, title: () => primaryTitle, as: "seller" }));
    await state("sold-no-fitment-listed", async () => {
      const sold = await admin.from("listings").select("id").eq("seller_id", seller).eq("status", "sold").single().throwOnError();
      return { name: "sold-no-fitment-listed", path: () => `/listings/${sold.data.id}`, title: () => `${prefix} sold part` };
    });
    // 140 characters exactly, the longest title a member can give
    // (listings_text_bounds), built from the prefix's own length.
    const longTitle = `${prefix} Akrapovič Evolution Line titanium exhaust with carbon tips, link pipes, valve actuators and every mounting bracket for the whole car, front to back`
      .slice(0, 140)
      .replace(/ $/, ".");
    expect(longTitle).toHaveLength(140);
    await state("long-title-long-car", async () => {
      const longCar = await admin.from("cars").insert({ owner_id: seller, slug: `shopping-long-${stamp}`, make: "Alfa Romeo", model: "Giulia Quadrifoglio Verde Carbon Ceramic Edition", year: 2019, is_public: true }).select("id").single().throwOnError();
      made.cars.push(longCar.data.id);
      const long = await admin.from("listings").insert({ seller_id: seller, title: longTitle, category: "performance", price_cents: 389900, shipping_cents: 9500, shipping_mode: "flat", allows_collection: false, condition: "used", location: "Turin", source_car_id: longCar.data.id, status: "active", currency: "USD" }).select("id").single().throwOnError();
      made.listings.push(long.data.id);
      return { name: "long-title-long-car", path: () => `/listings/${long.data.id}`, title: () => longTitle };
    });
  } finally {
    // Not left for the other tests to find: their searches count this seller's parts.
    if (made.listings.length) await admin.from("listings").delete().in("id", made.listings).throwOnError();
    if (made.cars.length) await admin.from("cars").delete().in("id", made.cars).throwOnError();
    for (const [bucket, path] of made.files) await admin.storage.from(bucket).remove([path]);
  }
  expect(failures, "every state's pictures").toEqual([]);
});

// Pictures of the Marketplace for review (Tuner 6.1b), kept with the run in
// test-results/design/marketplace/ and attached to the test. Not compared.
// Signed in as the buyer, whose garage has two cars. Made here: four parts
// with real photos, wide and square together, that fit the buyer's 2018 BMW
// 330i, so the vehicle's results have pictures too. Dark is the theme cookie,
// and each picture waits for the page to say it is dark. Each state is its
// own step; a state that fails does not stop the rest, and the failures are
// reported together at the end.
test("marketplace pictures: every state, at 390 and 1440, light and dark (6.1b)", async ({ browser }, testInfo) => {
  test.setTimeout(900_000);
  const failures: string[] = [];
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  const storage = process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, "");
  const files: [string, string][] = [];
  const made: string[] = [];
  type Shot = { name: string; path: string; widths?: number[]; act?: (page: Page) => Promise<void>; whole?: boolean };
  // The buyer signs in once and every picture reuses the session: the app
  // limits how often one email may sign in.
  let signedIn: Awaited<ReturnType<import("@playwright/test").BrowserContext["storageState"]>> | undefined;
  const session = async () => {
    if (signedIn) return signedIn;
    const context = await browser.newContext({ baseURL });
    try {
      const page = await context.newPage();
      await page.goto("/login");
      await page.getByLabel(/email/i).fill(email);
      await page.getByLabel(/^password$/i).fill(password);
      await page.getByRole("button", { name: /log in|sign in/i }).click();
      await expect(page).not.toHaveURL(/\/login/);
      signedIn = await context.storageState();
      return signedIn;
    } finally {
      await context.close();
    }
  };
  const picture = async (shot: Shot) => {
    for (const theme of ["light", "dark"] as const) {
      for (const width of shot.widths ?? [390, 1440]) {
        let context;
        try {
          context = await browser.newContext({ baseURL, viewport: { width, height: 900 }, storageState: await session() });
          if (theme === "dark") await context.addCookies([{ name: "ls-theme", value: "night", url: baseURL }]);
          const page = await context.newPage();
          await page.goto(shot.path);
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          if (theme === "dark") await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
          else await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");
          // Every photo on the page loaded first: scroll it through, so the
          // lazy ones start, then back to the top.
          await page.evaluate(async () => {
            for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((done) => setTimeout(done, 60)); }
            window.scrollTo(0, 0);
          });
          await page.waitForFunction(() => [...document.querySelectorAll("main img")].every((img) => (img as HTMLImageElement).complete), null, { timeout: 15_000 }).catch(() => undefined);
          if (shot.act) await shot.act(page);
          const file = `test-results/design/marketplace/${shot.name}-${width}-${theme}.png`;
          await page.screenshot({ path: file, fullPage: shot.whole ?? true, animations: "disabled" });
          await testInfo.attach(`marketplace, ${shot.name}, ${width}px, ${theme}`, { path: file, contentType: "image/png" });
        } catch (error) {
          failures.push(`${shot.name} at ${width}px, ${theme}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
        } finally {
          await context?.close();
        }
      }
    }
  };
  const state = (shot: Shot) => test.step(shot.name, () => picture(shot));

  try {
    // Four parts with photos, newest of all, so they lead every list they are in.
    await test.step("parts with photos", async () => {
      const { default: sharp } = await import("sharp");
      const seed = (file: string) => `public/seed/${file}`;
      const photoParts = [
        { title: `${prefix} titanium cat-back exhaust`, category: "performance", subcategory: "exhaust", price_cents: 189000, photo: () => sharp(seed("part-exhaust.jpg")).jpeg().toBuffer(), width: 1280, height: 468 },
        { title: `${prefix} stainless downpipe`, category: "performance", subcategory: "exhaust", price_cents: 42000, photo: () => sharp(seed("part-exhaust.jpg")).resize(800, 800, { fit: "cover" }).jpeg().toBuffer(), width: 800, height: 800 },
        { title: `${prefix} forged wheels, set of four`, category: "wheels-tires", subcategory: "wheels", price_cents: 240000, photo: () => sharp(seed("part-wheels.jpg")).jpeg().toBuffer(), width: 1280, height: 853 },
        { title: `${prefix} wheel, single`, category: "wheels-tires", subcategory: "wheels", price_cents: 52000, photo: () => sharp(seed("part-wheels-upright.jpg")).resize(800, 800, { fit: "cover" }).jpeg().toBuffer(), width: 800, height: 800 },
      ];
      for (const part of photoParts) {
        const row = await admin.from("listings").insert({
          seller_id: seller, title: part.title, category: part.category, subcategory: part.subcategory, condition: "used",
          price_cents: part.price_cents, shipping_cents: 2500, shipping_mode: "flat", allows_collection: false, status: "active", currency: "USD",
        }).select("id").single().throwOnError();
        made.push(row.data.id);
        const path = `${seller}/browse-${stamp}-${made.length}.jpg`;
        const uploaded = await admin.storage.from("listing-images").upload(path, await part.photo(), { contentType: "image/jpeg", upsert: true });
        if (uploaded.error) throw uploaded.error;
        files.push(["listing-images", path]);
        await admin.from("listing_images").insert({ listing_id: row.data.id, position: 0, url: `${storage}/storage/v1/object/public/listing-images/${path}`, alt: part.title, width: part.width, height: part.height }).throwOnError();
        await admin.from("listing_fitments").insert({ listing_id: row.data.id, make: "BMW", model: "330i", year_start: 2016, year_end: 2020 }).throwOnError();
      }
    });

    await state({ name: "front", path: "/marketplace" });
    await state({ name: "nothing-chosen", path: "/marketplace?sort=newest", act: async (page) => {
      // The made parts' own photos have loaded: a photo that fails draws
      // the no-photo mark instead.
      for (const name of ["titanium cat-back exhaust", "forged wheels, set of four"]) {
        const card = partCards(page).filter({ hasText: `${prefix} ${name}` });
        await expect(card.getByTestId("no-photo")).toHaveCount(0);
        await expect.poll(() => card.locator("img").first().evaluate((img) => (img as HTMLImageElement).naturalWidth), { timeout: 15_000 }).toBeGreaterThan(0);
      }
    } });
    await state({ name: "vehicle-chosen", path: `/marketplace?vehicle=${bmw}&vyear=2018&sort=newest`, act: async (page) => {
      await expect(page.getByRole("heading", { level: 2, name: /^\d[\d,]* parts? for (a|your) 2018 BMW 330i$/ })).toBeVisible();
    } });
    await state({ name: "category-and-type", path: "/marketplace/performance/exhaust" });
    await state({ name: "filters-on", path: "/marketplace/performance?condition=used&min=100&max=2000", act: async (page) => {
      await expect(page.getByRole("button", { name: "Clear", exact: true })).toBeVisible();
    } });
    await state({ name: "no-results", path: `/marketplace?q=${encodeURIComponent(`nothing ${stamp}`)}&max=5`, act: async (page) => {
      await expect(page.getByRole("link", { name: "Clear filters", exact: true })).toHaveCount(1);
    } });
    await state({ name: "categories-sheet", path: "/marketplace?sort=newest", widths: [390], whole: false, act: async (page) => {
      await page.getByRole("button", { name: "Category", exact: true }).click();
      await expect(page.getByRole("dialog", { name: "Categories", exact: true })).toBeVisible();
      await page.waitForTimeout(400);
    } });
    await state({ name: "sticky-row", path: "/marketplace/performance", widths: [390], whole: false, act: async (page) => {
      await page.evaluate(() => window.scrollTo(0, 900));
      await expect(page.getByRole("group", { name: "Shop" })).toBeInViewport();
      await page.waitForTimeout(400);
    } });
  } finally {
    if (made.length) await admin.from("listings").delete().in("id", made).throwOnError();
    for (const [bucket, path] of files) await admin.storage.from(bucket).remove([path]);
  }
  expect(failures, "every state's pictures").toEqual([]);
});
