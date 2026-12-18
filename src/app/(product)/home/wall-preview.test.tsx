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

const { wallMarks } = vi.hoisted(() => ({ wallMarks: vi.fn() }));
vi.mock("./actions", () => ({ loadMoreWall: vi.fn(), wallMarks }));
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

function draw(state: WallState, said: SaidPiece[], cards: WallCard[] = WALL, { incomplete = false } = {}) {
  act(() =>
    root.render(
      <WallProvider state={state} cars={[GOLF]}>
        <Navigating />
        <Goer />
        <WallSentence said={said} />
        <WallAnswer>
          <WallParts key={wallHref(state)} viewer="member-1" initialCards={cards} initialCursor={null} initialIncomplete={incomplete} end={{ said: [], wider: [] }} />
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
  wallMarks.mockReset();
  wallMarks.mockResolvedValue({ ok: true, saved: [], liked: [], parts: [] });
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

  it("a card read a minute ago or more is not shown (finding 6)", async () => {
    draw(ALL_PARTS, [{ text: "Parts for sale", strong: true }], [card("old", "engine", { read_at: NOW - 60_000 }), card("new", "engine")]);
    await choose(ENGINE);
    expect(shown()).toEqual(["new"]);
  });

  it("a part saved on the wall is drawn saved in the preview (finding 7)", async () => {
    draw(ALL_PARTS, [{ text: "Parts for sale", strong: true }]);
    act(() => marked.mark!("e2", "saved", true));
    await choose(ENGINE);
    expect(host.querySelector<HTMLElement>('[data-id="e2"]')!.dataset.saved).toBe("yes");
    expect(host.querySelector<HTMLElement>('[data-id="e1"]')!.dataset.saved).toBe("no");
  });
});
