// @vitest-environment jsdom
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ALL_PARTS, wallHref, type SaidPiece, type WallCard, type WallState } from "@/lib/home/rules";

import { navigation, Navigating, resetNavigation } from "./navigation.test-helper";

/**
 * A preview at the tap (design C): the cards on screen for the wall wanted,
 * under words that say what they are, until the server answers. A tap with
 * none keeps what is showing, dimmed under its own words.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { loadMoreWall, keptCards } = vi.hoisted(() => ({ loadMoreWall: vi.fn(), keptCards: vi.fn() }));
vi.mock("./actions", () => ({ loadMoreWall, keptCards }));
vi.mock("next/navigation", async () => {
  const { router } = await import("./navigation.test-helper");
  return { useRouter: () => router };
});
const marked = vi.hoisted(() => ({ mark: null as null | ((id: string, mark: "saved" | "liked", value: boolean) => void) }));
vi.mock("@/components/commerce", async (original) => ({
  ...(await original<typeof import("@/components/commerce")>()),
  PartCard: ({ part, onMark }: { part: WallCard; onMark?: (id: string, mark: "saved" | "liked", value: boolean) => void }) => {
    marked.mark = onMark ?? null;
    return (
      <article data-id={part.id} data-saved={part.viewer_saved ? "yes" : "no"}>
        {part.title}
      </article>
    );
  },
}));

const { WallAnswer, WallParts, WallProvider, WallSentence, useWall } = await import("./wall");
const { forgetWalls } = await import("./wall-memory");

const NOW = Date.now();
const GOLF = { slug: "golf", year: 2019, make: "Volkswagen", model: "Golf R" };
const card = (id: string, category: string, extra: Partial<WallCard> = {}): WallCard => ({
  id,
  title: `Part ${id}`,
  price_cents: 100,
  condition: "used",
  location: null,
  cover_url: null,
  seller_id: `seller-${id}`,
  category,
  subcategory: null,
  tier: "newest",
  seller_run: false,
  read_at: NOW,
  ...extra,
});
const WALL = [card("e1", "engine"), card("w1", "wheels"), card("e2", "engine"), card("b1", "brakes")];
const ENGINE: WallState = { whose: "all", cat: "engine", sub: null };
const WHEELS: WallState = { whose: "all", cat: "wheels", sub: null };
const INTERIOR: WallState = { whose: "all", cat: "interior", sub: null };

let host: HTMLDivElement;
let root: Root;
const goer: { go: ((next: WallState) => void) | null } = { go: null };
function Goer() {
  const { go } = useWall();
  useEffect(() => {
    goer.go = go;
  });
  return null;
}

function draw(state: WallState, said: SaidPiece[], cards: WallCard[] = WALL, { incomplete = false, cursor = null as string | null } = {}) {
  act(() =>
    root.render(
      <WallProvider state={state} cars={[GOLF]}>
        <Navigating />
        <Goer />
        <WallSentence said={said} />
        <WallAnswer>
          <WallParts key={wallHref(state)} viewer="member-1" identity={"d".repeat(64)} initialCards={cards} initialCursor={cursor} initialIncomplete={incomplete} end={{ said: [], wider: [] }} />
        </WallAnswer>
      </WallProvider>,
    ),
  );
}
const choose = async (next: WallState) => act(async () => goer.go!(next));
const heading = () => host.querySelector("h1")?.textContent;
const shown = () => [...host.querySelectorAll<HTMLElement>("[data-id]")].map((el) => el.dataset.id);
const preview = () => host.querySelector<HTMLElement>("[data-preview]");

beforeEach(() => {
  window.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  forgetWalls();
  resetNavigation();
  (globalThis as { navigation?: unknown }).navigation = { currentEntry: { key: "entry-1" } };
  window.scrollTo = vi.fn() as typeof window.scrollTo;
  loadMoreWall.mockReset();
  keptCards.mockReset();
  keptCards.mockResolvedValue({ ok: true, cards: [], gone: [] });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("Home's preview at the tap (design C)", () => {
  it("a kind from the wall on screen shows its cards at once, under its own words with no figure, not dimmed", async () => {
    draw(ALL_PARTS, [{ text: "Parts for sale", strong: true }]);
    await choose(ENGINE);
    expect(preview()).not.toBeNull();
    expect(preview()!.hasAttribute("data-pending")).toBe(false);
    expect(shown()).toEqual(["e1", "e2"]);
    expect(heading()).toMatch(/Engine parts/);
    expect(heading()).not.toMatch(/\d/);
  });

  it("a car's preview names the car, with no figure; the server's answer then brings the count", async () => {
    const golf: WallState = { whose: "car:golf", cat: null, sub: null };
    draw(golf, [{ text: "12 parts", strong: true, figure: 12 } as SaidPiece, { text: " for your 2019 Volkswagen Golf R" }]);
    await choose({ ...golf, cat: "engine" });
    expect(heading()).toMatch(/Engine parts for your 2019 Volkswagen Golf R/);
    expect(heading()).not.toMatch(/12/);
  });

  it("a later tap with none of its own keeps the preview and its words, dimmed and not to be pressed (finding 4)", async () => {
    draw(ALL_PARTS, [{ text: "Parts for sale", strong: true }]);
    await choose(ENGINE);
    const first = preview();
    const words = heading();
    await choose(INTERIOR);
    expect(preview()).toBe(first);
    expect(preview()!.hasAttribute("data-pending")).toBe(true);
    expect(preview()!.hasAttribute("inert")).toBe(true);
    expect(shown()).toEqual(["e1", "e2"]);
    expect(heading()).toBe(words);
  });

  it("a tap with nothing to show keeps the old words over the old wall, dimmed: nothing is said about a wall not drawn", async () => {
    draw(ALL_PARTS, [{ text: "Parts for sale", strong: true }]);
    await choose(INTERIOR);
    expect(preview()).toBeNull();
    expect(heading()).toBe("Parts for sale");
    expect(host.querySelector(".wall")!.hasAttribute("data-pending")).toBe(true);
  });

  it("a preview narrows again from its own cards, never from a wall it was not read for", async () => {
    draw(ALL_PARTS, [{ text: "Parts for sale", strong: true }]);
    await choose(ENGINE);
    await choose(WHEELS);
    // Wheels is not within Engine: the Engine preview stays, dimmed.
    expect(shown()).toEqual(["e1", "e2"]);
    expect(preview()!.hasAttribute("data-pending")).toBe(true);
  });

  it("the server's answer takes over, and the preview goes", async () => {
    draw(ALL_PARTS, [{ text: "Parts for sale", strong: true }]);
    await choose(ENGINE);
    // The server's wall is drawn as the navigation ends.
    draw(ENGINE, [{ text: "Engine parts", strong: true }], [card("e9", "engine")]);
    await act(async () => navigation.finish());
    expect(preview()).toBeNull();
    expect(shown()).toEqual(["e9"]);
  });

  it("a wall that was not all read supplies no preview (finding 22)", async () => {
    draw(ALL_PARTS, [{ text: "Parts for sale", strong: true }], WALL, { incomplete: true });
    await choose(ENGINE);
    expect(preview()).toBeNull();
  });

  it("a card is timed from when it reached this browser: a server clock far ahead or behind changes nothing; fifteen minutes on, it is not shown (finding 6)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(NOW);
      draw(ALL_PARTS, [{ text: "Parts for sale", strong: true }], [card("ahead", "engine", { read_at: NOW + 3_600_000 }), card("behind", "engine", { read_at: NOW - 3_600_000 })]);
      vi.setSystemTime(NOW + 14 * 60_000);
      await choose(ENGINE);
      expect(shown()).toEqual(["ahead", "behind"]);
      await act(async () => navigation.finish());
      vi.setSystemTime(NOW + 15 * 60_000);
      await choose(ENGINE);
      expect(preview()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("a part saved on the wall is drawn saved in the preview (finding 7)", async () => {
    draw(ALL_PARTS, [{ text: "Parts for sale", strong: true }]);
    act(() => marked.mark!("e2", "saved", true));
    await choose(ENGINE);
    expect(host.querySelector<HTMLElement>('[data-id="e2"]')!.dataset.saved).toBe("yes");
    expect(host.querySelector<HTMLElement>('[data-id="e1"]')!.dataset.saved).toBe("no");
  });

  it("a choice that comes to nothing after a preview brings the old wall back with what was read on, not just its first page", async () => {
    draw(ALL_PARTS, [{ text: "Parts for sale", strong: true }], WALL, { cursor: "next-1" });
    loadMoreWall.mockResolvedValueOnce({ ok: true, cards: [card("e3", "engine"), card("w2", "wheels")], cursor: null, incomplete: false });
    const more = [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("Show more"))!;
    await act(async () => more.click());
    expect(shown()).toEqual(["e1", "w1", "e2", "b1", "e3", "w2"]);
    await choose(ENGINE);
    expect(shown()).toEqual(["e1", "e2", "e3"]);
    // The navigation ends and its wall never came.
    await act(async () => navigation.finish());
    expect(preview()).toBeNull();
    expect(shown()).toEqual(["e1", "w1", "e2", "b1", "e3", "w2"]);
    expect(heading()).toBe("Parts for sale");
  });

  it("and at the member's place: the scroll they made the choice from", async () => {
    // jsdom lays nothing out: every tile at the page's top, seen from the scroll.
    vi.mocked(window.scrollTo).mockImplementation(((to: ScrollToOptions) => {
      Object.defineProperty(window, "scrollY", { value: to.top, configurable: true });
    }) as typeof window.scrollTo);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => ({ top: -window.scrollY, height: 0 }) as DOMRect);
    const frames = new Map<number, FrameRequestCallback>();
    let id = 0;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((run) => {
      frames.set(++id, run);
      return id;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation((n) => void frames.delete(n));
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
    try {
      draw(ALL_PARTS, [{ text: "Parts for sale", strong: true }]);
      await scrollTo(1630);
      await choose(ENGINE);
      expect(preview()).not.toBeNull();
      await scrollTo(0);
      vi.mocked(window.scrollTo).mockClear();
      await act(async () => navigation.finish());
      runFrames();
      expect(preview()).toBeNull();
      expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 1630, behavior: "instant" });
    } finally {
      vi.restoreAllMocks();
      Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
    }
  });
});
