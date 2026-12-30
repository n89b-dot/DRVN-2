import { randomUUID } from "node:crypto";

import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { assertIsolatedTestTarget } from "../tests/support/test-target";

/**
 * The movement nobody had seen run (round 9, 25–27), in all three browser
 * engines:
 * - the Marketplace's results dim while a category loads, and the dim goes
 *   once the new list is in, even when it is the same parts;
 * - a part opened from Home grows from its photo where the browser has view
 *   transitions, and Back returns to the same place, with no script error;
 * - in the Garage the car's photo develops once it has landed, and a chosen
 *   tab's panel rises;
 * - with reduce motion on nothing moves, and nothing stays hidden or dim.
 */
assertIsolatedTestTarget({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, projectRef: process.env.E2E_TEST_PROJECT_REF });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const stamp = randomUUID().slice(0, 8);
const title = `Movement ${stamp}`;
const password = "movement-fixture-only";
const people = { seller: "", member: "" };
const emails = { seller: `movement-seller-${stamp}@example.test`, member: `movement-member-${stamp}@example.test` };
const files: string[] = [];
// The member's car, of a make of this test's own: the twelve parts fit it, so
// Home shows them first, in an order no other test's new parts can change
// between leaving the wall and coming Back to it.
const car = { make: `Mv${stamp}`, model: "Testbed", makeId: 0, modelId: 0 };

test.beforeAll(async () => {
  for (const who of ["seller", "member"] as const) {
    const made = await admin.auth.admin.createUser({ email: emails[who], password, email_confirm: true });
    if (made.error) throw made.error;
    people[who] = made.data.user.id;
    await admin
      .from("profiles")
      .update({ username: `move${who}${stamp}`, display_name: `Movement ${who}` })
      .eq("id", people[who])
      .throwOnError();
  }
  // Twelve engine parts, each with a real photo, so a part's photo is on
  // both its card and its page.
  const { default: sharp } = await import("sharp");
  const body = await sharp("public/seed/golf-r-1.jpg").resize(1200, 900, { fit: "cover" }).jpeg().toBuffer();
  const path = `${people.seller}/movement-${stamp}.jpg`;
  const uploaded = await admin.storage.from("listing-images").upload(path, body, { contentType: "image/jpeg", upsert: true });
  if (uploaded.error) throw uploaded.error;
  files.push(path);
  const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, "")}/storage/v1/object/public/listing-images/${path}`;
  const parts = await admin
    .from("listings")
    .insert(
      Array.from({ length: 12 }, (_, i) => ({
        seller_id: people.seller,
        title: `${title} part ${i + 1}`,
        category: "engine",
        subcategory: "internals",
        condition: "used",
        price_cents: 10000 + i * 100,
        shipping_cents: 1200,
        status: "active",
        currency: "USD",
      }))
    )
    .select("id")
    .throwOnError();
  const makeRow = await admin.from("catalog_makes").insert({ name: car.make }).select("id").single().throwOnError();
  car.makeId = makeRow.data.id;
  const modelRow = await admin.from("catalog_models").insert({ make_id: car.makeId, name: car.model }).select("id").single().throwOnError();
  car.modelId = modelRow.data.id;
  await admin
    .from("cars")
    .insert({ owner_id: people.member, slug: `testbed-${stamp}`, make: car.make, model: car.model, catalog_make_id: car.makeId, catalog_model_id: car.modelId, year: 2020, is_public: false })
    .throwOnError();
  await admin
    .from("listing_fitments")
    .insert((parts.data ?? []).map(({ id }) => ({ listing_id: id, make: car.make, model: car.model, year_start: 2018, year_end: 2022 })))
    .throwOnError();
  await admin
    .from("listing_images")
    .insert((parts.data ?? []).map(({ id }) => ({ listing_id: id, position: 0, url, alt: "A part's photo", width: 1200, height: 900 })))
    .throwOnError();
});

test.afterAll(async () => {
  if (people.seller) await admin.from("listings").delete().eq("seller_id", people.seller).throwOnError();
  if (files.length) await admin.storage.from("listing-images").remove(files);
  if (people.member) await admin.from("cars").delete().eq("owner_id", people.member).throwOnError();
  if (car.modelId) await admin.from("catalog_models").delete().eq("id", car.modelId).throwOnError();
  if (car.makeId) await admin.from("catalog_makes").delete().eq("id", car.makeId).throwOnError();
  for (const id of Object.values(people)) {
    if (!id) continue;
    const deleted = await admin.auth.admin.deleteUser(id);
    if (deleted.error) throw deleted.error;
  }
});

/** WebKit: "Fetch API cannot load …/marketplace?_rsc=… due to access control checks." */
const CANCELLED_PREFETCH = /[?&]_rsc=[^\s]* due to access control checks\.?$/;

async function visit(browser: Browser, baseURL: string, reduce: boolean, member: boolean) {
  const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 760 }, reducedMotion: reduce ? "reduce" : "no-preference" });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    // WebKit's words for a page-data prefetch cut off by a change of page:
    // not a script error, so left out (and only exactly that).
    if (CANCELLED_PREFETCH.test(error.message)) return;
    errors.push(error.message);
  });
  if (member) {
    await page.goto("/login");
    await page.getByLabel(/email/i).fill(emails.member);
    await page.getByLabel(/^password$/i).fill(password);
    await page.getByRole("button", { name: /log in|sign in/i }).click();
    await expect(page).not.toHaveURL(/\/login/);
  }
  return { context, page, errors };
}

/** Notes, from now on, whether any list is ever dimmed while it waits. */
async function watchDim(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { e2eDimmed: boolean };
    w.e2eDimmed = false;
    // Added (no old value), even if it is gone again by the time this runs.
    new MutationObserver((records) => {
      if (records.some((r) => r.oldValue === null)) w.e2eDimmed = true;
    }).observe(document.body, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ["data-waiting"] });
  });
}

/** Waits until the results hear a tap that narrows them. The category links
 *  come alive first, usually by 7 to 39ms: a tap in that gap works, undimmed.
 *  Asked with a link of the test's own that goes nowhere; the dim it causes
 *  is taken off again. */
async function listening(page: Page, list: ReturnType<Page["getByRole"]>) {
  await expect
    .poll(
      () =>
        list.evaluate((ul) => {
          const link = document.createElement("a");
          link.href = "/marketplace/engine?listening";
          link.addEventListener("click", (event) => event.preventDefault());
          document.body.append(link);
          link.click();
          link.remove();
          const heard = ul.hasAttribute("data-waiting");
          ul.removeAttribute("data-waiting");
          return heard;
        }),
      { message: "the results hear a tap that narrows them" }
    )
    .toBe(true);
}

/** Notes, from now on, every view-transition group of a part's photo that runs. */
async function watchPhotoGroups(page: Page) {
  await page.evaluate(() => {
    type Note = { groups: string[]; outcome: string };
    const w = window as unknown as { e2eGroups: string[]; e2eTransitions: Note[] };
    w.e2eGroups = [];
    w.e2eTransitions = [];
    // Each transition, read when its pseudo-elements exist (its `ready`), so
    // a short one is not missed between two frames; and if it never ran,
    // why (skipped, aborted).
    // The browser's own, kept once: a second watch wraps it, not the first watch.
    const kept = window as unknown as { e2eStart?: typeof document.startViewTransition };
    if (!kept.e2eStart && typeof document.startViewTransition === "function") kept.e2eStart = document.startViewTransition.bind(document);
    const start = kept.e2eStart ?? null;
    if (start) {
      document.startViewTransition = ((arg?: Parameters<typeof document.startViewTransition>[0]) => {
        const transition = start(arg);
        const note: Note = { groups: [], outcome: "started" };
        w.e2eTransitions.push(note);
        transition.ready.then(
          () => {
            note.outcome = "ran";
            for (const animation of document.getAnimations()) {
              const pseudo = (animation.effect as KeyframeEffect | null)?.pseudoElement ?? "";
              if (!pseudo.startsWith("::view-transition-group(")) continue;
              note.groups.push(pseudo);
              if (pseudo.startsWith("::view-transition-group(part-photo")) w.e2eGroups.push(pseudo);
            }
          },
          (error: unknown) => {
            note.outcome = `not run: ${error instanceof Error ? `${error.name} ${error.message}` : String(error)}`;
          }
        );
        return transition;
      }) as typeof document.startViewTransition;
    }
    const tick = () => {
      for (const animation of document.getAnimations()) {
        const pseudo = (animation.effect as KeyframeEffect | null)?.pseudoElement ?? "";
        if (!pseudo.startsWith("::view-transition-group(part-photo")) continue;
        w.e2eGroups.push(pseudo);
      }
      requestAnimationFrame(tick);
    };
    tick();
  });
}

/** The loading frames' words read out after a tap, in the order they
 *  appear, until the part's page is drawn (its heading, `name`): the part's
 *  own frame says "Loading the part…", a frame above it only "Loading…". */
async function watchLoadingWords(page: Page, name: string) {
  await page.evaluate((title) => {
    const w = window as unknown as { e2eLoading: string[] };
    w.e2eLoading = [];
    const seen = new WeakSet<Element>();
    const observer = new MutationObserver(() => read());
    const read = () => {
      const drawn = Array.from(document.querySelectorAll("h1")).some((h1) => h1.textContent?.trim() === title);
      if (drawn) return observer.disconnect();
      for (const status of Array.from(document.querySelectorAll('[role="status"]'))) {
        const text = status.textContent?.trim() ?? "";
        if (seen.has(status) || !/^Loading/.test(text)) continue;
        seen.add(status);
        w.e2eLoading.push(text);
      }
    };
    // Frames already on the page (Home's own) are not the tap's.
    for (const status of Array.from(document.querySelectorAll('[role="status"]'))) seen.add(status);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }, name);
}
const loadingWords = (page: Page) => page.evaluate(() => (window as unknown as { e2eLoading: string[] }).e2eLoading);
const dimmed = (page: Page) => page.evaluate(() => (window as unknown as { e2eDimmed: boolean }).e2eDimmed);
const photoGroups = (page: Page) => page.evaluate(() => (window as unknown as { e2eGroups: string[] }).e2eGroups);
const canTransition = (page: Page) => page.evaluate(() => typeof document.startViewTransition === "function");
const transitions = (page: Page) =>
  page.evaluate(() => JSON.stringify((window as unknown as { e2eTransitions?: unknown[] }).e2eTransitions ?? []));

/** Before a Back: note where the part stands when the wall first asks for
 *  its place (its first placement), so a miss says what moved. */
async function watchFirstPlacement(page: Page, name: string) {
  await page.evaluate((title) => {
    const w = window as unknown as { e2eFirst: string | null; e2eFirstOff: number | null };
    w.e2eFirst = null;
    w.e2eFirstOff = null;
    const real = window.scrollTo.bind(window);
    window.scrollTo = ((options?: ScrollToOptions | number, y?: number) => {
      if (w.e2eFirst === null) {
        const list = document.querySelector<HTMLElement>('[aria-label="Parts for sale"]');
        const tiles = list ? Array.from(list.children) as HTMLElement[] : [];
        const at = tiles.findIndex((tile) => tile.querySelector("h2, h3")?.textContent?.trim() === title);
        const tile = tiles[at];
        const asked = typeof options === "number" ? y : options?.top;
        // How far the part is from where its place on the wall puts it: 0
        // once its place applies (a transition held it at the wall's top).
        if (list && tile) w.e2eFirstOff = tile.getBoundingClientRect().top - list.getBoundingClientRect().top - Number.parseFloat(tile.style.getPropertyValue("--y") || "0");
        w.e2eFirst = tile
          ? `asked ${Math.round(Number(asked))} from ${Math.round(window.scrollY)}; the part's tile ${at + 1} of ${tiles.length} at ${Math.round(tile.getBoundingClientRect().top + window.scrollY)} (--x ${tile.style.getPropertyValue("--x") || "none"}, --y ${tile.style.getPropertyValue("--y") || "none"}); wall ${list?.hasAttribute("data-placed") ? "placed" : "not placed"}, ${list?.clientWidth}px wide, ${list?.style.getPropertyValue("height") || "no"} height`
          : `asked ${Math.round(Number(asked))}; the part's tile not drawn (${tiles.length} tiles)`;
      }
      return typeof options === "number" ? real(options, y ?? 0) : real(options);
    }) as typeof window.scrollTo;
  }, name);
}
const firstPlacement = (page: Page) => page.evaluate(() => (window as unknown as { e2eFirst: string | null }).e2eFirst ?? "no place asked");

/** The list is not dim, nothing in it is hidden or still moving. */
async function expectSettled(page: Page, list: ReturnType<Page["getByRole"]>) {
  await expect(page.locator("[data-waiting]")).toHaveCount(0);
  await expect
    .poll(() => list.evaluate((ul) => ul.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length), {
      message: "nothing in the list is still moving",
    })
    .toBe(0);
  const faded = await list.evaluate((ul) =>
    [ul, ...Array.from(ul.children)].filter((el) => Number(getComputedStyle(el).opacity) < 1).length
  );
  expect(faded, "no part, nor the list, is left faded").toBe(0);
}

for (const reduce of [false, true]) {
  const motion = reduce ? "reduce motion on" : "motion on";

  test(`Marketplace: a category dims the results while it loads, and the dim goes once they are in, the same parts or not (${motion})`, async ({ browser }, testInfo) => {
    const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
    const { context, page, errors } = await visit(browser, baseURL, reduce, false);
    try {
      await page.goto(`/marketplace?q=${encodeURIComponent(title)}`);
      const results = page.getByRole("list", { name: "Parts for sale", exact: true });
      await expect(results.getByRole("listitem")).toHaveCount(12);
      await listening(page, results);
      await watchDim(page);
      // Every part found is an engine part: the same twelve come back.
      await page.getByRole("button", { name: "Category", exact: true }).click();
      await page.getByRole("dialog", { name: "Categories", exact: true }).getByRole("button", { name: "Engine", exact: true }).click();
      await expect(page).toHaveURL(/\/marketplace\/engine\?/);
      await expect(page.getByRole("heading", { level: 2, name: `“${title}”`, exact: true })).toBeVisible();
      await expect(page.getByRole("heading", { level: 1, name: "Engine", exact: true })).toBeVisible();
      await expect(results.getByRole("listitem")).toHaveCount(12);
      expect(await dimmed(page), "the results were dimmed while they loaded").toBe(true);
      await expectSettled(page, results);
      expect(errors, "no script error").toEqual([]);
    } finally {
      await context.close();
    }
  });

  test(`Home: a part opens from its photo and Back returns to the same place (${motion})`, async ({ browser }, testInfo) => {
    const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
    const { context, page, errors } = await visit(browser, baseURL, reduce, true);
    try {
      await page.goto("/home");
      const wall = page.getByRole("list", { name: "Parts for sale" });
      const ours = wall.getByRole("listitem").filter({ hasText: title });
      await expect(ours.first()).toBeVisible();
      // Arriving: the first tiles rise, then rest, never left hidden.
      await expectSettled(page, wall);

      const target = ours.last();
      const name = ((await target.getByRole("heading").textContent()) ?? "").trim();
      const photo = target.getByTestId("partcard-photo");
      // The photo grows into the part's page on the first tap. The first
      // loading frame drawn on the way is the part's own, which carries the
      // photo's name, never a bare "Loading" frame above it, which does not
      // (LATER.md, "the part's photo does not always grow", fixed).
      const grows = !reduce && (await canTransition(page));
      // The part a third of the way down the screen, its whole photo in view:
      // a photo partly off screen does not grow (React's view transitions
      // pair only what is on screen), and the member taps what they see.
      await target.evaluate((tile) => window.scrollBy({ top: tile.getBoundingClientRect().top - 250, behavior: "instant" }));
      // (WebKit measures a whole photo at 0.9987 of itself on screen.)
      await expect(photo, "the part's whole photo is on screen").toBeInViewport({ ratio: 0.99 });
      await page.evaluate(() =>
        document.addEventListener("click", () => sessionStorage.setItem("e2e-left-at", String(window.scrollY)), { capture: true, once: true })
      );
      await watchPhotoGroups(page);
      await watchLoadingWords(page, name);
      await photo.click();
      await expect(page).toHaveURL(/\/listings\//);
      // The part's own page, not one that failed to load.
      await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
      const words = await loadingWords(page);
      expect(words.slice(0, 1), `the first loading words after the tap are the part's — seen: ${JSON.stringify(words)}`).toEqual(
        words.length ? ["Loading the part…"] : []
      );
      if (grows)
        await expect
          .poll(async () => (await photoGroups(page)).length, {
            timeout: 3000,
            message: `the part's photo grew into its page — transitions ${await transitions(page)}`,
          })
          .toBeGreaterThan(0);
      if (reduce) {
        await page.waitForTimeout(600);
        expect(await photoGroups(page), "with reduce motion the photo does not grow").toEqual([]);
      }

      const left = Number(await page.evaluate(() => sessionStorage.getItem("e2e-left-at")));
      await watchFirstPlacement(page, name);
      await page.goBack();
      await expect(page).toHaveURL(/\/home$/);
      // By its whole title: "part 1" is in "part 10" too.
      const back = wall.getByRole("listitem").filter({ has: page.getByRole("heading", { name, exact: true }) });
      try {
        await expect(back.getByRole("link", { name, exact: true }), "the part is on screen again").toBeInViewport();
      } catch (error) {
        // Say where the page is and where the part is, so a miss can be read.
        const where = await back.evaluate((tile, at) => {
          const box = tile.getBoundingClientRect();
          const entry = (window as unknown as { navigation?: { currentEntry?: { key?: string } } }).navigation?.currentEntry?.key;
          return `left at ${at}, now at ${Math.round(window.scrollY)}; first placement: ${(window as unknown as { e2eFirst: string | null }).e2eFirst ?? "no place asked"}; the part's tile at ${Math.round(box.top + window.scrollY)} (${Math.round(box.top)} on screen, ${Math.round(box.height)} tall); page ${document.documentElement.scrollHeight} tall; history entry ${entry ?? "unknown"}`;
        }, left);
        throw new Error(`${error instanceof Error ? error.message.split("\n")[0] : String(error)} — ${where}`);
      }
      const landed = await page.evaluate(() => window.scrollY);
      expect(Math.abs(landed - left), `Back lands on the place left, ${left}, not ${landed}`).toBeLessThanOrEqual(2);
      // As Back first measures the part, it stands at its place on the wall
      // (with reduce motion it did not: a tile's new place started a 0.01ms
      // transition, and Back measured it at the wall's top, 684px short).
      // The first place asked can still be short by what the tiles above
      // have yet to settle (18 to 58px in Firefox); the hold puts that right.
      const off = await page.evaluate(() => (window as unknown as { e2eFirstOff: number | null }).e2eFirstOff);
      expect(Math.abs(Number(off)), `Back first measures the part at its place on the wall — first placement: ${await firstPlacement(page)}`).toBeLessThanOrEqual(2);
      await expectSettled(page, wall);
      expect(errors, "no script error").toEqual([]);
    } finally {
      await context.close();
    }
  });
  test(`Garage: the car's photo develops once it lands, and a chosen tab's panel rises (${motion})`, async ({ browser }, testInfo) => {
    const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
    const { default: sharp } = await import("sharp");
    const path = `${people.member}/movement-${stamp}.jpg`;
    const body = await sharp("public/seed/golf-r-2.jpg").resize(1200, 900, { fit: "cover" }).jpeg().toBuffer();
    const uploaded = await admin.storage.from("car-images").upload(path, body, { contentType: "image/jpeg", upsert: true });
    if (uploaded.error) throw uploaded.error;
    const cover = `${process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, "")}/storage/v1/object/public/car-images/${path}`;
    const mine = await admin.from("cars").update({ cover_image_url: cover }).eq("owner_id", people.member).select("id").single().throwOnError();
    const { context, page, errors } = await visit(browser, baseURL, reduce, true);
    try {
      // Each movement by its own events, so a slow machine that draws few
      // frames reads the same.
      await page.addInitScript(() => {
        const seen: { name: string; what: "start" | "end"; ran: number; id: string }[] = [];
        (window as unknown as { seen_: typeof seen }).seen_ = seen;
        for (const [type, what] of [["animationstart", "start"], ["animationend", "end"]] as const) {
          document.addEventListener(type, (event) => seen.push({ name: event.animationName, what, ran: Math.round(event.elapsedTime * 1000), id: (event.target as Element).id }), true);
        }
      });
      const moved = (name: string) => page.evaluate((n) => (window as unknown as { seen_: { name: string; what: string; ran: number; id: string }[] }).seen_.filter((each) => each.name === n), name);
      // The photo is held back until the page is live.
      let land: () => void = () => {};
      const held = new Promise<void>((done) => (land = done));
      const photos = /\/_next\/image|\/storage\/v1\//;
      await page.route(photos, async (route) => {
        await held;
        await route.continue().catch(() => {});
      });
      // The Garage opens on a card per car; one car's own view has the large
      // photo and the tabs.
      await page.goto(`/garage?car=${mine.data.id}`, { waitUntil: "domcontentloaded" });
      const photo = page.getByTestId("car-photo").locator("img");
      await expect(photo).toBeAttached();
      if (!reduce) await expect(photo, "still on its way: clear, over its grey block").toHaveCSS("opacity", "0", { timeout: 15_000 });
      if (!reduce) await expect(photo).toHaveAttribute("data-develop", "held");
      const before = (await moved("develop")).filter((each) => each.what === "end").length;
      land();
      await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
      if (!reduce) {
        await expect
          .poll(async () => (await moved("develop")).filter((each) => each.what === "end").slice(before).map((each) => each.ran), "it develops after it lands, its whole time")
          .toEqual([900]);
      }
      await expect(photo).toHaveCSS("opacity", "1");
      await expect(photo).not.toHaveAttribute("data-develop", "held");

      // The panel the page opens on has not risen; the one chosen does.
      expect(await moved("turn-to")).toEqual([]);
      const tab = page.getByRole("tab", { name: "Parts" });
      // Pressed until it takes: with reduce motion on nothing above waits for
      // the page to be live, and pressing the chosen tab again does nothing.
      await expect(async () => {
        await tab.click();
        await expect(tab).toHaveAttribute("aria-selected", "true", { timeout: 500 });
      }).toPass({ timeout: 20_000 });
      const panel = page.getByRole("tabpanel", { name: "Parts" });
      await expect(panel).toBeVisible();
      await expect.poll(async () => (await moved("turn-to")).filter((each) => each.what === "end").map((each) => each.id)).toEqual(["panel-parts"]);
      const ran = (await moved("turn-to")).at(-1)!.ran;
      if (reduce) expect(ran, "a cut").toBeLessThanOrEqual(1);
      else expect(ran).toBe(420);
      await expect(panel).toHaveCSS("opacity", "1");
      expect(errors, "no script error").toEqual([]);
    } finally {
      await context.close();
      await admin.from("cars").update({ cover_image_url: null }).eq("owner_id", people.member).throwOnError();
      await admin.storage.from("car-images").remove([path]);
    }
  });
}
