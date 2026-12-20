// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { isNight, turnTheme } from "./theme-turn";

/** The theme turns over behind the red line, or at once with less movement (round 9, 28). */

const reduced = (on: boolean) =>
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: on && query.includes("reduce"), media: query }));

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
    reduced(false);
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

  it("changes at once, with no line, for a person who asked for less movement", () => {
    reduced(true);
    document.documentElement.dataset.theme = "dark";
    turnTheme();
    expect(document.startViewTransition).not.toHaveBeenCalled();
    expect(isNight()).toBe(false);
    expect(document.cookie).toContain("ls-theme=day");
    expect(document.querySelector(".turnline")).toBeNull();
  });
});
