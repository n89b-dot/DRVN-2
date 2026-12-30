// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { SlidingRow } from "./sliding-row";

it("a row widened while its Ruler is held gets its stops back", () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  let resized = () => {};
  vi.stubGlobal("ResizeObserver", class { constructor(tell: () => void) { resized = tell; } observe() {} disconnect() {} });
  HTMLElement.prototype.setPointerCapture = vi.fn();
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => root.render(<SlidingRow label="Cards"><li>One</li><li>Two</li></SlidingRow>));
  const row = host.querySelector("ul")!;
  let wide = 1000;
  Object.defineProperties(row, { scrollWidth: { get: () => wide }, clientWidth: { get: () => 400 } });
  act(() => resized());
  const ticks = host.querySelector(".ruler__in")!.lastElementChild!;
  act(() => { ticks.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, clientX: 10 })); });
  expect(row.style.scrollSnapType).toBe("none");
  wide = 400;
  act(() => resized());
  expect(host.querySelector(".ruler")).toBeNull();
  expect(row.style.scrollSnapType).toBe("");
  act(() => root.unmount());
  vi.unstubAllGlobals();
});
