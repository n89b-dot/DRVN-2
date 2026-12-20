import { expect, test } from "@playwright/test";

/**
 * Changing page fades the page that leaves out over the one that has
 * arrived (PageFade, Tuner 2.2). DESIGN.md: the next tap can always
 * interrupt. Only the leaving page is captured, so a tap while its picture
 * is still fading must land on the live page underneath.
 *
 * React shows the new page's own content once the fade has ended; what is
 * there to tap during the fade is the frame (the bar, the rail, the menu).
 * So the tap here is on the new page's bar.
 *
 * Runs with motion on: the suite's default is reduce motion, under which
 * there is no fade to tap through.
 */
test.use({ contextOptions: { reducedMotion: "no-preference" } });

/** `settled`: the transition's `ready` has settled, either way. */
type Fade = { started: boolean; settled: boolean; done: boolean; tapDuringFade: boolean | null };

test("a tap while the old page fades lands on the new page (Tuner 2.2)", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  await page.evaluate(() => {
    const w = window as unknown as { __fade: Fade };
    w.__fade = { started: false, settled: false, done: false, tapDuringFade: null };
    const start = document.startViewTransition?.bind(document);
    if (start) {
      document.startViewTransition = ((arg: Parameters<typeof start>[0]) => {
        const t = start(arg);
        t.ready.then(
          () => { w.__fade.started = true; w.__fade.settled = true; },
          () => { w.__fade.settled = true; },
        );
        t.finished.finally(() => { w.__fade.done = true; });
        return t;
      }) as typeof document.startViewTransition;
    }
    document.addEventListener("click", () => {
      if (w.__fade.tapDuringFade === null && w.__fade.started) w.__fade.tapDuringFade = !w.__fade.done;
    }, true);
  });
  // Hold the fade for 4 seconds so the tap below is sure to come during it;
  // the real one is 140ms. Everything else about the fade is unchanged.
  await page.addStyleTag({ content: "::view-transition-old(.tuner-page) { animation-duration: 4s !important; }" });

  // The front door is outside the page groups and the Marketplace is in
  // (discover), so this is the widest fade: the whole old screen.
  await page.getByRole("link", { name: "Marketplace", exact: true }).first().click();
  await expect(page).toHaveURL(/\/marketplace$/);
  // The address changes before the fade starts: until the transition's
  // \`ready\` settles the browser is still capturing the old page, and a tap
  // then may not reach the page at all (CI run 49945604152 tapped about
  // 50ms after the address changed, in a 168ms gap with no frame drawn, and
  // the tap was lost). So wait for \`ready\`, then measure and tap: the fade
  // lasts 4s, so the tap still comes during it, which the end checks.
  // Without view transitions there is nothing to wait for.
  if (await page.evaluate(() => typeof document.startViewTransition === "function")) {
    await page.waitForFunction(() => (window as unknown as { __fade: Fade }).__fade.settled);
  }
  const signIn = page.getByRole("link", { name: "Sign in", exact: true }).first();
  await signIn.waitFor();
  const box = (await signIn.boundingBox())!;
  // A raw tap at the link's place, not locator.click(): that waits until the
  // link can be hit, which is the very thing under test.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page).toHaveURL(/\/login/);
  const fade = await page.evaluate(() => (window as unknown as { __fade: Fade }).__fade);
  // Where the browser has view transitions, the tap must have come while the
  // old page was still fading; without them the page simply changed.
  if (fade.started) expect(fade.tapDuringFade, "the tap came while the old page was fading").toBe(true);
});
