import {
  expect,
  test,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";

import {
  addCar,
  cleanupE2eUsers,
  enableSellerPayouts,
  expectPressReaches,
  live,
  makeUser,
  publishListing,
  signIn,
  signUp,
} from "./helpers";
import { fixtureAdmin } from "./fixtures";
import { PHONE_TIERS, VIEWPORTS } from "./viewports";

/**
 * The marketplace + discovery remediation (22 Aug 2026) as contracts:
 *
 *   · "My listings" is what the seller's register is called, everywhere.
 *   · Home is a page of parts (December 2026): no feed and no tabs,
 *     categories one tap away.
 *   · Categories are navigation: a tile grid ≥640px, a Browse sheet on
 *     phones, real /marketplace/[category] routes either way.
 *   · Marketplace cards emphasize the part and Save; purchase continues on detail,
 *     and the card never nests interactives.
 *   · Engagement icons name themselves on keyboard focus.
 */

const stamp = Date.now();
const seller = makeUser("dr-seller", stamp);
const partTitle = `E2E Remediation Manifold ${stamp}`;
let listingPath = "";

/** The Marketplace's part cards: the items of its "Parts for sale" list. */
const partCards = (page: Page) =>
  page
    .getByRole("list", { name: "Parts for sale", exact: true })
    .getByRole("listitem");

/**
 * Home's wall as it is drawn (5.2c): the outer columns meet the list's own
 * edges, and in every column the space between neighbours is the gap. Read
 * from where each tile is on the screen, so a place worked out at another
 * width or height shows up. Returns what is wrong, and the figures it read.
 */
async function wallGeometry(page: Page) {
  return page.getByRole("list", { name: "Parts for sale" }).evaluate(async (list) => {
    // Read the list's place twice, two frames apart: still moving if it moved.
    const then = list.getBoundingClientRect();
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const style = getComputedStyle(list);
    const gap = Number.parseFloat(style.columnGap) || 0;
    // Down a column the gap is the row gap (24px beside 20px across, DESIGN.md).
    const down = Number.parseFloat(style.rowGap) || gap;
    const cols = Number.parseInt(style.getPropertyValue("--cols"), 10) || 1;
    const tw = Number.parseFloat(style.getPropertyValue("--tw")) || 0;
    const box = list.getBoundingClientRect();
    const tiles = Array.from(list.children).map((tile) =>
      tile.getBoundingClientRect(),
    );
    // Still moving: a tile's own movement, or the frame around the wall (the
    // side menu opening as the window widens moves the page's left edge).
    const moving =
      Math.abs(then.left - box.left) > 0.5 ||
      Math.abs(then.width - box.width) > 0.5 ||
      document
      .getAnimations()
      .some((run) => {
        const target = (run.effect as KeyframeEffect | null)?.target;
        return (
          run.playState === "running" &&
          run.effect?.getComputedTiming().endTime !== Infinity &&
          target instanceof Element &&
          (target.contains(list) || list.contains(target))
        );
      });
    const problems: string[] = [];
    // Every tile is a column wide and starts on a column's line.
    tiles.forEach((tile, i) => {
      if (Math.abs(tile.width - tw) > 1)
        problems.push(`tile ${i + 1} is ${tile.width.toFixed(1)} wide, not ${tw.toFixed(1)}`);
      const k = Math.round((tile.left - box.left) / (tw + gap));
      if (k < 0 || k >= cols || Math.abs(box.left + k * (tw + gap) - tile.left) > 1)
        problems.push(`tile ${i + 1} starts at ${tile.left.toFixed(1)}, off the columns' lines`);
    });
    // With a tile for every column, the outer columns meet the list's edges.
    const right = Math.max(...tiles.map((t) => t.right));
    const left = Math.min(...tiles.map((t) => t.left));
    const bottom = Math.max(...tiles.map((t) => t.bottom));
    if (tiles.length >= cols && Math.abs(right - box.right) > 1)
      problems.push(
        `the last column ends at ${right.toFixed(1)}, the list at ${box.right.toFixed(1)}`,
      );
    if (Math.abs(left - box.left) > 1)
      problems.push(
        `the first column starts at ${left.toFixed(1)}, the list at ${box.left.toFixed(1)}`,
      );
    if (Math.abs(bottom - box.bottom) > 1)
      problems.push(
        `the longest column ends at ${bottom.toFixed(1)}, the list at ${box.bottom.toFixed(1)}`,
      );
    const columns = new Map<number, DOMRect[]>();
    for (const tile of tiles) {
      const at = Math.round(tile.left);
      columns.set(at, [...(columns.get(at) ?? []), tile]);
    }
    for (const [at, column] of columns) {
      column.sort((a, b) => a.top - b.top);
      for (let i = 1; i < column.length; i += 1) {
        const space = column[i].top - column[i - 1].bottom;
        if (Math.abs(space - down) > 1)
          problems.push(
            `the column at ${at}: ${space.toFixed(1)}px above its tile ${i + 1}, not the ${down}px gap`,
          );
      }
    }
    return {
      problems,
      moving,
      list: { left: box.left, width: box.width },
      figures: `list ${box.width.toFixed(1)} wide at ${box.left.toFixed(1)}, tiles ${tw}px, ${tiles.length} parts in ${columns.size} of ${cols} columns, window ${window.innerWidth}x${window.innerHeight}`,
    };
  });
}

/** Waits for the wall and the frame round it to settle, then expects its
 *  geometry to hold. A failure says what was wrong, with the figures. */
async function expectWallInPlace(page: Page, where: string) {
  let last = { problems: [] as string[], moving: false, list: { left: 0, width: 0 }, figures: "" };
  try {
    await expect
      .poll(
        async () => {
          last = await wallGeometry(page);
          return last.moving ? ["still moving"] : last.problems;
        },
        { timeout: 10_000 },
      )
      .toEqual([]);
  } catch {
    throw new Error(
      `the wall's columns ${where}: ${last.moving ? "still moving after 10s; " : ""}${last.problems.join("; ")} (${last.figures})`,
    );
  }
  console.log(`[wall geometry] ${where}: ${last.figures}`);
  return last.list;
}

async function assertNoNestedInteractives(page: Page, label: string) {
  const nested = await page
    .locator("a a, a button, button a, button button, a [role=button]")
    .count();
  expect(nested, `nested interactive elements on ${label}`).toBe(0);
}

test.describe.serial("discovery + marketplace remediation", () => {
  test("setup: a seller publishes a part", async ({ page }) => {
    await signUp(page, seller);
    await addCar(page, `Discovery fixture ${stamp}`);
    await enableSellerPayouts(seller.username);
    listingPath = await publishListing(page, {
      title: partTitle,
      price: "180",
      shipping: "12",
    });
    expect(listingPath).toMatch(/^\/listings\//);
  });

  // ---------- naming ----------

  test("the seller's register is called My listings in the family nav, rail and index", async ({
    page,
  }) => {
    await signIn(page, seller);
    // The register moved into the Selling family (§J): discovery pages carry
    // no operational strip; sellers reach their stock from /selling.
    // Where the open side menu lists the same rows the plate stands down
    // (11-responsive.css, selling-nav.tsx), so read the plate below that.
    await page.setViewportSize(VIEWPORTS.tabletPortrait);
    await page.goto("/selling");
    const nav = page.getByRole("navigation", { name: /selling sections/i });
    await expect(nav.getByRole("link", { name: "My listings" })).toBeVisible();
    await expect(nav.getByRole("link", { name: /^Listings$/ })).toHaveCount(0);
    await nav.getByRole("link", { name: "My listings" }).click();
    await expect(page).toHaveURL(/\/listings$/);
    await expect(
      page
        .getByRole("navigation", { name: /selling sections/i })
        .getByRole("link", { name: "My listings" }),
    ).toHaveAttribute("aria-current", "page");

    // The side menu and the phone menu read the same register.
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(
      page
        .getByRole("complementary", { name: /sections/i })
        .getByRole("link", { name: "My listings" }),
    ).toBeVisible();
    await page.setViewportSize(VIEWPORTS.phone);
    await page.getByRole("button", { name: /open the menu/i }).click();
    await expect(
      page
        .getByRole("dialog", { name: "Menu", exact: true })
        .locator('a[href="/listings"]'),
    ).toContainText("My listings");
  });

  // ---------- Home is one wall of parts (PRD H-15 to H-20) ----------

  test("Home is one wall of parts: no feed, no tabs, the kinds one tap away", async ({
    page,
  }) => {
    // Another seller's part, so the seller's wall has something on it: their own is left out.
    const admin = fixtureAdmin();
    const other = await admin.auth.admin.createUser({
      email: `dr-other-${stamp}@example.test`,
      password: "dr-other-fixture-password-only",
      email_confirm: true,
    });
    if (other.error) throw other.error;
    const otherId = other.data.user.id;
    try {
      await admin
        .from("profiles")
        .update({ username: `drother${stamp}`, display_name: "Other seller" })
        .eq("id", otherId)
        .throwOnError();
      await admin
        .from("listings")
        .insert({
          seller_id: otherId,
          title: `E2E Other seller's part ${stamp}`,
          category: "engine",
          condition: "used",
          price_cents: 9000,
          shipping_cents: 1500,
          shipping_mode: "flat",
          allows_collection: false,
          location: "Leeds",
          status: "active",
          currency: "USD",
        })
        .throwOnError();
      await signIn(page, seller);
      await page.goto("/home");

      // No feed and no tabs: whose parts, the kinds, then the parts.
      await expect(
        page.getByRole("group", { name: /which feed to show/i }),
      ).toHaveCount(0);
      await expect(
        page.getByRole("group", { name: "Whose parts to show" }),
      ).toBeVisible();
      const wall = page.getByRole("list", { name: "Parts for sale" });
      await expect(wall).toBeVisible();
      await expect(
        wall.getByText(`E2E Other seller's part ${stamp}`),
      ).toBeVisible();

      // H-16: a member's own parts are left out.
      await expect(wall.getByText(partTitle)).toHaveCount(0);

      // H-15: a kind is one tap, and the address keeps it.
      const kinds = page.getByRole("group", { name: "What kind of part" });
      await kinds.getByRole("link").nth(1).click();
      await expect(page).toHaveURL(/\/home\?cat=[a-z0-9-]+$/);
      // H-18: Back undoes the step before it leaves the page.
      await page.goBack();
      await expect(page).toHaveURL(/\/home$/);

      // An old tab link is Home, not an empty page.
      await page.goto("/home?tab=for-sale");
      await expect(
        page.getByRole("group", { name: "Whose parts to show" }),
      ).toBeVisible();

      // No Buy now anywhere on Home (a ruling: buying is decided on the part's
      // page), and nothing starts a post.
      await expect(page.getByRole("link", { name: /buy now/i })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /buy now/i })).toHaveCount(
        0,
      );
      await expect(page.getByRole("link", { name: /^post/i })).toHaveCount(0);

      // Phones: nothing scrolls sideways; the band and the kinds scroll in their own rows.
      await page.setViewportSize(VIEWPORTS.compactShort);
      await page.goto("/home");
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(
        overflow,
        "Home must not scroll sideways at 320px",
      ).toBeLessThanOrEqual(0);
    } finally {
      await admin.from("listings").delete().eq("seller_id", otherId);
      await admin.auth.admin.deleteUser(otherId);
    }
  });

  // ---------- category navigation ----------

  test("categories are destinations: tiles in the left column on desktop, a Categories sheet on phones", async ({
    page,
  }) => {
    await page.context().clearCookies();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/marketplace");

    // M-3, M-13: from 1024px the categories are tiles in the left column,
    // inside the search form, with "All parts" chosen. The sticky row's
    // Categories button, and the sheet's copy of the tiles, are not shown.
    const side = page
      .getByRole("search")
      .getByRole("navigation", { name: "Browse by category" });
    await expect(side).toBeVisible();
    await expect(
      side.getByRole("link", { name: "All parts", exact: true }),
    ).toHaveAttribute("aria-current", "page");
    await expect(
      page.getByRole("button", { name: /browse categories/i }),
    ).toBeHidden();
    // Six categories, three across: the tiles are the same width.
    const tiles = side.getByRole("link").filter({ hasNotText: "All parts" });
    await expect(tiles).toHaveCount(6);
    const widths = await tiles.evaluateAll((links) =>
      links.map((link) => Math.round(link.getBoundingClientRect().width)),
    );
    expect(new Set(widths).size, `tile widths ${widths.join(", ")}`).toBe(1);
    await side
      .getByRole("link", { name: "Brakes & Suspension", exact: true })
      .click();
    await expect(page).toHaveURL(/\/marketplace\/brakes-suspension$/);
    // The current category opens to its part types, in place.
    const types = page
      .getByRole("search")
      .getByRole("navigation", { name: "Brakes & Suspension part types" });
    await types.getByRole("link", { name: /coilovers/i }).click();
    await expect(page).toHaveURL(
      /\/marketplace\/brakes-suspension\/coilovers$/,
    );
    // Leaf: the list is still there, with the leaf marked as where you are.
    await expect(
      types.getByRole("link", { name: /coilovers/i }),
    ).toHaveAttribute("aria-current", "page");
    // Search/refine survive on the category route. At this width the page's
    // own field is not drawn: the bar's is the Marketplace's search (PRD
    // 2026-12 N-2), and it keeps the category you are in.
    await expect(
      page.getByRole("main").getByLabel(/search parts/i),
    ).toBeHidden();
    const barSearch = page.getByRole("combobox", { name: "Search parts" });
    await barSearch.fill("coil");
    await barSearch.press("Enter");
    await expect(page).toHaveURL(
      /\/marketplace\/brakes-suspension\/coilovers\?q=coil/,
    );

    // Phones: the left column retires, the sticky row's Categories sheet
    // carries the whole taxonomy.
    await page.setViewportSize(VIEWPORTS.phone);
    await page.goto("/marketplace");
    await expect(
      page.getByRole("navigation", { name: "Browse by category" }),
    ).toBeHidden();
    const browse = page.getByRole("button", { name: /browse categories/i });
    await expect(browse).toBeVisible();
    expect((await browse.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    await browse.click();
    const sheet = page.getByRole("dialog", { name: /browse by category/i });
    await expect(sheet).toBeVisible();
    await expect(
      sheet.getByRole("link", { name: /wheels & tires/i }),
    ).toBeVisible();
    await sheet.getByRole("link", { name: /wheels & tires/i }).click();
    await expect(page).toHaveURL(/\/marketplace\/wheels-tires$/);
    // …and on a category page the sheet unfolds that category's part types.
    await page.getByRole("button", { name: /browse categories/i }).click();
    await expect(
      page
        .getByRole("dialog", { name: /browse by category/i })
        .getByRole("link", { name: /spacers & hardware/i }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
  });

  // ---------- quick commerce ----------

  for (const tier of PHONE_TIERS) {
    test(`marketplace cards: separate Save, no nested interactives @ ${VIEWPORTS[tier].width}`, async ({
      page,
    }) => {
      await page.context().clearCookies();
      await page.setViewportSize(VIEWPORTS[tier]);
      await page.goto(`/marketplace?q=${encodeURIComponent(partTitle)}`);
      await assertNoNestedInteractives(
        page,
        `/marketplace @ ${VIEWPORTS[tier].width}`,
      );
      const card = partCards(page).first();
      await expect(card).toBeVisible();
      // M-5 (2026-09): add-to-cart belongs on the card — it is for the part
      // you already recognised. Buy now does not: deciding to buy happens on
      // the item page. M-14 puts one Like on the card, beside the seller.
      await expect(card.getByRole("button", { name: /^buy now/i })).toHaveCount(
        0,
      );
      const like = card.getByRole("button", { name: /^like /i });
      await expect(like).toHaveCount(1);
      expect((await like.boundingBox())!.height).toBeGreaterThanOrEqual(40);
      const cart = card.getByRole("button", { name: /add to cart/i });
      await expect(cart).toBeVisible();
      expect((await cart.boundingBox())!.height).toBeGreaterThanOrEqual(40);
      const save = card.getByRole("button", { name: /^save /i });
      await expect(save).toBeVisible();
      expect((await save.boundingBox())!.height).toBeGreaterThanOrEqual(40);
      // The photo is a large target for a pointer (hidden from a screen
      // reader): a 4:3 photo two across is about 93px high at 320. The
      // title is the card's one named link to the part.
      expect(
        (await card.getByTestId("partcard-photo").boundingBox())!.height,
      ).toBeGreaterThanOrEqual(80);
      await expect(
        card.getByRole("link", { name: partTitle, exact: true }),
      ).toHaveAttribute("href", /^\/listings\//);
    });
  }

  test("guest: opening a shopping card preserves context and Buy now continues to cart", async ({
    page,
  }) => {
    await page.context().clearCookies();
    await page.goto(`/marketplace?q=${encodeURIComponent(partTitle)}`);
    await partCards(page)
      .first()
      .getByRole("link", { name: partTitle, exact: true })
      .click();
    await expect(page).toHaveURL(/\/listings\/[^?]+\?from=/);
    expect(new URL(page.url()).searchParams.get("from")).toContain(
      "/marketplace?q=",
    );
    await page
      .getByRole("button", { name: /buy now/i })
      .first()
      .click();
    await expect(page).toHaveURL(/\/cart\?buynow=1/);
    await expect(page.getByText(partTitle).first()).toBeVisible();
  });

  test("own listing: the seller sees no purchase controls on their own card", async ({
    page,
  }) => {
    await signIn(page, seller);
    await page.goto(`/marketplace?q=${encodeURIComponent(partTitle)}`);
    const card = partCards(page).first();
    await expect(card).toBeVisible();
    await expect(card.getByRole("button", { name: /buy now/i })).toHaveCount(0);
    await expect(
      card.getByRole("button", { name: /add to cart/i }),
    ).toHaveCount(0);
    await card.getByRole("link", { name: partTitle, exact: true }).click();
    await expect(page).toHaveURL(/\/listings\/[^/?]+(\?|$)/);
    // Proved ready (its title, and the seller's own controls in their place)
    // before a count of nothing is trusted. Only the page's own purchase
    // buttons are asked about; other parts' cards below keep theirs
    // ("Add to cart — …").
    await expect(
      page.getByRole("heading", { level: 1, name: partTitle }),
    ).toBeVisible();
    const rail = page.getByTestId("listing-rail");
    await expect(
      rail.getByRole("link", { name: "Edit listing", exact: true }),
    ).toBeVisible();
    await expect(
      rail.getByRole("button", { name: /^(buy now|add to cart)$/i }),
    ).toHaveCount(0);
    await expect(page.getByTestId("buy-bar")).toHaveCount(0);
  });

  test.afterAll(async () => {
    await cleanupE2eUsers();
  });
});

// Pictures of Home's wall for review (Tuner 5.2b), kept with the run in
// test-results/design/home-wall/ (uploaded in the part's e2e-part artifact)
// and attached to the test. Not compared. A seller lists parts that fit in
// different ways: stated for a 2018 BMW 330i, off the seller's own 330i, stated
// for a 2019 Toyota Supra and for a car with a very long name, and parts for
// no car. Three members look at them: one with no car, one with the 330i, and
// one with all three cars, the Supra with no photo. Photos are wide (4:3)
// and square.
//
// Dark is the theme cookie (`ls-theme=night`), and each picture waits for the
// page to say it is dark. Each state is its own step, and a state that fails
// does not stop the rest: the failures are reported together at the end.
test("home wall pictures: every state, at 390 and 1440, light and dark (5.2b)", async ({
  browser,
}, testInfo) => {
  test.setTimeout(900_000);
  const admin = fixtureAdmin();
  const failures: string[] = [];
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  const storage = process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, "");
  const wallStamp = Date.now();
  const password = "home-wall-fixture-password-only";
  const made = {
    users: [] as string[],
    files: [] as [string, string][],
    makes: [] as number[],
    models: [] as number[],
  };
  const upload = async (
    bucket: string,
    path: string,
    file: string,
    square = false,
  ) => {
    const { default: sharp } = await import("sharp");
    const bytes = await sharp(`public/seed/${file}`)
      .resize(square ? 900 : 1200, 900, { fit: "cover" })
      .jpeg()
      .toBuffer();
    const done = await admin.storage
      .from(bucket)
      .upload(path, bytes, { contentType: "image/jpeg", upsert: true });
    if (done.error) throw done.error;
    made.files.push([bucket, path]);
    return `${storage}/storage/v1/object/public/${bucket}/${path}`;
  };
  const identity = async (make: string, model: string) => {
    const knownMake = await admin
      .from("catalog_makes")
      .select("id")
      .eq("name", make)
      .maybeSingle()
      .throwOnError();
    const makeId =
      knownMake.data?.id ??
      (
        await admin
          .from("catalog_makes")
          .insert({ name: make })
          .select("id")
          .single()
          .throwOnError()
      ).data.id;
    if (!knownMake.data) made.makes.push(makeId);
    const knownModel = await admin
      .from("catalog_models")
      .select("id")
      .eq("make_id", makeId)
      .eq("name", model)
      .maybeSingle()
      .throwOnError();
    const modelId =
      knownModel.data?.id ??
      (
        await admin
          .from("catalog_models")
          .insert({ make_id: makeId, name: model })
          .select("id")
          .single()
          .throwOnError()
      ).data.id;
    if (!knownModel.data) made.models.push(modelId);
    return { make, model, catalog_make_id: makeId, catalog_model_id: modelId };
  };
  const member = async (role: string) => {
    const email = `home-wall-${role}-${wallStamp}@example.test`;
    const created = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (created.error) throw created.error;
    const id = created.data.user.id;
    made.users.push(id);
    await admin
      .from("profiles")
      .update({
        username: `wall${role}${wallStamp}`,
        display_name: `Wall ${role}`,
      })
      .eq("id", id)
      .throwOnError();
    return { id, email };
  };
  const car = async (
    owner: string,
    slug: string,
    who: {
      make: string;
      model: string;
      catalog_make_id: number;
      catalog_model_id: number;
    },
    year: number,
    photo: string | null,
    isPublic = false,
  ) => {
    const row = await admin
      .from("cars")
      .insert({ owner_id: owner, slug, ...who, year, is_public: isPublic })
      .select("id")
      .single()
      .throwOnError();
    if (photo) {
      const url = await upload(
        "car-images",
        `${owner}/${row.data.id}/0.jpg`,
        photo,
      );
      await admin
        .from("car_images")
        .insert({
          car_id: row.data.id,
          position: 0,
          url,
          alt: `The ${who.model}`,
        })
        .throwOnError();
      await admin
        .from("cars")
        .update({ cover_image_url: url })
        .eq("id", row.data.id)
        .throwOnError();
    }
    return row.data.id;
  };

  try {
    const bmw = await identity("BMW", "330i");
    const supra = await identity("Toyota", "Supra");
    const alfa = await identity(
      "Alfa Romeo",
      "Giulia Quadrifoglio Verde Carbon Ceramic Edition",
    );
    const seller = await member("seller");
    const none = await member("none");
    const one = await member("one");
    const three = await member("three");
    const source = await car(
      seller.id,
      `wall-source-${wallStamp}`,
      bmw,
      2018,
      "golf-r-2.jpg",
      true,
    );
    await car(one.id, `wall-one-bmw-${wallStamp}`, bmw, 2018, "golf-r-1.jpg");
    const slugs = {
      bmw: `wall-bmw-${wallStamp}`,
      supra: `wall-supra-${wallStamp}`,
      alfa: `wall-alfa-${wallStamp}`,
    };
    const mainCar = await car(three.id, slugs.bmw, bmw, 2018, "golf-r-1.jpg");
    await car(three.id, slugs.supra, supra, 2019, null);
    await car(three.id, slugs.alfa, alfa, 2019, "mr2-1.jpg");
    await admin
      .from("profiles")
      .update({ main_car_id: mainCar })
      .eq("id", three.id)
      .throwOnError();

    // Parts, newest last: what fits comes first on the wall whatever its age.
    type Spec = {
      title: string;
      category: string;
      subcategory?: string;
      fits?: typeof bmw;
      offCar?: boolean;
      photo?: string;
      square?: boolean;
      price: number;
    };
    const specs: Spec[] = [
      {
        title: "Coilover kit, adjustable damping",
        category: "brakes-suspension",
        fits: bmw,
        photo: "part-wheels.jpg",
        price: 89000,
      },
      {
        title: "Stainless cat-back exhaust",
        category: "performance",
        subcategory: "exhaust",
        fits: bmw,
        photo: "part-exhaust.jpg",
        square: true,
        price: 64000,
      },
      {
        title: "Cold air intake with heat shield",
        category: "performance",
        subcategory: "intake",
        fits: bmw,
        price: 21000,
      },
      {
        title: "18-inch forged wheels, set of four",
        category: "wheels-tires",
        subcategory: "wheels",
        fits: bmw,
        photo: "part-wheels-upright.jpg",
        price: 120000,
      },
      {
        title: "Front lip, carbon",
        category: "exterior-body",
        offCar: true,
        photo: "golf-r-3.jpg",
        price: 35000,
      },
      {
        title: "Short shifter",
        category: "interior-lighting",
        offCar: true,
        price: 18000,
      },
      {
        title: "Downpipe, catless",
        category: "performance",
        subcategory: "exhaust",
        offCar: true,
        photo: "part-exhaust.jpg",
        price: 42000,
      },
      {
        title: "Big brake kit, six-piston front",
        category: "brakes-suspension",
        fits: supra,
        photo: "golf-r-4.jpg",
        price: 210000,
      },
      {
        title: "Intercooler, front mount",
        category: "performance",
        subcategory: "intercoolers",
        fits: supra,
        price: 55000,
      },
      {
        title: "Bucket seats, pair",
        category: "interior-lighting",
        fits: alfa,
        photo: "mr2-2.jpg",
        square: true,
        price: 99000,
      },
      {
        title: "Roof rack bars",
        category: "exterior-body",
        photo: "mr2-3.jpg",
        price: 15000,
      },
      {
        title: "Floor mats, all weather",
        category: "interior-lighting",
        price: 6000,
      },
      { title: "Tow strap, red", category: "exterior-body", price: 2500 },
      {
        title: "Wheel spacers, 15mm",
        category: "wheels-tires",
        subcategory: "wheels",
        photo: "part-wheels.jpg",
        square: true,
        price: 9000,
      },
      { title: "Oil catch can", category: "engine", price: 12000 },
      {
        title: "Steering wheel, suede",
        category: "interior-lighting",
        photo: "golf-r-5.jpg",
        price: 45000,
      },
    ];
    for (const spec of specs) {
      const part = await admin
        .from("listings")
        .insert({
          seller_id: seller.id,
          title: spec.title,
          category: spec.category,
          subcategory: spec.subcategory ?? null,
          condition: "used",
          price_cents: spec.price,
          shipping_cents: 1500,
          shipping_mode: "flat",
          allows_collection: false,
          location: "Leeds",
          source_car_id: spec.offCar ? source : null,
          status: "active",
          currency: "USD",
        })
        .select("id")
        .single()
        .throwOnError();
      if (spec.fits)
        await admin
          .from("listing_fitments")
          .insert({
            listing_id: part.data.id,
            make: spec.fits.make,
            model: spec.fits.model,
            year_start: 2015,
            year_end: 2021,
          })
          .throwOnError();
      if (spec.photo) {
        const url = await upload(
          "listing-images",
          `${seller.id}/wall-${wallStamp}-${part.data.id}.jpg`,
          spec.photo,
          spec.square,
        );
        await admin
          .from("listing_images")
          .insert({
            listing_id: part.data.id,
            position: 0,
            url,
            alt: spec.title,
            width: spec.square ? 900 : 1200,
            height: 900,
          })
          .throwOnError();
      }
    }

    // One sign-in per member, kept for every picture of theirs.
    const signedIn: Record<
      string,
      Awaited<ReturnType<BrowserContext["storageState"]>>
    > = {};
    for (const who of [none, one, three]) {
      const context = await browser.newContext({ baseURL });
      const page = await context.newPage();
      await page.goto("/login");
      await page.getByLabel(/email/i).fill(who.email);
      await page.getByLabel(/^password$/i).fill(password);
      await page.getByRole("button", { name: /log in|sign in/i }).click();
      await expect(page).not.toHaveURL(/\/login/);
      signedIn[who.id] = await context.storageState();
      await context.close();
    }

    // bandPhotos, cardPhotos: how many photos must have loaded in the band and on the cards.
    type Shot = {
      name: string;
      who: string;
      path: string;
      check?: RegExp;
      scrolled?: boolean;
      menu?: boolean;
      end?: boolean;
      bandPhotos?: number;
      cardPhotos?: number;
    };
    const picture = async (shot: Shot) => {
      for (const theme of ["light", "dark"] as const) {
        for (const width of [390, 1440]) {
          const context = await browser.newContext({
            baseURL,
            viewport: { width, height: 900 },
            storageState: signedIn[shot.who],
          });
          try {
            if (theme === "dark")
              await context.addCookies([
                { name: "ls-theme", value: "night", url: baseURL },
              ]);
            const page = await context.newPage();
            await page.goto(shot.path);
            await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
            if (shot.check)
              await expect(page.getByRole("heading", { level: 1 })).toHaveText(
                shot.check,
              );
            // Clear sits beside the heading, never in its name.
            await expect(
              page.getByRole("heading", { level: 1 }),
            ).not.toContainText("Clear");
            // Sellers to follow: one row each, Follow at its right end (not stacked under the name).
            if (shot.name === "following-nobody-followed") {
              const sellers = page.getByRole("region", {
                name: "Sellers to follow",
              });
              const follows = sellers.getByRole("button", { name: /^follow/i });
              const count = await follows.count();
              if (count > 0) {
                const box = await sellers.boundingBox();
                for (let i = 0; i < count; i += 1) {
                  const follow = await follows.nth(i).boundingBox();
                  expect(
                    follow!.x,
                    "Follow is at the row's right end",
                  ).toBeGreaterThan(box!.x + box!.width / 2);
                }
                expect(
                  box!.height / count,
                  "one row to a seller",
                ).toBeLessThanOrEqual(96 + 48);
              }
            }
            // On a phone the kinds row starts where the page does, 16px in.
            if (width < 768 && !shot.scrolled) {
              const start = await page
                .getByRole("group", { name: "What kind of part" })
                .getByRole("link")
                .first()
                .evaluate((el) => el.getBoundingClientRect().left);
              expect(
                Math.round(start),
                "the kinds row starts at the page's edge",
              ).toBe(16);
            }
            // The sentence's size: one size that wraps (Tuner's Home), 30px
            // on a phone, and wide growing with the window from 44px to 66px
            // (4.3 of every 100px).
            const size = await page
              .getByRole("heading", { level: 1 })
              .evaluate((h1) => ({ font: parseFloat(getComputedStyle(h1).fontSize), window: window.innerWidth }));
            if (width <= 900) expect(size.font, "the sentence's size").toBe(30);
            else expect(size.font, "the sentence's size").toBeCloseTo(Math.min(66, Math.max(44, size.window * 0.043)), 0);
            if (theme === "dark")
              await expect(page.locator("html")).toHaveAttribute(
                "data-theme",
                "dark",
              );
            else
              await expect(page.locator("html")).not.toHaveAttribute(
                "data-theme",
                "dark",
              );
            if (shot.end)
              await expect(
                page.getByText("That is everything", { exact: false }),
              ).toBeVisible();
            // The photos drawn before the picture is taken, each checked
            // inside its own piece: the band's car photos, and the cards'.
            const loaded = async (
              scope: Locator,
              least: number,
              what: string,
            ) => {
              const sizes = await scope.locator("img").evaluateAll((imgs) =>
                Promise.all(
                  imgs.map((img) =>
                    Promise.race([
                      (img as HTMLImageElement).decode().then(
                        () => (img as HTMLImageElement).naturalWidth,
                        () => 0,
                      ),
                      new Promise<number>((done) =>
                        setTimeout(() => done(0), 10_000),
                      ),
                    ]),
                  ),
                ),
              );
              expect(
                sizes.filter((w) => w > 0).length,
                `${what} photos loaded`,
              ).toBeGreaterThanOrEqual(least);
            };
            // Photos load as they come near the screen: pass down the page and back first.
            await page.evaluate(async () => {
              for (
                let y = 0;
                y < document.documentElement.scrollHeight;
                y += 600
              ) {
                window.scrollTo(0, y);
                await new Promise((done) => setTimeout(done, 120));
              }
              window.scrollTo(0, 0);
            });
            if (shot.bandPhotos)
              await loaded(
                page.getByRole("group", { name: "Whose parts to show" }),
                shot.bandPhotos,
                "the band's car",
              );
            if (shot.cardPhotos)
              await loaded(
                page.getByRole("list", { name: "Parts for sale" }),
                shot.cardPhotos,
                "the cards'",
              );
            const file = `test-results/design/home-wall/${shot.name}-${width}-${theme}.png`;
            if (shot.scrolled) {
              // Far enough that the band has gone and the kinds bar holds at the top, with whose at its start.
              await page.mouse.wheel(0, 700);
              const whose = page.getByRole("button", { name: /whose parts/i });
              await expect(whose).toBeVisible();
              // The bar holds at the top bar's foot: its kinds row starts within its 8px padding of it.
              const foot = await page
                .getByRole("banner")
                .evaluate((el) => el.getBoundingClientRect().bottom);
              await expect
                .poll(
                  () =>
                    page
                      .getByRole("group", { name: "What kind of part" })
                      .evaluate(
                        (el, under) => el.getBoundingClientRect().top - under,
                        foot,
                      ),
                  {
                    message: "the kinds bar holds under the top bar",
                  },
                )
                .toBeGreaterThanOrEqual(0);
              const gap = await page
                .getByRole("group", { name: "What kind of part" })
                .evaluate((el) => el.getBoundingClientRect().top);
              expect(
                gap - foot,
                "the kinds bar holds under the top bar",
              ).toBeLessThanOrEqual(12);
              if (shot.menu) {
                await whose.click();
                await expect(
                  page.getByRole("menu", { name: /whose parts/i }),
                ).toBeVisible();
                // Two of the three cars have a photo.
                await loaded(
                  page.getByRole("menu", { name: /whose parts/i }),
                  2,
                  "the menu's car",
                );
              }
              await page.screenshot({ path: file, animations: "disabled" });
            } else {
              const walls = await page
                .getByRole("list", { name: "Parts for sale" })
                .count();
              // The wall as a member sees it, before any picture is taken.
              if (walls)
                await expectWallInPlace(
                  page,
                  `${shot.name} at ${width}, ${theme}, in the window`,
                );
              // The whole page in one picture: the window made as tall as the
              // page, so the page's own scripts run at that size before it is
              // taken. (A full-page capture lays the page out again at the
              // taller size without running them, and caught tiles placed
              // for the window in places worked out for another layout.)
              const tall = await page.evaluate(
                () => document.documentElement.scrollHeight,
              );
              await page.setViewportSize({
                width,
                height: Math.max(900, tall),
              });
              if (walls)
                await expectWallInPlace(
                  page,
                  `${shot.name} at ${width}, ${theme}, the whole page`,
                );
              await page.screenshot({ path: file, animations: "disabled" });
            }
            await testInfo.attach(
              `home wall, ${shot.name}, ${width}px, ${theme}`,
              { path: file, contentType: "image/png" },
            );
          } catch (error) {
            failures.push(
              `${shot.name} at ${width}px, ${theme}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`,
            );
          } finally {
            await context.close();
          }
        }
      }
    };
    const shots: Shot[] = [
      {
        name: "no-cars",
        who: none.id,
        path: "/home",
        check: /Parts for sale for modified cars/,
        cardPhotos: 4,
      },
      {
        name: "one-car",
        who: one.id,
        path: "/home",
        check: /Parts for sale for modified cars/,
        bandPhotos: 1,
        cardPhotos: 4,
      },
      {
        name: "three-cars",
        who: three.id,
        path: "/home",
        check: /Parts for sale for modified cars/,
        bandPhotos: 2,
        cardPhotos: 4,
      },
      {
        name: "car-with-no-photo-chosen",
        who: three.id,
        path: `/home?whose=car:${slugs.supra}`,
        check: /for your 2019 Toyota Supra/,
        bandPhotos: 2,
        cardPhotos: 1,
      },
      {
        name: "very-long-name-chosen",
        who: three.id,
        path: `/home?whose=car:${slugs.alfa}`,
        check: /Giulia Quadrifoglio Verde Carbon Ceramic Edition/,
      },
      {
        name: "one-car-chosen",
        who: three.id,
        path: `/home?whose=car:${slugs.bmw}`,
        check: /for your 2018 BMW 330i/,
        bandPhotos: 2,
        cardPhotos: 2,
      },
      {
        name: "category-chosen",
        who: three.id,
        path: "/home?cat=performance",
        check: /Performance parts for sale/,
      },
      {
        name: "subcategory-chosen",
        who: three.id,
        path: "/home?cat=performance&sub=exhaust",
        check: /^Parts in Exhaust & Downpipes for sale$/,
      },
      {
        name: "following-nobody-followed",
        who: three.id,
        path: "/home?whose=following",
        check: /You follow no one yet/,
      },
      {
        name: "end-of-the-wall",
        who: three.id,
        path: `/home?whose=car:${slugs.bmw}&cat=performance`,
        end: true,
      },
      {
        name: "scrolled-kinds-bar-holds",
        who: three.id,
        path: "/home",
        scrolled: true,
      },
      {
        name: "whose-menu-open",
        who: three.id,
        path: "/home",
        scrolled: true,
        menu: true,
      },
    ];
    for (const shot of shots) await test.step(shot.name, () => picture(shot));

    // Mid-glide (5.2c): from Performance back to every part. The parts that stay
    // glide to their new places and the new ones rise after them. Read straight
    // after the tap, then held at 100, 200 and 300ms into the movement for the
    // pictures (a picture takes longer than the movement's steps, so it is held).
    await test.step("mid-glide", async () => {
      for (const width of [390, 1440]) {
        const context = await browser.newContext({
          baseURL,
          viewport: { width, height: 900 },
          storageState: signedIn[three.id],
          // The suite runs with reduced movement (playwright.config.ts), under
          // which the wall rightly does not move: this step needs it on.
          reducedMotion: "no-preference",
        });
        try {
          const page = await context.newPage();
          await page.goto("/home?cat=performance");
          const wall = page.getByRole("list", { name: "Parts for sale" });
          await expect(wall.getByRole("listitem").first()).toBeVisible();
          await page.waitForLoadState("load");
          await live(page);
          await expectWallInPlace(page, `before the tap at ${width}`);
          const keys = () =>
            wall.evaluate((list) =>
              Array.from(list.children)
                .map((tile) => tile.getAttribute("data-key"))
                .join(","),
            );
          const before = await keys();
          const kinds = page.getByRole("group", { name: "What kind of part" });
          // Marked, to tell afterwards whether the tap drew Home's page afresh.
          await kinds.evaluate((group) => {
            (group as unknown as { __before: boolean }).__before = true;
          });
          await kinds.getByRole("link", { name: /Performance/ }).click();
          // The new wall is drawn: hold every movement on it where it is.
          const moving = await page.waitForFunction(
            (was) => {
              const list = document.querySelector(
                '[aria-label="Parts for sale"]',
              );
              const now = Array.from(list?.children ?? [])
                .map((tile) => tile.getAttribute("data-key"))
                .join(",");
              if (!list || now === was) return null;
              let glide = 0;
              let rise = 0;
              for (const tile of Array.from(list.children)) {
                for (const run of tile.getAnimations()) {
                  run.pause();
                  const frames = (run.effect as KeyframeEffect).getKeyframes();
                  if (frames.some((frame) => "opacity" in frame)) rise += 1;
                  else if (frames.some((frame) => "translate" in frame))
                    glide += 1;
                }
              }
              return { glide, rise };
            },
            before,
            { polling: "raf" },
          );
          const { glide, rise } = (await moving.jsonValue())!;
          const afresh = await kinds.evaluate(
            (group) => !(group as unknown as { __before?: boolean }).__before,
          );
          console.log(
            `[glide] at ${width}: ${glide} glide, ${rise} rise; the page was ${afresh ? "drawn afresh" : "kept"} by the tap`,
          );
          expect(
            glide,
            "parts that stay glide to their new places",
          ).toBeGreaterThan(0);
          expect(rise, "parts new to the wall rise").toBeGreaterThan(0);
          const pictures: Buffer[] = [];
          for (const at of [100, 200, 300]) {
            await wall.evaluate((list, time) => {
              for (const tile of Array.from(list.children))
                for (const run of tile.getAnimations()) run.currentTime = time;
            }, at);
            pictures.push(
              await page.screenshot({
                path: `test-results/design/home-wall/mid-glide-${at}ms-${width}.png`,
              }),
            );
          }
          expect(
            pictures[0].equals(pictures[1]) || pictures[1].equals(pictures[2]),
            "the pictures at 100, 200 and 300ms differ",
          ).toBe(false);
          // Let it finish: the wall comes to rest in its columns.
          await wall.evaluate((list) => {
            for (const tile of Array.from(list.children))
              for (const run of tile.getAnimations()) run.finish();
          });
          await expectWallInPlace(page, `after the glide at ${width}`);
        } catch (error) {
          failures.push(
            `mid-glide at ${width}px: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`,
          );
        } finally {
          await context.close();
        }
      }
    });
  } catch (error) {
    failures.push(
      `the wall's data couldn't be made: ${error instanceof Error ? error.message : String(error)}`,
    );
  } finally {
    for (const id of made.users) {
      await admin.from("listings").delete().eq("seller_id", id);
      await admin.from("profiles").update({ main_car_id: null }).eq("id", id);
      await admin.from("cars").delete().eq("owner_id", id);
      await admin.auth.admin.deleteUser(id);
    }
    for (const [bucket, path] of made.files)
      await admin.storage.from(bucket).remove([path]);
    if (made.models.length)
      await admin.from("catalog_models").delete().in("id", made.models);
    if (made.makes.length)
      await admin.from("catalog_makes").delete().in("id", made.makes);
  }
  expect(failures, "every state's pictures").toEqual([]);
});

// Home's wall as it is used (5.2b): a second tap builds on the first while
// the first is still loading, and Back from a part puts the member where
// they were, with a Save made on the part's own page showing on return.
test("home wall: taps build on each other, and Back from a part keeps your place (5.2b)", async ({
  browser,
}, testInfo) => {
  test.setTimeout(300_000);
  const admin = fixtureAdmin();
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  const stamp = Date.now();
  const password = "home-wall-back-fixture-password-only";
  const made = {
    users: [] as string[],
    make: null as number | null,
    model: null as number | null,
  };
  const member = async (role: string) => {
    const email = `home-back-${role}-${stamp}@example.test`;
    const created = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (created.error) throw created.error;
    made.users.push(created.data.user.id);
    await admin
      .from("profiles")
      .update({ username: `back${role}${stamp}`, display_name: `Back ${role}` })
      .eq("id", created.data.user.id)
      .throwOnError();
    return { id: created.data.user.id, email };
  };
  try {
    const make = (
      await admin
        .from("catalog_makes")
        .insert({ name: `Backmake ${stamp}` })
        .select("id")
        .single()
        .throwOnError()
    ).data.id;
    made.make = make;
    const model = (
      await admin
        .from("catalog_models")
        .insert({ make_id: make, name: `Backmodel ${stamp}` })
        .select("id")
        .single()
        .throwOnError()
    ).data.id;
    made.model = model;
    const seller = await member("seller");
    const buyer = await member("buyer");
    const slug = `back-car-${stamp}`;
    await admin
      .from("cars")
      .insert({
        owner_id: buyer.id,
        slug,
        make: `Backmake ${stamp}`,
        model: `Backmodel ${stamp}`,
        catalog_make_id: make,
        catalog_model_id: model,
        year: 2018,
        is_public: false,
      })
      .throwOnError();
    // One part, older than the thirty, in each other kind the steps press: a
    // kind with none is dimmed (H-15).
    await admin
      .from("listings")
      .insert(
        ["exterior-body", "interior-lighting"].map((category) => ({
          seller_id: seller.id,
          title: `Back ${category} ${stamp}`,
          category,
          condition: "used",
          price_cents: 10000,
          shipping_cents: 1500,
          shipping_mode: "flat",
          allows_collection: false,
          location: "Leeds",
          status: "active",
          currency: "USD",
        })),
      )
      .throwOnError();
    // Thirty parts, the newest on the site: four fit the car, all in Engine.
    for (let i = 0; i < 30; i += 1) {
      const part = await admin
        .from("listings")
        .insert({
          seller_id: seller.id,
          title: `Back part ${i} ${stamp}`,
          category: "engine",
          condition: "used",
          price_cents: 10000 + i,
          shipping_cents: 1500,
          shipping_mode: "flat",
          allows_collection: false,
          location: "Leeds",
          status: "active",
          currency: "USD",
        })
        .select("id")
        .single()
        .throwOnError();
      if (i < 4) {
        await admin
          .from("listing_fitments")
          .insert({
            listing_id: part.data.id,
            make: `Backmake ${stamp}`,
            model: `Backmodel ${stamp}`,
            year_start: 2015,
            year_end: 2021,
          })
          .throwOnError();
      }
    }

    const context: BrowserContext = await browser.newContext({
      baseURL,
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();
    await page.goto("/login");
    await page.getByLabel(/email/i).fill(buyer.email);
    await page.getByLabel(/^password$/i).fill(password);
    await page.getByRole("button", { name: /log in|sign in/i }).click();
    await expect(page).not.toHaveURL(/\/login/);

    await test.step("a second tap builds on the first while the first is still loading", async () => {
      await page.goto("/home");
      await live(page);
      const carName = `2018 Backmake ${stamp} Backmodel ${stamp}`;
      // Hold the server's answer to the first tap until the second is made.
      let release: () => void = () => {};
      const held = new Promise<void>((done) => (release = done));
      const firstTap = (url: URL) =>
        url.pathname === "/home" &&
        (url.searchParams.get("whose") ?? "").startsWith("car:") &&
        !url.searchParams.has("cat");
      await page.route(firstTap, async (route) => {
        const headers = route.request().headers();
        if (headers["rsc"] && !headers["next-router-prefetch"]) await held;
        await route.continue().catch(() => {});
      });
      const band = page.getByRole("group", { name: "Whose parts to show" });
      await band.getByRole("link", { name: carName }).click();
      await expect(
        band.getByRole("link", { name: carName }),
        "the car is chosen at once",
      ).toHaveAttribute("aria-current", "true");
      // The heading keeps its words until the server has answered the last
      // tap: it changes once, never to the wanted words first (round 9).
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        "Parts for sale for modified cars",
      );
      const kinds = page.getByRole("group", { name: "What kind of part" });
      await kinds.getByRole("link", { name: "Engine" }).click();
      await expect(
        kinds.getByRole("link", { name: "Engine" }),
      ).toHaveAttribute("aria-current", "true");
      await expect(
        band.getByRole("link", { name: carName }),
        "the car stays chosen",
      ).toHaveAttribute("aria-current", "true");
      release();
      await expect(page).toHaveURL(
        (url) =>
          url.searchParams.get("whose") === `car:${slug}` &&
          url.searchParams.get("cat") === "engine",
      );
      await expect(page.getByRole("heading", { level: 1 })).toContainText(
        "Engine",
      );
      await expect(page.getByRole("heading", { level: 1 })).toContainText(
        carName,
      );
      await page.unroute(firstTap);
    });

    await test.step("with reduced movement, a tap draws the new wall without moving anything (5.2c)", async () => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/home");
      await live(page);
      const wall = page.getByRole("list", { name: "Parts for sale" });
      await expect(wall.getByRole("listitem").first()).toBeVisible();
      await page
        .getByRole("group", { name: "What kind of part" })
        .getByRole("link", { name: "Engine" })
        .click();
      await expect(page).toHaveURL(/cat=engine/);
      await expect(page.getByRole("heading", { level: 1 })).toContainText(
        "Engine",
      );
      await expect(wall.getByRole("listitem").first()).toBeVisible();
      expect(
        await wall.evaluate((el) => el.getAnimations({ subtree: true }).length),
        "nothing on the wall moves",
      ).toBe(0);
      await page.emulateMedia({ reducedMotion: null });
    });

    await test.step("the wall is in columns: four beside the open menu at 1440, Tab in rank order, a second page moves nothing (5.2c)", async () => {
      await page.goto("/home");
      const wall = page.getByRole("list", { name: "Parts for sale" });
      const tiles = wall.getByRole("listitem");
      await expect(tiles).toHaveCount(24);
      const lefts = await tiles.evaluateAll(
        (els) =>
          new Set(els.map((el) => Math.round(el.getBoundingClientRect().left)))
            .size,
      );
      expect(lefts, "four columns beside the side menu at 1440").toBe(4);
      const resting = await expectWallInPlace(page, "at 1440 once settled");
      // Marked, to tell later whether the wall was drawn again from scratch.
      await wall.evaluate((list) => {
        (list as unknown as { __first: boolean }).__first = true;
        (list.firstElementChild as unknown as { __first: boolean }).__first =
          true;
      });
      // Where the first page sits, measured before anything can load the second
      // (the Tab walk below scrolls far enough to load it on its own).
      const where = () =>
        tiles.evaluateAll((els) =>
          els.slice(0, 24).map((el) => {
            const box = el.getBoundingClientRect();
            return [Math.round(box.left), Math.round(box.top + window.scrollY)];
          }),
        );
      const before = await where();
      // Tab goes through the cards in the order they are ranked, across the columns.
      await tiles.first().getByRole("link").last().focus();
      const stops: number[] = [];
      for (let i = 0; i < 40; i += 1) {
        stops.push(
          await page.evaluate(() => {
            const tile = document.activeElement?.closest(
              '[aria-label="Parts for sale"] > li',
            );
            return tile?.parentElement
              ? Array.from(tile.parentElement.children).indexOf(tile)
              : -1;
          }),
        );
        await page.keyboard.press("Tab");
      }
      const inWall = stops.filter((at) => at >= 0);
      expect(new Set(inWall).size, "Tab reaches several cards").toBeGreaterThan(
        6,
      );
      expect(inWall, "Tab follows the rank").toEqual(
        [...inWall].sort((a, b) => a - b),
      );
      // A second page starts from the columns' feet: nothing already placed moves.
      await expect
        .poll(async () => {
          await page.evaluate(() =>
            window.scrollTo(0, document.documentElement.scrollHeight),
          );
          return tiles.count();
        })
        .toBeGreaterThan(24);
      expect(
        await where(),
        "the first page's parts stay where they were",
      ).toEqual(before);
      // The same wall and the same first tile: the second page was added to
      // it, never drawn again (a member keeps their place).
      expect(
        await wall.evaluate((list) => ({
          list: Boolean((list as unknown as { __first?: boolean }).__first),
          tile: Boolean(
            (list.firstElementChild as unknown as { __first?: boolean })
              ?.__first,
          ),
        })),
        "the wall is the one first drawn",
      ).toEqual({ list: true, tile: true });
      // A narrower window (the side menu folds below 1181px), then back.
      await page.setViewportSize({ width: 1100, height: 900 });
      await expectWallInPlace(page, "after the window narrows to 1100");
      await page.setViewportSize({ width: 1440, height: 900 });
      // Once the side menu has opened, the list is back where it rests (1128
      // wide from x=272), and the tiles with it.
      const back = await expectWallInPlace(page, "after the window widens to 1440 again");
      expect(Math.abs(back.left - resting.left), `the list starts at ${resting.left} again, not ${back.left}`).toBeLessThanOrEqual(1);
      expect(Math.abs(back.width - resting.width), `the list is ${resting.width} wide again, not ${back.width}`).toBeLessThanOrEqual(1);
    });

    await test.step("Back from a part on the second page returns to it, saved", async () => {
      await page.goto("/home");
      const wall = page.getByRole("list", { name: "Parts for sale" });
      await expect(wall.getByRole("listitem")).toHaveCount(24);
      await page
        .getByRole("button", { name: "Show more" })
        .scrollIntoViewIfNeeded();
      await expect
        .poll(() => wall.getByRole("listitem").count())
        .toBeGreaterThan(26);
      const target = wall.getByRole("listitem").nth(26);
      const title = (
        (await target.getByRole("heading").textContent()) ?? ""
      ).trim();
      expect(title).toMatch(new RegExp(`Back part \\d+ ${stamp}`));
      await target.scrollIntoViewIfNeeded();
      // The place left is where the page is at the click. The page can
      // still move after the tap while the part's page loads (on one CI run
      // Home slid 38px, from 1630 to 1592, before the part came); the wall
      // keeps the place at the tap, so Back returns there.
      await page.evaluate(() =>
        document.addEventListener(
          "click",
          () => sessionStorage.setItem("e2e-left-at", String(window.scrollY)),
          { capture: true, once: true },
        ),
      );
      await target.getByRole("link", { name: title }).click();
      await expect(page).toHaveURL(/\/listings\//);
      const left = Number(
        await page.evaluate(() => sessionStorage.getItem("e2e-left-at")),
      );
      expect(left, "the place left is read at the click").toBeGreaterThan(0);
      await page
        .getByRole("button", { name: `Save ${title}`, exact: true })
        .click();
      await expect(
        page.getByRole("button", { name: `Unsave ${title}`, exact: true }),
      ).toHaveAttribute("aria-pressed", "true");
      await page.goBack();
      await expect(page).toHaveURL(/\/home$/);
      const back = page
        .getByRole("list", { name: "Parts for sale" })
        .getByRole("listitem")
        .filter({ hasText: title });
      await expect(
        back.getByRole("link", { name: title }),
        "the part is on screen again",
      ).toBeInViewport();
      // Read once, the moment the part is on screen: no polling, so a page
      // gliding into place (scroll-behavior: smooth) can't pass by arriving.
      const landed = await page.evaluate(() => window.scrollY);
      expect(Math.abs(landed - left), `Back lands on the saved place, ${left}, not ${landed}`).toBeLessThanOrEqual(2);
      // …and stays there: nothing carries it on afterwards.
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => window.scrollY), "the page has not moved since it landed").toBe(landed);
      await expect(
        back.getByRole("button", { name: `Unsave ${title}`, exact: true }),
        "its Save shows as made on its page",
      ).toHaveAttribute("aria-pressed", "true");
    });

    await test.step("Back after a kind chosen from down the wall returns to the part in view, near and far", async () => {
      // A choice takes the page back to Home's top: smoothly from near it,
      // a cut from far down. Neither is where Back returns to; the place is
      // written down before the page moves.
      const settled = () =>
        expect
          // Movement that ends: a loop that never does (a loading shimmer)
          // is not the wall still settling.
          .poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && Number.isFinite(Number(a.effect?.getComputedTiming().endTime))).length), {
            message: "nothing on the page is moving",
          })
          .toBe(0);
      for (const { far, nth } of [
        { far: false, nth: 6 },
        { far: true, nth: 26 },
      ]) {
        await page.goto("/home");
        const wall = page.getByRole("list", { name: "Parts for sale" });
        await expect(wall.getByRole("listitem")).toHaveCount(24);
        if (far) {
          await page.getByRole("button", { name: "Show more" }).scrollIntoViewIfNeeded();
          await expect.poll(() => wall.getByRole("listitem").count()).toBeGreaterThan(nth);
        }
        const target = wall.getByRole("listitem").nth(nth);
        const title = ((await target.getByRole("heading").textContent()) ?? "").trim();
        await target.scrollIntoViewIfNeeded();
        // Measured once nothing moves: the wall rises as Home opens (24px),
        // and a part measured mid-rise stands 24px from where it rests.
        await settled();
        const left = await page.evaluate(() => window.scrollY);
        const top = await target.evaluate((el) => Math.round(el.getBoundingClientRect().top));
        const viewport = page.viewportSize()!.height;
        expect(left > viewport * 1.5, far ? "far down the wall" : "near Home's top").toBe(far);
        await page
          .getByRole("group", { name: "What kind of part" })
          .getByRole("link")
          .nth(1)
          .click();
        await expect(page).toHaveURL(/\/home\?cat=[a-z0-9-]+$/);
        await expect.poll(() => page.evaluate(() => window.scrollY), "the page goes back to Home's top").toBeLessThan(left);
        await page.waitForTimeout(800);
        await page.goBack();
        await expect(page).toHaveURL(/\/home$/);
        const back = wall.getByRole("listitem").filter({ hasText: title });
        await expect(back.getByRole("link", { name: title }), "the part is on screen again").toBeInViewport();
        await settled();
        const landed = await back.evaluate((el) => Math.round(el.getBoundingClientRect().top));
        expect(Math.abs(landed - top), `the part is where it was, ${top}, not ${landed}`).toBeLessThanOrEqual(2);
      }
    });

    await test.step("a kind chosen answers at once with the parts on screen, before the server does (plan: narrows in place)", async () => {
      await page.goto("/home");
      await live(page);
      const wall = page.getByRole("list", { name: "Parts for sale" });
      await expect(wall.getByRole("listitem")).toHaveCount(24);
      // The server's answer is held back until the preview has been seen.
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      const asked = (url: URL) => url.pathname === "/home" && url.searchParams.get("cat") === "engine";
      await page.route(asked, async (route) => {
        await held;
        await route.continue();
      });
      try {
        await page
          .getByRole("group", { name: "What kind of part" })
          .getByRole("link", { name: "Engine", exact: true })
          .click();
        const preview = page.locator("[data-preview]");
        await expect(preview, "the parts Home has show before the server answers").toBeVisible();
        await expect(preview.getByRole("listitem").first()).toBeVisible();
        await expect(preview.getByText(new RegExp(`Back part \\d+ ${stamp}`)).first()).toBeVisible();
        // Not dimmed, and never an ending or a count of its own.
        await expect(page.locator("[data-pending]")).toHaveCount(0);
        await expect(page.getByText(/That is every/)).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Show more" })).toHaveCount(0);
        // Its words, which have no figure, are known at the tap.
        await expect(page.locator("header h1")).toHaveText(/Engine parts/);
      } finally {
        release();
      }
      await expect(page).toHaveURL(/\/home\?cat=engine$/);
      await expect(page.locator("[data-preview]"), "the server's wall takes over").toHaveCount(0);
      await expect(wall.getByRole("listitem").first()).toBeVisible();
      await page.unroute(asked);
    });

    await test.step("a sideways choice before the first is drawn keeps All parts in Back; once drawn, the next sideways choice replaces it (H-18, finding 8)", async () => {
      const settled = () =>
        expect
          .poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && Number.isFinite(Number(a.effect?.getComputedTiming().endTime))).length), {
            message: "nothing on the page is moving",
          })
          .toBe(0);
      await page.goto("/home");
      const wall = page.getByRole("list", { name: "Parts for sale" });
      await expect(wall.getByRole("listitem")).toHaveCount(24);
      await live(page);
      const target = wall.getByRole("listitem").nth(6);
      const title = ((await target.getByRole("heading").textContent()) ?? "").trim();
      await target.scrollIntoViewIfNeeded();
      await settled();
      const top = await target.evaluate((el) => Math.round(el.getBoundingClientRect().top));
      const kinds = page.getByRole("group", { name: "What kind of part" }).getByRole("link");
      // Hold the server's answer to the first kind until after the second is made.
      let release: () => void = () => {};
      const held = new Promise<void>((done) => (release = done));
      const asked: string[] = [];
      await page.route(
        (url) => url.pathname === "/home" && url.searchParams.has("cat"),
        async (route) => {
          const headers = route.request().headers();
          const cat = new URL(route.request().url()).searchParams.get("cat") ?? "";
          if (headers["rsc"] && !headers["next-router-prefetch"]) {
            asked.push(cat);
            if (asked[0] === cat && asked.length === 1) await held;
          }
          await route.continue().catch(() => {});
        }
      );
      await kinds.nth(1).click();
      await expect.poll(() => asked.length, "the first kind is asked for").toBeGreaterThan(0);
      await kinds.nth(2).click();
      await expect(page, "the second kind wins").toHaveURL((url) => url.searchParams.get("cat") === asked.at(-1) && asked.at(-1) !== asked[0]);
      release();
      await page.waitForTimeout(800);
      await expect(page, "the held answer, coming last, changes nothing").toHaveURL((url) => url.searchParams.get("cat") === asked.at(-1));
      await page.unrouteAll({ behavior: "ignoreErrors" });
      // Once drawn, a sideways choice replaces it: Back still goes to All parts.
      await settled();
      await kinds.nth(3).click();
      await expect(page).toHaveURL((url) => url.searchParams.get("cat") !== asked.at(-1) && url.searchParams.has("cat"));
      await settled();
      await page.goBack();
      await expect(page, "one Back reaches All parts").toHaveURL(/\/home$/);
      const back = wall.getByRole("listitem").filter({ hasText: title });
      await expect(back.getByRole("link", { name: title })).toBeInViewport();
      await settled();
      const landed = await back.evaluate((el) => Math.round(el.getBoundingClientRect().top));
      expect(Math.abs(landed - top), `the part is where it was, ${top}, not ${landed}`).toBeLessThanOrEqual(2);
    });

    await test.step("Back and Forward find the wall again without the Navigation API (finding 13)", async () => {
      const older = await context.newPage();
      // A browser with no Navigation API: the wall names the entry itself.
      await older.addInitScript(() => {
        Object.defineProperty(window, "navigation", { value: undefined, configurable: true, writable: true });
      });
      const settled = () =>
        expect
          .poll(() => older.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && Number.isFinite(Number(a.effect?.getComputedTiming().endTime))).length), {
            message: "nothing on the page is moving",
          })
          .toBe(0);
      await older.goto("/home");
      expect(await older.evaluate(() => (window as { navigation?: unknown }).navigation)).toBeUndefined();
      const wall = older.getByRole("list", { name: "Parts for sale" });
      await expect(wall.getByRole("listitem")).toHaveCount(24);
      await older.getByRole("button", { name: "Show more" }).scrollIntoViewIfNeeded();
      await expect.poll(() => wall.getByRole("listitem").count()).toBeGreaterThan(26);
      const loaded = await wall.getByRole("listitem").count();
      const target = wall.getByRole("listitem").nth(26);
      const title = ((await target.getByRole("heading").textContent()) ?? "").trim();
      await target.scrollIntoViewIfNeeded();
      await settled();
      const top = await target.evaluate((el) => Math.round(el.getBoundingClientRect().top));
      for (const round of ["Back", "Back after Forward"]) {
        if (round === "Back") {
          await target.getByRole("link", { name: title }).click();
          await expect(older).toHaveURL(/\/listings\//);
        } else {
          await older.goForward();
          await expect(older).toHaveURL(/\/listings\//);
        }
        await older.goBack();
        await expect(older).toHaveURL(/\/home$/);
        const back = wall.getByRole("listitem").filter({ hasText: title });
        await expect(back.getByRole("link", { name: title }), `${round}: the part is on screen again`).toBeInViewport();
        expect(await wall.getByRole("listitem").count(), `${round}: what was loaded is there`).toBeGreaterThanOrEqual(loaded);
        await settled();
        const landed = await back.evaluate((el) => Math.round(el.getBoundingClientRect().top));
        expect(Math.abs(landed - top), `${round}: the part is where it was, ${top}, not ${landed}`).toBeLessThanOrEqual(2);
      }
      await older.close();
    });

    await test.step("a cold load of the wall shifts the page less than 0.1, at 390 and 1440 (5.2c)", async () => {
      const signedIn = await context.storageState();
      for (const viewport of [
        { width: 390, height: 844 },
        { width: 1440, height: 900 },
      ]) {
        const cold = await browser.newContext({
          baseURL,
          viewport,
          storageState: signedIn,
        });
        await cold.addInitScript(() => {
          const w = window as unknown as { __shift: number };
          w.__shift = 0;
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries() as Array<
              PerformanceEntry & { value: number; hadRecentInput: boolean }
            >) {
              if (!entry.hadRecentInput) w.__shift += entry.value;
            }
          }).observe({ type: "layout-shift", buffered: true });
        });
        const fresh = await cold.newPage();
        await fresh.goto("/home");
        await expect(
          fresh
            .getByRole("list", { name: "Parts for sale" })
            .getByRole("listitem"),
        ).toHaveCount(24);
        await fresh.waitForLoadState("load");
        await fresh.waitForTimeout(1500);
        const shift = await fresh.evaluate(
          () => (window as unknown as { __shift: number }).__shift,
        );
        // Printed so the run's log carries the figure, not only pass or fail.
        console.log(
          `[layout-shift] /home at ${viewport.width}: ${shift.toFixed(4)}`,
        );
        testInfo.annotations.push({
          type: "layout-shift",
          description: `/home at ${viewport.width}: ${shift.toFixed(4)}`,
        });
        expect(
          shift,
          `the page's layout shift at ${viewport.width}`,
        ).toBeLessThan(0.1);
        await cold.close();
      }
    });

    await test.step("a car the catalogue does not know: Fix it in the Garage opens that car", async () => {
      // Not the main car, so the Garage's fallback to the main car can't pass for it.
      const unmatched = await admin
        .from("cars")
        .insert({
          owner_id: buyer.id,
          slug: `${slug}-nomatch`,
          make: `Nomake ${stamp}`,
          model: "Nomodel",
          year: 2001,
          is_public: false,
        })
        .select("id")
        .single()
        .throwOnError();
      try {
        await page.goto(`/home?whose=car:${slug}-nomatch`);
        await expect(
          page.getByText("This car isn't in DRVN's list of cars."),
        ).toBeVisible();
        await page.getByRole("link", { name: "Fix it in the Garage" }).click();
        await expect(page).toHaveURL(
          new RegExp(`/garage\\?car=${unmatched.data!.id}$`),
        );
        await expect(
          page
            .getByRole("group", { name: "Choose a car" })
            .getByRole("link", { name: new RegExp(`Nomake ${stamp}`) }),
          "the Garage opens on that car",
        ).toHaveAttribute("aria-current", "true");
      } finally {
        await admin.from("cars").delete().eq("id", unmatched.data!.id);
      }
    });

    await test.step("with six cars on a short phone, a press on the whose menu's last row reaches it", async () => {
      for (let n = 1; n <= 5; n += 1) {
        await admin
          .from("cars")
          .insert({
            owner_id: buyer.id,
            slug: `${slug}-${n}`,
            make: `Backmake ${stamp}`,
            model: `Backmodel ${stamp}`,
            catalog_make_id: make,
            catalog_model_id: model,
            year: 2010 + n,
            is_public: false,
          })
          .throwOnError();
      }
      await page.setViewportSize({ width: 375, height: 667 });
      await page.goto("/home");
      await expect(
        page
          .getByRole("group", { name: "Whose parts to show" })
          .getByRole("link"),
      ).toHaveCount(8);
      await page.mouse.wheel(0, 700);
      const whose = page.getByRole("button", { name: /whose parts/i });
      await expect(whose).toBeVisible();
      await whose.click();
      const menu = page.getByRole("menu", { name: /whose parts/i });
      await expect(menu).toBeVisible();
      const last = menu.getByRole("menuitemradio").last();
      await expect(last).toHaveText("Following");
      await last.scrollIntoViewIfNeeded();
      // Nothing on the page, the top bar or the phone's bottom bar, is drawn over it.
      await expectPressReaches(last, "the whose menu's last row");
      await last.click();
      await expect(page).toHaveURL(/\/home\?whose=following$/);
    });
    await context.close();
  } finally {
    for (const id of made.users) {
      await admin.from("listings").delete().eq("seller_id", id);
      await admin.from("cars").delete().eq("owner_id", id);
      await admin.auth.admin.deleteUser(id);
    }
    if (made.model)
      await admin.from("catalog_models").delete().eq("id", made.model);
    if (made.make)
      await admin.from("catalog_makes").delete().eq("id", made.make);
  }
});
