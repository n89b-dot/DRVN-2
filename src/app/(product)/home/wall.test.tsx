// @vitest-environment jsdom
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ListingCardData } from "@/components/ui";
import { ALL_PARTS } from "@/lib/home/rules";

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

const { loadMoreWall, wallMarks } = vi.hoisted(() => ({
  loadMoreWall: vi.fn(),
  wallMarks: vi.fn(),
}));
vi.mock("./actions", () => ({ loadMoreWall, wallMarks }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/components/commerce", async (original) => ({
  ...(await original<typeof import("@/components/commerce")>()),
  PartCard: ({ part, unchecked }: { part: ListingCardData; unchecked?: boolean }) => (
    <article
      data-id={part.id}
      data-saved={part.viewer_saved ? "yes" : "no"}
      data-flag={part.status_flag ?? ""}
      data-price={part.price_cents}
      data-unchecked={unchecked ? "yes" : "no"}
    >
      {/* As Next's Link does: the page changes without the document leaving. */}
      <a href={`/listings/${part.id}`} onClick={(event) => event.preventDefault()}>
        {part.title}
      </a>
      <button type="button">Save</button>
    </article>
  ),
}));

const { WallParts, WallProvider, leavesTheWall, useWall } = await import("./wall");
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

let host: HTMLDivElement;
let root: Root;
const entry = { key: "entry-1" };

/** A choice made outside the wall (the bar, the band, the whose menu). */
const chooser: { choose: (() => void) | null; same: (() => void) | null } = { choose: null, same: null };
const choose = () => chooser.choose!();
const same = () => chooser.same!();
function Chooser() {
  const { go } = useWall();
  useEffect(() => {
    chooser.choose = () => go({ whose: "all", cat: "wheels", sub: null });
    chooser.same = () => go(ALL_PARTS);
  });
  return null;
}

function draw(viewer = "member-1", first = page(0)) {
  act(() =>
    root.render(
      <WallProvider state={ALL_PARTS}>
        <Chooser />
        <WallParts
          key={Math.random()}
          viewer={viewer}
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
  entry.key = "entry-1";
  (globalThis as { navigation?: unknown }).navigation = { currentEntry: entry };
  window.scrollTo = vi.fn() as typeof window.scrollTo;
  loadMoreWall.mockReset();
  wallMarks.mockReset();
  wallMarks.mockResolvedValue({ ok: true, saved: [], liked: [] });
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

  it("the fresh first page wins, and the rest have their Save and Like read again", async () => {
    draw();
    await loadSecondPage();
    expect(savedOf(30)).toBe("no");
    act(() => root.render(<p>a part, saved on its own page</p>));
    wallMarks.mockResolvedValue({ ok: true, saved: [card(30).id], liked: [] });
    await act(async () =>
      draw("member-1", [card(0, true), ...page(1).slice(0, 23)]),
    );
    expect(savedOf(0)).toBe("yes");
    expect(wallMarks).toHaveBeenCalledWith(page(24).map((c) => c.id));
    expect(savedOf(30)).toBe("yes");
  });

  it("a kept part sold or taken down since says so on its card, in place, with its price now", async () => {
    draw();
    await loadSecondPage();
    act(() => root.render(<p>a part</p>));
    wallMarks.mockResolvedValue({
      ok: true,
      saved: [],
      liked: [],
      parts: [
        { id: card(30).id, status_flag: "sold", price_cents: 41000 },
        { id: card(31).id, status_flag: "unavailable", price_cents: null },
        { id: card(32).id, status_flag: null, price_cents: 9900 },
      ],
    });
    await act(async () => draw("member-1", [card(0), ...page(1).slice(0, 23)]));
    const tile = (n: number) => host.querySelector<HTMLElement>(`[data-id="${card(n).id}"]`)!;
    // Still on the wall: no tile goes from under the member's eyes.
    expect(shownIds()).toHaveLength(48);
    expect(tile(30).dataset).toMatchObject({ flag: "sold", price: "41000" });
    expect(tile(31).dataset.flag).toBe("unavailable");
    expect(tile(32).dataset).toMatchObject({ flag: "", price: "9900" });
  });
});

describe("a tap's wall glides; a Back, a Forward or a fresh visit draws still (5.2c)", () => {
  it("the wall a tap asked for glides once, and is then drawn still", async () => {
    const { noteTap, wasTapped, tapAnswered } = await import("./wall");
    expect(wasTapped("/home")).toBe(false);
    noteTap("/home?cat=performance");
    expect(wasTapped("/home?cat=performance")).toBe(true);
    expect(wasTapped("/home")).toBe(false);
    tapAnswered("/home");
    expect(wasTapped("/home?cat=performance")).toBe(true);
    tapAnswered("/home?cat=performance");
    expect(wasTapped("/home?cat=performance")).toBe(false);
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
    act(() => choose());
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
    act(() => same());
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
    act(() => choose());
    await scrollTo(0);
    act(() => choose());
    backToTheWall();
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 1630, behavior: "instant" });
  });

  it("a choice whose wall never comes lets the member's own scroll be written down again", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      draw();
      await loadSecondPage();
      await scrollTo(1630);
      act(() => choose());
      await scrollTo(0);
      act(() => vi.advanceTimersByTime(10_000));
      await scrollTo(900);
      backToTheWall();
      expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 900, behavior: "instant" });
    } finally {
      vi.useRealTimers();
    }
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
    wallMarks.mockImplementation(async (ids: string[]) => ({
      ok: true,
      saved: ids.includes(card(310).id) ? [card(310).id] : [],
      liked: [],
      parts: ids.map((id) => ({ id, status_flag: null, price_cents: 100 })),
    }));
    await act(async () => draw());
    expect(wallMarks).toHaveBeenCalledTimes(2);
    expect(wallMarks.mock.calls.flatMap(([ids]) => ids)).toEqual(many.map((c) => c.id));
    expect(savedOf(310)).toBe("yes");
  });

  it("a check that fails says so, with Try again, and never shows the parts as checked", async () => {
    await keepTwoPages();
    wallMarks.mockResolvedValueOnce({ ok: false });
    await act(async () => draw());
    const alert = host.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("Parts from your last visit couldn't be checked, so some may have sold since.");
    wallMarks.mockResolvedValueOnce({ ok: true, saved: [], liked: [], parts: page(24).map((c) => ({ id: c.id, status_flag: null, price_cents: 1 })) });
    const again = Array.from(alert!.querySelectorAll("button")).find((b) => b.textContent === "Try again")!;
    await act(async () => again.click());
    expect(wallMarks).toHaveBeenLastCalledWith(page(24).map((c) => c.id));
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  const showMore = () => Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.includes("Show more"));

  it("reads on from the fresh first page's place, skipping what is shown (round 9, 12)", async () => {
    await keepTwoPages();
    await act(async () => draw());
    // The fresh page's own next page, which holds the kept parts and one listed since.
    loadMoreWall.mockResolvedValueOnce({ ok: true, cards: [...page(24), card(800)], cursor: "next-3", incomplete: false });
    await act(async () => showMore()!.click());
    expect(loadMoreWall).toHaveBeenLastCalledWith(expect.anything(), "next-1");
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
    wallMarks.mockResolvedValueOnce({ ok: false });
    await act(async () => draw());
    const uncheckedOf = (n: number) => host.querySelector<HTMLElement>(`[data-id="${card(n).id}"]`)?.dataset.unchecked;
    expect(uncheckedOf(30)).toBe("yes");
    // The fresh first page was read just now.
    expect(uncheckedOf(3)).toBe("no");
    wallMarks.mockResolvedValueOnce({ ok: true, saved: [], liked: [], parts: page(24).map((c) => ({ id: c.id, status_flag: null, price_cents: 1 })) });
    const again = Array.from(host.querySelector('[role="alert"]')!.querySelectorAll("button")).find((b) => b.textContent === "Try again")!;
    await act(async () => again.click());
    expect(uncheckedOf(30)).toBe("no");
  });
});
