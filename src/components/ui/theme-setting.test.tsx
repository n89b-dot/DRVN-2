// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { turnTheme } from "@/lib/theme-turn";

import { ThemeSetting } from "./theme-setting";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  delete document.documentElement.dataset.theme;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  delete document.documentElement.dataset.theme;
});

const pressed = () => [...host.querySelectorAll("button")].filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent);

/** Settings' Appearance row: Light and Dark, in step with the bar's and the menu's switch (round 9, phone menu). */
describe("ThemeSetting", () => {
  it("chooses the theme and keeps it in the cookie", () => {
    act(() => root.render(<ThemeSetting />));
    expect(host.querySelector('[role="group"]')?.getAttribute("aria-label")).toBe("Theme");
    expect(pressed()).toEqual(["Light"]);
    act(() => [...host.querySelectorAll("button")].find((b) => b.textContent === "Dark")!.click());
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.cookie).toContain("ls-theme=night");
    expect(pressed()).toEqual(["Dark"]);
    // Choosing the one already chosen changes nothing.
    act(() => [...host.querySelectorAll("button")].find((b) => b.textContent === "Dark")!.click());
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("follows a turn made by another switch on the page", () => {
    act(() => root.render(<ThemeSetting />));
    act(() => turnTheme());
    expect(pressed()).toEqual(["Dark"]);
    act(() => turnTheme());
    expect(pressed()).toEqual(["Light"]);
    expect(document.cookie).toContain("ls-theme=day");
  });
});
