import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";

/**
 * Responsive regression floor for the anonymous surfaces: no horizontal
 * overflow at any supported viewport, plus visual baselines with animations
 * frozen and volatile regions (network images, live listing/feed content)
 * masked so the baselines stay deterministic across data changes.
 */

// Visual baselines need the same conditional sections on an empty test DB.
// This fixture is scoped to this suite and never uses the shared application env.
const visualId = randomUUID();
let visualUserId: string | undefined;
const visualAdmin = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
test.beforeAll(async () => {
  const admin = visualAdmin();
  const user = await admin.auth.admin.createUser({ email: `e2e-visual-${visualId}@drvn.test`, email_confirm: true });
  if (user.error || !user.data.user) throw user.error || new Error("Visual fixture user missing");
  visualUserId = user.data.user.id;
  const path = `${visualUserId}/visual.png`;
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aB9kAAAAASUVORK5CYII=", "base64");
  const upload = await admin.storage.from("car-images").upload(path, png, { contentType: "image/png" });
  if (upload.error) throw upload.error;
  const cover = admin.storage.from("car-images").getPublicUrl(path).data.publicUrl;
  const car = await admin.from("cars").insert({ owner_id: visualUserId, slug: `visual-${visualId}`, make: "Visual fixture build", is_public: true, cover_image_url: cover });
  if (car.error) throw car.error;
  const listing = await admin.from("listings").insert({ seller_id: visualUserId, title: "Visual fixture part", category: "performance", price_cents: 10000, shipping_cents: 0, currency: "USD", status: "active" });
  if (listing.error) throw listing.error;
});
test.afterAll(async () => {
  if (!visualUserId) return;
  const admin = visualAdmin();
  const removed = await admin.storage.from("car-images").remove([`${visualUserId}/visual.png`]);
  if (removed.error) throw removed.error;
  const deleted = await admin.auth.admin.deleteUser(visualUserId);
  if (deleted.error) throw deleted.error;
});

const VIEWPORTS = [
  { width: 375, height: 812 },
  { width: 430, height: 932 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
] as const;

const ROUTES = ["/", "/marketplace", "/login", "/signup", "/protection"] as const;

function slug(route: string) {
  return route === "/" ? "landing" : route.replace(/^\//, "").replace(/\//g, "-");
}

/** Freeze motion and dev-mode chrome before measuring or screenshotting. */
async function settle(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  await page.addStyleTag({
    content: [
      "*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }",
      // Next dev-tools overlay is not the product.
      "nextjs-portal { display: none !important; }",
      // The masked inventory region must extend beyond the viewport regardless
      // of how many synthetic listings another suite retained for its ledger.

    ].join("\n"),
  });
  // The front door draws the newest live listings, so how it looks depends
  // on what other suites left behind. Hidden by a direct style (see the CSP
  // note below). e2e/landing-hero.spec.ts checks the
  // parts on the unmodified page, at 390–1440 in both themes.
  await page.getByRole("region", { name: "For sale now", exact: true }).evaluateAll(elements => elements.forEach(element => { (element as HTMLElement).style.display = "none"; }));
  // The same parts beside the sign-in pages' form (7.2): hidden, keeping
  // their box so the form sits where it does, and marked so the mask leaves
  // their pictures alone. A mask paints over hidden images too, and drew
  // boxes whenever the newest parts had photos.
  await page.getByRole("complementary", { name: "For sale now", exact: true }).evaluateAll(elements => elements.forEach(element => {
    (element as HTMLElement).style.visibility = "hidden";
    (element as HTMLElement).dataset.unmasked = "";
  }));
  if (path === "/marketplace") {
    // Direct style properties work under the enforced nonce CSP; an unnonced
    // injected stylesheet is correctly blocked by the browser.
    // The front's first two sections are the same on every run; the ones after
    // them come and go with what is for sale.
    await expect(page.getByRole("list", { name: "Categories", exact: true })).toBeVisible();
    await page.getByRole("heading", { level: 2, name: /^(Shop by part type|More ways to shop|Just listed)$/ }).evaluateAll(headings => headings.forEach(heading => { heading.closest("section")!.style.visibility = "hidden"; }));
  }
  await page.evaluate(() => document.fonts.ready);
}

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth, `horizontal overflow on ${label}`).toBeLessThanOrEqual(clientWidth + 1);
}

for (const vp of VIEWPORTS) {
  test.describe(`${vp.width}x${vp.height}`, () => {
    // Light: the theme is the `ls-theme` cookie, and the browser's colour
    // scheme never reached the page, so these baselines were always light.
    test.use({ viewport: { width: vp.width, height: vp.height } });

    for (const route of ROUTES) {
      test(`${route} fits and matches baseline`, async ({ page }) => {
        await settle(page, route);
        await assertNoHorizontalOverflow(page, `${route} @ ${vp.width}x${vp.height}`);

        // Data-driven regions vary run to run (listings, feed tiles, remote
        // images) — mask them; the layout around them is what's under test.
        const mask = [
          // Every picture but those in a hidden aside (settle above).
          page.locator("img:not([data-unmasked] img)"),
          // The protection page's cards: the direct children of its one
          // section (each is a card; nothing else on these routes is).
          ...(route === "/protection" ? [page.locator("main section > div")] : []),
          page.getByRole("list", { name: "Parts for sale", exact: true }),
        ];
        const name = `${slug(route)}-${vp.width}x${vp.height}`;
        // The same picture, kept with CI's design screenshots on every run, so
        // a deliberate change of look can take its new baselines from CI's own
        // renders (the Linux ones CI compares against) without a Linux machine.
        await page.screenshot({
          path: `test-results/design/responsive/${name}-chromium-${process.platform}.png`,
          animations: "disabled",
          caret: "hide",
          scale: "css",
          mask,
        });
        // 0.2% of the picture: room for a few anti-aliased edges, not for a
        // moved line (2% let a whole row of text change unseen).
        await expect(page).toHaveScreenshot(`${name}.png`, { animations: "disabled", mask, maxDiffPixelRatio: 0.002 });
      });
    }
  });
}

// Smallest supported width: overflow smoke only — no baselines at 320.
test.describe("320x700 smoke", () => {
  test.use({ viewport: { width: 320, height: 700 } });

  for (const route of ROUTES) {
    test(`${route} has no horizontal overflow at 320`, async ({ page }) => {
      await settle(page, route);
      await assertNoHorizontalOverflow(page, `${route} @ 320x700`);
    });
  }
});
