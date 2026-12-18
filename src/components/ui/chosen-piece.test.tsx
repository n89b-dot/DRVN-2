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

/** A suspected fault, confirmed (round 9): the remembered place was timed
 *  from when the piece was placed, so a long stay on a page before choosing
 *  the next one lost the slide. It is timed from leaving the row now. */
describe("ChosenPiece remembered across pages (round 9)", () => {
  function drawRemembered(chosen: number) {
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() =>
      root!.render(
        <nav data-testid="row">
          <ChosenPiece remember="selling-test" />
          {Array.from({ length: 3 }, (_, i) => (
            <a key={i} href={`#${i}`} aria-current={i === chosen ? "page" : undefined} data-i={i}>
              Pill {i}
            </a>
          ))}
        </nav>
      )
    );
    return host.querySelector<HTMLElement>(".chosen-piece")!;
  }

  it("after a long stay on a page, the next page's piece still slides from where it stood", () => {
    sizes(false);
    let now = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    drawRemembered(0);
    // A minute on this page, then the member chooses another section.
    now += 60_000;
    act(() => root?.unmount());
    root = null;
    now += 400;
    const piece = drawRemembered(2);
    expect(piece.classList.contains("is-live")).toBe(true);
  });

  it("a later visit starts still", () => {
    sizes(false);
    let now = 2_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    drawRemembered(0);
    act(() => root?.unmount());
    root = null;
    now += 60_000;
    const piece = drawRemembered(2);
    expect(piece.classList.contains("is-live")).toBe(false);
  });
});
