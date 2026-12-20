import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { assertIsolatedTestTarget } from "../tests/support/test-target";
import { takePicture } from "./take-picture";

/**
 * Pictures of Import for review (6.3b), the 6.1 way: each state is made, then
 * drawn at 390, 1024 and 1440, light and dark, kept with the run
 * (test-results/design/) and attached to the test. Not compared. A state
 * that fails does not stop the rest: the failures are reported together.
 *
 *   - the link form, filled from ?url= (nothing is read until Import listing)
 *   - the paste form, opened by ?paste=1
 *   - ?url= with an address the import would refuse: the field stays empty
 *   - reading: the needle sweeps above the steps (held by stalling the polls)
 *   - several parts in one post: each a row that is a button
 *   - an import that failed (the read itself): said, with Try again
 *   - a page behind a login: the import asks for the post's text, and
 *     finishes the same import from it
 *   - a link from a site that is never read (Craigslist): the paste form
 *     asks for the text at once, before anything is fetched
 *
 * The two failed imports are rows made here and opened with ?resume=, since
 * the test server refuses the local pages a real failed read would need.
 *
 * The importer's AI layer runs in stub mode here, as in listing-import.spec.
 */
assertIsolatedTestTarget({ url: process.env.NEXT_PUBLIC_SUPABASE_URL, projectRef: process.env.E2E_TEST_PROJECT_REF });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const stamp = Date.now();
const password = "import-pictures-fixture-only";
// `fresh` has never imported (the rights tick shows); the rest have. A member
// may start ten imports an hour (RATE_LIMITS.importListing), and each state
// that starts one runs six times (three widths, two themes), so each has its
// own member: `seasoned` reads, `parts` finds several parts, `paste` is asked
// for the text. `seasoned` also owns the two failed imports, which start nothing.
const people = { fresh: "", seasoned: "", parts: "", paste: "" };
const failed = { read: "", walled: "" };
const CRAIGSLIST = "https://sfbay.craigslist.org/sfc/pts/d/san-francisco-apr-intake/7812345678.html";
const LINK = "https://forum.example.com/threads/fs-apr-downpipe.412/";
const PART_OUT_POST = [
  "PART OUT — mk7 GTI, everything must go",
  "APR intake - $250",
  "IE intercooler - $500",
  "034 dogbone insert - $60",
  "Neuspeed springs - $180",
].join("\n");
const ONE_PART_POST = [
  "FS: IE intercooler mk7 golf r / gti.",
  "Used about 10k miles, some bent fins but nothing bad.",
  "$450 shipped obo. Located Ft Lauderdale.",
].join("\n");

test.beforeAll(async () => {
  for (const who of ["fresh", "seasoned", "parts", "paste"] as const) {
    const made = await admin.auth.admin.createUser({ email: `import-${who}-${stamp}@example.test`, password, email_confirm: true });
    if (made.error) throw made.error;
    people[who] = made.data.user.id;
    await admin.from("profiles").update({ username: `import${who}${stamp}`, display_name: `Import ${who}` }).eq("id", made.data.user.id).throwOnError();
  }
  await admin
    .from("profiles")
    .update({ import_attested_at: new Date().toISOString() })
    .in("id", [people.seasoned, people.parts, people.paste])
    .throwOnError();
  // Failed imports, as the engine leaves them (status is guarded only on
  // update). source_mode is url or paste; error codes are the engine's own.
  const made = await admin
    .from("listing_imports")
    .insert([
      { user_id: people.seasoned, source_mode: "paste", source_adapter: "paste", status: "failed", error_code: "ai_failed" },
      {
        user_id: people.seasoned,
        source_mode: "url",
        source_adapter: "generic",
        source_url: LINK,
        source_domain: "forum.example.com",
        status: "failed",
        error_code: "source_login_required",
      },
    ])
    .select("id, error_code")
    .throwOnError();
  failed.read = made.data!.find((row) => row.error_code === "ai_failed")!.id;
  failed.walled = made.data!.find((row) => row.error_code === "source_login_required")!.id;
});

test.afterAll(async () => {
  for (const id of Object.values(people)) {
    if (!id) continue;
    await admin.from("listing_imports").delete().eq("user_id", id).throwOnError();
    await admin.from("listings").delete().eq("seller_id", id).throwOnError();
    const deleted = await admin.auth.admin.deleteUser(id);
    if (deleted.error) throw deleted.error;
  }
});

/** Paste a post and start building: the paste form, already open. */
async function pastePost(page: Page, post: string) {
  await page.getByLabel(/your existing listing/i).fill(post);
  await page.getByRole("button", { name: /build my listing/i }).click();
}

test("import pictures: the forms, reading, several parts, failures and paste, at 390, 1024 and 1440, light and dark (6.3b)", async ({ browser }, testInfo) => {
  test.setTimeout(900_000);
  const failures: string[] = [];
  const baseURL = testInfo.project.use.baseURL ?? "http://localhost:3000";
  type Session = Awaited<ReturnType<import("@playwright/test").BrowserContext["storageState"]>>;
  const sessions: Partial<Record<keyof typeof people, Session>> = {};
  const session = async (who: keyof typeof people) => {
    if (sessions[who]) return sessions[who];
    const context = await browser.newContext({ baseURL });
    try {
      const page = await context.newPage();
      await page.goto("/login");
      await page.getByLabel(/email/i).fill(`import-${who}-${stamp}@example.test`);
      await page.getByLabel(/^password$/i).fill(password);
      await page.getByRole("button", { name: /log in|sign in/i }).click();
      await expect(page).not.toHaveURL(/\/login/);
      sessions[who] = await context.storageState();
      return sessions[who];
    } finally {
      await context.close();
    }
  };
  type Shot = { name: string; as: keyof typeof people; path: string; make: (page: Page) => Promise<void> };
  const shots: Shot[] = [
    {
      name: "link-filled",
      as: "fresh",
      path: `/sell/import?url=${encodeURIComponent(LINK)}`,
      make: async (page) => {
        await expect(page.getByLabel(/paste the listing url/i)).toHaveValue(LINK);
        await expect(page.getByLabel(/this is my own listing/i)).toBeVisible();
        // It only fills the field: nothing is being read.
        await expect(page.getByRole("status")).toHaveCount(0);
        await expect(page.getByText("expires after 48 hours")).toHaveCount(1);
      },
    },
    {
      name: "paste-open",
      as: "fresh",
      path: "/sell/import?paste=1",
      make: async (page) => {
        await expect(page.getByLabel(/your existing listing/i)).toBeVisible();
        await expect(page.getByRole("button", { name: /build my listing/i })).toBeVisible();
      },
    },
    {
      name: "link-refused",
      as: "fresh",
      path: `/sell/import?url=${encodeURIComponent("javascript:alert(1)")}`,
      make: async (page) => {
        await expect(page.getByLabel(/paste the listing url/i)).toHaveValue("");
      },
    },
    {
      name: "reading",
      as: "seasoned",
      path: "/sell/import?paste=1",
      make: async (page) => {
        // Let the start through, then hold every poll: the page stays on reading.
        let actions = 0;
        await page.route("**/sell/import**", async (route) => {
          const request = route.request();
          if (request.method() === "POST" && request.headers()["next-action"]) {
            actions += 1;
            if (actions > 1) return; // held: never answered while the picture is taken
          }
          await route.fallback();
        });
        await pastePost(page, ONE_PART_POST);
        const reading = page.getByRole("status");
        await expect(reading).toContainText("Building your draft");
        // The step running is the current one; the rest are still to come.
        await expect(reading.getByRole("listitem").first()).toHaveAttribute("aria-current", "step");
        await expect(reading.getByRole("list", { name: /import progress/i })).toBeVisible();
      },
    },
    {
      name: "several-parts",
      as: "parts",
      path: "/sell/import?paste=1",
      make: async (page) => {
        await pastePost(page, PART_OUT_POST);
        await expect(page.getByText(/we found \d+ parts in this listing/i)).toBeVisible({ timeout: 30_000 });
        await expect(page.getByRole("button", { name: /APR intake/i })).toBeVisible();
      },
    },
    {
      name: "failed",
      as: "seasoned",
      path: `/sell/import?resume=${failed.read}`,
      make: async (page) => {
        await expect(page.getByRole("alert").filter({ hasText: "We hit a wall reading that" })).toBeVisible({ timeout: 30_000 });
        // Focus moves to the message for screen readers; it isn't a control, so no ring.
        await expect
          .poll(() =>
            page.evaluate(() => {
              const box = document.activeElement;
              if (!box?.querySelector('[role="alert"]')) return "not focused";
              return getComputedStyle(box).outlineStyle;
            }),
          )
          .toBe("none");
        await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
        await expect(page.getByLabel(/paste the listing you already wrote/i)).toHaveCount(0);
        await expect(page.getByRole("button", { name: /start a different import/i })).toBeVisible();
      },
    },
    {
      name: "wall-paste",
      as: "seasoned",
      path: `/sell/import?resume=${failed.walled}`,
      make: async (page) => {
        await expect(page.getByRole("alert").filter({ hasText: /needs a login we don't have/i })).toBeVisible({ timeout: 30_000 });
        await expect(page.getByLabel(/paste the listing you already wrote/i)).toBeVisible();
        await expect(page.getByRole("button", { name: /finish the import/i })).toBeVisible();
      },
    },
    {
      name: "paste-asked",
      as: "paste",
      path: `/sell/import?url=${encodeURIComponent(CRAIGSLIST)}`,
      make: async (page) => {
        await expect(page.getByLabel(/paste the listing url/i)).toHaveValue(CRAIGSLIST);
        await page.getByRole("button", { name: /import listing/i }).click();
        await expect(page.getByText(/Craigslist can't be read directly/)).toBeVisible({ timeout: 30_000 });
        await expect(page.getByLabel(/your existing listing/i)).toBeVisible();
      },
    },
  ];
  for (const shot of shots) {
    await test.step(shot.name, async () => {
      for (const theme of ["light", "dark"] as const) {
        for (const width of [390, 1024, 1440]) {
          let context;
          try {
            context = await browser.newContext({ baseURL, viewport: { width, height: 900 }, storageState: await session(shot.as) });
            if (theme === "dark") await context.addCookies([{ name: "ls-theme", value: "night", url: baseURL }]);
            const page = await context.newPage();
            await page.goto(shot.path);
            await expect(page.getByRole("heading", { level: 1 })).toHaveText("Bring a listing with you.");
            await expect(page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: /list a part/i })).toBeVisible();
            if (theme === "dark") await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
            else await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");
            await shot.make(page);
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
            await page.setViewportSize({ width, height: Math.max(900, await page.evaluate(() => document.documentElement.scrollHeight)) });
            const file = `test-results/design/import/${shot.name}-${width}-${theme}.png`;
            await takePicture(page, { path: file, animations: "disabled" });
            await testInfo.attach(`import, ${shot.name}, ${width}px, ${theme}`, { path: file, contentType: "image/png" });
          } catch (error) {
            failures.push(`${shot.name} at ${width}px, ${theme}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
          } finally {
            await context?.close();
          }
        }
      }
    });
  }
  expect(failures, "every state's pictures").toEqual([]);
});
