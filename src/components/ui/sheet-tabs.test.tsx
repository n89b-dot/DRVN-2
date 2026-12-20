// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { SheetTabs } from "./sheet-tabs";

/** The address keeps the tab chosen, so a refresh or a shared link opens it:
 *  only the tab the page opens on by itself leaves `?view=` out (round 9, 9). */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  window.history.replaceState(null, "", "/u/kaito");
  window.matchMedia ??= (() => ({ matches: false })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView ??= () => {};
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const tabs = [
  { key: "overview", label: "Overview", panel: <p>overview</p> },
  { key: "parts", label: "Parts", panel: <p>parts</p> },
];
const press = (label: string) =>
  act(() => [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((b) => b.textContent === label)!.click());

describe("SheetTabs and the address", () => {
  it("keeps Overview in the address on a profile that opens on Parts, and drops it for Parts", () => {
    act(() => root.render(<SheetTabs tabs={tabs} initialTab="parts" defaultTab="parts" label="Profile sections" />));
    press("Overview");
    expect(window.location.search).toBe("?view=overview");
    press("Parts");
    expect(window.location.search).toBe("");
  });

  it("with no default given, the first tab is the one left out", () => {
    act(() => root.render(<SheetTabs tabs={tabs} label="Profile sections" />));
    press("Parts");
    expect(window.location.search).toBe("?view=parts");
    press("Overview");
    expect(window.location.search).toBe("");
  });
});

describe("the chosen tab's panel rises (Turn to, DESIGN.md Movement)", () => {
  const turned = () => [...host.querySelectorAll(".tabpanel--turned")].map((panel) => panel.id);

  it("the panel a page opens on is still, and so is pressing its own tab", () => {
    act(() => root.render(<SheetTabs tabs={tabs} label="Profile sections" />));
    expect(turned()).toEqual([]);
    press("Overview");
    expect(turned()).toEqual([]);
  });

  it("a panel rises each time its tab is chosen, and only that one", () => {
    act(() => root.render(<SheetTabs tabs={tabs} label="Profile sections" />));
    press("Parts");
    expect(turned()).toEqual(["panel-parts"]);
    press("Overview");
    expect(turned()).toEqual(["panel-overview"]);
  });

  it("what was typed in a panel is still there when it is turned back to", () => {
    const typed = [{ key: "mods", label: "Mods", panel: <input aria-label="Mod" /> }, tabs[1]];
    act(() => root.render(<SheetTabs tabs={typed} label="Car sections" />));
    const field = host.querySelector("input")!;
    field.value = "Coilovers";
    press("Parts");
    press("Mods");
    expect(host.querySelector("input")).toBe(field);
    expect(field.value).toBe("Coilovers");
  });

  it("the staff console stays still", () => {
    window.history.replaceState(null, "", "/admin/reports");
    act(() => root.render(<SheetTabs tabs={tabs} label="Reports" />));
    press("Parts");
    expect(turned()).toEqual([]);
  });
});
