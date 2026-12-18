// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { PinPeek } from "./pin-peek";

/**
 * Review finding 2: the peek drawn on the first answer is named in the
 * address once the page is up, without a second request — and only where
 * the pane is drawn. jsdom draws no boxes, so "drawn" is stubbed.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let drawn = true;
const replace = vi.spyOn(window.history, "replaceState");

beforeEach(() => {
  drawn = true;
  replace.mockClear();
  window.history.replaceState(null, "", "/messages?filter=buying");
  replace.mockClear();
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(
    () => (drawn ? [new DOMRect(0, 0, 0, 0)] : []) as unknown as DOMRectList,
  );
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

it("names the drawn peek in the address, keeping the list's own filter", () => {
  act(() => root.render(<PinPeek id="conv-1" />));
  expect(replace).toHaveBeenCalledTimes(1);
  expect(window.location.pathname + window.location.search).toBe("/messages?filter=buying&peek=conv-1");
});

it("does nothing on a phone or narrow window, where the pane isn't drawn", () => {
  drawn = false;
  act(() => root.render(<PinPeek id="conv-1" />));
  expect(replace).not.toHaveBeenCalled();
  expect(window.location.search).toBe("?filter=buying");
});

it("pins once the window widens enough to draw the pane", () => {
  drawn = false;
  act(() => root.render(<PinPeek id="conv-1" />));
  drawn = true;
  act(() => {
    window.dispatchEvent(new Event("resize"));
  });
  expect(window.location.search).toBe("?filter=buying&peek=conv-1");
  act(() => {
    window.dispatchEvent(new Event("resize"));
  });
  expect(replace).toHaveBeenCalledTimes(1);
});

it("an address already naming it is left alone", () => {
  window.history.replaceState(null, "", "/messages?peek=conv-1");
  replace.mockClear();
  act(() => root.render(<PinPeek id="conv-1" />));
  expect(replace).not.toHaveBeenCalled();
});
