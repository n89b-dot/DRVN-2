// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ChosenPiece } from "./chosen-piece";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

/** A row 300px wide holding six 100px pills; jsdom does no layout, so the sizes are set by hand. */
function drawRow(chosen: number) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <nav data-testid="row">
        <ChosenPiece />
        {Array.from({ length: 6 }, (_, i) => (
          <a key={i} href={`#${i}`} aria-current={i === chosen ? "page" : undefined} data-i={i}>
            Pill {i}
          </a>
        ))}
      </nav>
    )
  );
  return host.querySelector<HTMLElement>("[data-testid=row]")!;
}

function sizes(scrolls: boolean) {
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(100);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(40);
  vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockReturnValue(0);
  vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(function (this: HTMLElement) {
    return Number(this.dataset.i ?? 0) * 100;
  });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(300);
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(scrolls ? 600 : 300);
  const scrollTo = vi.fn();
  HTMLElement.prototype.scrollTo = scrollTo as unknown as HTMLElement["scrollTo"];
  return scrollTo;
}

describe("ChosenPiece in a row that scrolls sideways", () => {
  it("brings a chosen pill that starts off screen into view, at once", () => {
    const scrollTo = sizes(true);
    drawRow(5);
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith({ left: 400, behavior: "instant" });
  });

  it("leaves the row where it is when the chosen pill is already in view", () => {
    const scrollTo = sizes(true);
    drawRow(1);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("leaves a row that fits alone", () => {
    const scrollTo = sizes(false);
    drawRow(5);
    expect(scrollTo).not.toHaveBeenCalled();
  });
});

describe("ChosenPiece when the row changes width (8.2)", () => {
  it("takes the chosen one's new place at once when the row narrows, and slides again for the next choice", async () => {
    let fire = () => {};
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(cb: () => void) {
          fire = cb;
        }
        observe() {}
        disconnect() {}
      }
    );
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      queueMicrotask(() => cb(0));
      return 1;
    });
    let width = 300;
    let gap = 100;
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => width);
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(() => width);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(100);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(40);
    vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockReturnValue(0);
    vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(function (this: HTMLElement) {
      return Number(this.dataset.i ?? 0) * gap;
    });
    const row = drawRow(2);
    const piece = row.querySelector<HTMLElement>(".chosen-piece")!;
    const choose = async (i: number) => {
      await act(async () => {
        row.querySelector("[aria-current]")?.removeAttribute("aria-current");
        row.querySelector(`[data-i="${i}"]`)!.setAttribute("aria-current", "page");
      });
    };
    /** Whether the piece could slide (is-live) at the moment it was moved. */
    const slidWhenMoved = async (change: () => void | Promise<void>) => {
      const before = piece.style.transform;
      let live: boolean | null = null;
      // Read the class at the moment the place is written.
      const setter = vi.spyOn(piece.style, "transform", "set").mockImplementation(function (this: CSSStyleDeclaration, value: string) {
        if (live === null && value !== before) live = piece.classList.contains("is-live");
        this.setProperty("transform", value);
      });
      await act(async () => {
        await change();
      });
      setter.mockRestore();
      return live;
    };

    // A new choice slides.
    expect(await slidWhenMoved(() => choose(3))).toBe(true);

    // The row narrows and the pills move: the piece goes there at once…
    expect(
      await slidWhenMoved(() => {
        width = 200;
        gap = 60;
        fire();
      })
    ).toBe(false);
    expect(piece.style.transform).toContain("180px");
    // …and the next choice slides again.
    expect(piece.classList.contains("is-live")).toBe(true);
    expect(await slidWhenMoved(() => choose(1))).toBe(true);

    // A size change that leaves the row's width alone (a chip redrawn) slides.
    gap = 70;
    expect(await slidWhenMoved(() => fire())).toBe(true);
  });
});
