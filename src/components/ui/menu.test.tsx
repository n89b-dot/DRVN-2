// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Menu, type MenuItem } from "./menu";

/**
 * Menu's keys and roles: a menu button's, so a keyboard and a screen reader
 * can open it, move in it, choose and leave as they do anywhere else.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const chose = vi.fn();
const items: MenuItem[] = [
  { key: "all", label: "All parts", onSelect: () => chose("all") },
  { key: "car", label: "2019 Alfa Romeo Giulia Quadrifoglio Verde Carbon Ceramic Edition", onSelect: () => chose("car") },
  { key: "following", label: "Following", onSelect: () => chose("following") },
];

function draw(form: "choice" | "actions" = "choice") {
  act(() => root.render(<Menu label="Showing All parts. Change whose parts" opener={<span>All</span>} items={items} form={form} chosen={form === "choice" ? "car" : undefined} />));
}
const opener = () => host.querySelector<HTMLButtonElement>(".menu__opener")!;
const list = () => host.querySelector<HTMLElement>('[role="menu"]');
const rows = () => Array.from(host.querySelectorAll<HTMLElement>("[data-menu-row]"));
const focused = () => document.activeElement?.textContent;
const key = (target: Element, name: string) => act(() => target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true })));

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  chose.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("Menu", () => {
  it("names its opener, says it opens a menu, and draws no list while shut", () => {
    draw();
    expect(opener().getAttribute("aria-label")).toBe("Showing All parts. Change whose parts");
    expect(opener().getAttribute("aria-haspopup")).toBe("menu");
    expect(opener().getAttribute("aria-expanded")).toBe("false");
    expect(list()).toBeNull();
  });

  it("opens on a press, on the chosen row, and marks only it checked", () => {
    draw();
    act(() => opener().click());
    expect(opener().getAttribute("aria-expanded")).toBe("true");
    expect(list()?.getAttribute("aria-label")).toBe("Showing All parts. Change whose parts");
    expect(rows().map((r) => [r.getAttribute("role"), r.getAttribute("aria-checked")])).toEqual([
      ["menuitemradio", "false"],
      ["menuitemradio", "true"],
      ["menuitemradio", "false"],
    ]);
    expect(focused()).toContain("Giulia");
  });

  it("arrows move and wrap, Home and End go to the ends", () => {
    draw();
    act(() => opener().click());
    key(list()!, "ArrowDown");
    expect(focused()).toBe("Following");
    key(list()!, "ArrowDown");
    expect(focused()).toBe("All parts");
    key(list()!, "ArrowUp");
    expect(focused()).toBe("Following");
    key(list()!, "Home");
    expect(focused()).toBe("All parts");
    key(list()!, "End");
    expect(focused()).toBe("Following");
  });

  it("Down on the opener opens on the chosen row, Up on the last", () => {
    draw();
    key(opener(), "ArrowUp");
    expect(focused()).toBe("Following");
    key(list()!, "Escape");
    key(opener(), "ArrowDown");
    expect(focused()).toContain("Giulia");
  });

  it("Enter or Space chooses, closes, and puts focus back on the opener", () => {
    draw();
    act(() => opener().click());
    key(list()!, "Home");
    act(() => (document.activeElement as HTMLElement).click());
    expect(chose).toHaveBeenCalledWith("all");
    expect(list()).toBeNull();
    expect(document.activeElement).toBe(opener());
    act(() => opener().click());
    key(list()!, "End");
    key(list()!, " ");
    expect(chose).toHaveBeenLastCalledWith("following");
    expect(list()).toBeNull();
  });

  it("Escape closes without choosing and returns to the opener; Tab closes", () => {
    draw();
    act(() => opener().click());
    key(list()!, "Escape");
    expect(list()).toBeNull();
    expect(chose).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(opener());
    act(() => opener().click());
    key(list()!, "Tab");
    expect(list()).toBeNull();
  });

  it("drawing it again while open leaves focus where the member moved it", () => {
    draw();
    act(() => opener().click());
    key(list()!, "End");
    expect(focused()).toBe("Following");
    draw();
    expect(focused()).toBe("Following");
  });

  it("a press outside closes it", () => {
    draw();
    act(() => opener().click());
    act(() => document.body.dispatchEvent(new Event("pointerdown", { bubbles: true })));
    expect(list()).toBeNull();
  });

  it("a list of actions has plain menu items, none checked", () => {
    draw("actions");
    act(() => opener().click());
    expect(rows().map((r) => [r.getAttribute("role"), r.getAttribute("aria-checked")])).toEqual([
      ["menuitem", null],
      ["menuitem", null],
      ["menuitem", null],
    ]);
    expect(focused()).toBe("All parts");
  });

  it("a row's hint is drawn under its words and is part of its name (7.2b)", () => {
    act(() =>
      root.render(
        <Menu label="More" opener={<span>More</span>} form="actions" items={[{ key: "pause", label: "Pause", hint: "Hide it from the market, keep everything", onSelect: () => {} }]} />,
      ),
    );
    act(() => opener().click());
    expect(rows()[0].querySelector(".menu__hint")?.textContent).toBe("Hide it from the market, keep everything");
    expect(rows()[0].textContent).toBe("PauseHide it from the market, keep everything");
  });
});
