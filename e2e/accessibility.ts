import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/** Applicable WCAG A/AA rules fail at every impact level. Automated scans
 * complement the separately recorded manual/device acceptance matrix. */
export async function assertAccessible(page: Page, label: string) {
  // After a link is followed the address changes before the next page's title
  // arrives. Wait for it: a page that never gets one still fails here.
  await expect(page, `${label} has a title`).toHaveTitle(/\S/);
  // A loading placeholder has a main of its own, so a visible main is not
  // the finished page. Every placeholder says "Loading…" once to a screen
  // reader (src/components/ui/skeleton.tsx): wait until none is left.
  await expect(
    page.locator('[role="status"]').filter({ hasText: /^\s*Loading\b.*…\s*$/ }),
    `${label} has finished loading`
  ).toHaveCount(0);
  await expect
    .poll(
      () =>
        page
          .locator("main [data-reveal]")
          .evaluateAll((elements) =>
            elements.every(
              (element) => Number(getComputedStyle(element).opacity) >= 0.999
            )
          ),
      { message: "revealed content has settled" }
    )
    .toBe(true);
  // A piece still on its way (a chosen tab's black piece sliding under its
  // words) is a moment, not the page: read the colours once nothing that ends
  // is still moving. Only what runs in time: a row's edges that follow its
  // scroll (a scroll-driven animation) are always "running" and never move
  // on their own.
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            document
              .getAnimations()
              .filter(
                (run) =>
                  run.timeline === document.timeline &&
                  run.playState === "running" &&
                  run.effect?.getComputedTiming().endTime !== Infinity
              ).length
        ),
      { message: `${label} has stopped moving` }
    )
    .toBe(0);

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();

  expect(
    results.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      nodes: violation.nodes.map((node) => ({
        target: node.target,
        summary: node.failureSummary,
      })),
    })),
    `WCAG A/AA violations: ${label}`
  ).toEqual([]);
}
