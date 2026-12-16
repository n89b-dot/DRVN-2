import { expect, test } from "@playwright/test";

import { fixtureAdmin } from "./fixtures";
import {
  addCar,
  cleanupE2eUsers,
  enableSellerPayouts,
  makeUser,
  publishListing,
  sellCommitButton,
  signUp,
} from "./helpers";

/**
 * Phase 6 authed flows, end to end against a real server + Supabase:
 *
 * 1. The gallery DropZone — uploads through the picker path, rejects
 *    non-image files with a human message instead of the storage bucket's
 *    raw mime error (setInputFiles bypasses accept=, same as drag-and-drop).
 * 2. The sell form's payouts gate — checklist names the blocker up front,
 *    the publish CTA is aria-disabled but still focusable/announced, and the
 *    gate lifts once payouts are enabled.
 */

const stamp = Date.now();
const seller = makeUser("craft", stamp);
const carName = `E2E Craft Car ${stamp}`;

// One user, one car, two dependent tests — strictly in order.
test.describe.configure({ mode: "serial" });

let editPath: string;

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signUp(page, seller);
  await addCar(page, carName);
  editPath = new URL(page.url()).pathname;
  await page.close();
});

test.afterAll(async () => {
  await cleanupE2eUsers();
});

async function signInFresh(page: import("@playwright/test").Page) {
  await page.goto("/login");
  await page.getByLabel(/email/i).fill(seller.email);
  await page.getByLabel(/^password$/i).fill(seller.password);
  await page.getByRole("button", { name: /log in|sign in/i }).click();
  await page.waitForURL(/\/home/);
}

test("gallery drop zone: uploads images, refuses non-images with a human message", async ({
  page,
}) => {
  await signInFresh(page);
  await page.goto(editPath);

  const zone = page.getByRole("button", { name: /add the first photos/i });
  await expect(zone).toBeVisible();

  // Tiny valid PNG (1×1) through the picker path.
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64"
  );
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: "wheel.png", mimeType: "image/png", buffer: png });

  // Upload lands: a thumb appears and the zone's copy flips to "more".
  await expect(page.getByRole("button", { name: /add more photos/i })).toBeVisible({
    timeout: 20_000,
  });

  // A non-image bypasses accept= (as drag-and-drop does) and must be refused
  // by the client filter, not the storage bucket.
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hi") });
  await expect(page.getByText(/photos only — notes\.txt isn't an image/i)).toBeVisible();
});

test("sell publish: respects the configured payment mode and payout readiness", async ({ page }) => {
  await signInFresh(page);
  await page.goto("/sell");

  if (process.env.PAYMENTS_MODE === "stub") {
    // Stub checkout intentionally does not require a real Connect account.
    await expect(sellCommitButton(page)).not.toHaveAttribute("aria-disabled", "true");
    await expect(page.locator("#publish-checklist")).not.toContainText(/payouts aren't set up/i);
    await expect(page.getByText("Set up payouts to publish")).toHaveCount(0);
    return;
  }

  // R-audit-sell: the blocker is named before the first field, with its fix,
  // on a phone as on a desktop — not only in the checklist above Publish.
  await page.setViewportSize({ width: 375, height: 812 });
  const notice = page.getByTestId("alert").filter({ hasText: "Set up payouts to publish" });
  await expect(notice).toBeVisible();
  await expect(notice.getByRole("link", { name: /set up payouts/i })).toHaveAttribute("href", "/payouts");
  const noticeTop = (await notice.boundingBox())!.y;
  const photosTop = (await page.locator("#sell-photos").boundingBox())!.y;
  expect(noticeTop).toBeLessThan(photosTop);
  // The pinned bar says why its Publish is greyed out.
  await expect(page.getByRole("region", { name: "Publish listing", exact: true })).toContainText(/payouts needed to publish/i);
  await page.setViewportSize({ width: 1280, height: 900 });

  // The CTA is aria-disabled — present, focusable, described by the visible
  // note beside it and the checklist — not vanished from the tab order.
  const checklist = page.locator("#publish-checklist");
  await expect(checklist).toContainText(/payouts aren't set up/i);
  await expect(page.locator("#publish-blocked-note")).toBeVisible();
  const publish = sellCommitButton(page);
  await expect(publish).toHaveAttribute("aria-disabled", "true");
  await expect(publish).toHaveAttribute("aria-describedby", "publish-blocked-note publish-checklist");
  await publish.focus();
  await expect(publish).toBeFocused();

  // A gated activation goes nowhere — keyboard Enter on the focused button,
  // which is exactly the interaction a `disabled` button would make impossible.
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/sell/);

  // Flip payouts (what Connect onboarding earns) and the gate lifts.
  await enableSellerPayouts(seller.username);
  await page.reload();
  await expect(sellCommitButton(page)).not.toHaveAttribute(
    "aria-disabled",
    "true"
  );
  await expect(page.locator("#publish-checklist")).not.toContainText(/payouts aren't set up/i);
  await expect(page.getByText("Set up payouts to publish")).toHaveCount(0);
});

test("sell: a listing without a photo can't publish, but saves as a draft", async ({ page }) => {
  await enableSellerPayouts(seller.username);
  await signInFresh(page);
  await page.goto("/sell");
  await page.getByLabel(/title/i).fill(`E2E photo-less part ${stamp}`);
  await page.getByLabel(/^category/i).selectOption({ index: 1 });
  await page.getByLabel(/asking price/i).fill("90");
  await page.locator('input[name="shipping"]').fill("10");

  // M-5/W-2: a public listing leads with its photo — publishing is refused.
  await sellCommitButton(page).click();
  await expect(page).toHaveURL(/\/sell(\?|$)/);
  await expect(page.getByText(/add at least one photo/i).first()).toBeVisible();

  // Drafts are where the photos get added, so a draft saves without one.
  await page.getByTestId("action-footer").getByRole("button", { name: /save draft/i }).click();
  await expect(page).toHaveURL(/\/listings\/[\w-]+\/edit\?saved=draft/);
});

test("sell: one chosen photo is one photo on the listing", async ({ page }) => {
  // The upload queue once started uploads inside a React state updater, which
  // React may run more than once — one file became 3–5 gallery rows.
  await enableSellerPayouts(seller.username);
  await signInFresh(page);
  const path = await publishListing(page, { title: `E2E one photo ${stamp}`, price: "60", shipping: "10" });
  const images = await fixtureAdmin()
    .from("listing_images")
    .select("url")
    .eq("listing_id", path.split("/").pop()!)
    .throwOnError();
  expect(images.data).toHaveLength(1);
});
