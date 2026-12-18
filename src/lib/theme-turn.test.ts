// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { isNight, turnTheme } from "./theme-turn";

/** The theme turns over behind the red line (round 9, 28). */

let finish: () => void;
beforeEach(() => {
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.turning;
  document.cookie = "ls-theme=; max-age=0; path=/";
  (document as { startViewTransition?: unknown }).startViewTransition = vi.fn((update: () => void) => {
    update();
    return { finished: new Promise<void>((resolve) => (finish = resolve)) };
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete (document as { startViewTransition?: unknown }).startViewTransition;
});

describe("turnTheme", () => {
  it("crosses the red line over the page, then clears it away", async () => {
    const changed = vi.fn();
    turnTheme(changed);
    expect(document.startViewTransition).toHaveBeenCalledOnce();
    expect(isNight()).toBe(true);
    expect(changed).toHaveBeenCalledOnce();
    expect(document.cookie).toContain("ls-theme=night");
    expect(document.documentElement.dataset.turning).toBe("");
    expect(document.querySelector(".turnline")).not.toBeNull();
    finish();
    await Promise.resolve();
    await Promise.resolve();
    expect(document.documentElement.dataset.turning).toBeUndefined();
    expect(document.querySelector(".turnline")).toBeNull();
  });
});
