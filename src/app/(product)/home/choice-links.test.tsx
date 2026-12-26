// @vitest-environment jsdom
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CATEGORIES } from "@/lib/marketplace/taxonomy";
import type { HomeCar } from "@/lib/home/reads";
import { wallEnd, type WallState } from "@/lib/home/rules";

import { EARLY_TAP_SCRIPT } from "./early-tap";
import { navigation, resetNavigation } from "./navigation.test-helper";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("./actions", () => ({ loadMoreWall: vi.fn(), keptCards: vi.fn() }));
vi.mock("next/navigation", async () => {
  const { router } = await import("./navigation.test-helper");
  return { useRouter: () => router };
});
// Says whether each link may be read ahead; a click is the caller's, as next/link's is.
vi.mock("next/link", () => ({
  default: ({ prefetch, href, ...rest }: ComponentProps<"a"> & { prefetch?: boolean | null }) => <a href={href} data-prefetch={String(prefetch)} {...rest} />,
}));

const { WallBand, WallBar, WallParts, WallProvider, WallSentence } = await import("./wall");

/** Home's choices are links (19 December 2026): a tap before the page's
 *  script is ready opens the address, and one after is answered in place,
 *  at the same address. */

const golf = { id: "c1", slug: "golf", year: 2019, make: "Volkswagen", model: "Golf R", cover_image_url: null } as unknown as HomeCar;
const CHOSEN = { whose: "car:golf", cat: "engine", sub: "internals" } as WallState;

let host: HTMLElement;
let root: Root;
const assign = vi.fn();

beforeEach(() => {
  resetNavigation();
  assign.mockClear();
  window.matchMedia = (() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  host = document.createElement("main");
  document.body.append(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  (window as unknown as { drvnEarlyTap?: { stop: () => void } }).drvnEarlyTap?.stop();
  delete (window as unknown as { drvnEarlyTap?: unknown }).drvnEarlyTap;
  vi.unstubAllGlobals();
});

async function draw(state = CHOSEN) {
  root = createRoot(host);
  await act(async () =>
    root.render(
      <WallProvider state={state} cars={[golf]}>
        <header>
          <WallSentence said={[{ text: "Engine internals for your Golf R", strong: true }]} />
          <WallBand cars={[golf]} />
        </header>
        <WallBar cars={[golf]} />
        <WallParts viewer="m" identity="w" initialCards={[]} initialCursor={null} initialIncomplete={false} end={wallEnd(state, { what: "Internals", car: "Golf R" })} />
      </WallProvider>
    )
  );
}
const choices = () => [...host.querySelectorAll<HTMLAnchorElement>("a")].filter((a) => a.getAttribute("href")!.startsWith("/home"));
const press = (a: Element, init: MouseEventInit = {}) => {
  const event = new MouseEvent("click", { bubbles: true, cancelable: true, ...init });
  act(() => void a.dispatchEvent(event));
  return event;
};

describe("Home's choices as links", () => {
  it("every choice is there: three tabs and the car, six kinds, Engine's own types, Clear and the two ways to widen", async () => {
    await draw();
    const types = CATEGORIES.find((c) => c.slug === "engine")!.subcategories.length;
    expect(choices()).toHaveLength(3 + 1 + 6 + 1 + types + 1 + 2);
  });

  it("the address a link names is the one the instant path writes", async () => {
    await draw();
    const count = choices().length;
    for (let i = 0; i < count; i += 1) {
      act(() => root.unmount());
      resetNavigation();
      await draw();
      const a = choices()[i];
      const event = press(a);
      expect(event.defaultPrevented, `${a.textContent}: answered in place`).toBe(true);
      // The one already chosen asks for nothing; every other asks for its own address, once.
      const asked = navigation.calls.map((call) => call.href);
      const own = a.getAttribute("href")!;
      expect(asked, a.textContent!).toEqual(own === "/home?whose=car%3Agolf&cat=engine&sub=internals" ? [] : [own]);
      await act(async () => navigation.finish());
    }
  });

  it("none is ever read ahead (Neil, 19 December 2026)", async () => {
    await draw();
    expect(new Set(choices().map((a) => a.dataset.prefetch))).toEqual(new Set(["false"]));
  });

  it("a click for a new tab or window is the browser's", async () => {
    await draw();
    const following = choices().find((a) => a.textContent!.includes("Following"))!;
    for (const key of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }]) expect(press(following, key).defaultPrevented).toBe(false);
    expect(navigation.calls).toEqual([]);
  });

  it("the chosen ones are current, and no others", async () => {
    await draw();
    const current = choices().filter((a) => a.getAttribute("aria-current") === "true");
    expect(current.map((a) => a.getAttribute("href"))).toEqual([
      // My car, and the car in the row under it.
      "/home?whose=car%3Agolf&cat=engine&sub=internals",
      "/home?whose=car%3Agolf&cat=engine&sub=internals",
      // A kind chosen lets go of itself, and so does a part type.
      "/home?whose=car%3Agolf",
      "/home?whose=car%3Agolf&cat=engine",
    ]);
  });
});

describe("a chosen part type is let go as a category is (Neil, 24 December 2026)", () => {
  const types = () => [...host.querySelector('[aria-label="Which Engine part"]')!.querySelectorAll<HTMLAnchorElement>("a")];

  it("only the chosen one has a ×, and pressing it goes back to the whole category", async () => {
    await draw();
    const crossed = types().filter((a) => a.querySelector(".wallbar__x"));
    expect(crossed.map((a) => a.getAttribute("aria-current"))).toEqual(["true"]);
    press(crossed[0]);
    expect(navigation.calls.map((call) => call.href)).toEqual(["/home?whose=car%3Agolf&cat=engine"]);
    await act(async () => navigation.finish());
  });

  it("with none chosen \"All Engine\" is lit and has no ×: there is nothing left to let go", async () => {
    await draw({ ...CHOSEN, sub: null });
    expect(types().map((a) => a.getAttribute("aria-current")).filter(Boolean)).toEqual(["true"]);
    expect(types()[0].getAttribute("aria-current")).toBe("true");
    expect(types().some((a) => a.querySelector(".wallbar__x"))).toBe(false);
  });
});

describe("the last tap wins", () => {
  /** Home as the browser has it before its script: links, and the note. */
  const early = (href: string, init: MouseEventInit = {}) => {
    host.innerHTML = `<a href="${href}"><span>x</span></a>`;
    (0, eval)(EARLY_TAP_SCRIPT);
    // jsdom opens no pages: the tap is only seen.
    host.firstElementChild!.firstElementChild!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
    host.innerHTML = "";
  };
  const chooseFollowing = async () => {
    await draw();
    vi.stubGlobal("location", { ...window.location, href: "http://localhost/home", pathname: "/home", origin: "http://localhost", assign });
    press(choices().find((a) => a.textContent!.includes("Following"))!);
  };

  it("after an early tap, a choice is asked for as a page, in the place of the one on its way", async () => {
    early("/home?whose=car%3Agolf");
    await chooseFollowing();
    expect(assign).toHaveBeenCalledExactlyOnceWith("/home?whose=following&cat=engine&sub=internals");
    expect(navigation.calls).toEqual([]);
  });

  it.each([
    ["no early tap", () => {}],
    ["a tap on another page's link", () => early("/listings/1")],
    ["a tap on an address that only starts like Home's", () => early("/homework")],
    ["a tap for a new tab", () => early("/home?cat=engine", { metaKey: true })],
  ])("%s: the choice is answered in place", async (_, before) => {
    before();
    await chooseFollowing();
    expect(assign).not.toHaveBeenCalled();
    expect(navigation.calls.map((call) => call.href)).toEqual(["/home?whose=following&cat=engine&sub=internals"]);
  });

  it("once Home answers its own taps nothing more is noted, and a page brought back whole has nothing on its way", async () => {
    early("/home?cat=engine");
    await draw();
    const note = (window as unknown as { drvnEarlyTap: { tapped: boolean } }).drvnEarlyTap;
    expect(note.tapped).toBe(true);
    const back = new Event("pageshow");
    Object.defineProperty(back, "persisted", { value: true });
    window.dispatchEvent(back);
    expect(note.tapped).toBe(false);
    const stray = document.createElement("a");
    stray.href = "/home";
    host.append(stray);
    stray.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(note.tapped).toBe(false);
    stray.remove();
  });
});
