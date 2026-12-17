// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ColumnWall } from "./column-wall";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const animate = vi.fn();
beforeEach(() => {
  animate.mockClear();
  window.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  // jsdom lays nothing out: give the wall a width, and tiles somewhere to rise.
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 800 });
  (HTMLElement.prototype as unknown as { animate: unknown }).animate = animate;
});
afterEach(() => {
  delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate;
  document.body.innerHTML = "";
});

const items = ["a", "b", "c"].map((key) => ({ key, content: <span>{key}</span> }));
function draw(enter: boolean) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<ColumnWall label="Parts for sale" items={items} enter={enter} />));
  return root;
}

/** The drawing's first arrival (round 9, 25): the wall rises, once. */
describe("ColumnWall, arriving (round 9, 25)", () => {
  it("on a first arrival the tiles in view rise into place, a step apart, after the head", () => {
    const root = draw(true);
    expect(animate.mock.contexts.map((el) => (el as HTMLElement).dataset.key)).toEqual(["a", "b", "c"]);
    expect(animate.mock.calls.map((call) => (call[1] as { delay: number }).delay)).toEqual([200, 240, 280]);
    act(() => root.unmount());
  });

  it("a Back or a tap draws it still", () => {
    const root = draw(false);
    expect(animate).not.toHaveBeenCalled();
    act(() => root.unmount());
  });

  it("with reduce motion on, it is still", () => {
    window.matchMedia = (() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    const root = draw(true);
    expect(animate).not.toHaveBeenCalled();
    act(() => root.unmount());
  });
});

/** A suspected cost, confirmed (round 9): a wall of hundreds of parts was
 *  placed afresh on every render and resize notice, rewriting every tile. */
describe("ColumnWall, placing again (round 9)", () => {
  it("a render that changes nothing writes no tile again; a new tile is placed", () => {
    const many = Array.from({ length: 400 }, (_, i) => ({ key: `p${i}`, content: <span>{i}</span> }));
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() => root.render(<ColumnWall label="Parts for sale" items={many} />));
    const writes = vi.spyOn(CSSStyleDeclaration.prototype, "setProperty");
    act(() => root.render(<ColumnWall label="Parts for sale" items={[...many]} />));
    expect(writes).not.toHaveBeenCalled();
    act(() => root.render(<ColumnWall label="Parts for sale" items={[...many, { key: "new", content: <span>new</span> }]} />));
    expect(writes.mock.calls.some(([name]) => name === "--y")).toBe(true);
    writes.mockRestore();
    act(() => root.unmount());
  });
});
