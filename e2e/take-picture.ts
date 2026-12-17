import { test } from "@playwright/test";

/** Chromium's own passing fault, not the page's: a picture it could not take. */
const COULD_NOT_CAPTURE = "Unable to capture screenshot";

/**
 * Takes a picture (a page's or a piece's), and takes it once more if
 * Chromium answered "Unable to capture screenshot". It came twice in round
 * 9, on two different pictures that pass on every other run (states 1440
 * light, sell 390 light). Any other error stands. A picture taken again is
 * said in the test's notes and in its output.
 */
export async function takePicture<Options extends { path?: string }>(
  target: { screenshot(options?: Options): Promise<Buffer> },
  options?: Options
): Promise<Buffer> {
  try {
    return await target.screenshot(options);
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes(COULD_NOT_CAPTURE)) throw error;
    const which = options?.path ?? "a picture with no file";
    test.info().annotations.push({ type: "picture taken again", description: `${which}: ${COULD_NOT_CAPTURE}` });
    console.warn(`[pictures] ${which}: "${COULD_NOT_CAPTURE}", taken again`);
    return await target.screenshot(options);
  }
}
