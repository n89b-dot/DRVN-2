import { expect, test } from "@playwright/test";
import { Client } from "pg";

import { assertAccessible } from "./accessibility";
import { createDiscoveryFixture } from "./fixtures";
import { cleanupE2eUsers, makeUser, signUp } from "./helpers";

test.beforeEach(async ({ page }) => { await page.emulateMedia({ reducedMotion: "reduce" }); });

const PAGES = ["/", "/marketplace", "/login", "/signup"];

for (const path of PAGES) {
  test(`axe: ${path}`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await assertAccessible(page, path);
  });
}

/**
 * The night sheet is a token remap, so a palette change lands everywhere at
 * once — and until the September 2026 cooler-paper switch (PRD §3) nothing in
 * the suite ever rendered it. `colorScheme: "dark"` doesn't reach it either:
 * the theme is a cookie, and `prefers-color-scheme` is only the first-visit
 * default. This sets the cookie and runs the same axe pass, so a future
 * retune can't quietly drop a pairing under 4.5:1.
 */
for (const path of PAGES) {
  test(`axe (night): ${path}`, async ({ page, baseURL }) => {
    await page.context().addCookies([
      { name: "ls-theme", value: "night", url: baseURL ?? "http://localhost:3000" },
    ]);
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await assertAccessible(page, `${path} (night)`);
  });
}

// Tuner (2.1): red is a mark, never words, so "live" text is ink. It must
// still read on the recessed surface.
test("live text uses its accessible token on the recessed surface", async ({ page }) => {
  await page.goto("/login");
  const sample = page.locator("#live-text-surface-regression");
  await page.locator("body").evaluate((body) => {
    const element = document.createElement("p");
    element.id = "live-text-surface-regression";
    element.className = "text-ink";
    element.textContent = "Live status requires readable contrast";
    element.style.backgroundColor = "var(--canvas-2)";
    element.style.fontSize = "12px";
    element.style.fontWeight = "400";
    body.append(element);
  });

  await expect(sample).toHaveCSS("color", "rgb(11, 11, 11)");
  await expect(sample).toHaveCSS("background-color", "rgb(224, 224, 221)");
  const contrast = await sample.evaluate((element) => {
    const channel = (value: number) => {
      const normalized = value / 255;
      return normalized <= 0.04045
        ? normalized / 12.92
        : Math.pow((normalized + 0.055) / 1.055, 2.4);
    };
    const luminance = (value: string) => {
      const [red, green, blue] = value.match(/\d+/g)!.slice(0, 3).map(Number);
      return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue);
    };
    const style = getComputedStyle(element);
    const foreground = luminance(style.color);
    const background = luminance(style.backgroundColor);
    return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
  });
  expect(contrast).toBeGreaterThanOrEqual(4.5);
  await assertAccessible(page, "live text painted on recessed surface");
});

test("keyboard-only signup order and announced authentication error", async ({ page }) => {
  await page.goto("/signup");
  await expect(page.getByLabel(/^email$/i)).toBeVisible();
  // Tab until the email field takes focus — no pointer involved.
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press("Tab");
    const isEmail = await page.evaluate(
      () => document.activeElement?.getAttribute("name") === "email"
    );
    if (isEmail) break;
  }
  await expect(
    page.locator(":focus[name='email']"),
    "email input must be reachable by Tab alone"
  ).toHaveCount(1);
  await page.keyboard.type("keyboard-only@example.test");
  await page.keyboard.press("Tab");
  await expect(
    page.locator(":focus[name='password']"),
    "password follows email in the tab order"
  ).toHaveCount(1);

  // A missing or wrong field is said by the form itself, before anything is
  // sent. Exercise the server's own refusal and its live region through login.
  await page.goto("/login");
  await page.getByLabel(/^email$/i).fill(`missing-${Date.now()}@example.test`);
  await page.getByLabel(/^password$/i).fill("valid-but-incorrect-password");
  await page.getByRole("button", { name: /sign in/i }).click();
  const error = page.getByRole("alert").filter({ hasText: /email and password don't match/i });
  await expect(error, "invalid login feedback is announced").toBeVisible();
  await assertAccessible(page, "login server-auth error");
});

test("authenticated account, settings and garage dialog meet automated WCAG A/AA", async ({page}) => {
  const user=makeUser("a11y-member",Date.now());
  await signUp(page,user);
  for (const path of ["/home","/settings","/settings/notifications","/garage","/orders","/selling","/sell","/sell/import"]) {
    await page.goto(path);
    await expect(page.locator("main")).toBeVisible();
    await assertAccessible(page,path);
  }
  await page.goto("/garage");
  const trigger=page.getByRole("button",{name:/add a car|add car/i}).first();
  await trigger.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  // Measure the dialog at rest: mid fade-in, its labels blend into the
  // ground (e.g. --dim at 87% opacity reads 4.37:1) and axe reports the blend.
  await expect.poll(() => page.getByRole("dialog").evaluate((el) => {
    let opacity = 1;
    // The Dialog fades its inner panel (dialog.tsx), so start there.
    for (let node: Element | null = el.querySelector("[data-testid=dialog-panel]") ?? el; node; node = node.parentElement) {
      opacity *= Number(getComputedStyle(node).opacity);
    }
    return opacity;
  })).toBe(1);
  await assertAccessible(page,"garage dialog");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

/**
 * The side menu's black piece is placed by script when the page wakes up, and
 * its row then gives up its own black. With less movement asked for, the
 * piece used to take a frame to get its size, and for that frame the row's
 * light words stood on the light page: one drawn frame for a person, and for
 * as long as the page stayed busy for a scan, which is how CI run 52809778353
 * read 1.11:1 on /home's "Home". Every change to the page is looked at as it
 * is made, in the same turn, so this does not depend on when anything arrives.
 */
test("the side menu's current row keeps its contrast at every change while the page wakes up", async ({ page }) => {
  type Moment = { ownFill: boolean; ratio: number };
  await signUp(page, makeUser("a11y-rail", Date.now()));
  await page.addInitScript(() => {
    const seen: { ownFill: boolean; ratio: number }[] = [];
    (window as unknown as { __railMoments: typeof seen }).__railMoments = seen;
    const parts = (colour: string) => {
      const m = colour.match(/^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)$/);
      return m ? { rgb: [Number(m[1]), Number(m[2]), Number(m[3])], alpha: Number(m[4] ?? 1) } : null;
    };
    const luminance = (rgb: number[]) => {
      const [r, g, b] = rgb.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const look = () => {
      // The menu, its current row, the row's words, and the piece: the
      // menu's own first child, drawn for no one to read.
      const rail = document.querySelector<HTMLElement>('aside[aria-label="Sections"]');
      const row = rail?.querySelector<HTMLElement>('nav > a[aria-current="page"]');
      const label = row?.querySelector<HTMLElement>(":scope > span:not([aria-hidden])");
      const piece = row?.parentElement?.querySelector<HTMLElement>(':scope > span[aria-hidden="true"]:first-child');
      if (!rail || !row || !label) return;
      const words = label.getBoundingClientRect();
      const under = piece?.getBoundingClientRect();
      const pieceIsUnder =
        !!piece && !!under && getComputedStyle(piece).visibility === "visible" &&
        under.left <= words.left && under.right >= words.right && under.top <= words.top && under.bottom >= words.bottom;
      // What the words stand on: the row's own fill, else the piece under
      // them, else the menu's ground.
      const own = parts(getComputedStyle(row).backgroundColor);
      const fills = [own, pieceIsUnder ? parts(getComputedStyle(piece!).backgroundColor) : null, parts(getComputedStyle(rail).backgroundColor)];
      const ground = fills.find((fill) => fill && fill.alpha === 1);
      const ink = parts(getComputedStyle(label).color);
      if (!ground || !ink) return;
      const [a, b] = [luminance(ink.rgb), luminance(ground.rgb)];
      const moment = { ownFill: own?.alpha === 1, ratio: Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100 };
      const last = seen[seen.length - 1];
      if (!last || last.ownFill !== moment.ownFill || last.ratio !== moment.ratio) seen.push(moment);
    };
    new MutationObserver(look).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "style", "aria-current"] });
  });
  const moments = () => page.evaluate(() => (window as unknown as { __railMoments: Moment[] }).__railMoments);
  for (const path of ["/home", "/settings"]) {
    await page.goto(path);
    // The row has given up its own black to the piece: the page has woken
    // up. That change was itself looked at, in the turn it was made, which
    // is the moment the fault showed. (Whether the row was also seen before
    // it, with its own black, depends on when the stylesheet arrived.)
    await expect.poll(async () => (await moments()).at(-1)?.ownFill, { message: `${path}: the piece has taken over from the row` }).toBe(false);
    const seen = await moments();
    expect(seen.filter((moment) => moment.ratio < 4.5), `${path}: the current row's words on their ground, at every change`).toEqual([]);
  }
});

test("authenticated cart and checkout meet automated WCAG A/AA at desktop and 400% reflow width", async ({ page }) => {
  const listing = await createDiscoveryFixture();
  const user = makeUser("a11y-checkout", Date.now());
  try {
    await signUp(page, user);
    await page.goto(listing.listingPath);
    await page.getByRole("button", { name: "Add to cart", exact: true }).click();
    await page.getByRole("link", { name: /in cart.*view cart/i }).click();
    await expect(page).toHaveURL(/\/cart/);
    await assertAccessible(page, "authenticated cart");
    await page.getByRole("link", { name: /proceed to checkout/i }).first().click();
    await expect(page).toHaveURL(/\/checkout/);
    await expect(page.locator("main")).toBeVisible();
    await assertAccessible(page, "authenticated checkout");

    // A 320 CSS-pixel viewport represents 400% zoom at a 1280px desktop
    // viewport. The scan complements the existing explicit overflow checks.
    await page.setViewportSize({ width: 320, height: 800 });
    await assertAccessible(page, "authenticated checkout at 400% reflow width");
  } finally {
    await listing.cleanup();
  }
});
/**
 * The agent's surfaces (readiness 74): /agent with its chat, the desktop side
 * panel open beside a page, the phone bottom bar, and an offer page. The
 * agent steps start closed (20261024100000), so this opens them through the
 * isolated local stack's database, like e2e/buyer-agent.spec.ts — and is
 * restricted to that stack the same way.
 */
test.describe("agent surfaces meet automated WCAG A/AA", () => {
  test.setTimeout(180_000);
  let db: Client;

  test.beforeAll(async () => {
    test.skip(process.env.E2E_TEST_PROJECT_REF !== "local-drvn-remediation", "Agent fixtures are restricted to the isolated local stack");
    db = new Client({ host: "127.0.0.1", port: 54322, user: "supabase_admin", password: "postgres", database: "postgres" });
    await db.connect();
    await db.query("update public.agent_beta_steps set open = true where step in ('seller', 'buyer', 'chat')");
  });
  test.afterAll(async () => {
    if (db) await db.end();
  });

  test("/agent, the side panel, the bottom bar and an offer page", async ({ page }) => {
    const listing = await createDiscoveryFixture();
    const user = makeUser("a11y-agent", Date.now());
    try {
      await signUp(page, user);

      // The agent's page, with the chat's live thread and composer.
      await page.goto("/agent");
      await expect(page.locator("main")).toBeVisible();
      await assertAccessible(page, "/agent");

      // The side panel beside a page, open (desktop width).
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(listing.listingPath);
      await page.getByRole("button", { name: "Ask your agent" }).or(page.getByRole("link", { name: "Ask your agent" })).first().click();
      const panel = page.getByRole("complementary", { name: "Your agent" });
      await expect(panel).toBeVisible();
      await expect(panel.getByRole("heading", { name: /Agent/ })).toBeFocused();
      await assertAccessible(page, "listing with the agent panel open");

      // Narrowed to a phone with the panel still open: the bottom bar must
      // come back (the panel's hidden composer used to hide it).
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/home");
      // The bar is its own Suspense fallback (app-shell.tsx): while the page
      // streams, the finished bar arrives in a hidden holder before it takes
      // the fallback's place, so for a moment there are two. Wait for the one.
      const bar = page.getByRole("navigation", { name: "Main", exact: true, includeHidden: true });
      await expect(bar).toHaveCount(1);
      await expect(bar).toBeVisible();
      await assertAccessible(page, "/home with the bottom bar");

      // An offer page, as the buyer who made it.
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto(listing.listingPath);
      await page.getByRole("button", { name: "Make an offer" }).first().click();
      await page.getByLabel("Your offer").fill("90");
      await page.getByRole("button", { name: /send offer/i }).click();
      await expect(page.getByText(/Offer sent/)).toBeVisible();
      await page.goto(listing.listingPath);
      await page.getByRole("link", { name: /view offer/i }).click();
      await expect(page).toHaveURL(/\/offers\//);
      // The loading placeholder has a main too: wait for the offer itself.
      await expect(page.getByRole("heading", { level: 1, name: /^Offer to / })).toBeVisible();
      await assertAccessible(page, "offer page");
    } finally {
      await listing.cleanup();
    }
  });
});

test.afterAll(async()=>{await cleanupE2eUsers();});
