import { expect, test, type Page } from "@playwright/test";
import { takePicture } from "./take-picture";

/**
 * Pictures of the theme turning over, for review (round 9, 28): the red
 * line part-way across the Marketplace, the night uncovered behind it, at
 * 390 and 1440, kept with the run (test-results/design/theme-turn/). The
 * turn is held at its middle so the picture is the same every run.
 *
 * Movement is on here (the rest of the suite runs with reduced motion, where
 * the theme changes at once: theme-turn.test.ts covers that).
 */
const SHOTS = "test-results/design/theme-turn";

test.use({ contextOptions: { reducedMotion: "no-preference" } });

/** Hold the turn's own animations (the view transition's, not the page's
 *  others, some of which loop for ever and have no middle) at `fraction`
 *  of their length. */
async function holdTurn(page: Page, fraction: number) {
  await page.waitForFunction(() =>
    document.getAnimations().some((a) => (a.effect as KeyframeEffect | null)?.pseudoElement?.startsWith("::view-transition")),
  );
  await page.evaluate((at) => {
    for (const animation of document.getAnimations()) {
      if (!(animation.effect as KeyframeEffect | null)?.pseudoElement?.startsWith("::view-transition")) continue;
      const timing = animation.effect!.getComputedTiming();
      const duration = Number(timing.duration);
      animation.pause();
      if (Number.isFinite(duration)) animation.currentTime = Number(timing.delay ?? 0) + duration * at;
    }
  }, fraction);
}

async function release(page: Page) {
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) {
      if ((animation.effect as KeyframeEffect | null)?.pseudoElement?.startsWith("::view-transition")) animation.finish();
    }
  });
  await expect(page.locator("html")).not.toHaveAttribute("data-turning");
}

test.describe("the theme turning over", () => {
  for (const width of [390, 1440]) {
    test(`part-way across, ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await page.goto("/marketplace");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");

      if (width < 768) {
        await page.getByRole("button", { name: "Open the menu", exact: true }).click();
        // The moon at the foot of the phone menu.
        await page.getByRole("dialog", { name: "Menu", exact: true }).getByRole("button", { name: "Switch to dark theme", exact: true }).click();
      } else {
        await page.getByRole("button", { name: "Switch to dark theme", exact: true }).click();
      }
      await holdTurn(page, 0.5);
      await expect(page.locator("html")).toHaveAttribute("data-turning", "");
      await takePicture(page, { path: `${SHOTS}/turning-${width}.png`, animations: "allow" });

      await release(page);
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    });
  }
});
