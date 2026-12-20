import { randomUUID } from "node:crypto";
import { expect, type Locator, type Page } from "@playwright/test";

/**
 * Shared account/listing plumbing for the regression specs, mirroring the
 * conventions of golden-path.spec.ts (signup form, onboarding, /sell flow).
 * Kept separate so golden-path stays exactly as it is.
 */

const ownedEmails = new Set<string>();

export type TestUser = {
  email: string;
  password: string;
  username: string;
  displayName: string;
};

/**
 * A fixture handle that obeys the username rule (N38, 20261107220500):
 * lowercase a-z, 0-9 and _, 3 to 30 characters. Fixtures write handles with
 * the service role, past the form, so they must follow the rule themselves.
 */
export const FIXTURE_HANDLE = /^[a-z0-9_]{3,30}$/;
export function fixtureHandle(label: string, unique: string | number): string {
  return `e2e${label.toLowerCase().replace(/[^a-z0-9_]/g, "")}${unique}`.slice(0, 24);
}

/**
 * A password for a throwaway account, new for every account (R-password): test
 * passwords never live in the repository, and a fixture account that outlives its
 * run cannot be opened from the source.
 */
export function fixturePassword(): string {
  return `E2e-${randomUUID()}!`;
}

/** Throwaway user. Emails follow the e2e-*@drvn.test pattern the cleanup sweep looks for. */
export function makeUser(role: string, stamp: number): TestUser {
  return {
    email: `e2e-${role}-${stamp}@drvn.test`,
    password: fixturePassword(),
    username: fixtureHandle(role, stamp),
    displayName: `E2E ${role}`,
  };
}

export async function signUp(page: Page, user: TestUser) {
  ownedEmails.add(user.email);
  await page.goto("/signup");
  await page.getByLabel(/email/i).fill(user.email);
  await page.getByLabel(/^password$/i).fill(user.password);
  // R69-age: sign-up asks for the 18+ confirmation (and onboarding then doesn't).
  await page.getByLabel(/18 or over/i).check();
  await page.getByRole("button", { name: /sign up|create account/i }).click();

  // With email confirmation off, signup lands on onboarding.
  await page.waitForURL(/\/onboarding/);
  await page.getByLabel(/handle|username/i).fill(user.username);
  await page.getByLabel(/display name|keeper name/i).fill(user.displayName);
  // Onboarding is two steps (7.2): the handle, then the car, where "Skip,
  // just browsing" lands on /home.
  await page.getByRole("button", { name: "Next: your car" }).click();
  await page.waitForURL(/\/onboarding\/car/);
  await page.getByRole("link", { name: "Skip, just browsing" }).click();
  await page.waitForURL(/\/home/);
}

export async function signIn(page: Page, user: TestUser) {
  await page.goto("/login");
  await page.getByLabel(/email/i).fill(user.email);
  await page.getByLabel(/^password$/i).fill(user.password);
  await page.getByRole("button", { name: /log in|sign in/i }).click();
  await page.waitForURL(/\/home/);
}

/**
 * Records Server Action redirects that escaped to `window`. The router has
 * already followed an action's redirect when the action's promise rejects
 * with it; caught and rethrown outside a transition, the same error becomes
 * an unhandled rejection and Next follows it a second time, mid-navigation
 * (on Next 16.2 that left the page stuck). Chromium reports nothing, because
 * Next marks the event handled — so listen for it before Next does.
 */
export async function watchEscapedRedirects(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const escaped: string[] = [];
    (window as unknown as { __escapedRedirects: string[] }).__escapedRedirects = escaped;
    const record = (reason: unknown) => {
      const digest = (reason as { digest?: unknown } | null)?.digest;
      if (typeof digest === "string" && digest.startsWith("NEXT_REDIRECT")) escaped.push(digest);
    };
    window.addEventListener("unhandledrejection", (event) => record(event.reason));
    window.addEventListener("error", (event) => record(event.error));
  });
  return () =>
    page.evaluate(() => (window as unknown as { __escapedRedirects?: string[] }).__escapedRedirects ?? []);
}

/**
 * Adds a car through the garage dialog. Leaves the page on the car's edit view.
 * `carTitle` is typed as the make with no year or model, so the car is called
 * exactly that everywhere — a title a test can find.
 */
export async function addCar(page: Page, carTitle: string) {
  await page.goto("/garage");
  await page.getByRole("button", { name: /add a car|add car/i }).first().click();
  const dialog = page.getByRole("dialog");
  // The picker is the primary flow (0041); tests need a car they can tell
  // apart, so take the manual fallback — always visible at the dialog's foot.
  await dialog.getByRole("button", { name: /enter it manually/i }).last().click();
  await dialog.getByPlaceholder("Make").fill(carTitle);
  await dialog.getByRole("button", { name: /add to garage/i }).click();
  await expect(page).toHaveURL(/\/garage\/[\w-]+\/edit/);
}

/**
 * Attaches one photo through /sell's own uploader and waits for it to land.
 *
 * Publishing needs a photo (M-5/W-2, sell/actions.ts PHOTO_REQUIRED); drafts
 * don't. The upload goes through the real path — never seed an image URL.
 */
export async function attachSellPhoto(page: Page) {
  await page.locator('#sell-photos input[type="file"]').setInputFiles({
    name: "part.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64"
    ),
  });
  // The drop zone retitles itself once the form holds an uploaded URL.
  await expect(page.getByRole("button", { name: /add more photos/i })).toBeVisible({
    timeout: 30_000,
  });
}

/**
 * /sell's commit button. The form renders the same button twice — in its
 * in-flow footer (ActionFooter) and, below 981px, in the pinned MobileActionBar —
 * so at phone widths an unscoped /publish/i matches both. Target the in-flow
 * one, which exists at every width.
 */
export function sellCommitButton(page: Page) {
  return page.getByTestId("action-footer").getByRole("button", { name: /publish/i });
}

/**
 * Picks a choice on the sell form (6.3d: its choices are radio pills, not
 * selects), by the field's name and the value it posts; with no value, the
 * first choice (the first category).
 */
export async function chooseOnSellForm(page: Page, name: string, value?: string) {
  const radios = page.locator(`input[type="radio"][name="${name}"]`);
  await (value === undefined ? radios.first() : page.locator(`input[type="radio"][name="${name}"][value="${value}"]`)).check();
}

/** Picks the car a part came off on the sell form, by the car's name. */
export async function chooseSourceCar(page: Page, carName: string) {
  await page.getByRole("radio", { name: `From my ${carName}`, exact: true }).check();
}

/**
 * Publishes a listing via /sell and returns its /listings/<id> path.
 * `shipping` and `price` are dollar strings, as typed into the form.
 */
export async function publishListing(
  page: Page,
  opts: {
    title: string;
    price: string;
    shipping?: string;
    partNumber?: string;
    /** The source car's name, e.g. `2024 Lotus Emira` (its choice reads "From my …"). */
    sourceCar?: string;
    /** DRVN Shipping (integrated labels) with a packed size, instead of a flat rate. */
    drvn?: boolean;
    /** Also offer local pickup. */
    pickup?: boolean;
  }
): Promise<string> {
  await page.goto("/sell");
  await page.getByLabel(/title/i).fill(opts.title);
  await chooseOnSellForm(page, "category");
  if (opts.partNumber) await page.getByLabel(/part number/i).fill(opts.partNumber);
  await page.getByLabel(/asking price/i).fill(opts.price);
  if (opts.drvn) {
    await chooseOnSellForm(page, "shipping_mode", "drvn");
    await page.getByLabel(/packed weight/i).fill("32");
    await page.getByLabel(/length \(in\)/i).fill("14");
    await page.getByLabel(/width \(in\)/i).fill("10");
    await page.getByLabel(/height \(in\)/i).fill("8");
  } else if (opts.shipping !== undefined) {
    await page.locator('input[name="shipping"]').fill(opts.shipping);
  }
  if (opts.pickup) {
    await page.locator('input[name="allows_collection"]').check();
  }
  if (opts.sourceCar) await chooseSourceCar(page, opts.sourceCar);
  await attachSellPhoto(page);
  await sellCommitButton(page).click();
  await expect(page).toHaveURL(/\/listings\/[\w-]+/, { timeout: 20_000 });
  return new URL(page.url()).pathname;
}

/**
 * Marks a test seller as payable. The dev server runs in Stripe mode, where
 * publishing a listing is gated on payout setup (`profiles.payouts_enabled`, or details submitted, 20261108100000) — real accounts
 * earn it through Connect onboarding; test accounts get it flipped directly
 * with the service role. Keyed by username (unique, set during onboarding).
 */
export async function enableSellerPayouts(username: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      "enableSellerPayouts needs NEXT_PUBLIC_SUPABASE_URL and a service key " +
        "(SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY) — publishing is gated " +
        "on payouts when the app runs in Stripe mode."
    );
  }
  const { createClient } = await import("@supabase/supabase-js");
  const admin = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await admin
    .from("profiles")
    .update({ payouts_enabled: true })
    .eq("username", username)
    .select("id");
  if (error) throw new Error(`enableSellerPayouts failed: ${error.message}`);
  if (!data?.length) throw new Error(`enableSellerPayouts: no profile with username ${username}`);
}

/** Deletes only accounts registered by this suite, across all Auth pages. */
export async function cleanupE2eUsers() {
  const { fixtureAdmin, cleanupFixtureUser } = await import("./fixtures");
  const admin = fixtureAdmin();
  const users: { id: string; email?: string }[] = [];
  for (let page = 1; ; page++) {
    const result = await admin.auth.admin.listUsers({ page, perPage: 100 });
    if (result.error) throw result.error;
    users.push(...result.data.users.filter(user => user.email && ownedEmails.has(user.email)));
    if (result.data.users.length < 100) break;
  }
  for (const user of users) {
    await cleanupFixtureUser(user.id);
    if (user.email) ownedEmails.delete(user.email);
  }
}

/**
 * A press on the middle of `target` reaches it: nothing drawn over it takes
 * the press. A sheet held inside a parent's stacking order once had part
 * photos and the top bar drawn over its buttons, which a click by role
 * would not notice.
 */
export async function expectPressReaches(target: Locator, what: string) {
  await expect
    .poll(
      () =>
        target.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          return Boolean(hit && (hit === el || el.contains(hit)));
        }),
      { message: `a press on ${what} reaches it` },
    )
    .toBe(true);
}

/**
 * The top bar is under an open sheet's scrim: a press on it lands on the
 * sheet. The bar is the page's banner (its <header>, outside the main).
 */
export async function expectTopBarCovered(page: Page) {
  const bar = page.getByRole("banner");
  await expect(bar, "the page has one top bar").toHaveCount(1);
  await expect
    .poll(() =>
      bar.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return Boolean(hit && !el.contains(hit));
      }),
    { message: "the top bar is under the sheet's scrim" })
    .toBe(true);
}


/**
 * After a resize, wait until the layout has settled: fonts loaded, two
 * frames drawn, and the page's width the same twice running. Then the page
 * must not be wider than the window, and when it is, the message names
 * what sticks out (so a picture taken straight after a resize can't hide
 * one that really is too wide, and can't fail for one that was mid-layout).
 */
export async function expectSettledWithin(page: Page, width: number, what: string) {
  const measure = () =>
    page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
      return document.documentElement.scrollWidth;
    });
  let last = -1;
  await expect
    .poll(async () => {
      const now = await measure();
      const steady = now === last;
      last = now;
      return steady;
    }, { message: `${what}: the layout settles after the resize`, timeout: 10_000 })
    .toBe(true);
  if (last <= width) return;
  const wide = await page.evaluate((w) => {
    const out: string[] = [];
    // Measured on the page, not the window: a focused field can leave the
    // page scrolled sideways. Inside a box that scrolls or clips, nothing
    // widens the page.
    const right = (el: Element) => el.getBoundingClientRect().right + window.scrollX;
    const clipped = (el: Element) => {
      for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) {
        if (getComputedStyle(up).overflowX !== "visible") return true;
      }
      return false;
    };
    for (const el of document.querySelectorAll("body *")) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && right(el) > w + 1 && !(el.parentElement && right(el.parentElement) > w + 1) && !clipped(el)) {
        const name = el.getAttribute("aria-label") ?? el.getAttribute("data-testid") ?? (el.textContent ?? "").trim().slice(0, 40);
        out.push(`${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""} "${name}" (right ${Math.round(right(el))}px, ${Math.round(r.width)}px wide)`);
      }
    }
    return out.slice(0, 8);
  }, width);
  expect(last, `${what} is ${last}px wide at ${width}px; what sticks out: ${wide.join("; ") || "no element: a moved or animated one left the page wide"}`).toBeLessThanOrEqual(width);
}

/**
 * Waits until Home's page answers a tap itself, in place. Before that its
 * choices are links and nothing more, and a tap opens the address as a page
 * (the tests of that, in home-sentence.spec.ts, do not call this). It is for
 * tests of what only the page's own answer does: the preview, the movements,
 * the words that change in place, what Back undoes.
 *
 * The band's arrow keys work from the same moment, and change nothing.
 */
export async function live(page: Page) {
  const choices = page.getByRole("group", { name: "Whose parts to show" }).getByRole("link");
  await expect(async () => {
    await choices.first().focus();
    await page.keyboard.press("ArrowRight");
    await expect(choices.nth(1)).toBeFocused({ timeout: 250 });
  }, "the band answers").toPass({ timeout: 20_000 });
  await choices.nth(1).blur();
}
