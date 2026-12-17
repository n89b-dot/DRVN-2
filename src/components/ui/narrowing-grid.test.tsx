// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NarrowingGrid } from "./narrowing-grid";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const animate = vi.fn();
let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  animate.mockClear();
  window.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  (HTMLElement.prototype as unknown as { animate: unknown }).animate = animate;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
  delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate;
});

// jsdom lays nothing out, so each tile is told where it stands: by its key.
const spot: Record<string, number> = {};
const draw = (keys: string[]) => {
  act(() =>
    root.render(
      <NarrowingGrid
        keep="/marketplace"
        within="/marketplace"
        className="partgrid__list"
        label="Parts for sale"
        items={keys.map((key) => ({ key, content: <a href={`/listings/${key}`}>{key}</a> }))}
      />
    )
  );
  host.querySelectorAll<HTMLElement>("li").forEach((li) => {
    li.getBoundingClientRect = () => ({ left: spot[li.dataset.key!] ?? 0, top: 0 }) as DOMRect;
  });
};
const list = () => host.querySelector("ul")!;
const go = (href: string) => {
  const link = document.createElement("a");
  link.href = href;
  document.body.append(link);
  act(() => link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })));
  link.remove();
};

/** DESIGN.md, Movement: a narrowed list (round 9, 26). */
describe("NarrowingGrid (round 9, 26)", () => {
  it("a filter on the page dims the list; the new list glides the parts that stay and raises the new", () => {
    Object.assign(spot, { a: 0, b: 300, c: 600 });
    draw(["a", "b", "c"]);
    go("/marketplace/engine?min=100");
    expect(list().hasAttribute("data-waiting")).toBe(true);

    Object.assign(spot, { b: 0, c: 600, d: 300 });
    draw(["b", "c", "d"]);
    expect(list().hasAttribute("data-waiting")).toBe(false);
    const moved = animate.mock.contexts.map((el) => (el as HTMLElement).dataset.key);
    // b glides from 300 to 0; c has not moved; d is new and rises.
    expect(moved).toEqual(["b", "d"]);
    expect(animate.mock.calls[0][0][0]).toEqual({ translate: "300px 0px" });
  });

  it("a search sent from a form on the page counts too", () => {
    draw(["a"]);
    const form = document.createElement("form");
    form.method = "get";
    form.action = "/marketplace";
    document.body.append(form);
    act(() => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(list().hasAttribute("data-waiting")).toBe(true);
    draw(["b"]);
    expect(list().hasAttribute("data-waiting")).toBe(false);
  });

  it("opening a part, or any page elsewhere, neither dims nor glides", () => {
    draw(["a", "b"]);
    go("/listings/a");
    expect(list().hasAttribute("data-waiting")).toBe(false);
    draw(["b", "c"]);
    expect(animate).not.toHaveBeenCalled();
  });
});
