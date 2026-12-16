// @vitest-environment jsdom
import { act } from "react";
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
  PartCard: ({ part }: { part: ListingCardData }) => (
    <article data-id={part.id} data-saved={part.viewer_saved ? "yes" : "no"}>
      {part.title}
    </article>
  ),
}));

const { WallParts, WallProvider } = await import("./wall");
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

function draw(viewer = "member-1", first = page(0)) {
  act(() =>
    root.render(
      <WallProvider state={ALL_PARTS}>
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
