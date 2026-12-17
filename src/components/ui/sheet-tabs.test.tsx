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
