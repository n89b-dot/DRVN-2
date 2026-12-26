// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let pathname = "/messages/1";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { BottomNav } = await import("./bottom-nav");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const items = [{ href: "/messages", label: "Messages", icon: "comment" as const }];
let host: HTMLDivElement;
let root: Root;
let y = 0;

/** The page moves to `to`, and the bar reads it on the next frame. */
async function scrollPageTo(to: number) {
  y = to;
  await act(async () => {
    window.dispatchEvent(new Event("scroll"));
    await new Promise((done) => requestAnimationFrame(() => done(null)));
  });
}
const bar = () => host.querySelector<HTMLElement>("nav.bnav")!;

beforeEach(() => {
  pathname = "/messages/1";
  y = 0;
  // A phone, with movement allowed and a fine pointer.
  window.matchMedia = ((query: string) => ({ matches: query.includes("max-width"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  Object.defineProperty(window, "scrollY", { configurable: true, get: () => y });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });
  Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, value: 4000 });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(<BottomNav items={items} />));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

/**
 * The bar slides away when the reader scrolls down (PRD N-7 keeps it on
 * every page but checkout and the sell form). A page that scrolls itself
 * has not been scrolled by the reader: a conversation opens on its newest
 * message, and once took the bar away as it opened.
 */
describe("the bottom bar slides away for the reader's own scrolling only", () => {
  it("stays when the page scrolls itself to where it opens", async () => {
    await scrollPageTo(900);
    expect(bar().hasAttribute("data-away")).toBe(false);
  });

  it("slides away once the reader has touched the page and scrolled down, and returns on a little scroll up", async () => {
    await scrollPageTo(900);
    act(() => void window.dispatchEvent(new Event("touchstart")));
    await scrollPageTo(960);
    expect(bar().getAttribute("data-away")).toBe("true");
    await scrollPageTo(950);
    expect(bar().hasAttribute("data-away")).toBe(false);
  });

  it("counts the wheel and a key as the reader's too", async () => {
    for (const type of ["wheel", "keydown", "pointerdown"]) {
      pathname = `/listings/${type}`;
      act(() => root.render(<BottomNav items={items} />));
      await scrollPageTo(100);
      expect(bar().hasAttribute("data-away"), `${type}: before`).toBe(false);
      act(() => void window.dispatchEvent(new Event(type)));
      await scrollPageTo(200);
      expect(bar().getAttribute("data-away"), `${type}: after`).toBe("true");
    }
  });

  it("starts again on a new page: the touch that opened it is not a scroll of it", async () => {
    act(() => void window.dispatchEvent(new Event("touchstart")));
    await scrollPageTo(100);
    expect(bar().getAttribute("data-away")).toBe("true");
    pathname = "/messages/2";
    y = 0;
    act(() => root.render(<BottomNav items={items} />));
    expect(bar().hasAttribute("data-away")).toBe(false);
    await scrollPageTo(900);
    expect(bar().hasAttribute("data-away")).toBe(false);
  });
});
