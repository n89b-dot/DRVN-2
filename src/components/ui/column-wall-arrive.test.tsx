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

/** Back (round 9): a part keeps its column, so it is where it was left. */
describe("ColumnWall, Back", () => {
  it("draws the tiles in the columns they had, not the ones a fresh placing gives", () => {
    const tall: Record<string, number> = { a: 100, b: 10, c: 10, d: 10 };
    const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return tall[this.dataset.key ?? ""] ?? 0;
    });
    const real = window.getComputedStyle;
    const style = vi.spyOn(window, "getComputedStyle").mockImplementation((el) => {
      const base = real(el);
      return new Proxy(base, {
        get: (target, name) =>
          name === "getPropertyValue"
            ? (prop: string) => (prop === "--cols" ? "2" : target.getPropertyValue(prop))
            : name === "columnGap" || name === "rowGap"
              ? "0px"
              : Reflect.get(target, name),
      });
    });
    try {
      const four = ["a", "b", "c", "d"].map((key) => ({ key, content: <span>{key}</span> }));
      const host = document.createElement("div");
      document.body.append(host);
      const root = createRoot(host);
      // First drawn with "a" tall (its photo not in yet): b, c and d stack beside it.
      act(() => root.render(<ColumnWall label="Parts for sale" keep="back-test" items={four} />));
      // The photo comes in: "a" is as short as the rest; every tile keeps its column.
      tall.a = 10;
      act(() => root.render(<ColumnWall label="Parts for sale" keep="back-test" items={[...four]} />));
      const column = () => Object.fromEntries([...host.querySelectorAll<HTMLElement>("li")].map((li) => [li.dataset.key, li.style.getPropertyValue("--x")]));
      const left = column();
      expect(left.c).toBe("400px");
      act(() => root.unmount());
      // Back: placed afresh "c" would go under "a"; it stays where it was.
      const again = createRoot(host);
      act(() => again.render(<ColumnWall label="Parts for sale" keep="back-test" restore items={four} />));
      expect(column()).toEqual(left);
      act(() => again.unmount());
    } finally {
      height.mockRestore();
      style.mockRestore();
    }
  });
});
