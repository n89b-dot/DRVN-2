import { expect, test, type Page } from "@playwright/test";

import { fixtureAdmin } from "./fixtures";
import { addCar, cleanupE2eUsers, enableSellerPayouts, makeUser, signUp, type TestUser } from "./helpers";

/**
 * R-untested: the P0 requirements (docs/DRVN-PRD-2026-09.md) whose behaviour
 * only shows on a rendered page — what a member actually sees on their
 * garage, profile and the marketplace. Unit and component tests cover the
 * rest; each test here is named by its PRD id.
 */

test.beforeEach(() => {
  test.skip(
    process.env.E2E_TEST_PROJECT_REF !== "local-drvn-remediation",
    "Creates fixture accounts — isolated local stack only"
  );
});

test.afterAll(async () => {
  await cleanupE2eUsers();
});

async function profileId(user: TestUser): Promise<string> {
  const { data, error } = await fixtureAdmin().from("profiles").select("id").eq("username", user.username).single();
  if (error) throw error;
  return data.id;
}

/** Cars inserted directly — the add-car form has its own spec. */
async function giveCars(ownerId: string, makes: string[]) {
  const admin = fixtureAdmin();
  const ids: string[] = [];
  for (const [i, make] of makes.entries()) {
    const { data, error } = await admin
      .from("cars")
      .insert({
        owner_id: ownerId,
        make,
        slug: `${make.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now()}-${i}`,
        is_public: true,
        created_at: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(),
      })
      .select("id")
      .single();
    if (error) throw error;
    ids.push(data.id);
  }
  return ids;
}

async function newMember(page: Page, role: string) {
  const user = makeUser(role, Date.now());
  await signUp(page, user);
  return { user, id: await profileId(user) };
}

test("F-3 — Add your car on the landing page carries next=/garage into sign-up", async ({ page }) => {
  await page.goto("/");
  const add = page.getByRole("link", { name: "Add your car" }).first();
  await expect(add).toHaveAttribute("href", "/signup?next=%2Fgarage");
  await add.click();
  await expect(page).toHaveURL(/\/signup\?next=%2Fgarage$/);
  await expect(page.locator('form input[type="hidden"][name="next"]')).toHaveValue("/garage");
});

test("G-7 — the Garage opens on a card per car, main car first, each with List a part and Manage", async ({ page }) => {
  test.setTimeout(120_000);
  const { id } = await newMember(page, "cards");
  // Created oldest to newest; the oldest is made the main car.
  const [first, second, third] = await giveCars(id, ["Oldest Main", "Middle Car", "Newest Car"]);
  const set = await fixtureAdmin().from("profiles").update({ main_car_id: first }).eq("id", id);
  if (set.error) throw set.error;

  await page.goto("/garage");
  const cards = page.getByRole("list", { name: "Your cars" }).getByRole("article");
  await expect(cards.getByRole("heading", { level: 2 })).toHaveText(["Oldest Main", "Newest Car", "Middle Car"]);
  for (const [name, carId] of [["Oldest Main", first], ["Newest Car", third], ["Middle Car", second]] as const) {
    const card = cards.filter({ has: page.getByRole("heading", { name, exact: true }) });
    await expect(card.getByRole("heading").getByRole("link")).toHaveAttribute("href", `/garage?car=${carId}`);
    await expect(card.getByRole("link", { name: "List a part", exact: true })).toHaveAttribute("href", `/sell?car=${carId}`);
    await expect(card.getByRole("link", { name: "Manage →", exact: true })).toHaveAttribute("href", `/garage?car=${carId}`);
    // Typed by hand, these cars aren't listed: no count, and the
    // line says what to fix.
    await expect(card.getByText(/listed for it/)).toHaveCount(0);
    await expect(card.getByRole("link", { name: "Check the car →" })).toHaveAttribute("href", `/garage/${carId}/edit`);
  }
  // No panel and no large figure: the page's one statement is its h1.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your cars, and the parts for them.");
  // One Add a car on the whole page.
  await expect(page.getByRole("button", { name: /^add (a car|vehicle)$/i })).toHaveCount(1);
});

test("G-1 — Manage's pills show every car, main first, with All cars", async ({ page }) => {
  test.setTimeout(120_000);
  const { id } = await newMember(page, "switch");
  const [first, second, third] = await giveCars(id, ["Oldest Main", "Middle Car", "Newest Car"]);
  const set = await fixtureAdmin().from("profiles").update({ main_car_id: first }).eq("id", id);
  if (set.error) throw set.error;

  await page.goto(`/garage?car=${first}`);
  const strip = page.getByRole("group", { name: "Choose a car" });
  await expect(strip.getByRole("link")).toHaveText(["All cars", "Oldest Main", "Newest Car", "Middle Car"]);
  await expect(strip.getByRole("link", { name: "Oldest Main" })).toHaveAttribute("aria-current", "true");
  await expect(strip.getByRole("link", { name: "All cars" })).toHaveAttribute("href", "/garage");
  await expect(strip.getByRole("link", { name: "Newest Car" })).toHaveAttribute("href", `/garage?car=${third}`);
  await expect(strip.getByRole("link", { name: "Middle Car" })).toHaveAttribute("href", `/garage?car=${second}`);
  // Manage's tabs, with no counts on them.
  await expect(page.getByRole("tab")).toHaveText(["Overview", "Mods", "Parts", "Media"]);
  // An old link to the list opens the cards.
  await page.goto("/garage?car=all");
  await expect(page.getByRole("list", { name: "Your cars" })).toBeVisible();
});

async function givePublicListing(sellerId: string, title: string, carId?: string) {
  const { data, error } = await fixtureAdmin()
    .from("listings")
    .insert({
      seller_id: sellerId,
      title,
      category: "performance",
      price_cents: 12000,
      shipping_cents: 0,
      currency: "USD",
      status: "active",
      ...(carId ? { source_car_id: carId } : {}),
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as string;
}

test("M-15 — the Marketplace grid: four across at 1440 beside the filters, two on a phone, as many as fit between", async ({ page }) => {
  test.setTimeout(120_000);
  const { id } = await newMember(page, "grid");
  await givePublicListing(id, "Grid fixture part");
  // The columns follow the grid's own width (a container query): two below
  // 640px of grid, and from there as many cards as fit with 20px between:
  // 192px cards from 1024px, where the 256px column of filters is beside
  // them (PartGrid `dense`), 224px below. 1440 and wider are fixed at four,
  // with the side menu open, and phones at two; 1280, 1024 and 768 take
  // what their grid's width gives.
  for (const [width, columns] of [
    [1728, 4],
    [1512, 4],
    [1440, 4],
    [1280, null],
    [1024, null],
    [768, null],
    [390, 2],
    [360, 2],
    // The smallest supported phone keeps two across too.
    [320, 2],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/marketplace");
    const grid = page.getByRole("list", { name: "Parts for sale", exact: true }).first();
    await expect(grid).toBeVisible();
    const { across, gridWidth } = await grid.evaluate((el) => ({
      across: getComputedStyle(el).gridTemplateColumns.split(" ").length,
      gridWidth: el.getBoundingClientRect().width,
    }));
    // Below 1024px there is no column beside the parts and a card keeps 224px.
    const card = width >= 1024 ? 192 : 224;
    const fits = gridWidth < 640 ? 2 : Math.max(1, Math.floor((gridWidth + 20) / (card + 20)));
    expect(across, `cards across at ${width}px (grid ${Math.round(gridWidth)}px)`).toBe(columns ?? fits);
    if (width >= 1024) {
      // The column of categories and filters, and nothing in it cut off.
      const column = page.getByRole("navigation", { name: "Browse by category" }).first();
      const box = await column.boundingBox();
      expect(Math.round(box!.width), `the filter column at ${width}px`).toBe(256);
      expect(
        await column.evaluate((nav) => [...nav.querySelectorAll("a")].filter((a) => a.scrollWidth > a.clientWidth + 1).length),
        `category names cut off at ${width}px`
      ).toBe(0);
      // In a column this narrow the filters' Apply button keeps one line.
      const apply = await page.getByRole("button", { name: "Apply filters", exact: true }).first().boundingBox();
      expect(Math.round(apply!.height), `"Apply filters" on one line at ${width}px`).toBeLessThanOrEqual(48);
    }
  }
});

test("M-1 — the Marketplace draws no title: it starts with its search, and its name is there for a screen reader", async ({ page }) => {
  test.setTimeout(120_000);
  const { id } = await newMember(page, "top");
  await givePublicListing(id, "Top fixture part");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/marketplace");
  // One level-one heading, the page's name, taking no room on the page.
  const name = page.getByRole("heading", { level: 1 });
  await expect(name).toHaveCount(1);
  await expect(name).toHaveText("Marketplace");
  expect((await name.boundingBox())!.width, "the name is not drawn").toBeLessThanOrEqual(1);
  await expect(page.getByRole("main").getByText(/buyer protection/i)).toHaveCount(0);
  // The first thing under the top bar (56px) is the search field.
  const search = page.getByRole("main").getByRole("search").getByLabel(/search parts/i);
  await expect(search).toBeVisible();
  const top = (await search.boundingBox())!.y;
  expect(top, "the search field sits just under the top bar").toBeGreaterThanOrEqual(56);
  expect(top, "the search field sits just under the top bar").toBeLessThan(56 + 32);
  // A category's page keeps its title, as the one level-one heading.
  await page.goto("/marketplace/performance");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Performance");
});

test("P-2, P-3 and P-11 — a visitor gets Follow and Share beside the main car's photo, and the profile's tabs; the owner also sees Saved", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const { user, id } = await newMember(page, "prof");
  const [carId] = await giveCars(id, ["Profile Car"]);
  await givePublicListing(id, "Profile fixture part", carId);

  const TABS = ["Overview", "Garage", "Parts", "Reviews"];
  const expectTabs = (p: Page, names: string[]) =>
    expect(p.getByRole("tablist", { name: "Profile sections" }).getByRole("tab")).toHaveText(names);

  // A signed-out visitor.
  const visitorContext = await browser.newContext();
  const visitor = await visitorContext.newPage();
  try {
    await visitor.goto(`/u/${user.username}`);
    await expect(visitor.getByRole("button", { name: "Follow", exact: true })).toBeVisible();
    await expect(visitor.getByRole("button", { name: "Share" })).toBeVisible();
    // P-2: the Parts tab is the shop, so there is no Store button as well.
    await expect(visitor.getByRole("link", { name: /^\W*Store\W*$/ })).toHaveCount(0);
    await expect(visitor.getByText(/new parts show up on your Home/)).toBeVisible();
    await expectTabs(visitor, TABS);
    // No Builds tab and no activity log (P-3).
    await expect(visitor.getByRole("tab", { name: /builds|activity/i })).toHaveCount(0);

    // P-11: who they are, as the page's heading. Their car has no photo,
    // so beside them is the grey block with the garage mark (profile-page.spec
    // checks a car photo with nothing in it). The facts are a line, not a list
    // of figures, and never count parts for sale.
    await expect(visitor.getByRole("heading", { level: 1 })).toHaveText(user.displayName);
    await expect(visitor.getByTestId("profile-photo").getByTestId("no-photo")).toBeVisible();
    await expect(visitor.getByTestId("profile-photo").locator("img")).toHaveCount(0);
    await expect(visitor.locator("main dl")).toHaveCount(0);
    await expect(visitor.getByRole("region", { name: user.displayName, exact: true })).not.toContainText(/for sale/);

    // Overview: the car as a row to its page, then the part as a card.
    await expect(visitor.getByRole("region", { name: "Car", exact: true }).getByRole("link")).toHaveAttribute("href", /^\/cars\//);
    await expect(visitor.getByRole("list", { name: "For sale", exact: true }).getByText("Profile fixture part")).toBeVisible();

    // The Parts tab is the way to the shop.
    await visitor.getByRole("tab", { name: "Parts" }).click();
    await expect(visitor.getByRole("tab", { name: "Parts" })).toHaveAttribute("aria-selected", "true");
    await expect(visitor.locator("#panel-parts").getByText("Profile fixture part").first()).toBeVisible();

    // The foot: report the member, and the way to every part.
    await expect(visitor.getByRole("button", { name: "Report this member" })).toBeVisible();
    await expect(visitor.getByRole("link", { name: "Browse all parts →" })).toHaveAttribute("href", "/marketplace");
  } finally {
    await visitorContext.close();
  }

  // The owner, on the same public address: no Follow for themselves, plus Saved.
  await page.goto(`/u/${user.username}`);
  await expect(page.getByRole("button", { name: "Follow", exact: true })).toHaveCount(0);
  await expectTabs(page, [...TABS, "Saved"]);
  await page.getByRole("tab", { name: "Saved" }).click();
  await expect(page.getByRole("link", { name: "Open Saved →" })).toHaveAttribute("href", "/saved");

  // Their own /profile: Edit profile, Share and View public, and the same facts.
  await page.goto("/profile");
  await expect(page.getByRole("button", { name: "Edit profile" })).toBeVisible();
  await expect(page.getByRole("link", { name: "View public" })).toHaveAttribute("href", `/u/${user.username}`);
  await expect(page.getByRole("region", { name: user.displayName, exact: true }).getByText("1 car", { exact: true })).toBeVisible();
});

test("G-8 — Manage puts the car's name and actions beside its photo, with nothing on the photo", async ({ page }) => {
  test.setTimeout(120_000);
  const { id } = await newMember(page, "cover");
  const admin = fixtureAdmin();
  const path = `${id}/cover.png`;
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aB9kAAAAASUVORK5CYII=",
    "base64"
  );
  const upload = await admin.storage.from("car-images").upload(path, png, { contentType: "image/png" });
  if (upload.error) throw upload.error;
  try {
    const cover = admin.storage.from("car-images").getPublicUrl(path).data.publicUrl;
    const [carId] = await giveCars(id, ["Cover Car"]);
    const set = await admin.from("cars").update({ cover_image_url: cover, year: 1993, make: "Mazda", model: "RX-7" }).eq("id", carId);
    if (set.error) throw set.error;

    await page.goto(`/garage?car=${carId}`);
    const head = page.getByRole("region", { name: "1993 Mazda RX-7" });
    const photo = head.getByTestId("car-photo");
    // The photo is the car's own, decorative, with nothing in its box: no
    // text, no link, no button, and no scrim over it.
    await expect(photo.locator("img")).toHaveAttribute("src", /cover\.png/);
    await expect(photo.locator("img")).toHaveAttribute("alt", "");
    await expect(photo).toHaveText("");
    await expect(photo.locator("a, button, h1, h2, p")).toHaveCount(0);
    expect(
      await photo.evaluate((el) => [getComputedStyle(el, "::after").backgroundImage, getComputedStyle(el, "::before").backgroundImage])
    ).toEqual(["none", "none"]);
    // The name is the page's one h1, beside the photo rather than on it.
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("1993 Mazda RX-7");
    await expect(head.getByText("Your car", { exact: true })).toBeVisible();
    await expect(head.getByRole("link")).toHaveText(["List a part off it", "Edit the car", "View the car's page →"]);
    await expect(head.getByRole("link", { name: "List a part off it" })).toHaveAttribute("href", `/sell?car=${carId}`);
  } finally {
    await admin.storage.from("car-images").remove([path]);
  }
});

test("A-4 — List it saves the sheet, opens the sell form prefilled, keeps the part under Came off, and a linked row opens its listing", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const { user, id } = await newMember(page, "listit");
  await enableSellerPayouts(user.username);
  await addCar(page, "List It Car");
  const editUrl = page.url();
  const admin = fixtureAdmin();
  const car = await admin.from("cars").select("id").eq("owner_id", id).single();
  if (car.error) throw car.error;
  const set = await admin.from("cars").update({ make: "Mazda", model: "RX-7", year: 1993 }).eq("id", car.data.id);
  if (set.error) throw set.error;

  const editor = page.getByRole("region", { name: "What's on it" });
  await editor.getByRole("button", { name: "+ Add a line" }).click();
  const line = editor.getByTestId("mod-line").first();
  await line.getByLabel("Brand").fill("Tein");
  await line.getByLabel("Product").fill("Flex Z coilovers");
  // A line the name can't place may ask about stock parts; that is not this test.
  const stock = line.getByRole("group", { name: /did stock parts come off/i });
  if (await stock.isVisible()) await stock.getByRole("button", { name: "Nothing came off" }).click();
  await page.getByTestId("action-footer").getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByTestId("action-footer").getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await page.reload();

  // Take it off and choose List it — with nothing else saved first.
  await editor.getByRole("button", { name: "Take Tein Flex Z coilovers off this car" }).click();
  await editor
    .getByRole("group", { name: "What happens to Tein Flex Z coilovers?" })
    .getByRole("button", { name: "List it" })
    .click();
  await page.waitForURL(/\/sell\?car=[^&]+&mod=[^&]+$/, { timeout: 30_000 });

  // The sheet was saved before the sell form opened.
  const mod = await admin.from("mod_items").select("id, status, removed_at").eq("car_id", car.data.id).eq("product", "Flex Z coilovers").single();
  if (mod.error) throw mod.error;
  expect(mod.data.status).toBe("removed");
  expect(new URL(page.url()).searchParams.get("mod")).toBe(mod.data.id);
  // Prefilled from the mod and the car.
  await expect(page.getByLabel("Title")).toHaveValue("Tein Flex Z coilovers");
  await expect(page.getByLabel("Brand")).toHaveValue("Tein");
  await expect(page.getByRole("group", { name: "Car 1" }).getByLabel("Make")).toHaveValue("Mazda");
  await expect(page.getByRole("group", { name: "Car 1" }).getByLabel("Model")).toHaveValue("RX-7");
  await expect(page.getByRole("textbox", { name: "Car 1, first year" })).toHaveValue("1993");
  await expect(page.getByRole("textbox", { name: "Car 1, last year" })).toHaveValue("1993");

  // Abandon the form: the part waits under Came off this car, with List it.
  await page.goto(editUrl);
  const cameOff = editor.getByTestId("came-off-line").filter({ hasText: "Tein Flex Z coilovers" });
  await expect(cameOff).toBeVisible();
  await expect(cameOff.getByRole("button", { name: "List it" })).toBeVisible();

  // Once the row has a listing — a draft counts — it opens that listing.
  const draft = await admin
    .from("listings")
    .insert({ seller_id: id, title: "Tein Flex Z coilovers", category: "performance", price_cents: 40000, shipping_cents: 0, currency: "USD", status: "draft", source_car_id: car.data.id })
    .select("id")
    .single();
  if (draft.error) throw draft.error;
  const link = await admin.from("mod_items").update({ linked_listing_id: draft.data.id }).eq("id", mod.data.id);
  if (link.error) throw link.error;
  await page.reload();
  await expect(cameOff.getByRole("button", { name: "List it" })).toHaveCount(0);
  await cameOff.getByRole("link", { name: /draft/i }).click();
  await page.waitForURL(new RegExp(`/listings/${draft.data.id}/edit`));
  // And the sell form's own address for the part goes to the same listing.
  await page.goto(`/sell?car=${car.data.id}&mod=${mod.data.id}`);
  await page.waitForURL(new RegExp(`/listings/${draft.data.id}/edit`));
});
