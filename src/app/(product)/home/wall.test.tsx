// @vitest-environment jsdom
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ListingCardData } from "@/components/ui";
import { ALL_PARTS, wallHref, type WallState } from "@/lib/home/rules";

import { navigation, Navigating, resetNavigation, router } from "./navigation.test-helper";

/**
 * Back to the wall puts the member where they were (5.2b): the parts that
 * were loaded, the position and the scroll, for that history entry only.
 * A fresh visit starts fresh, another member never sees it, and Save and
 * Like are never shown as they were: the fresh first page wins and the rest
 * are read again.
 */

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { loadMoreWall, keptCards } = vi.hoisted(() => ({
  loadMoreWall: vi.fn(),
  keptCards: vi.fn(),
}));
vi.mock("./actions", () => ({ loadMoreWall, keptCards }));
vi.mock("next/navigation", async () => {
  const { router } = await import("./navigation.test-helper");
  return { useRouter: () => router };
});
vi.mock("@/components/commerce", async (original) => ({
  ...(await original<typeof import("@/components/commerce")>()),
  PartCard: ({ part, unchecked, holdLine }: { part: ListingCardData; unchecked?: boolean; holdLine?: boolean }) => (
    <article
      data-id={part.id}
      data-saved={part.viewer_saved ? "yes" : "no"}
      data-flag={part.status_flag ?? ""}
      data-price={part.price_cents}
      data-unchecked={unchecked ? "yes" : "no"}
      // What the card says about fit, as the real one: nothing while it is
      // unchecked or its line is held (whose room is kept: data-held).
      data-fit={!unchecked && !holdLine && (part.fit || part.shown_because || part.source_car_name) ? "yes" : "no"}
      data-held={holdLine ? "yes" : "no"}
    >
      {/* As Next's Link does: the page changes without the document leaving. */}
      <a href={`/listings/${part.id}`} onClick={(event) => event.preventDefault()}>
        {part.title}
      </a>
      <button type="button">Save</button>
    </article>
  ),
}));

const { WallBar, WallParts, WallProvider, leavesTheWall, useWall } = await import("./wall");
const { forgetWalls } = await import("./wall-memory");

const card = (n: number, saved = false): ListingCardData =>
  ({
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    title: `Part ${n}`,
    viewer_saved: saved,
  }) as ListingCardData;
const page = (from: number, saved = false) =>
  Array.from({ length: 24 }, (_, i) => card(from + i, saved));
const END = { said: [{ text: "That is everything" }], wider: [] };
const WALL_ID = "d".repeat(64);
/** A part as the server reads it again: as it was, unless the test says otherwise. */
const now = (id: string, extra: Partial<ListingCardData> = {}): ListingCardData => ({ ...card(Number(id.slice(-12))), ...extra });
const keptIds = (call: number) => keptCards.mock.calls.at(call)![2] as string[];

let host: HTMLDivElement;
let root: Root;
const entry = { key: "entry-1" };

/** A choice made outside the wall (the bar, the band, the whose menu). */
const chooser: { go: ((next: WallState) => void) | null } = { go: null };
const WHEELS: WallState = { whose: "all", cat: "wheels", sub: null };
const BRAKES: WallState = { whose: "all", cat: "brakes", sub: null };
/** Choose, and the navigation is out (awaited, so the transition holds). */
const choose = (next: WallState = WHEELS) => act(async () => chooser.go!(next));
const same = () => act(async () => chooser.go!(ALL_PARTS));
function Chooser() {
  const { go } = useWall();
  useEffect(() => {
    chooser.go = go;
  });
  return null;
}

function draw(viewer = "member-1", first = page(0), state: WallState = ALL_PARTS, identity = WALL_ID) {
  act(() =>
    root.render(
      <WallProvider state={state}>
        <Navigating />
        <Chooser />
        <WallParts
          key={Math.random()}
          viewer={viewer}
          identity={identity}
          initialCards={first}
          initialCursor="next-1"
          initialIncomplete={false}
          end={END}
        />
      </WallProvider>,
    ),
  );
}
const shownIds = () =>
  Array.from(host.querySelectorAll<HTMLElement>("article")).map(
    (el) => el.dataset.id,
  );
const savedOf = (n: number) =>
  host.querySelector<HTMLElement>(`[data-id="${card(n).id}"]`)?.dataset.saved;

async function loadSecondPage() {
  loadMoreWall.mockResolvedValueOnce({
    ok: true,
    cards: page(24),
    cursor: "next-2",
    incomplete: false,
  });
  const more = Array.from(host.querySelectorAll("button")).find((b) =>
    b.textContent?.includes("Show more"),
  )!;
  await act(async () => more.click());
  expect(shownIds()).toHaveLength(48);
}

beforeEach(() => {
  forgetWalls();
  resetNavigation();
  entry.key = "entry-1";
  (globalThis as { navigation?: unknown }).navigation = { currentEntry: entry };
  window.scrollTo = vi.fn() as typeof window.scrollTo;
  loadMoreWall.mockReset();
  keptCards.mockReset();
  keptCards.mockImplementation(async (_params: unknown, _identity: string, ids: string[]) => ({ ok: true, cards: ids.map((id) => now(id)), gone: [] }));
  vi.spyOn(router, "refresh").mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("Home's wall, Back and Forward (5.2b)", () => {
  it("Back to the wall shows the second page again, at the same place", async () => {
    draw();
    await loadSecondPage();
    Object.defineProperty(window, "scrollY", {
      value: 2400,
      configurable: true,
    });
    await act(async () => window.dispatchEvent(new Event("scroll")));
    await act(
      async () =>
        new Promise<void>((done) => requestAnimationFrame(() => done())),
    );
    // Open a part, then Back: the wall is drawn again on the same entry.
    act(() => root.render(<p>a part</p>));
    draw();
    expect(shownIds()).toHaveLength(48);
    expect(shownIds()).toContain(card(30).id);
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 2400, behavior: "instant" });
  });

  it("a tap straight after a scroll keeps the place at the tap, not the scroll before it", async () => {
    // Frames run only when the test says so: the tap lands before the next one.
    const frames = new Map<number, FrameRequestCallback>();
    let id = 0;
    const raf = vi.spyOn(window, "requestAnimationFrame").mockImplementation((run) => {
      frames.set(++id, run);
      return id;
    });
    const caf = vi.spyOn(window, "cancelAnimationFrame").mockImplementation((n) => {
      frames.delete(n);
    });
    const runFrames = () => {
      const due = [...frames.values()];
      frames.clear();
      for (const run of due) run(0);
    };
    const scrollTo = async (y: number) => {
      Object.defineProperty(window, "scrollY", { value: y, configurable: true });
      await act(async () => window.dispatchEvent(new Event("scroll")));
    };
    try {
      draw();
      await loadSecondPage();
      await scrollTo(1592);
      runFrames();
      // One more scroll, and the tap on a part before its frame has run.
      await scrollTo(1630);
      act(() => host.querySelector<HTMLElement>(`[data-id="${card(30).id}"]`)!.click());
      // The part's page replaces the wall; then Back.
      act(() => root.render(<p>a part</p>));
      draw();
      expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 1630, behavior: "instant" });
    } finally {
      raf.mockRestore();
      caf.mockRestore();
    }
  });

  it("a scroll whose frame has not run when the wall leaves is still kept", async () => {
    const raf = vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
    const caf = vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
    try {
      draw();
      await loadSecondPage();
      Object.defineProperty(window, "scrollY", { value: 2000, configurable: true });
      await act(async () => window.dispatchEvent(new Event("scroll")));
      // Left by Back's other half, a swipe or the keyboard: no tap on the wall.
      act(() => root.render(<p>somewhere else</p>));
      draw();
      expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 2000, behavior: "instant" });
    } finally {
      raf.mockRestore();
      caf.mockRestore();
    }
  });

  it("a fresh visit, on a new history entry, starts at the first page", async () => {
    draw();
    await loadSecondPage();
    act(() => root.render(<p>a part</p>));
    entry.key = "entry-2";
    draw();
    expect(shownIds()).toHaveLength(24);
  });

  it("another member signed in on the same tab never gets it", async () => {
    draw("member-1");
    await loadSecondPage();
    act(() => root.render(<p>signed out</p>));
    draw("member-2");
    expect(shownIds()).toHaveLength(24);
  });

  it("the first page leads, and every part has its Save and Like read again, the first page's too", async () => {
    draw();
    await loadSecondPage();
    expect(savedOf(30)).toBe("no");
    act(() => root.render(<p>a part, saved on its own page</p>));
    keptCards.mockImplementation(async (_p: unknown, _i: string, ids: string[]) => ({
      ok: true,
      cards: ids.map((id) => now(id, { viewer_saved: id === card(30).id || id === card(0).id })),
      gone: [],
    }));
    await act(async () => draw());
    expect(savedOf(0)).toBe("yes");
    expect(keptCards).toHaveBeenCalledWith({ whose: "all", cat: undefined, sub: undefined }, WALL_ID, [...page(0), ...page(24)].map((c) => c.id));
    expect(savedOf(30)).toBe("yes");
  });

  it("a kept part sold or taken down since says so on its card, in place, with its price now", async () => {
    draw();
    await loadSecondPage();
    act(() => root.render(<p>a part</p>));
    keptCards.mockImplementation(async (_p: unknown, _i: string, ids: string[]) => ({
      ok: true,
      cards: ids
        .filter((id) => id !== card(31).id)
        .map((id) => now(id, id === card(30).id ? { status_flag: "sold", price_cents: 41000 } : id === card(32).id ? { price_cents: 9900 } : {})),
      gone: [card(31).id],
    }));
    await act(async () => draw("member-1", [card(0), ...page(1).slice(0, 23)]));
    const tile = (n: number) => host.querySelector<HTMLElement>(`[data-id="${card(n).id}"]`)!;
    // Still on the wall: no tile goes from under the member's eyes.
    expect(shownIds()).toHaveLength(48);
    expect(tile(30).dataset).toMatchObject({ flag: "sold", price: "41000" });
    expect(tile(31).dataset.flag).toBe("unavailable");
    expect(tile(32).dataset).toMatchObject({ flag: "", price: "9900" });
  });
});

describe("a choice is a push or a replace by the wall that is there (H-18, finding 8)", () => {
  it("a sideways choice before the first is drawn is a push from All parts, so one Back still reaches it", async () => {
    draw();
    await choose(WHEELS);
    await choose(BRAKES);
    expect(navigation.calls).toEqual([
      { mode: "push", href: wallHref(WHEELS) },
      { mode: "push", href: wallHref(BRAKES) },
    ]);
  });

  it("once the first is drawn, a sideways choice replaces it", async () => {
    draw();
    await choose(WHEELS);
    // The server draws Wheels, as the navigation ends.
    await act(async () => {
      draw("member-1", page(0), WHEELS);
      navigation.finish();
    });
    await choose(BRAKES);
    expect(navigation.calls.at(-1)).toEqual({ mode: "replace", href: wallHref(BRAKES) });
  });
});

describe("Home's wall: the place a tap leaves from wins (5.2b)", () => {
  // Frames run only when the test says so.
  let frames: Map<number, FrameRequestCallback>;
  let restore: () => void;
  // Where each tile stands on the page (jsdom lays nothing out): every tile
  // at the page's top unless a test says otherwise, seen from the scroll.
  let pageTop: (key: string | undefined) => number;
  beforeEach(() => {
    pageTop = () => 0;
    // A scroll the wall asks for is where the page then is.
    vi.mocked(window.scrollTo).mockImplementation(((to: ScrollToOptions) => {
      Object.defineProperty(window, "scrollY", { value: to.top, configurable: true });
    }) as typeof window.scrollTo);
    const box = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        return { top: pageTop(this.dataset.key) - window.scrollY } as DOMRect;
      });
    frames = new Map();
    let id = 0;
    const raf = vi.spyOn(window, "requestAnimationFrame").mockImplementation((run) => {
      frames.set(++id, run);
      return id;
    });
    const caf = vi.spyOn(window, "cancelAnimationFrame").mockImplementation((n) => {
      frames.delete(n);
    });
    restore = () => {
      raf.mockRestore();
      caf.mockRestore();
      box.mockRestore();
    };
  });
  afterEach(() => restore());
  const runFrames = () => {
    const due = [...frames.values()];
    frames.clear();
    for (const run of due) run(0);
  };
  const scrollTo = async (y: number) => {
    Object.defineProperty(window, "scrollY", { value: y, configurable: true });
    await act(async () => window.dispatchEvent(new Event("scroll")));
    runFrames();
  };
  const tile = (n: number) => host.querySelector<HTMLElement>(`[data-id="${card(n).id}"]`)!;
  const backToTheWall = () => {
    act(() => root.render(<p>a part</p>));
    draw();
  };

  it("a tap on a part keeps the place at the tap, though the page moves while the part loads", async () => {
    draw();
    await loadSecondPage();
    await scrollTo(1630);
    act(() => tile(30).querySelector("a")!.click());
    // Home is still on screen while the part's page loads, and slides 38px.
    await scrollTo(1592);
    backToTheWall();
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 1630, behavior: "instant" });
  });

  it("after a Back, the wall's place wins over the browser's restore that comes after it", async () => {
    draw();
    await loadSecondPage();
    await scrollTo(1606);
    act(() => tile(30).querySelector("a")!.click());
    // The page was still gliding when the part came: the history entry holds 1852.
    await scrollTo(1852);
    backToTheWall();
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 1606, behavior: "instant" });
    const ours = vi.mocked(window.scrollTo).mock.calls.length;
    // The browser now restores the entry's own scroll, on top of ours.
    await scrollTo(1852);
    expect(window.scrollTo).toHaveBeenCalledTimes(ours + 1);
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 1606, behavior: "instant" });
  });

  it("after a Back, the part tapped is where it was, though parts above it have gone since or are still growing", async () => {
    draw();
    await loadSecondPage();
    await scrollTo(1606);
    // The part tapped stands 300px down the screen, at 1906 on the page.
    pageTop = (key) => (key === card(30).id ? 1906 : 0);
    act(() => tile(30).querySelector("a")!.click());
    // Back: a row above it has gone, so it is 342px higher on the page.
    pageTop = (key) => (key === card(30).id ? 1564 : 0);
    backToTheWall();
    // The part is 300px down the screen again.
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 1264, behavior: "instant" });
    // During the hold a photo above it comes in and it moves 120px down the
    // page, with no scroll: the place follows it the next frame, so it
    // stays 300px down the screen.
    pageTop = (key) => (key === card(30).id ? 1684 : 0);
    runFrames();
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 1384, behavior: "instant" });
    // Once the member's hand moves, the place is theirs: no frame moves it.
    act(() => window.dispatchEvent(new Event("wheel")));
    pageTop = (key) => (key === card(30).id ? 1900 : 0);
    runFrames();
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 1384, behavior: "instant" });
  });

  it("after a Back to a place deeper than the page is yet, the place is put back as the page grows", async () => {
    draw();
    await loadSecondPage();
    await scrollTo(1606);
    act(() => tile(30).querySelector("a")!.click());
    backToTheWall();
    // The scroll stopped short (the page was not that tall yet), and no
    // scroll comes when the next parts make it taller: the next frame puts
    // the place back.
    Object.defineProperty(window, "scrollY", { value: 900, configurable: true });
    const ours = vi.mocked(window.scrollTo).mock.calls.length;
    runFrames();
    expect(window.scrollTo).toHaveBeenCalledTimes(ours + 1);
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 1606, behavior: "instant" });
  });

  it("after a Back, the member's own scroll is theirs: the place is not put back", async () => {
    draw();
    await loadSecondPage();
    await scrollTo(1606);
    act(() => tile(30).querySelector("a")!.click());
    backToTheWall();
    const ours = vi.mocked(window.scrollTo).mock.calls.length;
    window.dispatchEvent(new Event("wheel"));
    await scrollTo(1900);
    expect(window.scrollTo).toHaveBeenCalledTimes(ours);
  });

  it("after a Back, the hold ends after a moment", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      draw();
      await loadSecondPage();
      await scrollTo(1606);
      act(() => tile(30).querySelector("a")!.click());
      backToTheWall();
      const ours = vi.mocked(window.scrollTo).mock.calls.length;
      vi.advanceTimersByTime(1500);
      await scrollTo(1900);
      expect(window.scrollTo).toHaveBeenCalledTimes(ours);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a choice made from down the wall keeps the place for Back, though the page goes back to the top", async () => {
    draw();
    await loadSecondPage();
    await scrollTo(1630);
    // The bar's kind: the page goes back to Home's top before the wall answers.
    await choose();
    await scrollTo(400);
    await scrollTo(0);
    backToTheWall();
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 1630, behavior: "instant" });
  });

  it("pressing the choice already made does nothing: no hold, no scroll (the drawing)", async () => {
    draw();
    await loadSecondPage();
    await scrollTo(1630);
    const scrolls = vi.mocked(window.scrollTo).mock.calls.length;
    await same();
    expect(navigation.calls).toEqual([]);
    expect(vi.mocked(window.scrollTo).mock.calls.length).toBe(scrolls);
    // Not held: the member's next scroll is written down as usual.
    await scrollTo(1700);
    backToTheWall();
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 1700, behavior: "instant" });
  });

  it("a second choice before the wall answers keeps the first place", async () => {
    draw();
    await loadSecondPage();
    await scrollTo(1630);
    await choose();
    await scrollTo(0);
    await choose();
    backToTheWall();
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 1630, behavior: "instant" });
  });

  it("a choice still out keeps the place it was made from, however long its answer takes (finding 9)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      draw();
      await loadSecondPage();
      await scrollTo(1630);
      await choose();
      await scrollTo(0);
      act(() => vi.advanceTimersByTime(30_000));
      await scrollTo(900);
      await choose(BRAKES);
      backToTheWall();
      expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 1630, behavior: "instant" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("a navigation that ends without its wall lets the member's own scroll be written down again (finding 9)", async () => {
    draw();
    await loadSecondPage();
    await scrollTo(1630);
    await choose();
    await scrollTo(0);
    await act(async () => navigation.finish());
    await scrollTo(900);
    backToTheWall();
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 900, behavior: "instant" });
  });

  /** From 1630 down All parts: a kind chosen, then cleared before its wall
   *  comes. The choice settles on the wall that is already there. */
  async function chooseAndClear() {
    draw();
    await loadSecondPage();
    await scrollTo(1630);
    const there = tile(30);
    await choose();
    await scrollTo(0);
    await choose(ALL_PARTS);
    await act(async () => navigation.finish());
    expect(tile(30)).toBe(there);
  }

  it("clearing a pending filter resumes recording on the same wall (second review, 19)", async () => {
    await chooseAndClear();
    await scrollTo(900);
    await choose();
    backToTheWall();
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 900, behavior: "instant" });
  });

  it("and a part tapped there before the next frame is left from where it was tapped (second review, 19)", async () => {
    await chooseAndClear();
    Object.defineProperty(window, "scrollY", { value: 900, configurable: true });
    await act(async () => window.dispatchEvent(new Event("scroll")));
    act(() => tile(30).querySelector("a")!.click());
    backToTheWall();
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 900, behavior: "instant" });
  });

  it("while a choice is out the wall is inert, and a click or a scroll on it can't move the place (finding 10)", async () => {
    draw();
    await loadSecondPage();
    await scrollTo(1630);
    await choose();
    expect(host.querySelector(".wall")!.hasAttribute("inert")).toBe(true);
    await scrollTo(900);
    // A click that reaches it all the same (inert is the browser's; the wall
    // keeps its own rule too).
    act(() => tile(30).querySelector("button")!.click());
    await scrollTo(950);
    backToTheWall();
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 1630, behavior: "instant" });
  });

  it("a tap that stays on the wall (Save) lets the next scroll be written down", async () => {
    draw();
    await loadSecondPage();
    await scrollTo(1630);
    act(() => tile(30).querySelector("button")!.click());
    await scrollTo(1700);
    backToTheWall();
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 1700, behavior: "instant" });
  });

  it("a click with a key held (a new tab) stays, so the next scroll is written down", async () => {
    draw();
    await loadSecondPage();
    await scrollTo(1630);
    act(() => {
      tile(30).querySelector("a")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true }));
    });
    await scrollTo(1700);
    backToTheWall();
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 1700, behavior: "instant" });
  });

  it("when the part never comes, the member's own next scroll is written down", async () => {
    draw();
    await loadSecondPage();
    await scrollTo(1630);
    act(() => tile(30).querySelector("a")!.click());
    // The navigation was cancelled; the member scrolls on with the wheel.
    act(() => {
      window.dispatchEvent(new Event("wheel"));
    });
    await scrollTo(1800);
    backToTheWall();
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 1800, behavior: "instant" });
  });

  it("only a plain click on a link to this site, opened here, leaves", () => {
    const link = (attrs: Record<string, string>) => {
      const a = document.createElement("a");
      for (const [name, value] of Object.entries(attrs)) a.setAttribute(name, value);
      a.append(document.createElement("span"));
      return a.firstElementChild!;
    };
    const plain = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };
    expect(leavesTheWall({ ...plain, target: link({ href: "/listings/1" }) })).toBe(true);
    expect(leavesTheWall({ ...plain, button: 1, target: link({ href: "/listings/1" }) })).toBe(false);
    expect(leavesTheWall({ ...plain, ctrlKey: true, target: link({ href: "/listings/1" }) })).toBe(false);
    expect(leavesTheWall({ ...plain, shiftKey: true, target: link({ href: "/listings/1" }) })).toBe(false);
    expect(leavesTheWall({ ...plain, target: link({ href: "/listings/1", target: "_blank" }) })).toBe(false);
    expect(leavesTheWall({ ...plain, target: link({ href: "/listings/1", download: "" }) })).toBe(false);
    expect(leavesTheWall({ ...plain, target: link({ href: "https://elsewhere.example/part" }) })).toBe(false);
    expect(leavesTheWall({ ...plain, target: document.createElement("button") })).toBe(false);
    // One of Home's own choices (a way to widen, at the wall's end) is answered in place.
    expect(leavesTheWall({ ...plain, target: link({ href: `${window.location.pathname}?cat=engine` }) })).toBe(false);
  });
});

describe("Back without the Navigation API (finding 13)", () => {
  const ENTRY = "drvnHomeEntry";
  const backAgain = () => {
    act(() => root.render(<p>a part</p>));
    draw();
  };
  beforeEach(() => {
    delete (globalThis as { navigation?: unknown }).navigation;
    // Next's own fields on the entry, which must be kept.
    window.history.replaceState({ __NA: true, mine: "kept" }, "", wallHref(ALL_PARTS));
  });

  it("names the entry in its history state, keeps what was there, and finds the wall again on Back", async () => {
    draw();
    await loadSecondPage();
    expect(window.history.state).toMatchObject({ __NA: true, mine: "kept" });
    expect(typeof window.history.state[ENTRY]).toBe("string");
    // Only the name: no part is written into history.
    expect(JSON.stringify(window.history.state)).not.toContain("Part 1");
    backAgain();
    expect(shownIds()).toHaveLength(48);
  });

  it("a new entry (a fresh visit to the same address) starts fresh", async () => {
    draw();
    await loadSecondPage();
    window.history.pushState({ __NA: true }, "", wallHref(ALL_PARTS));
    backAgain();
    expect(shownIds()).toHaveLength(24);
  });

  it("a refresh that writes the entry afresh loses its name; the wall writes the same name back", async () => {
    draw();
    const name = window.history.state[ENTRY];
    await loadSecondPage();
    // Next writes the entry's state afresh, without the name.
    window.history.replaceState({ __NA: true }, "");
    Object.defineProperty(window, "scrollY", { value: 900, configurable: true });
    await act(async () => window.dispatchEvent(new Event("scroll")));
    await act(async () => new Promise<void>((done) => requestAnimationFrame(() => done())));
    expect(window.history.state[ENTRY]).toBe(name);
    backAgain();
    expect(shownIds()).toHaveLength(48);
  });
});

describe("Back to the wall after parts were listed (round 9, finding 16)", () => {
  async function keepTwoPages() {
    draw();
    await loadSecondPage();
    act(() => root.render(<p>a part</p>));
  }

  it("the fresh first page leads, parts listed since included, then what was kept, never twice", async () => {
    await keepTwoPages();
    const fresh = [card(900), ...page(0).slice(0, 23)];
    await act(async () => draw("member-1", fresh));
    const ids = shownIds();
    expect(ids[0]).toBe(card(900).id);
    expect(ids).toHaveLength(49);
    expect(new Set(ids).size).toBe(ids.length);
    // What the fresh page no longer has is still there, after it.
    expect(ids.indexOf(card(23).id)).toBeGreaterThan(ids.indexOf(card(22).id));
  });

  it("holds the member's place by the tile they were looking at", async () => {
    draw();
    await loadSecondPage();
    const tileOf = (n: number) => host.querySelector<HTMLElement>(`[data-key="${card(n).id}"]`)!;
    const looking = { top: 120 };
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return { top: this.dataset.key === card(30).id ? looking.top : 0 } as DOMRect;
    });
    const point = vi.fn(() => tileOf(30));
    (document as { elementFromPoint?: unknown }).elementFromPoint = point;
    try {
      Object.defineProperty(window, "scrollY", { value: 2400, configurable: true });
      await act(async () => window.dispatchEvent(new Event("scroll")));
      await act(async () => new Promise<void>((done) => requestAnimationFrame(() => done())));
      act(() => root.render(<p>a part</p>));
      // Two parts were listed since: the tile sits lower on the wall now.
      looking.top = 520;
      await act(async () => draw("member-1", [card(900), card(901), ...page(0).slice(0, 22)]));
      expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 2400 + 520 - 120, behavior: "instant" });
    } finally {
      rect.mockRestore();
      delete (document as { elementFromPoint?: unknown }).elementFromPoint;
    }
  });

  it("reads every kept part again, a read at a time, however many were kept", async () => {
    draw();
    const many = Array.from({ length: 300 }, (_, i) => card(24 + i));
    loadMoreWall.mockResolvedValueOnce({ ok: true, cards: many, cursor: "next-2", incomplete: false });
    const more = Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.includes("Show more"))!;
    await act(async () => more.click());
    act(() => root.render(<p>a part</p>));
    keptCards.mockImplementation(async (_p: unknown, _i: string, ids: string[]) => ({
      ok: true,
      cards: ids.map((id) => now(id, { viewer_saved: id === card(310).id })),
      gone: [],
    }));
    await act(async () => draw());
    expect(keptCards).toHaveBeenCalledTimes(2);
    expect(keptCards.mock.calls.flatMap((call) => call[2] as string[])).toEqual([...page(0), ...many].map((c) => c.id));
    expect(savedOf(310)).toBe("yes");
  });

  it("a check that fails says so, with Try again, and never shows the parts as checked", async () => {
    await keepTwoPages();
    keptCards.mockResolvedValueOnce({ ok: false });
    await act(async () => draw());
    const alert = host.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("Parts from your last visit couldn't be checked, so some may have sold since.");
    const again = Array.from(alert!.querySelectorAll("button")).find((b) => b.textContent === "Try again")!;
    await act(async () => again.click());
    expect(keptIds(-1)).toEqual([...page(0), ...page(24)].map((c) => c.id));
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  const showMore = () => Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.includes("Show more"));

  it("reads on from the fresh first page's place, skipping what is shown (round 9, 12)", async () => {
    await keepTwoPages();
    await act(async () => draw());
    // The fresh page's own next page, which holds the kept parts and one listed since.
    loadMoreWall.mockResolvedValueOnce({ ok: true, cards: [...page(24), card(800)], cursor: "next-3", incomplete: false });
    await act(async () => showMore()!.click());
    expect(loadMoreWall).toHaveBeenLastCalledWith(expect.anything(), "next-1", WALL_ID);
    const ids = shownIds();
    expect(ids).toHaveLength(49);
    expect(new Set(ids).size).toBe(49);
    expect(ids.at(-1)).toBe(card(800).id);
  });

  it("an old wall that had run out still reads on when the fresh first page has more (round 9, 12)", async () => {
    draw();
    loadMoreWall.mockResolvedValueOnce({ ok: true, cards: page(24), cursor: null, incomplete: false });
    await act(async () => showMore()!.click());
    expect(showMore()).toBeUndefined();
    act(() => root.render(<p>a part</p>));
    await act(async () => draw());
    expect(showMore()).toBeTruthy();
  });

  it("a part that couldn't be checked is drawn unchecked until it is (round 9, 13)", async () => {
    await keepTwoPages();
    keptCards.mockResolvedValueOnce({ ok: false });
    await act(async () => draw());
    const uncheckedOf = (n: number) => host.querySelector<HTMLElement>(`[data-id="${card(n).id}"]`)?.dataset.unchecked;
    expect(uncheckedOf(30)).toBe("yes");
    // The first page is as old as the rest on a Back.
    expect(uncheckedOf(3)).toBe("yes");
    const again = Array.from(host.querySelector('[role="alert"]')!.querySelectorAll("button")).find((b) => b.textContent === "Try again")!;
    await act(async () => again.click());
    expect(uncheckedOf(30)).toBe("no");
  });
});

describe("Home's wall says no more fit than is true now (night review, 6 and 7)", () => {
  const fitted = (n: number): ListingCardData => ({ ...card(n), fit: { kind: "seller_stated", car: { year: 2003, make: "BMW", model: "M3" } }, source_car_name: "2003 BMW M3" });
  const fitOf = (n: number) => host.querySelector<HTMLElement>(`[data-id="${card(n).id}"]`)?.dataset.fit;
  const heldOf = (n: number) => host.querySelector<HTMLElement>(`[data-id="${card(n).id}"]`)?.dataset.held;

  async function keepFittedPages() {
    draw();
    loadMoreWall.mockResolvedValueOnce({ ok: true, cards: Array.from({ length: 24 }, (_, i) => fitted(24 + i)), cursor: "next-2", incomplete: false });
    const more = Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.includes("Show more"))!;
    await act(async () => more.click());
    expect(fitOf(30)).toBe("yes");
    act(() => root.render(<p>a part</p>));
  }

  it("a kept part says nothing about fit until it is read again", async () => {
    await keepFittedPages();
    let answer!: (value: unknown) => void;
    keptCards.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await act(async () => draw());
    expect(fitOf(30)).toBe("no");
    // Its line's room is kept, so Back never moves the wall below the first page.
    expect(heldOf(30)).toBe("yes");
    await act(async () => answer({ ok: true, cards: [fitted(30), card(31)], gone: [] }));
    expect(fitOf(30)).toBe("yes");
    expect(heldOf(30)).toBe("no");
    // Read again with no line: its room is given up.
    expect(fitOf(31)).toBe("no");
    expect(heldOf(31)).toBe("no");
  });

  it("a read that fails never brings the old fit back", async () => {
    await keepFittedPages();
    keptCards.mockResolvedValueOnce({ ok: false });
    await act(async () => draw());
    expect(fitOf(30)).toBe("no");
  });

  it("a kept part no longer readable is unavailable and says nothing about fit", async () => {
    await keepFittedPages();
    keptCards.mockImplementationOnce(async (_p: unknown, _i: string, ids: string[]) => ({ ok: true, cards: ids.filter((id) => id !== card(30).id).map((id) => now(id)), gone: [card(30).id] }));
    await act(async () => draw());
    const tile = host.querySelector<HTMLElement>(`[data-id="${card(30).id}"]`)!;
    expect(tile.dataset).toMatchObject({ flag: "unavailable", fit: "no" });
  });

  it("a wall that is no longer the member's is drawn again, nothing appended and nothing claimed", async () => {
    draw("member-1", [fitted(0), ...page(1).slice(0, 23)]);
    loadMoreWall.mockResolvedValueOnce({ ok: true, reset: true });
    const more = Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.includes("Show more"))!;
    await act(async () => more.click());
    expect(loadMoreWall).toHaveBeenCalledWith(expect.anything(), "next-1", WALL_ID);
    expect(shownIds()).toHaveLength(24);
    expect(fitOf(0)).toBe("no");
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(Array.from(host.querySelectorAll("button")).some((b) => b.textContent?.includes("Show more"))).toBe(false);
  });

  it("kept parts of a wall that changed since are dropped, and the wall drawn again", async () => {
    await keepFittedPages();
    keptCards.mockResolvedValueOnce({ ok: true, reset: true });
    await act(async () => draw());
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(fitOf(30)).toBe("no");
    // Dropped for good: the same entry drawn once more has none of them.
    act(() => root.render(<p>a part</p>));
    await act(async () => draw());
    expect(shownIds()).toEqual(page(0).map((c) => c.id));
  });

  it("nor does a wall found changed as it reads on leave its parts behind for a Back", async () => {
    await keepFittedPages();
    await act(async () => draw());
    expect(shownIds()).toHaveLength(48);
    loadMoreWall.mockResolvedValueOnce({ ok: true, reset: true });
    const more = Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.includes("Show more"))!;
    await act(async () => more.click());
    act(() => root.render(<p>a part</p>));
    await act(async () => draw());
    expect(shownIds()).toHaveLength(24);
  });

  // The first page as Next's history cache has it: as it was, fit and all.
  const FIRST = () => [fitted(0), ...page(1).slice(0, 23)];
  const back = () => window.dispatchEvent(new PopStateEvent("popstate"));
  async function leaveFittedWall() {
    draw("member-1", FIRST());
    loadMoreWall.mockResolvedValueOnce({ ok: true, cards: Array.from({ length: 24 }, (_, i) => fitted(24 + i)), cursor: "next-2", incomplete: false });
    const more = Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.includes("Show more"))!;
    await act(async () => more.click());
    expect([fitOf(0), fitOf(30)]).toEqual(["yes", "yes"]);
    expect(keptCards).not.toHaveBeenCalled();
    act(() => root.render(<p>a part</p>));
    back();
  }

  it("Back rechecks a fitted first-page card before it can speak again (second review, 18)", async () => {
    await leaveFittedWall();
    let answer!: (value: unknown) => void;
    keptCards.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await act(async () => draw("member-1", FIRST()));
    expect(keptIds(-1)).toEqual([...page(0), ...page(24)].map((c) => c.id));
    expect([fitOf(0), fitOf(30)]).toEqual(["no", "no"]);
    // The line's room is kept, so nothing moves while it is read.
    expect([heldOf(0), heldOf(30)]).toEqual(["yes", "yes"]);
    // The seller has since taken the years off the first; the second still fits.
    await act(async () => answer({ ok: true, cards: [...page(0), ...page(24).map((c) => (c.id === card(30).id ? fitted(30) : c))], gone: [] }));
    expect([fitOf(0), fitOf(30)]).toEqual(["no", "yes"]);
    expect([heldOf(0), heldOf(30)]).toEqual(["no", "no"]);
    expect(shownIds()).toHaveLength(48);
  });

  it("a first-page recheck that fails never brings the old fit back, and can be tried again (second review, 18)", async () => {
    await leaveFittedWall();
    keptCards.mockResolvedValueOnce({ ok: false });
    await act(async () => draw("member-1", FIRST()));
    expect(fitOf(0)).toBe("no");
    expect(host.querySelector<HTMLElement>(`[data-id="${card(0).id}"]`)!.dataset.unchecked).toBe("yes");
    const again = Array.from(host.querySelector('[role="alert"]')!.querySelectorAll("button")).find((b) => b.textContent === "Try again")!;
    await act(async () => again.click());
    expect(keptIds(-1)).toContain(card(0).id);
    expect(fitOf(0)).toBe("no");
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it("Back rechecks the first page though nothing was kept for the entry (second review, 18)", async () => {
    await leaveFittedWall();
    forgetWalls();
    keptCards.mockResolvedValueOnce({ ok: true, cards: page(0), gone: [] });
    await act(async () => draw("member-1", FIRST()));
    expect(keptIds(-1)).toEqual(page(0).map((c) => c.id));
    expect(fitOf(0)).toBe("no");
  });

  it("a recheck that finds another wall says nothing about fit on the first page either (second review, 18)", async () => {
    await leaveFittedWall();
    keptCards.mockResolvedValueOnce({ ok: true, reset: true });
    await act(async () => draw("member-1", FIRST()));
    expect(keptIds(-1)).toContain(card(0).id);
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect([fitOf(0), fitOf(30)]).toEqual(["no", "no"]);
  });

  it("a recheck answered after the wall has gone neither draws the page again nor drops what was kept (second review, 18)", async () => {
    await leaveFittedWall();
    let answer!: (value: unknown) => void;
    keptCards.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await act(async () => draw("member-1", FIRST()));
    act(() => root.render(<p>another part</p>));
    await act(async () => answer({ ok: true, reset: true }));
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("Try again after a part of the wall failed draws parts read just now: none is left held or unchecked", async () => {
    const wall = (first: ListingCardData[]) =>
      root.render(
        <WallProvider state={ALL_PARTS}>
          <WallParts key="wall" viewer="member-1" identity={WALL_ID} initialCards={first} initialCursor={null} initialIncomplete end={END} />
        </WallProvider>,
      );
    back();
    keptCards.mockResolvedValueOnce({ ok: false });
    await act(async () => wall(FIRST()));
    expect(heldOf(0)).toBe("yes");
    const alert = Array.from(host.querySelectorAll('[role="alert"]')).find((el) => el.textContent?.includes("Some parts didn't load"))!;
    await act(async () => alert.querySelector("button")!.click());
    await act(async () => wall(FIRST()));
    expect([fitOf(0), heldOf(0)]).toEqual(["yes", "no"]);
    expect(host.textContent).not.toContain("Parts from your last visit couldn't be checked");
  });

  it("a fresh visit's first page is not read twice", async () => {
    await act(async () => draw("member-1", FIRST()));
    expect(fitOf(0)).toBe("yes");
    expect(keptCards).not.toHaveBeenCalled();
  });

  it("a wall drawn as another (a car replaced since) shows nothing kept for the old one", async () => {
    await keepFittedPages();
    await act(async () => draw("member-1", page(0), ALL_PARTS, "e".repeat(64)));
    expect(shownIds()).toHaveLength(24);
    expect(keptCards).not.toHaveBeenCalled();
  });
});

describe("a part on the wall lights its kind, whichever page it came on (H-15)", () => {
  const GOLF = { whose: "car:golf", cat: null, sub: null } as WallState;
  const SUPRA = { whose: "car:supra", cat: null, sub: null } as WallState;
  type Known = { kinds: string[]; subs: string[] };
  const of = (n: number, category: string, subcategory: string | null = null) => ({ ...card(n), category, subcategory }) as ListingCardData;
  const engines = (from: number, count = 24) => Array.from({ length: count }, (_, i) => of(from + i, "engine"));
  const drawBar = (state: WallState, kinds: Promise<Known> | null, first = engines(0)) =>
    act(async () =>
      root.render(
        <WallProvider state={state} kinds={kinds}>
          <Navigating />
          <Chooser />
          <WallBar cars={[]} />
          <WallParts key={wallHref(state)} viewer="member-1" identity={WALL_ID} initialCards={first} initialCursor="next-1" initialIncomplete={false} end={END} />
        </WallProvider>,
      ),
    );
  const off = (name: string) =>
    [...host.querySelectorAll('[aria-label^="Wh"] a')].find((b) => b.textContent?.includes(name))!.getAttribute("aria-disabled") === "true";
  const readOn = async (cards: ListingCardData[]) => {
    loadMoreWall.mockResolvedValueOnce({ ok: true, cards, cursor: "next-2", incomplete: false });
    await act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("Show more"))!.click());
  };
  const ONLY_ENGINE = { kinds: ["engine"], subs: [] };

  it("a second page with a part of a dimmed kind lights that kind, and no other", async () => {
    await drawBar(GOLF, Promise.resolve(ONLY_ENGINE));
    expect([off("Wheels"), off("Performance"), off("Engine")]).toEqual([true, true, false]);
    await readOn([...engines(24, 23), of(47, "wheels-tires", "wheels")]);
    expect([off("Wheels"), off("Performance"), off("Engine")]).toEqual([false, true, false]);
  });

  it("a part type is lit the same way", async () => {
    await drawBar({ ...GOLF, cat: "engine" }, Promise.resolve(ONLY_ENGINE));
    expect([off("Internals"), off("Drivetrain")]).toEqual([true, true]);
    await readOn([of(24, "engine", "internals")]);
    expect([off("Internals"), off("Drivetrain")]).toEqual([false, true]);
  });

  it("it only lights: a page without a kind dims nothing, and an answer that comes after the part does not either", async () => {
    let answer!: (known: Known) => void;
    await drawBar(GOLF, new Promise((resolve) => (answer = resolve)));
    await readOn([of(24, "wheels-tires")]);
    await act(async () => answer({ kinds: ["engine", "performance"], subs: [] }));
    expect([off("Wheels"), off("Performance"), off("Engine")]).toEqual([false, false, false]);
    await readOn(engines(25));
    expect([off("Wheels"), off("Performance"), off("Engine")]).toEqual([false, false, false]);
  });

  it("what one car's parts lit stays through its own kinds, and says nothing of another car", async () => {
    await drawBar(GOLF, Promise.resolve(ONLY_ENGINE));
    await readOn([of(24, "wheels-tires")]);
    await drawBar({ ...GOLF, cat: "engine" }, Promise.resolve(ONLY_ENGINE));
    expect(off("Wheels")).toBe(false);
    await drawBar(SUPRA, Promise.resolve(ONLY_ENGINE));
    expect(off("Wheels")).toBe(true);
  });
});
