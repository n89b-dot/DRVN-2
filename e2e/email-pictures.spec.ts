import { test } from "@playwright/test";

import { EMAIL_SAMPLES } from "./email-samples";
import { takePicture } from "./take-picture";

/**
 * Pictures of the emails for review (7.3d), at 390 and 1440, light and dark,
 * kept with the run (test-results/design/emails/): the order emails, the
 * saved-search digest and the four sign-in emails, all in the one template,
 * drawn from sample values. The site is not opened: each email is the page.
 * Dark is the reader's dark setting (`prefers-color-scheme`), which is all a
 * mail app can pass on.
 */
const WIDTHS = [390, 1440];
const THEMES = ["light", "dark"] as const;

for (const sample of EMAIL_SAMPLES) {
  test(`email: ${sample.name}`, async ({ page }, testInfo) => {
    for (const width of WIDTHS) {
      for (const theme of THEMES) {
        await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
        await page.emulateMedia({ colorScheme: theme });
        await page.setContent(sample.html(), { waitUntil: "load" });
        const file = `test-results/design/emails/${sample.name}-${width}-${theme}.png`;
        await takePicture(page, { path: file, fullPage: true });
        await testInfo.attach(`email, ${sample.name}, ${width}px, ${theme}`, { path: file, contentType: "image/png" });
      }
    }
  });
}
