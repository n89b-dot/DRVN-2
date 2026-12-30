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

  it("with less movement the next page's piece is under its pill at once, with no slide", () => {
    sizes(false);
    let now = 3_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    window.matchMedia = (() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    try {
      drawRemembered(0);
      act(() => root?.unmount());
      root = null;
      now += 400;
      const piece = drawRemembered(2);
      expect(piece.classList.contains("is-live")).toBe(false);
      expect(piece.style.transform).toBe("translate(200px, 0px)");
      expect(piece.parentElement!.classList.contains("has-piece")).toBe(true);
    } finally {
      delete (window as { matchMedia?: unknown }).matchMedia;
    }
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

/** A dealt row (FilterGroup `deal`): an arrow, then pills, one chosen. */
function drawDealt(chosen: number, dealFrom?: () => number | null) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const draw = (on: number) =>
    act(() =>
      root!.render(
        <div className="filters filters--deal" data-testid="row">
          <ChosenPiece dealFrom={dealFrom} />
          <span className="wallbar__step" />
          {Array.from({ length: 4 }, (_, i) => (
            <button key={i} type="button" className="fbtn" aria-pressed={i === on} data-i={i}>
              Pill {i}
            </button>
          ))}
        </div>
      )
    );
  draw(chosen);
  return { row: host.querySelector<HTMLElement>("[data-testid=row]")!, choose: draw };
}

function land(row: HTMLElement, name = "deal") {
  act(() => {
    for (const pill of row.querySelectorAll(":scope > .fbtn")) {
      const event = new Event("animationend", { bubbles: true });
      Object.defineProperty(event, "animationName", { value: name });
      pill.dispatchEvent(event);
    }
  });
}

describe("ChosenPiece in a dealt row (Astra 8)", () => {
  it("the chosen pill paints its own black until every pill has landed, then the piece takes over without a slide", () => {
    sizes(false);
    const { row } = drawDealt(0);
    const piece = row.querySelector<HTMLElement>(".chosen-piece")!;
    expect(row.classList.contains("has-piece")).toBe(false);
    land(row, "shape-turn");
    expect(row.classList.contains("has-piece")).toBe(false);
    land(row);
    expect(row.classList.contains("has-piece")).toBe(true);
    expect(piece.classList.contains("is-live")).toBe(false);
    expect(piece.style.transform).toBe("translate(0px, 0px)");
  });

  it("a second choice during the deal ends it at once", async () => {
    sizes(false);
    const { row, choose } = drawDealt(0);
    choose(2);
    await act(() => new Promise((done) => requestAnimationFrame(() => done(undefined))));
    expect(row.classList.contains("is-dealt")).toBe(true);
    expect(row.classList.contains("has-piece")).toBe(true);
  });

  it("each pill is dealt from the side of what opened the row, 55% of the way, at most 140px", () => {
    sizes(false);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ left: 0 } as DOMRect);
    const { row } = drawDealt(0, () => 50);
    const dx = [...row.querySelectorAll<HTMLElement>(":scope > .fbtn")].map((pill) => pill.style.getPropertyValue("--deal-x"));
    // Centres at 50, 150, 250, 350: (50 - centre) × 0.55, held to ±140.
    expect(dx).toEqual(["0px", "-55px", "-110px", "-140px"]);
  });

  it("a row that is not dealt is as it was", () => {
    sizes(false);
    drawRow(1);
    expect(document.querySelector("[data-testid=row]")!.classList.contains("has-piece")).toBe(true);
  });

  it("with less movement the piece is there at once", () => {
    sizes(false);
    window.matchMedia = (() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    try {
      const { row } = drawDealt(1);
      expect(row.classList.contains("has-piece")).toBe(true);
    } finally {
      delete (window as { matchMedia?: unknown }).matchMedia;
    }
  });
});
