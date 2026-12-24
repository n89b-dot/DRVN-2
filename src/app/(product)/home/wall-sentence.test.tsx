// @vitest-environment jsdom
import { act, useEffect, useLayoutEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ALL_PARTS, wallHref, type SaidPiece, type WallState } from "@/lib/home/rules";

import { navigation, Navigating, resetNavigation } from "./navigation.test-helper";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("./actions", () => ({ loadMoreWall: vi.fn(), keptCards: vi.fn() }));
vi.mock("next/navigation", async () => {
  const { router } = await import("./navigation.test-helper");
  return { useRouter: () => router };
});

const { WallBar, WallProvider, WallSentence, useWall } = await import("./wall");

/** The sentence in one flow with Clear after it, and what is below sliding
 *  when its height changes after all (round 9). */

let host: HTMLDivElement;
let root: Root;
let resized: () => void;
let height = 80;
const animate = vi.fn();
const motion = (reduce: boolean) =>
  (window.matchMedia = (() => ({ matches: reduce, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia);

beforeEach(() => {
  drawnState = null;
  resetNavigation();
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

/** An animation's end, named, as the browser sends it. React listens for
 *  the prefixed name where jsdom has no AnimationEvent. */
function ended(el: Element, animationName: string) {
  act(() => {
    for (const type of ["animationend", "webkitAnimationEnd"]) {
      const event = new Event(type, { bubbles: true });
      Object.defineProperty(event, "animationName", { value: animationName });
      el.dispatchEvent(event);
    }
  });
}

/** The member's choice, as the band or the bar makes it. */
const goer: { go: ((next: WallState) => void) | null } = { go: null };
function Goer() {
  const { go } = useWall();
  useEffect(() => {
    goer.go = go;
  });
  return null;
}
let drawnState: WallState | null = null;

/** The sentence for `state`: a tap's answer when the state changes (the
 *  member chose it, then the server drew it), unless `tap` is false (a Back,
 *  a Forward or a refresh drew it). */
async function draw(said: SaidPiece[], state = ALL_PARTS, { tap = true } = {}) {
  const tapped = tap && drawnState && wallHref(drawnState) !== wallHref(state);
  // Chosen: the navigation is out (awaited, so the transition holds).
  if (tapped) await act(async () => goer.go!(state));
  drawnState = state;
  // Drawn: the server's answer, as the navigation ends.
  await act(async () => {
    root.render(
      <WallProvider state={state}>
        <Navigating />
        <Goer />
        <header>
          <WallSentence said={said} />
          <div data-below="band">band</div>
        </header>
        <div data-below="bar">bar</div>
        <div data-below="wall">wall</div>
      </WallProvider>
    );
    if (tapped) navigation.finish();
  });
}

describe("Home's sentence (round 9)", () => {
  it("is one sentence that wraps as it needs to: the heading's words are the sentence, black where chosen, and Clear follows its last word outside it", async () => {
    await draw([{ text: "Parts for sale ", strong: true }, { text: "for modified cars" }]);
    const h1 = host.querySelector("h1")!;
    expect(h1.textContent).toBe("Parts for sale for modified cars");
    expect([...h1.querySelectorAll("strong")].map((b) => b.textContent)).toEqual(["Parts for sale "]);
    // No lines of its own: the words are pieces in one flow.
    expect([...h1.children].map((el) => el.tagName)).toEqual(["STRONG", "SPAN"]);
    // Clear comes straight after the heading, in the same flow.
    expect(h1.nextElementSibling?.textContent).toBe("Clear");
  });

  it("sets the opening sentence on two lines, as its drawing has it: a break after the piece that asks for one, and the words still read as one sentence", async () => {
    await draw([{ text: "Parts for sale ", strong: true, breakAfter: true }, { text: "for modified cars" }]);
    const h1 = host.querySelector("h1")!;
    expect([...h1.children].map((el) => el.tagName)).toEqual(["STRONG", "BR", "SPAN"]);
    expect(h1.textContent).toBe("Parts for sale for modified cars");
  });

  it("where the words have no space at the break, a screen reader still hears one", async () => {
    await draw([{ text: "Parts for sale", strong: true }, { text: ", newest first" }]);
    expect(host.querySelector("h1")!.textContent).toBe("Parts for sale, newest first");
  });

  it("keeps Clear's room with nothing chosen: there, hidden and out of reach", async () => {
    await draw([{ text: "Parts for sale ", strong: true }, { text: "for modified cars" }]);
    const clear = [...host.querySelectorAll("a")].find((b) => b.textContent === "Clear")!;
    expect(clear.getAttribute("aria-hidden")).toBe("true");
    expect(clear.tabIndex).toBe(-1);
    expect(clear.hasAttribute("inert")).toBe(true);
  });

  it("when a tap's answer changes its height after all, what is below slides from where it was", async () => {
    await draw([{ text: "Parts for sale ", strong: true }, { text: "for modified cars" }]);
    await draw([{ text: "Engine parts for your 2003 BMW M3 Coupe", strong: true }], { whose: "all", cat: "engine", sub: null } as WallState);
    height = 120;
    act(() => resized());
    const moved = animate.mock.contexts.map((el) => (el as HTMLElement).dataset.below);
    expect(moved).toEqual(["band", "bar", "wall"]);
    expect(animate.mock.calls[0][0]).toEqual([{ translate: "0 -40px" }, { translate: "0 0" }]);
  });

  it("a Back, a Forward or a refresh that changes its height moves nothing below (finding 12)", async () => {
    await draw([{ text: "Parts for sale ", strong: true }, { text: "for modified cars" }]);
    height = 120;
    await draw([{ text: "Engine parts for your 2003 BMW M3 Coupe", strong: true }], { whose: "all", cat: "engine", sub: null } as WallState, { tap: false });
    act(() => resized());
    expect(animate).not.toHaveBeenCalled();
  });

  describe("only the navigation that earned it moves what is below (second review, 23)", () => {
    const ENGINE = { whose: "all", cat: "engine", sub: null } as WallState;
    const WHEELS = { whose: "all", cat: "wheels", sub: null } as WallState;
    const PARTS: SaidPiece[] = [{ text: "Parts for sale ", strong: true }, { text: "for modified cars" }];
    const LONG: SaidPiece[] = [{ text: "Engine parts for your 2003 BMW M3 Coupe", strong: true }];
    const back = () => act(() => void window.dispatchEvent(new PopStateEvent("popstate")));
    const cancel = vi.fn();
    let clock: number;
    beforeEach(() => {
      clock = 10_000;
      vi.spyOn(performance, "now").mockImplementation(() => clock);
      cancel.mockClear();
      animate.mockImplementation(() => ({ cancel }));
    });
    afterEach(() => animate.mockReset());
    /** Narrowed to Engine, whose longer words moved what is below. */
    async function narrowed() {
      await draw(PARTS);
      await draw(LONG, ENGINE);
      height = 120;
      act(() => resized());
      expect(animate).toHaveBeenCalledTimes(3);
      animate.mockClear();
      clock += 100;
    }

    it.each([["narrow", false], ["wide", true]])("Back during the preceding glide never slides the heading's siblings: %s", async (_name, wide) => {
      window.matchMedia = ((query: string) => ({ matches: wide && query.includes("min-width"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
      await narrowed();
      back();
      // The slide still running is not Back's: it ends at once.
      expect(cancel).toHaveBeenCalledTimes(3);
      await draw(PARTS, ALL_PARTS, { tap: false });
      height = 80;
      act(() => resized());
      expect(animate).not.toHaveBeenCalled();
    });

    it("nor does a Back to the very wall a choice still out had asked for", async () => {
      await narrowed();
      await act(async () => goer.go!(ALL_PARTS));
      back();
      await draw(PARTS, ALL_PARTS, { tap: false });
      await act(async () => navigation.finish());
      height = 80;
      act(() => resized());
      expect(animate).not.toHaveBeenCalled();
      expect(host.querySelector(".wallhead__leaving")).toBeNull();
    });

    it("nor a refresh of the wall just answered, nor the next choice before its own answer", async () => {
      await narrowed();
      await draw([{ text: "Engine parts", strong: true }], { ...ENGINE });
      height = 80;
      act(() => resized());
      expect(animate).not.toHaveBeenCalled();

      await draw(LONG, WHEELS);
      await act(async () => goer.go!(ENGINE));
      height = 120;
      act(() => resized());
      expect(animate).not.toHaveBeenCalled();
    });

    it("a height that changes after a still Back is measured from where it then was", async () => {
      await narrowed();
      back();
      await draw(PARTS, ALL_PARTS, { tap: false });
      height = 80;
      act(() => resized());
      await draw(LONG, ENGINE);
      height = 100;
      act(() => resized());
      expect(animate.mock.calls[0][0]).toEqual([{ translate: "0 -20px" }, { translate: "0 0" }]);
    });
  });

  it("the same height moves nothing, and with reduce motion nothing moves", async () => {
    await draw([{ text: "Parts for sale ", strong: true }, { text: "for modified cars" }]);
    act(() => resized());
    expect(animate).not.toHaveBeenCalled();
    motion(true);
    height = 120;
    act(() => resized());
    expect(animate).not.toHaveBeenCalled();
  });

  it("a tap's new words arrive once, over the old as they fade, and the heading is only the new", async () => {
    await draw([{ text: "Parts for sale ", strong: true }, { text: "for modified cars" }]);
    expect(host.querySelector(".wallhead__leaving")).toBeNull();
    await draw([{ text: "4 Engine parts", strong: true }, { text: " for your " }, { text: "2003 BMW M3", strong: true }], { whose: "car:m3", cat: "engine", sub: null } as WallState);
    expect(host.querySelector("h1")!.textContent).toBe("4 Engine parts for your 2003 BMW M3");
    expect(host.querySelectorAll("h1")).toHaveLength(1);
    const leaving = host.querySelector(".wallhead__leaving")!;
    // The old words, and Clear's room as it stood beside them, so they fade
    // where they were: the room is a span, not a second button.
    expect(leaving.textContent).toBe("Parts for sale for modified cars Clear");
    expect(leaving.querySelector("button")).toBeNull();
    expect(leaving.getAttribute("aria-hidden")).toBe("true");
    expect(host.querySelector("h1")!.classList.contains("is-arriving")).toBe(true);
    // The old words go at 200ms; the new are still rising.
    ended(leaving, "wallhead-leave");
    expect(host.querySelector(".wallhead__leaving")).toBeNull();
    expect(host.querySelector("h1")!.classList.contains("is-arriving")).toBe(true);
    // Another animation's end inside the heading ends nothing.
    ended(host.querySelector("h1 strong")!, "wallhead-arrive");
    expect(host.querySelector("h1")!.classList.contains("is-arriving")).toBe(true);
    // At 360ms the new words have arrived.
    ended(host.querySelector("h1")!, "wallhead-arrive");
    expect(host.querySelector("h1")!.classList.contains("is-arriving")).toBe(false);
  });

  it("the old words leaving never cuts the new words' rise short (Astra 7)", async () => {
    await draw([{ text: "Parts for sale ", strong: true }, { text: "for modified cars" }]);
    await draw([{ text: "4 Engine parts", strong: true }], { whose: "all", cat: "engine", sub: null } as WallState);
    const leaving = host.querySelector(".wallhead__leaving")!;
    // A leave's end on the heading, or an arrive's end on the old copy, is not theirs.
    ended(host.querySelector("h1")!, "wallhead-leave");
    ended(leaving, "wallhead-arrive");
    expect(host.querySelector(".wallhead__leaving")).not.toBeNull();
    expect(host.querySelector("h1")!.classList.contains("is-arriving")).toBe(true);
  });

  it("reduce motion never keeps an outgoing sentence, and never rises", async () => {
    motion(true);
    await draw([{ text: "Parts for sale ", strong: true }, { text: "for modified cars" }]);
    await draw([{ text: "4 Engine parts", strong: true }], { whose: "all", cat: "engine", sub: null } as WallState);
    expect(host.querySelector(".wallhead__leaving")).toBeNull();
    expect(host.querySelector("h1")!.classList.contains("is-arriving")).toBe(false);
    expect(host.querySelector("h1")!.textContent).toBe("4 Engine parts");
  });

  it("asking for less movement mid-change cuts it", async () => {
    await draw([{ text: "Parts for sale ", strong: true }, { text: "for modified cars" }]);
    await draw([{ text: "4 Engine parts", strong: true }], { whose: "all", cat: "engine", sub: null } as WallState);
    expect(host.querySelector(".wallhead__leaving")).not.toBeNull();
    motion(true);
    await draw([{ text: "4 Engine parts", strong: true }], { whose: "all", cat: "engine", sub: null } as WallState);
    expect(host.querySelector(".wallhead__leaving")).toBeNull();
    expect(host.querySelector("h1")!.classList.contains("is-arriving")).toBe(false);
  });

  it("the same words drawn again change nothing", async () => {
    await draw([{ text: "Parts for sale ", strong: true }, { text: "for modified cars" }]);
    await draw([{ text: "Parts for sale ", strong: true }, { text: "for modified cars" }]);
    expect(host.querySelector(".wallhead__leaving")).toBeNull();
    expect(host.querySelector("h1")!.classList.contains("is-arriving")).toBe(false);
  });

  it("Clear stands in the head, the one Clear on Home, ready once something is chosen; the bar has none", async () => {
    act(() =>
      root.render(
        <WallProvider state={{ whose: "all", cat: "engine", sub: null } as WallState}>
          <header>
            <WallSentence said={[{ text: "Engine parts ", strong: true }, { text: "for sale" }]} />
          </header>
          <WallBar cars={[]} />
        </WallProvider>
      )
    );
    const clears = [...host.querySelectorAll("a")].filter((b) => b.textContent === "Clear");
    expect(clears).toHaveLength(1);
    // Beside the heading, not in it: the page's title is only its words.
    expect(clears[0].closest("h1")).toBeNull();
    expect(clears[0].closest(".wallhead__said")).not.toBeNull();
    expect(clears[0].hasAttribute("inert")).toBe(false);
    expect(clears[0].getAttribute("aria-hidden")).toBeNull();
  });
});

/** The count rolls (the drawing's T.figure; 18 Dec 2026). */
describe("Home's sentence, its count", () => {
  const car = (n: number, name: string): SaidPiece[] => [{ text: String(n), strong: true, figure: n }, { text: " parts for your " }, { text: name, strong: true }];
  const m3 = { whose: "car:m3", cat: null, sub: null } as WallState;
  const digits = () => [...host.querySelectorAll<HTMLElement>("h1 .rollfig__d")].map((d) => [d.style.getPropertyValue("--from"), d.style.getPropertyValue("--d")]);

  it("from one count to another the figure rolls from the old, units first, and the words do not fade", async () => {
    await draw(car(4, "2003 BMW M3"), m3);
    expect(host.querySelector("h1 .rollfig")!.classList.contains("is-rolling")).toBe(false);
    await draw(car(12, "2019 Toyota Supra"), { whose: "car:supra", cat: null, sub: null } as WallState);
    const h1 = host.querySelector("h1")!;
    // Its text is the sentence exactly: the strip is the stylesheet's.
    expect(h1.textContent).toBe("12 parts for your 2019 Toyota Supra");
    expect(host.querySelector("h1 .rollfig")!.classList.contains("is-rolling")).toBe(true);
    expect(digits()).toEqual([["0", "1"], ["4", "2"]]);
    expect([...host.querySelectorAll<HTMLElement>("h1 .rollfig__d")].map((d) => d.style.getPropertyValue("--i"))).toEqual(["1", "0"]);
    expect(h1.classList.contains("is-arriving")).toBe(false);
    expect(host.querySelector(".wallhead__leaving")).toBeNull();
  });

  it("a count that first appears rolls up from 0 as its words fade up", async () => {
    await draw([{ text: "Parts for sale ", strong: true }, { text: "for modified cars" }]);
    await draw(car(9, "2003 BMW M3"), m3);
    expect(host.querySelector("h1")!.classList.contains("is-arriving")).toBe(true);
    expect(host.querySelector(".wallhead__leaving")).not.toBeNull();
    expect(digits()).toEqual([["0", "9"]]);
  });

  /** The page arriving, as WallParts says it: not a Back, not a tap. */
  function Arriving() {
    const { arrive } = useWall();
    useLayoutEffect(() => arrive(), [arrive]);
    return null;
  }
  const open = (said: SaidPiece[], state: WallState, arriving: boolean) =>
    act(() =>
      root.render(
        <WallProvider state={state}>
          <WallSentence said={said} />
          {arriving && <Arriving />}
        </WallProvider>
      )
    );

  it("as Home opens, the count rolls up from 0 (Neil, 18 Dec: as the drawing)", async () => {
    open(car(12, "2019 Toyota Supra"), m3, true);
    expect(host.querySelector("h1 .rollfig")!.classList.contains("is-rolling")).toBe(true);
    expect(digits()).toEqual([["0", "1"], ["0", "2"]]);
    expect(host.querySelector("h1")!.textContent).toBe("12 parts for your 2019 Toyota Supra");
  });

  it("after a Back, or with reduce motion, the count is drawn still as Home opens", async () => {
    open(car(12, "2019 Toyota Supra"), m3, false);
    expect(host.querySelector("h1 .rollfig")!.classList.contains("is-rolling")).toBe(false);
    act(() => root.unmount());
    root = createRoot(host);
    motion(true);
    open(car(12, "2019 Toyota Supra"), m3, true);
    expect(host.querySelector("h1 .rollfig")!.classList.contains("is-rolling")).toBe(false);
  });

  it("Back and Forward draw the sentence still: no roll, no fade, from a count or from none (finding 12)", async () => {
    await draw(car(4, "2003 BMW M3"), m3);
    // Back to a wall of 12: still.
    await draw(car(12, "2019 Toyota Supra"), { whose: "car:supra", cat: null, sub: null } as WallState, { tap: false });
    expect(host.querySelector("h1")!.textContent).toBe("12 parts for your 2019 Toyota Supra");
    expect(host.querySelector("h1 .rollfig")!.classList.contains("is-rolling")).toBe(false);
    expect(host.querySelector("h1")!.classList.contains("is-arriving")).toBe(false);
    expect(host.querySelector(".wallhead__leaving")).toBeNull();
    // From a wall with no count, Forward to one with a count: still too.
    await draw([{ text: "Parts for sale ", strong: true }, { text: "for modified cars" }], ALL_PARTS, { tap: false });
    await draw(car(9, "2003 BMW M3"), m3, { tap: false });
    expect(host.querySelector("h1 .rollfig")!.classList.contains("is-rolling")).toBe(false);
    expect(host.querySelector(".wallhead__leaving")).toBeNull();
    // A tap still rolls.
    await draw(car(12, "2019 Toyota Supra"), { whose: "car:supra", cat: null, sub: null } as WallState);
    expect(host.querySelector("h1 .rollfig")!.classList.contains("is-rolling")).toBe(true);
  });

  it("with reduce motion on, the new count is a cut", async () => {
    motion(true);
    await draw(car(4, "2003 BMW M3"), m3);
    await draw(car(12, "2019 Toyota Supra"), { whose: "car:supra", cat: null, sub: null } as WallState);
    expect(host.querySelector("h1 .rollfig")!.classList.contains("is-rolling")).toBe(false);
  });
});

describe("Home's bar: a kind with nothing for what is chosen is dimmed (Neil, 18 Dec: as the drawing)", () => {
  type Known = { kinds: string[]; subs: string[] } | null;
  const draw = (state: WallState, kinds: Promise<Known> | null) =>
    act(async () =>
      root.render(
        <WallProvider state={state} kinds={kinds}>
          <Navigating />
          <WallBar cars={[]} />
          <Goer />
        </WallProvider>
      )
    );
  const bar = (state: WallState, present: Known) => draw(state, Promise.resolve(present));
  const kind = (name: string) => [...host.querySelectorAll<HTMLAnchorElement>('[aria-label="What kind of part"] a')].find((b) => b.textContent?.includes(name))!;
  const type = (name: string) => [...host.querySelectorAll<HTMLAnchorElement>('[aria-label="Which Engine part"] a')].find((b) => b.textContent?.includes(name))!;
  const off = (link: HTMLAnchorElement) => link.getAttribute("aria-disabled") === "true";
  const dimmed = () => host.querySelectorAll('a[aria-disabled="true"]').length;
  const goer: { go: ((next: WallState) => void) | null } = { go: null };
  function Goer() {
    const { go } = useWall();
    useEffect(() => {
      goer.go = go;
    });
    return null;
  }
  const ALL = { whose: "all", cat: null, sub: null } as WallState;
  const GOLF = { whose: "car:golf", cat: null, sub: null } as WallState;

  it("a kind and a part type with no part cannot be pressed, and say so", async () => {
    await bar({ ...ALL, cat: "engine" }, { kinds: ["engine"], subs: ["engine/internals"] });
    expect(off(kind("Wheels"))).toBe(true);
    expect(off(kind("Engine"))).toBe(false);
    expect(off(type("Internals"))).toBe(false);
    expect(off(type("Drivetrain"))).toBe(true);
    expect(off(type("All Engine"))).toBe(false);
  });

  it("a dimmed one does nothing when pressed, but can be reached, and keeps the focus it had as it dimmed", async () => {
    await bar(ALL, null);
    kind("Wheels").focus();
    const before = navigation.calls.length;
    await bar(ALL, { kinds: ["engine"], subs: [] });
    expect(off(kind("Wheels"))).toBe(true);
    expect(document.activeElement).toBe(kind("Wheels"));
    await act(async () => kind("Wheels").click());
    expect(navigation.calls).toHaveLength(before);
    expect(kind("Wheels").getAttribute("aria-current")).toBeNull();
    await act(async () => kind("Engine").click());
    expect(navigation.calls).toHaveLength(before + 1);
  });

  it("the one chosen is never dimmed, so the member can always leave it the same way", async () => {
    await bar({ ...ALL, cat: "wheels-tires" }, { kinds: [], subs: [] });
    expect(off(kind("Wheels"))).toBe(false);
    expect(off(kind("Engine"))).toBe(true);
  });

  it("not known (not read, or the read failed, or given up as the page was left): every kind is lit", async () => {
    await bar({ ...ALL, cat: "engine" }, null);
    expect(dimmed()).toBe(0);
    await draw({ ...ALL, cat: "engine" }, Promise.reject(new Error("the page was left")));
    expect(dimmed()).toBe(0);
  });

  it("the bar is drawn lit and hears after: it never waits for the answer", async () => {
    let answer!: (known: Known) => void;
    await draw(ALL, new Promise((resolve) => (answer = resolve)));
    expect(kind("Engine")).toBeDefined();
    expect(dimmed()).toBe(0);
    await act(async () => answer({ kinds: ["engine"], subs: [] }));
    expect(off(kind("Wheels"))).toBe(true);
  });

  it("what is dimmed for one car says nothing of another: from the tap, all are lit until the new one is known", async () => {
    await bar(GOLF, { kinds: ["engine"], subs: [] });
    expect(off(kind("Wheels"))).toBe(true);
    await act(async () => goer.go!(ALL));
    expect(dimmed()).toBe(0);
    let answer!: (known: Known) => void;
    await draw(ALL, new Promise((resolve) => (answer = resolve)));
    expect(dimmed()).toBe(0);
    await act(async () => answer({ kinds: ["wheels-tires"], subs: [] }));
    expect(off(kind("Wheels"))).toBe(false);
    expect(off(kind("Engine"))).toBe(true);
  });

  it("another kind of the same car keeps what is known, and a late answer for the car left is not used", async () => {
    await bar(GOLF, { kinds: ["engine"], subs: [] });
    await act(async () => goer.go!({ ...GOLF, cat: "engine" }));
    expect(off(kind("Wheels"))).toBe(true);
    let late!: (known: Known) => void;
    await draw({ ...GOLF, cat: "engine" }, new Promise((resolve) => (late = resolve)));
    expect(off(kind("Wheels"))).toBe(true);
    await act(async () => navigation.finish());
    await draw(ALL, null);
    expect(dimmed()).toBe(0);
    await act(async () => late({ kinds: [], subs: [] }));
    expect(dimmed()).toBe(0);
  });
});
