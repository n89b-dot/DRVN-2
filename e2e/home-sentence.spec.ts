import { randomUUID } from "node:crypto";

import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { CATEGORIES } from "../src/lib/marketplace/taxonomy";
import { assertIsolatedTestTarget } from "../tests/support/test-target";
import { expectSettledWithin, live } from "./helpers";

/**
 * Home's sentence (round 9). A tap changes it once, when the server has
 * answered, from the old words to the new in place. The one exception is a
 * kind pressed while the whole of a car's wall is on screen with parts of
 * that kind: those are shown at the tap (a preview), under words that say
 * what they are with no figure, and the server's answer adds the figure. The sentence is one size and wraps as it
 * needs to; the head keeps two lines' height at every width, so
 * for All parts, each car, Following, every kind, and a car with a kind, at
 * 360, 390, 430, 768 and 1440 wide, the band of cars below stays put while
 * the words fit that height, and slides once, one way, when a long name
 * needs another line. A kind none of the car's parts are in is chosen on All
 * parts and the car after it, as a member who browses does. Each tap
 * is recorded every frame: the heading's words,
 * where the band is and how many lines the sentence takes. Every kind and
 * every part type is measured for overflow at the narrowest, and Clear is
 * checked beside the longest names. Runs in all three browser engines.
 */
assertIsolatedTestTarget({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, projectRef: process.env.E2E_TEST_PROJECT_REF });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const stamp = randomUUID().slice(0, 6);
// A make of this test's own, as long as "Hyundai", so no other test's
// catalogue rows are touched.
const make = `Hy${stamp.slice(0, 5)}`;
const password = "home-sentence-fixture-only";
const email = `home-sentence-${stamp}@example.test`;
const made = { member: "", seller: "", make: 0, models: [] as number[] };
// The long one is as long as "2013 Hyundai Genesis Coupe".
const short = `2003 ${make} M3`;
const long = `2013 ${make} Genesis Coupe`;
// Longer still, typed in by hand (no catalogue rows), as a member may.
const longer = [
  { slug: `alfa-${stamp}`, make: "Alfa Romeo", model: "Giulia Quadrifoglio", year: 2024 },
  { slug: `amg-${stamp}`, make: "Mercedes-AMG", model: "GT 63 S 4MATIC+ 4-Door Coupe", year: 2021 },
] as const;

test.beforeAll(async () => {
  const user = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (user.error) throw user.error;
  made.member = user.data.user.id;
  const seller = await admin.auth.admin.createUser({ email: `home-sentence-seller-${stamp}@example.test`, password, email_confirm: true });
  if (seller.error) throw seller.error;
  made.seller = seller.data.user.id;
  await admin.from("profiles").update({ username: `homesentence${stamp}`, display_name: "Home sentence" }).eq("id", made.member).throwOnError();
  const makeRow = await admin.from("catalog_makes").insert({ name: make }).select("id").single().throwOnError();
  made.make = makeRow.data.id;
  for (const [slug, model, year, parts] of [
    [`m3-${stamp}`, "M3", 2003, 4],
    [`genesis-${stamp}`, "Genesis Coupe", 2013, 1],
  ] as const) {
    const modelRow = await admin.from("catalog_models").insert({ make_id: made.make, name: model }).select("id").single().throwOnError();
    made.models.push(modelRow.data.id);
    await admin
      .from("cars")
      .insert({ owner_id: made.member, slug, make, model, catalog_make_id: made.make, catalog_model_id: modelRow.data.id, year, is_public: false })
      .throwOnError();
    // Engine parts for each car, so its sentence has its count: four for
    // the short name ("4 Engine parts for your"), one for the long.
    for (let n = 0; n < parts; n++) {
      const part = await admin
        .from("listings")
        .insert({
          seller_id: made.seller,
          title: `Home sentence ${stamp} ${model} ${n}`,
          category: "engine",
          subcategory: "internals",
          condition: "used",
          price_cents: 20000,
          shipping_cents: 1200,
          status: "active",
          currency: "USD",
        })
        .select("id")
        .single()
        .throwOnError();
      await admin.from("listing_fitments").insert({ listing_id: part.data.id, make, model, year_start: year - 2, year_end: year + 2 }).throwOnError();
    }
  }
  // A part of every kind that fits none of the cars: on All parts every kind
  // can be pressed, and the last part type of each with it.
  await admin
    .from("listings")
    .insert(
      CATEGORIES.map((category) => ({
        seller_id: made.seller,
        title: `Home sentence ${stamp} ${category.slug}`,
        category: category.slug,
        subcategory: category.subcategories.at(-1)!.slug,
        condition: "used",
        price_cents: 20000,
        shipping_cents: 1200,
        status: "active",
        currency: "USD",
      }))
    )
    .throwOnError();
  // None of the member's cars has a photo: the car with no photo is every one.
  for (const car of longer) {
    await admin.from("cars").insert({ owner_id: made.member, slug: car.slug, make: car.make, model: car.model, year: car.year, is_public: false }).throwOnError();
  }
});

test.afterAll(async () => {
  if (made.seller) {
    await admin.from("listings").delete().eq("seller_id", made.seller).throwOnError();
    const deleted = await admin.auth.admin.deleteUser(made.seller);
    if (deleted.error) throw deleted.error;
  }
  if (made.member) {
    await admin.from("cars").delete().eq("owner_id", made.member).throwOnError();
    const deleted = await admin.auth.admin.deleteUser(made.member);
    if (deleted.error) throw deleted.error;
  }
  if (made.models.length) await admin.from("catalog_models").delete().in("id", made.models).throwOnError();
  if (made.make) await admin.from("catalog_makes").delete().eq("id", made.make).throwOnError();
});

/** A context inherits the config's reduced motion, so a test of movement asks
 *  for motion. */
/** The member, signed in once a worker: auth allows 30 sign-ins in five
 *  minutes from one address, and this file's tests in three engines would
 *  ask for more. */
let session: Awaited<ReturnType<BrowserContext["storageState"]>> | undefined;
async function signedIn(browser: Browser, baseURL: string, width: number, motion = false, wait = true) {
  if (!session) {
    const login = await browser.newContext({ baseURL });
    try {
      const page = await login.newPage();
      await page.goto("/login");
      await page.getByLabel(/email/i).fill(email);
      await page.getByLabel(/^password$/i).fill(password);
      await page.getByRole("button", { name: /log in|sign in/i }).click();
      await expect(page).not.toHaveURL(/\/login/);
      session = await login.storageState();
    } finally {
      await login.close();
    }
  }
  const context = await browser.newContext({ baseURL, viewport: { width, height: 900 }, storageState: session, ...(motion ? { reducedMotion: "no-preference" as const } : {}) });
  const page = await context.newPage();
  await page.goto("/home");
  // These tests are of what a tap does once the page answers it in place.
  if (wait) await live(page);
  return { context, page };
}

const band = (page: Page) => page.getByRole("group", { name: "Whose parts to show" });
/** The tab the member's cars open under. It goes to the newest car, or the
 *  one last chosen on this page. */
const MINE = "My cars";
const newest = longer[1];
const newestName = `${newest.year} ${newest.make} ${newest.model}`;

/** Where the band sits on the page, as laid out: a slide in progress (a
 *  transform) does not count, only where it has been put. */
const bandTop = (page: Page) =>
  band(page).evaluate((el) => {
    let top = 0;
    for (let at: HTMLElement | null = el as HTMLElement; at; at = at.offsetParent as HTMLElement | null) top += at.offsetTop;
    return top;
  });

/** Nothing in the head is still sliding. */
const settled = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(
        () => document.querySelector("header h1")?.closest("header")?.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length ?? 0
      )
    )
    .toBe(0);

const kinds = (page: Page) => page.getByRole("group", { name: "What kind of part" });

/** The six kinds: their full names, as their buttons say them at every width, and
 *  how the sentence says it ("Brake parts"). */
const KINDS = [
  { slug: "performance", label: "Performance", word: "Performance" },
  { slug: "engine", label: "Engine", word: "Engine" },
  { slug: "exterior-body", label: "Exterior & Body", word: "Exterior" },
  { slug: "interior-lighting", label: "Interior & Lighting", word: "Interior" },
  { slug: "brakes-suspension", label: "Brakes & Suspension", word: "Brake" },
  { slug: "wheels-tires", label: "Wheels & Tires", word: "Wheel" },
];

/** Every frame from now: the heading's words, where the band is on the
 *  page (a slide in progress counts), and how many lines the sentence is. */
const record = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { frames_: { text: string; top: number; lines: number }[]; recording: boolean };
    w.frames_ = [];
    w.recording = true;
    const band = document.querySelector('[role="group"][aria-label="Whose parts to show"]')!;
    const step = () => {
      const h1 = document.querySelector("header h1") as HTMLElement;
      // The heading is inline: one box a line, and Clear may take one more.
      const boxes = [...h1.getClientRects()].filter((box) => box.width > 0);
      const clear = h1.nextElementSibling?.getBoundingClientRect();
      const clearMid = clear ? (clear.top + clear.bottom) / 2 : null;
      const ownLine = clearMid !== null && !boxes.some((box) => clearMid >= box.top && clearMid <= box.bottom);
      w.frames_.push({
        text: h1.textContent ?? "",
        top: Math.round(band.getBoundingClientRect().top + window.scrollY),
        lines: new Set(boxes.map((box) => Math.round(box.top))).size + (ownLine ? 1 : 0),
      });
      if (w.recording) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });

const stopRecording = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { frames_: { text: string; top: number; lines: number }[]; recording: boolean };
    w.recording = false;
    return w.frames_;
  });

type Tap = { where: "whose" | "kind" | "clear"; name: string | RegExp; final: RegExp };

/** Press a choice, recording every frame until the new words are in and
 *  nothing in the head is moving. */
async function tap(page: Page, { where, name }: Tap, final: RegExp) {
  await record(page);
  if (where === "clear") await page.getByRole("link", { name: "Clear", exact: true }).click();
  else await (where === "whose" ? band(page) : kinds(page)).getByRole("link", { name, exact: typeof name === "string" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(final);
  await settled(page);
  // A few frames more, so a late second change would be seen.
  await page.waitForTimeout(250);
  return stopRecording(page);
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const kindName = (kind: (typeof KINDS)[number]) => new RegExp(`^${escape(kind.label)}$`);

for (const width of [360, 390, 430, 768, 1440]) {
  test(`at ${width} wide, each tap changes the sentence once, and the band stays put while the words fit the head (round 9)`, async ({ browser }, testInfo) => {
    test.setTimeout(240_000);
    const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
    const { context, page } = await signedIn(browser, baseURL, width);
    try {
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Shop all parts for sale");
      await settled(page);
      const start = await bandTop(page);
      const engine = KINDS[1];
      const forLong = (kind: (typeof KINDS)[number]) =>
        kind === engine ? new RegExp(`^1 Engine part for your ${escape(long)}$`) : new RegExp(`^No ${escape(kind.word)} parts for your ${escape(long)}$`);
      // Whatever else the shared test database holds for a kind.
      const forSale = (kind: (typeof KINDS)[number]) => new RegExp(`^(?:${escape(kind.word)} parts for sale|No ${escape(kind.word)} parts for sale right now)$`);
      // A step with a third part is a preview: those words first, then the server's.
      const steps: [Tap, RegExp, string?][] = [
        // My cars first: the cars are in a row that opens under it.
        [{ where: "whose", name: MINE, final: /./ }, new RegExp(`${escape(newestName)}$`)],
        [{ where: "whose", name: short, final: /./ }, new RegExp(`^4 parts for your ${escape(short)}$`)],
        [{ where: "whose", name: long, final: /./ }, new RegExp(`^1 part for your ${escape(long)}$`)],
        // Every kind for the long name: one with a count, and its part on
        // screen already (a preview), the rest with none. Each of those is chosen on All parts and
        // the car after it, which My cars goes back to.
        [{ where: "kind", name: kindName(engine), final: /./ }, forLong(engine), `Engine parts for your ${long}`],
        ...KINDS.filter((kind) => kind !== engine).flatMap((kind, i): [Tap, RegExp][] => [
          [{ where: "whose", name: "All parts", final: /./ }, forSale(i === 0 ? engine : KINDS.filter((k) => k !== engine)[i - 1])],
          [{ where: "kind", name: kindName(kind), final: /./ }, forSale(kind)],
          [{ where: "whose", name: MINE, final: /./ }, forLong(kind)],
        ]),
        [{ where: "whose", name: "Following", final: /./ }, /^You follow no one yet$/],
        [{ where: "whose", name: "All parts", final: /./ }, forSale(KINDS[5])],
        [{ where: "clear", name: "Clear", final: /./ }, /^Shop all parts for sale$/],
      ];
      // The head keeps two lines' height at every width; a third takes its own.
      const kept = 2;
      for (const [step, final, previewed] of steps) {
        const frames = await tap(page, step, final);
        const what = `${String(step.name)} at ${width}`;
        const changes = frames.filter((frame, i) => i > 0 && frame.text !== frames[i - 1].text).map((frame) => frame.text);
        expect(changes, `${what}: the words changed ${changes.length} times: ${JSON.stringify(changes)}`).toHaveLength(previewed ? 2 : 1);
        if (previewed) expect(changes[0], `${what}: the preview's words`).toBe(previewed);
        const tops = frames.map((frame) => frame.top);
        if (frames.every((frame) => frame.lines <= kept)) {
          // Within the head's height the band never moves.
          expect(Math.max(...tops) - Math.min(...tops), `${what}: the band moved`).toBeLessThanOrEqual(1);
          expect(Math.abs(tops[0] - start), `${what}: the band is not where it started`).toBeLessThanOrEqual(1);
        } else {
          // A name that needs another line: what is below slides once, one way.
          const steps = tops.slice(1).map((top, i) => Math.sign(Math.round(top - tops[i])));
          expect(new Set(steps.filter(Boolean)).size, `${what}: the band went back and forth`).toBeLessThanOrEqual(1);
        }
      }
    } finally {
      await context.close();
    }
  });
}

/**
 * Home is drawn, words and all, before its script is ready. Its choices are
 * links, so a tap in that gap opens the address as a page. (While they were
 * buttons it was lost: every real click at the load event, in all three
 * engines, 19 December 2026.) None of these waits for the page to be live.
 */
const EARLY = [
  { what: "My cars", from: "/home", tap: (page: Page) => band(page).getByRole("link", { name: MINE, exact: true }), to: `/home?whose=car%3A${newest.slug}`, says: newestName },
  { what: "a category", from: "/home", tap: (page: Page) => kinds(page).getByRole("link", { name: kindName(KINDS[1]) }), to: "/home?cat=engine", says: "Engine" },
  { what: "Clear", from: "/home?cat=engine", tap: (page: Page) => page.getByRole("link", { name: "Clear", exact: true }), to: "/home", says: "" },
];
const scripts = (url: URL) => url.pathname.startsWith("/_next/static/") && url.pathname.endsWith(".js");

/** Holds what `which` matches until `release`. */
async function hold(page: Page, which: (url: URL) => boolean) {
  let release: () => void = () => {};
  const held = new Promise<void>((done) => (release = done));
  let asked = 0;
  await page.route(which, async (route) => {
    asked += 1;
    await held;
    await route.continue().catch(() => {});
  });
  return { release, asked: () => asked };
}

for (const early of EARLY) {
  test(`${early.what} tapped as the page loads is taken, and Back undoes it`, async ({ browser }, testInfo) => {
    const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
    const { context, page } = await signedIn(browser, baseURL, 390, false, false);
    try {
      const taken = async (how: string) => {
        await expect(page, `${how}: the tap is taken`).toHaveURL(early.to);
        const heading = page.getByRole("heading", { level: 1 });
        if (early.says) await expect(heading, how).toContainText(early.says);
        else await expect(heading, how).not.toContainText("Engine");
      };
      // At the load event, whichever answers it.
      await page.goto(early.from, { waitUntil: "load" });
      await early.tap(page).click();
      await taken("at the load event");

      // With the page's scripts held back, so only the link can answer.
      await page.goto("/cart");
      const script = await hold(page, scripts);
      await page.goto(early.from, { waitUntil: "commit" });
      await early.tap(page).click({ noWaitAfter: true });
      await taken("with no script yet");
      script.release();
      await live(page);
      await page.goBack();
      await expect(page, "one Back undoes it").toHaveURL(early.from);
    } finally {
      await context.close();
    }
  });
}

/**
 * A link tapped as the page's script starts, anywhere in the site (Home to
 * the Marketplace here). Safari and Firefox drop the scripts a page is still
 * fetching once another page is asked for. Safari dropped the loader's second
 * try too, and the page being left, with nothing wrong with it, said "This
 * page didn't load" until the next one came (src/lib/leaving.ts).
 */
const FAILED = /didn.t load/;

/** Taps the bar's link to the Marketplace as Home adds its first late script,
 *  and notes whether the page ever says it failed. The browser's own word
 *  that a page is being left is kept from it: not every phone gives it. */
async function tapAsItStarts(page: Page) {
  await page.addInitScript(() => {
    if (location.pathname !== "/home") return;
    addEventListener("beforeunload", (event) => event.stopImmediatePropagation(), true);
    const note = (key: string) => sessionStorage.setItem(key, "yes");
    const add = Node.prototype.appendChild;
    Node.prototype.appendChild = function <T extends Node>(node: T): T {
      const added = add.call(this, node) as T;
      if (node instanceof HTMLScriptElement && node.src) {
        Node.prototype.appendChild = add;
        note("e2e-tapped");
        document.querySelector<HTMLAnchorElement>('a[href="/marketplace"]')!.click();
      }
      return added;
    };
    new MutationObserver(() => {
      if (/didn.t load/.test(document.body?.innerText ?? "")) note("e2e-failed");
    }).observe(document, { childList: true, subtree: true });
  });
}
const noted = (page: Page) => page.evaluate(() => ({ tapped: sessionStorage.getItem("e2e-tapped"), failed: sessionStorage.getItem("e2e-failed") }));

test("a link tapped as the page's script starts never shows a failed page on the way", async ({ browser }, testInfo) => {
  const { context, page } = await signedIn(browser, testInfo.project.use.baseURL ?? "http://localhost:3000", 390);
  try {
    await page.goto("/cart");
    await tapAsItStarts(page);
    // The next page takes its time, as on a phone's connection: longer than
    // the loader takes to give up on a script (two tries, 0.6s apart).
    await page.route("**/marketplace", async (route) => {
      if (route.request().isNavigationRequest()) await new Promise((resolve) => setTimeout(resolve, 2_500));
      await route.continue();
    });
    await page.goto("/home", { waitUntil: "commit" });
    await expect(page).toHaveURL(/\/marketplace$/, { timeout: 20_000 });
    expect(await noted(page), "the link was tapped, and the page never said it failed").toEqual({ tapped: "yes", failed: null });
  } finally {
    await context.close();
  }
});

test("a link tapped as the page's script starts, whose page never comes, leaves this one working", async ({ browser }, testInfo) => {
  const { context, page } = await signedIn(browser, testInfo.project.use.baseURL ?? "http://localhost:3000", 390);
  try {
    await page.goto("/cart");
    await tapAsItStarts(page);
    // An answer with no page in it: the browser stays where it is.
    await page.route("**/marketplace", (route) => (route.request().isNavigationRequest() ? route.fulfill({ status: 204 }) : route.continue()));
    await page.goto("/home", { waitUntil: "commit" });
    await expect.poll(async () => (await noted(page)).tapped, "the link was tapped").toBe("yes");
    await live(page);
    expect((await noted(page)).failed, "the page never said it failed").toBe(null);
  } finally {
    await context.close();
  }
});

test("a script that fails with no one leaving still shows the failed page", async ({ browser }, testInfo) => {
  const { context, page } = await signedIn(browser, testInfo.project.use.baseURL ?? "http://localhost:3000", 390);
  try {
    // The first script Home adds for itself never arrives.
    await page.addInitScript(() => {
      if (location.pathname !== "/home") return;
      let first = "";
      const add = Node.prototype.appendChild;
      Node.prototype.appendChild = function <T extends Node>(node: T): T {
        if (node instanceof HTMLScriptElement && node.src && (!first || node.src === first)) {
          first = node.src;
          node.src = `${location.origin}/_next/static/chunks/never.js`;
        }
        return add.call(this, node) as T;
      };
    });
    await page.goto("/home", { waitUntil: "commit" });
    await expect(page.getByRole("heading", { level: 1, name: FAILED })).toBeVisible({ timeout: 15_000 });
  } finally {
    await context.close();
  }
});

/**
 * The gap between the two: the page's scripts are down but have not run. A
 * tap then opens its page, and the script still comes alive under it. (With
 * a script still on its way, WebKit and Firefox drop it at the tap, so the
 * page never comes alive and the next tap is a link too.) The bundler's
 * runtime, without which no other script runs, comes last, and makes the
 * first tap as it starts. What the page asks for later, as it comes alive, is
 * down first too, as in a browser that has been here before: WebKit drops a
 * piece still on its way at the tap, and that page then has no second tap to
 * take. The taps are made from inside the page: Chromium
 * holds up what is asked from outside while another page is on its way.
 */
test("an early tap still loading its page gives way to the next tap: the last one wins", async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  const { context, page } = await signedIn(browser, baseURL, 390, false, false);
  try {
    await live(page);
    const known = await page.evaluate(() => performance.getEntriesByType("resource").map((entry) => entry.name).filter((name) => /\/_next\/static\/.*\.js$/.test(name)));
    await page.goto("/cart");
    const car = `/home?whose=car%3A${newest.slug}`;
    // The first tap's page is held until the second tap is made.
    const first = await hold(page, (url) => url.pathname + url.search === car);
    let start: () => void = () => {};
    const others = new Promise<void>((done) => (start = done));
    const runtime = (url: URL) => scripts(url) && url.pathname.includes("turbopack");
    const taps = (address: string) => {
      const choice = (group: string, href: string) => document.querySelector<HTMLElement>(`[aria-label="${group}"] a[href="${href}"]`)!;
      choice("Whose parts to show", address).click();
      const [one, two] = document.querySelectorAll<HTMLElement>('[aria-label="Whose parts to show"] a');
      const again = setInterval(() => {
        // As live() asks: the band's arrow keys answer once its taps do.
        one.focus();
        one.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        if (document.activeElement !== two) return;
        clearInterval(again);
        choice("What kind of part", "/home?cat=engine").click();
      }, 50);
    };
    await page.route(runtime, async (route) => {
      await others;
      const response = await route.fetch();
      await route.fulfill({ response, body: `(${taps})(${JSON.stringify(car)});\n${await response.text()}` });
    }, { times: 1 });
    await page.goto("/home", { waitUntil: "commit" });
    await expect(kinds(page).getByRole("link", { name: kindName(KINDS[1]) })).toBeVisible();
    await page.evaluate((sources) => {
      const { nonce } = document.querySelector("script[nonce]") as HTMLScriptElement;
      const drawn = new Set([...document.querySelectorAll<HTMLScriptElement>("script[src]")].map((script) => script.src));
      for (const src of sources.filter((source) => !drawn.has(source))) document.head.append(Object.assign(document.createElement("script"), { src, nonce }));
    }, known);
    await expect
      .poll(() =>
        page.evaluate(() => {
          const here = new Set(performance.getEntriesByType("resource").map((entry) => entry.name));
          return [...document.querySelectorAll<HTMLScriptElement>("script[src]")].filter((script) => !script.noModule && !here.has(script.src)).map((script) => script.src.includes("turbopack"));
        }), "every script but the runtime is down")
      .toEqual([true]);
    start();
    await expect.poll(first.asked, "the early tap's page is asked for").toBe(1);
    await expect(page, "the second tap is taken").toHaveURL("/home?cat=engine");
    first.release();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Engine");
    // Long enough for the first page to land over it, were it still coming.
    await page.waitForTimeout(1_500);
    await expect(page, "the first tap's page never lands").toHaveURL("/home?cat=engine");
    await expect(kinds(page).getByRole("link", { name: kindName(KINDS[1]) })).toHaveAttribute("aria-current", "true");
  } finally {
    await context.close();
  }
});

test("no choice is read ahead: not in view, under the pointer, focused or touched", async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  const { context, page } = await signedIn(browser, baseURL, 390);
  try {
    // The cars are open, so theirs are tried too.
    await band(page).getByRole("link", { name: MINE, exact: true }).click();
    await expect(page).toHaveURL(/whose=car/);
    await expect(band(page).getByRole("link")).toHaveCount(7);
    await page.waitForLoadState("networkidle");
    const asked: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname === "/home") asked.push(url.pathname + url.search);
    });
    for (const link of [...(await band(page).getByRole("link").all()), ...(await kinds(page).getByRole("link").all())]) {
      await link.scrollIntoViewIfNeeded();
      await link.hover();
      await link.focus();
      await link.evaluate((el) => void el.dispatchEvent(new Event("touchstart", { bubbles: true })));
    }
    // A read ahead is sent within a frame or two of any of these.
    await page.waitForTimeout(500);
    expect(asked).toEqual([]);
  } finally {
    await context.close();
  }
});

test("a category and a part type with no parts can be pressed, by pointer or keyboard, on a car, All parts and Following; the wall says so and its first way on keeps the car (H-15)", async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  // This file lists a part in every category. The part type no test lists:
  const none = { category: "engine", subcategory: "transmission", name: "Transmission" };
  const listed = await admin
    .from("listings")
    .select("id", { count: "exact", head: true })
    .match({ category: none.category, subcategory: none.subcategory, status: "active" })
    .throwOnError();
  expect(listed.count, `no test may list a ${none.name} part: this one needs a part type the shop has none of`).toBe(0);
  const { context, page } = await signedIn(browser, baseURL, 390);
  try {
    const heading = page.getByRole("heading", { level: 1 });
    const pill = (kind: (typeof KINDS)[number]) => kinds(page).getByRole("link", { name: kindName(kind) });
    const empty = page.getByRole("group", { name: "Which Engine part" }).getByRole("link", { name: none.name });
    const way = (name: string) => page.getByRole("link", { name, exact: true });
    await band(page).getByRole("link", { name: MINE, exact: true }).click();
    await band(page).getByRole("link", { name: long, exact: true }).click();
    await expect(heading).toHaveText(new RegExp(`^1 part for your ${escape(long)}$`));
    for (const kind of KINDS) await expect(pill(kind), `${kind.label} can be pressed`).toBeEnabled();
    // A category with none for this car: the wall says so, with no figure.
    await pill(KINDS[5]).click();
    await expect(page).toHaveURL(/\/home\?whose=car[^&]*&cat=wheels-tires$/);
    await expect(heading).toHaveText(new RegExp(`^No Wheel parts for your ${escape(long)}`));
    // A part type the whole shop has none of, by keyboard (a link's key is Enter).
    await pill(KINDS[1]).click();
    await expect(page).toHaveURL(/\/home\?whose=car[^&]*&cat=engine$/);
    await expect(empty).toBeEnabled();
    await empty.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/home\?whose=car[^&]*&cat=engine&sub=transmission$/);
    await expect(heading).toHaveText(new RegExp(`^No parts in ${none.name} for your ${escape(long)}`));
    // The first way on is one step wider, for the same car.
    await way("See all Engine").click();
    await expect(page).toHaveURL(/\/home\?whose=car[^&]*&cat=engine$/);
    await expect(heading).toHaveText(new RegExp(`^1 Engine part for your ${escape(long)}$`));
    // The same on All parts, by pointer.
    await band(page).getByRole("link", { name: "All parts", exact: true }).click();
    await expect(heading).toHaveText("Engine parts for sale");
    await empty.click();
    await expect(page).toHaveURL(/\/home\?cat=engine&sub=transmission$/);
    await expect(heading).toHaveText(`No parts in ${none.name} for sale right now`);
    await expect(way("See all Engine")).toHaveAttribute("href", "/home?cat=engine");
    // And on Following, where every choice stays a working one.
    await band(page).getByRole("link", { name: "Following", exact: true }).click();
    await expect(page).toHaveURL(/\/home\?whose=following&cat=engine&sub=transmission$/);
    for (const kind of KINDS) await expect(pill(kind), `${kind.label} can be pressed on Following`).toBeEnabled();
    await expect(empty).toBeEnabled();
  } finally {
    await context.close();
  }
});

test("several quick taps end in one change, to the last (round 9)", async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  const { context, page } = await signedIn(browser, baseURL, 390);
  try {
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Shop all parts for sale");
    await settled(page);
    // The server's answers are held until the last tap is made, so each tap
    // is made while the ones before it are still out (taps quicker than the
    // server), then all are let go at once.
    let release: () => void = () => {};
    const held = new Promise<void>((done) => (release = done));
    const answer = (url: URL) => url.pathname === "/home";
    await page.route(answer, async (route) => {
      const headers = route.request().headers();
      if (headers["rsc"] && !headers["next-router-prefetch"]) await held;
      await route.continue().catch(() => {});
    });
    await record(page);
    for (const name of [MINE, long, "Following"]) {
      const button = band(page).getByRole("link", { name, exact: true });
      await button.click();
      await expect(button, "chosen at once").toHaveAttribute("aria-current", "true");
    }
    await expect(page.getByRole("heading", { level: 1 }), "the words wait for the server").toHaveText("Shop all parts for sale");
    release();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("You follow no one yet");
    await page.unroute(answer);
    await settled(page);
    await page.waitForTimeout(250);
    const frames = await stopRecording(page);
    const changes = frames.filter((frame, i) => i > 0 && frame.text !== frames[i - 1].text).map((frame) => frame.text);
    expect(changes).toEqual(["You follow no one yet"]);
  } finally {
    await context.close();
  }
});

/**
 * The ticks under the tabs are a slider (Neil, 24 December 2026). One stroke
 * across the screen passes every tab, lit as it goes; the parts change
 * once, when it is let go.
 */
test("the ruler is slid from All parts to Following: each tab lights as it passes, and one is asked for", async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  const { context, page } = await signedIn(browser, baseURL, 390);
  try {
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Shop all parts for sale");
    await settled(page);
    const asked: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname === "/home" && request.headers()["rsc"]) asked.push(url.searchParams.get("whose") ?? "all");
    });
    const lit = async (name: string) => expect(band(page).getByRole("link", { name, exact: true }), `${name} is lit`).toHaveAttribute("aria-current", "true");
    // The ticks are the 32px under the tabs.
    const row = (await band(page).getByRole("link", { name: MINE, exact: true }).boundingBox())!;
    const y = row.y + row.height + 20;
    await page.mouse.move(60, y);
    await page.mouse.down();
    await page.mouse.move(200, y, { steps: 10 });
    await lit(MINE);
    await expect(band(page).getByRole("link"), "the cars open only when it is let go").toHaveCount(3);
    await page.mouse.move(340, y, { steps: 10 });
    await lit("Following");
    expect(asked, "nothing is asked for while it is held").toEqual([]);
    await page.mouse.up();
    await expect(page).toHaveURL(/\/home\?whose=following$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("You follow no one yet");
    await lit("Following");
    expect([...new Set(asked)]).toEqual(["following"]);
  } finally {
    await context.close();
  }
});

/** Three tabs, and the cars under one of them (PRD H-15; Neil, 26 December 2026). */
test("My cars opens the row of cars and goes back to the last one; All parts closes it", async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  const { context, page } = await signedIn(browser, baseURL, 390);
  try {
    const links = band(page).getByRole("link");
    const tab = (name: string) => band(page).getByRole("link", { name, exact: true });
    const heading = page.getByRole("heading", { level: 1 });
    await expect(links).toHaveText(["All parts", MINE, "Following"]);
    await tab(MINE).click();
    await expect(heading).toContainText(newestName);
    await expect(links).toHaveCount(7);
    await tab(long).click();
    await expect(heading).toContainText(long);
    // The car chosen is whole on the screen, wherever it was in the row.
    await expect.poll(async () => { const box = (await tab(long).boundingBox())!; return box.x >= 0 && box.x + box.width <= 390; }).toBe(true);
    await tab("All parts").click();
    await expect(heading).toHaveText("Shop all parts for sale");
    await expect(links, "closed").toHaveCount(3);
    await tab(MINE).click();
    await expect(heading, "the car last looked at").toContainText(long);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), "the page never scrolls sideways").toBeLessThanOrEqual(0);
  } finally {
    await context.close();
  }
});

/** Every rise of the heading from now, by its own animation: the words, how
 *  far below and how faint it starts, how long it is, and whether it ran to
 *  its end. Not by frames: a slow machine can draw none of the first 140ms. */
const recordRise = (page: Page) =>
  page.evaluate(() => {
    type Rise = { text: string; from: string; faint: string; ms: number; ran: number; cut: boolean };
    const w = window as unknown as { rises_: Rise[] };
    w.rises_ = [];
    // Each event belongs to its own heading's rise, not to whichever is last.
    const of = new WeakMap<EventTarget, Rise>();
    const on = (type: "animationstart" | "animationend" | "animationcancel", hear: (event: AnimationEvent) => void) =>
      document.addEventListener(type, (event) => event.animationName === "wallhead-arrive" && hear(event), { capture: true });
    on("animationstart", (event) => {
      const h1 = event.target as HTMLElement;
      const rise = h1.getAnimations().find((a) => (a as CSSAnimation).animationName === "wallhead-arrive");
      const first = (rise?.effect as KeyframeEffect | undefined)?.getKeyframes()[0];
      const risen: Rise = {
        text: h1.textContent ?? "",
        from: String(first?.top),
        faint: String(first?.opacity),
        ms: Number(rise?.effect?.getTiming().duration),
        ran: 0,
        cut: false,
      };
      w.rises_.push(risen);
      of.set(h1, risen);
    });
    const over = (event: AnimationEvent, how: Partial<Rise>) => Object.assign(of.get(event.target!) ?? {}, how);
    on("animationend", (event) => over(event, { ran: Math.round(event.elapsedTime * 1000) }));
    on("animationcancel", (event) => over(event, { cut: true }));
  });

/** The rise of these words, once the browser has told its end or that it was
 *  cut. Told, not only finished: on a slow machine the event comes up to
 *  200ms after the animation is no longer running. One that is never over
 *  fails here. */
async function riseOf(page: Page, words: RegExp) {
  const last = () =>
    page.evaluate(() => (window as unknown as { rises_: { text: string; from: string; faint: string; ms: number; ran: number; cut: boolean }[] }).rises_.at(-1));
  await expect
    .poll(async () => {
      const rise = await last();
      return Boolean(rise && words.test(rise.text) && (rise.cut || rise.ran > 0));
    }, "the rise of the new words is over")
    .toBe(true);
  return last();
}

for (const width of [390, 1440]) {
  test(`at ${width} wide, the new words rise 8px over their whole time, and the old leaving never cuts it short (Astra 7)`, async ({ browser }, testInfo) => {
    const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
    const { context, page } = await signedIn(browser, baseURL, width, true);
    try {
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Shop all parts for sale");
      await settled(page);
      // Two quick taps: the rise that is seen is the last one's, whole.
      await recordRise(page);
      await kinds(page).getByRole("link", { name: kindName(KINDS[0]) }).click();
      // The second tap waits, in the page, for its pill to stop sliding (the
      // first tap's pill grows), then is an ordinary click. Left to wait for
      // that itself, Playwright's click tries three times and then scrolls
      // the page and the row to put the pill at the top left; in WebKit its
      // tap then missed and no second choice was ever asked for (24 December
      // 2026, twice in a row on one pull request).
      const second = kinds(page).getByRole("link", { name: kindName(KINDS[1]) });
      await second.evaluate(
        (pill) =>
          new Promise<void>((done) => {
            let last = pill.getBoundingClientRect().left;
            let still = 0;
            const look = () => {
              const left = pill.getBoundingClientRect().left;
              still = left === last ? still + 1 : 0;
              last = left;
              if (still >= 6) done();
              else requestAnimationFrame(look);
            };
            requestAnimationFrame(look);
          }),
      );
      await second.click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Engine parts for sale/);
      // The last words' rise starts 8px low and unseen, and runs its whole
      // 360ms: the old words, gone at 200ms, do not end it.
      expect(await riseOf(page, /Engine/)).toMatchObject({ from: "8px", faint: "0", ms: 360, ran: 360, cut: false });
      await settled(page);
      // It ends in place and clear.
      const heading = page.getByRole("heading", { level: 1 });
      await expect(heading).toHaveCSS("top", /^(0px|auto)$/);
      await expect(heading).toHaveCSS("opacity", "1");
    } finally {
      await context.close();
    }
  });
}

test("no kind or part type runs off a 360-wide phone, for the long name (round 9)", async ({ browser }, testInfo) => {
  test.setTimeout(240_000);
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  const { context, page } = await signedIn(browser, baseURL, 360);
  try {
    for (const category of CATEGORIES) {
      for (const sub of [null, ...category.subcategories.map((s) => s.slug)]) {
        const query = new URLSearchParams({ whose: `car:genesis-${stamp}`, cat: category.slug, ...(sub ? { sub } : {}) });
        await page.goto(`/home?${query}`);
        const heading = page.getByRole("heading", { level: 1 });
        await expect(heading).toContainText(long);
        const fit = await heading.evaluate((h1) => {
          const said = h1.parentElement!;
          const right = Math.max(...[...h1.querySelectorAll("span, strong")].map((el) => el.getBoundingClientRect().right));
          return {
            overflow: said.scrollWidth > said.clientWidth + 1 || right > document.documentElement.clientWidth,
            dots: [...h1.querySelectorAll("*")].some((el) => getComputedStyle(el).textOverflow === "ellipsis"),
          };
        });
        const what = `${category.label}${sub ? ` / ${sub}` : ""}`;
        expect(fit.overflow, `${what} runs off the screen`).toBe(false);
        expect(fit.dots, `${what} is cut off with dots`).toBe(false);
      }
    }
  } finally {
    await context.close();
  }
});

/** Clear beside the sentence: in the head, clear of every word, whole, and
 *  the thing a tap anywhere in its 40px reach lands on. */
const clearAt = async (page: Page) => {
  const bandTop = (await band(page).boundingBox())!.y;
  return page.getByRole("heading", { level: 1 }).evaluate((h1, bandTop) => {
    const head = h1.closest("header")!.getBoundingClientRect();
    const clear = h1.nextElementSibling as HTMLElement;
    const box = clear.getBoundingClientRect();
    const reach = { left: box.left - 4, right: box.right + 4, top: box.top - 4, bottom: box.bottom + 4 };
    const over = (a: { left: number; right: number; top: number; bottom: number }, b: DOMRect) =>
      a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;
    const cut: string[] = [];
    for (let at = clear.parentElement; at && at !== document.body; at = at.parentElement) {
      const s = getComputedStyle(at);
      if (s.overflowX !== "visible" || s.overflowY !== "visible") {
        const a = at.getBoundingClientRect();
        if (box.left < a.left - 0.5 || box.right > a.right + 0.5 || box.top < a.top - 0.5 || box.bottom > a.bottom + 0.5) cut.push(`a ${at.tagName} clips it`);
      }
    }
    // Where a thumb lands: the middle and the four corners of its reach.
    const points = [
      [(box.left + box.right) / 2, (box.top + box.bottom) / 2],
      [reach.left + 1, reach.top + 1],
      [reach.right - 1, reach.top + 1],
      [reach.left + 1, reach.bottom - 1],
      [reach.right - 1, reach.bottom - 1],
    ];
    const landsOn = points.map(([x, y]) => clear.contains(document.elementFromPoint(x, y)));
    return {
      text: clear.textContent,
      shown: getComputedStyle(clear).visibility === "visible" && box.width > 0,
      inHead: box.left >= head.left - 0.5 && box.right <= head.right + 0.5 && box.top >= head.top - 0.5 && reach.bottom <= bandTop + 0.5,
      overWords: [...h1.getClientRects()].some((line) => over(box, line)),
      cut,
      landsOn,
      offScreen: box.right > document.documentElement.clientWidth + 0.5,
      size: getComputedStyle(h1.parentElement!).fontSize,
    };
  }, bandTop);
};

for (const width of [360, 390, 1440]) {
  test(`at ${width} wide, Clear follows the longest names whole, in the head and in reach`, async ({ browser }, testInfo) => {
    const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
    const { context, page } = await signedIn(browser, baseURL, width);
    try {
      // Performance: the longest kind's words ("99+ Performance parts for your").
      for (const car of [{ slug: `genesis-${stamp}`, name: long }, ...longer.map((c) => ({ slug: c.slug, name: `${c.year} ${c.make} ${c.model}` }))]) {
        await page.goto(`/home?${new URLSearchParams({ whose: `car:${car.slug}`, cat: "performance" })}`);
        await expect(page.getByRole("heading", { level: 1 })).toContainText(car.name);
        await expect(page.getByRole("link", { name: "Clear", exact: true })).toBeVisible();
        await settled(page);
        const at = await clearAt(page);
        const what = `${car.name} at ${width} (${at.size})`;
        expect(at.text, `${what}: Clear follows the heading`).toBe("Clear");
        expect(at.shown, `${what}: Clear shows`).toBe(true);
        expect(at.inHead, `${what}: Clear and its reach are in the head, above the band`).toBe(true);
        expect(at.overWords, `${what}: Clear lies over a word`).toBe(false);
        expect(at.cut, `${what}: Clear is clipped`).toEqual([]);
        expect(at.landsOn, `${what}: a tap in Clear's reach lands on it`).toEqual([true, true, true, true, true]);
        expect(at.offScreen, `${what}: Clear runs off the screen`).toBe(false);
        // The page is no wider than the window, by the same measure as every
        // picture test, which names what sticks out if anything does.
        await expectSettledWithin(page, width, what);
      }
    } finally {
      await context.close();
    }
  });
}

/** Every clipping box and edge fade above a focused pill, and whether its
 *  ring (outline plus offset) lies wholly inside each. */
const ringCut = (page: Page) =>
  page.evaluate(() => {
    const pill = document.activeElement as HTMLElement;
    const style = getComputedStyle(pill);
    const out = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
    const box = pill.getBoundingClientRect();
    const ring = { left: box.left - out, right: box.right + out, top: box.top - out, bottom: box.bottom + out };
    const cut: string[] = [];
    for (let at = pill.parentElement; at && at !== document.body; at = at.parentElement) {
      const s = getComputedStyle(at);
      if (s.overflowX !== "visible" || s.overflowY !== "visible") {
        const a = at.getBoundingClientRect();
        if (ring.left < a.left - 0.5 || ring.right > a.right + 0.5 || ring.top < a.top - 0.5 || ring.bottom > a.bottom + 0.5) cut.push(`a ${at.tagName} clips it`);
      }
      const mask = s.maskImage || (s as unknown as { webkitMaskImage?: string }).webkitMaskImage;
      if (mask && mask !== "none") cut.push(`a ${at.tagName} fades it`);
    }
    return cut;
  });

const seen = (pill: Locator) => pill.evaluate((el) => el === document.activeElement && el.matches(":focus-visible"));

/** Keyboard focus on a pill, so its ring shows. A key and then focus asked
 *  to be seen is enough in most engines; where it isn't, Tab from the
 *  element before it until the pill has it. */
async function keyboardFocus(page: Page, pill: Locator) {
  await page.keyboard.press("Shift");
  await pill.evaluate((el) => (el as HTMLElement).focus({ focusVisible: true } as FocusOptions));
  if (await seen(pill)) return;
  await pill.focus();
  await page.keyboard.press("Shift+Tab");
  for (let i = 0; i < 6 && !(await seen(pill)); i++) await page.keyboard.press("Tab");
  expect(await seen(pill), `${await pill.textContent()} has keyboard focus and its ring shows`).toBe(true);
}

for (const width of [390, 768, 901, 1440]) {
  test(`at ${width} wide, the first and last pill of each row keep a whole focus ring (Astra 9)`, async ({ browser }, testInfo) => {
    const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
    const { context, page } = await signedIn(browser, baseURL, width);
    try {
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Shop all parts for sale");
      await kinds(page).getByRole("link", { name: kindName(KINDS[1]) }).click();
      const parts = page.getByRole("group", { name: "Which Engine part" });
      await expect(parts).toBeVisible();
      for (const row of [kinds(page), parts]) {
        const pills = row.getByRole("link");
        for (const pill of [pills.first(), pills.last()]) {
          await keyboardFocus(page, pill);
          await expect.poll(() => ringCut(page), `${await pill.textContent()} at ${width}`).toEqual([]);
        }
      }
    } finally {
      await context.close();
    }
  });
}

// Measured on Tuner's Home: the band's words stand 22px under the sentence's
// room on a phone and 40px under it wide. With the head's own 16px between,
// that is 8px to 900px wide and 24px from 901px.
test("the sentence stands 8px above the band to 900px wide and 24px from 901px, with the head's 16px between (Astra 10)", async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  const { context, page } = await signedIn(browser, baseURL, 900);
  try {
    // The sentence is the heading's own box, which holds Clear beside it.
    const margin = () => page.getByRole("heading", { level: 1 }).evaluate((h1) => getComputedStyle(h1.parentElement!).marginBottom);
    await expect.poll(margin).toBe("8px");
    await page.setViewportSize({ width: 901, height: 900 });
    await expect.poll(margin).toBe("24px");
  } finally {
    await context.close();
  }
});
