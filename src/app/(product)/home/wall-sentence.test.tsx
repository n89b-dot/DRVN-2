// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ALL_PARTS, type SaidPiece } from "@/lib/home/rules";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("./actions", () => ({ loadMoreWall: vi.fn(), wallMarks: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

const { WallProvider, WallSentence } = await import("./wall");

/** The sentence on two lines at every width, and what is below sliding when
 *  its height changes after all (round 9). */

let host: HTMLDivElement;
let root: Root;
let resized: () => void;
let height = 80;
const animate = vi.fn();
const motion = (reduce: boolean) =>
  (window.matchMedia = (() => ({ matches: reduce, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia);

beforeEach(() => {
  height = 80;
  animate.mockClear();
  motion(false);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        resized = callback;
      }
      observe() {}
      disconnect() {}
    }
  );
  (HTMLElement.prototype as unknown as { animate: unknown }).animate = animate;
  // jsdom lays nothing out: the sentence is as tall as the test says.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => ({ height }) as DOMRect);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate;
});

function draw(said: SaidPiece[], state = ALL_PARTS) {
  act(() =>
    root.render(
      <WallProvider state={state}>
        <header>
          <WallSentence said={said} cars={[]} />
          <div data-below="band">band</div>
        </header>
        <div data-below="bar">bar</div>
        <div data-below="wall">wall</div>
      </WallProvider>
    )
  );
}

describe("Home's sentence (round 9)", () => {
  it("is two lines: what on the first, whose on the second, and the heading's words are the sentence", () => {
    draw([{ text: "Parts for sale, ", strong: true }, { text: "yours first" }]);
    const h1 = host.querySelector("h1")!;
    expect([...h1.children].map((line) => line.textContent)).toEqual(["Parts for sale, ", "yours first"]);
    expect(h1.textContent).toBe("Parts for sale, yours first");
  });

  it("where the words have no space at the break, a screen reader still hears one", () => {
    draw([{ text: "Parts for sale", strong: true }, { text: ", newest first" }]);
    expect(host.querySelector("h1")!.textContent).toBe("Parts for sale, newest first");
  });

  it("keeps Clear's room with nothing chosen: there, hidden and out of reach", () => {
    draw([{ text: "Parts for sale, ", strong: true }, { text: "yours first" }]);
    const clear = [...host.querySelectorAll("button")].find((b) => b.textContent === "Clear")!;
    expect(clear.getAttribute("aria-hidden")).toBe("true");
    expect(clear.tabIndex).toBe(-1);
    expect(clear.hasAttribute("inert")).toBe(true);
  });

  it("when its height changes after all, what is below slides from where it was", () => {
    draw([{ text: "Parts for sale, ", strong: true }, { text: "yours first" }]);
    height = 120;
    act(() => resized());
    const moved = animate.mock.contexts.map((el) => (el as HTMLElement).dataset.below);
    expect(moved).toEqual(["band", "bar", "wall"]);
    expect(animate.mock.calls[0][0]).toEqual([{ translate: "0 -40px" }, { translate: "0 0" }]);
  });

  it("the same height moves nothing, and with reduce motion nothing moves", () => {
    draw([{ text: "Parts for sale, ", strong: true }, { text: "yours first" }]);
    act(() => resized());
    expect(animate).not.toHaveBeenCalled();
    motion(true);
    height = 120;
    act(() => resized());
    expect(animate).not.toHaveBeenCalled();
  });
});
