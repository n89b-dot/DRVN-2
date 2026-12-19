// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ALL_PARTS, type WallCard } from "@/lib/home/rules";

import { resetNavigation, router } from "./navigation.test-helper";

/**
 * What the wall says about fit, on the card members see: PartCard itself,
 * not a stand-in, so a line the card failed to hold would show here (review
 * of round two). The rest of Back and Forward is in wall.test.tsx.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { loadMoreWall, keptCards } = vi.hoisted(() => ({ loadMoreWall: vi.fn(), keptCards: vi.fn() }));
vi.mock("./actions", () => ({ loadMoreWall, keptCards }));
vi.mock("@/features/commerce/actions", () => ({ addToCart: vi.fn(), buyNow: vi.fn() }));
vi.mock("@/features/social/actions", () => ({ toggleLike: vi.fn(), toggleSave: vi.fn(), toggleFollow: vi.fn() }));
vi.mock("next/navigation", async () => {
  const { router } = await import("./navigation.test-helper");
  return { useRouter: () => router, usePathname: () => "/home", useSearchParams: () => new URLSearchParams() };
});

const { WallParts, WallProvider } = await import("./wall");
const { forgetWalls } = await import("./wall-memory");

const NOW = Date.now();
const fitted = (n: number): WallCard =>
  ({
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    title: `Part ${n}`,
    price_cents: 1000,
    condition: "used",
    location: null,
    cover_url: null,
    seller_id: `s${n}`,
    tier: "stated",
    read_at: NOW,
    fit: { kind: "seller_stated", car: { year: 2003, make: "BMW", model: "M3" } },
  }) as WallCard;
const END = { said: [{ text: "That is everything" }], wider: [] };

let host: HTMLDivElement;
let root: Root;
const entry = { key: "entry-1" };

/** The page as the server draws it: the same wall unless `identity` differs. */
const draw = (cards: WallCard[], { identity = "a".repeat(64), cursor = "next-1" as string | null } = {}) =>
  act(async () =>
    root.render(
      <WallProvider state={ALL_PARTS}>
        <WallParts key={identity} viewer="member-1" identity={identity} initialCards={cards} initialCursor={cursor} initialIncomplete={false} end={END} />
      </WallProvider>,
    ),
  );
/** The fit lines a member can read, and those only keeping their room. */
const said = () => Array.from(host.querySelectorAll<HTMLElement>(".fitline:not([aria-hidden])")).map((el) => el.textContent);
const held = () => host.querySelectorAll('.fitline.is-held[aria-hidden="true"]').length;
const back = () => window.dispatchEvent(new PopStateEvent("popstate"));
const button = (name: string) => Array.from(host.querySelectorAll("button")).find((el) => el.textContent?.includes(name));
const LINE = "Fits your 2003 BMW M3";

beforeEach(() => {
  forgetWalls();
  resetNavigation();
  (globalThis as { navigation?: unknown }).navigation = { currentEntry: entry };
  window.scrollTo = vi.fn() as typeof window.scrollTo;
  loadMoreWall.mockReset();
  keptCards.mockReset();
  vi.spyOn(router, "refresh").mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("The fit line on the wall's own card", () => {
  it("is held, its room kept and nothing read out, until the part is read again after a Back", async () => {
    let answer!: (value: unknown) => void;
    keptCards.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    back();
    await draw([fitted(1), fitted(2)]);
    expect([said(), held()]).toEqual([[], 2]);
    await act(async () => answer({ ok: true, cards: [fitted(1), { ...fitted(2), fit: null }], gone: [] }));
    expect([said(), held()]).toEqual([[LINE], 0]);
  });

  describe("a wall started over that is the same one after all (the car changed, and changed back)", () => {
    async function startedOver() {
      keptCards.mockResolvedValueOnce({ ok: true, reset: true });
      back();
      await draw([fitted(1), fitted(2)]);
      expect(router.refresh).toHaveBeenCalledTimes(1);
      expect([said(), held()]).toEqual([[], 2]);
    }

    it("says its fit again, from the page read since, and reads on from there", async () => {
      await startedOver();
      expect(host.textContent).not.toContain("That is everything");
      await draw([fitted(3), fitted(1)], { cursor: "next-9" });
      expect([said(), held()]).toEqual([[LINE, LINE], 0]);
      expect(host.textContent).toContain("Part 3");
      expect(host.textContent).not.toContain("Part 2");
      loadMoreWall.mockResolvedValueOnce({ ok: true, cards: [fitted(4)], cursor: null, incomplete: false });
      await act(async () => button("Show more")!.click());
      expect(loadMoreWall).toHaveBeenLastCalledWith(expect.anything(), "next-9", "a".repeat(64));
      expect(said()).toHaveLength(3);
    });

    it("is kept for Back again", async () => {
      await startedOver();
      await draw([fitted(3)], { cursor: "next-9" });
      loadMoreWall.mockResolvedValueOnce({ ok: true, cards: [fitted(4)], cursor: null, incomplete: false });
      await act(async () => button("Show more")!.click());
      act(() => root.render(<p>a part</p>));
      keptCards.mockResolvedValueOnce({ ok: true, cards: [fitted(3), fitted(4)], gone: [] });
      back();
      await draw([fitted(3)]);
      expect(host.textContent).toContain("Part 4");
    });

    it("never takes a page the old wall was still reading on for", async () => {
      let late!: (value: unknown) => void;
      let answer!: (value: unknown) => void;
      keptCards.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
      loadMoreWall.mockReturnValueOnce(new Promise((resolve) => (late = resolve)));
      back();
      await draw([fitted(1)]);
      await act(async () => button("Show more")!.click());
      await act(async () => answer({ ok: true, reset: true }));
      await act(async () => late({ ok: true, cards: [fitted(7)], cursor: "old", incomplete: false }));
      expect(host.textContent).not.toContain("Part 7");
      await draw([fitted(3)], { cursor: "next-9" });
      expect(host.textContent).not.toContain("Part 7");
      expect(button("Show more")).toBeDefined();
    });
  });

  it("a page drawn again while nothing was started over leaves the wall as it is", async () => {
    await draw([fitted(1), fitted(2)]);
    await draw([fitted(3)]);
    expect(host.textContent).toContain("Part 2");
    expect(host.textContent).not.toContain("Part 3");
  });
});
