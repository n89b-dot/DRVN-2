// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { ComboField } from "./combo-field";

/**
 * Walk-through 7: adding a car, a model the catalogue doesn't have left
 * "No matches." floating over Add to Garage. With nothing to choose, the
 * menu's words now stand in the page under the field and cover nothing.
 */
describe("ComboField with nothing to choose (walk-through 7)", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const typeIn = async (words: string) => {
    await act(async () =>
      root.render(
        <ComboField id="model" label="Model" value={null} onChange={() => {}} options={[{ id: 1, label: "Giulia" }, { id: 2, label: "Stelvio" }]} />
      )
    );
    const input = host.querySelector("input")!;
    await act(async () => {
      input.focus();
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      set.call(input, words);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    return host.querySelector(".combo__pop");
  };

  it("says so in the page, not over it", async () => {
    const menu = await typeIn("Giulia Quadrifoglio Verde");
    expect(menu?.textContent).toContain("No matches.");
    expect(menu?.classList.contains("combo__pop--flow")).toBe(true);
  });

  it("with something to choose, the menu floats as before", async () => {
    const menu = await typeIn("Giu");
    expect(menu?.textContent).toContain("Giulia");
    expect(menu?.classList.contains("combo__pop--flow")).toBe(false);
  });
});
