// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/home", useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", () => ({
  // `prefetch` is Next's, not the anchor's: left off the plain link.
  default: ({ href, children, ...rest }: { href: string; children: ReactNode; prefetch?: unknown }) => {
    const anchor = { ...rest } as Record<string, unknown>;
    delete anchor.prefetch;
    return (
      <a href={href} {...anchor}>
        {children}
      </a>
    );
  },
}));

const { LivesheetBar } = await import("./livesheet-bar");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

/** The phone menu has its own Close, and closing hands focus back (round 9, 30). */
describe("the phone menu", () => {
  it("closes from a labelled button inside it, and focus goes back to the button that opened it", () => {
    act(() => root.render(<LivesheetBar signedIn me={{ name: "Kaito", avatarUrl: null }} />));
    const opener = host.querySelector<HTMLButtonElement>('[aria-controls="phone-menu"]')!;
    act(() => opener.click());
    expect(opener.getAttribute("aria-expanded")).toBe("true");

    const menu = host.querySelector('[role="dialog"][aria-label="Menu"]')!;
    const close = menu.querySelector<HTMLButtonElement>('button[aria-label="Close the menu"]');
    expect(close).not.toBeNull();
    expect(close!.tabIndex).toBe(0);

    act(() => close!.click());
    expect(opener.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(opener);
  });

  it("puts the theme at the top, beside Close, and says Sign out", () => {
    act(() => root.render(<LivesheetBar signedIn me={{ name: "Kaito Watanabe-Hollingsworth", avatarUrl: null }} />));
    act(() => host.querySelector<HTMLButtonElement>('[aria-controls="phone-menu"]')!.click());
    const menu = host.querySelector('[role="dialog"][aria-label="Menu"]')!;
    // The first row holds the member, the theme and Close, before any section.
    const head = menu.firstElementChild!;
    expect([...head.querySelectorAll("a, button")].map((el) => el.getAttribute("aria-label") ?? el.textContent)).toEqual([
      "KKaito Watanabe-Hollingsworth",
      "Switch to dark theme",
      "Close the menu",
    ]);
    expect(menu.querySelector("nav")!.contains(head)).toBe(false);
    // One theme switch in the menu, and it turns the page over.
    const themes = [...menu.querySelectorAll("button")].filter((b) => /theme/i.test(b.getAttribute("aria-label") ?? b.textContent ?? ""));
    expect(themes).toHaveLength(1);
    act(() => themes[0].click());
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(themes[0].getAttribute("aria-label")).toBe("Switch to light theme");
    expect(themes[0].getAttribute("aria-pressed")).toBe("true");
    // The same words as Settings.
    expect(menu.textContent).toContain("Sign out");
    expect(menu.textContent).not.toContain("Log out");
    delete document.documentElement.dataset.theme;
  });

  it("signed out, the theme sits beside the DRVN mark", () => {
    act(() => root.render(<LivesheetBar signedIn={false} />));
    act(() => host.querySelector<HTMLButtonElement>('[aria-controls="phone-menu"]')!.click());
    const head = host.querySelector('[role="dialog"][aria-label="Menu"]')!.firstElementChild!;
    expect(head.querySelector('a[href="/"]')).not.toBeNull();
    expect(head.querySelector('button[aria-label="Switch to dark theme"]')).not.toBeNull();
  });
});

/** A suspected fault, confirmed (round 9): closing the phone search sent
 *  focus to its button while the button was still hidden, so it was lost. */
describe("the phone search", () => {
  for (const how of ["Escape", "Close search"] as const) {
    it(`closed with ${how}, gives focus back to its button once the button is shown again`, () => {
      act(() => root.render(<LivesheetBar signedIn me={{ name: "Kaito", avatarUrl: null }} />));
      const header = host.querySelector("header")!;
      const opener = host.querySelector<HTMLButtonElement>('header button[aria-label="Search parts"]')!;
      // Whether the bar still had the search open when focus came back.
      let openAtFocus: boolean | null = null;
      opener.addEventListener("focus", () => (openAtFocus = header.classList.contains("is-searching")));
      act(() => opener.click());
      expect(header.classList.contains("is-searching")).toBe(true);
      if (how === "Escape") act(() => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
      else act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Close search"]')!.click());
      expect(header.classList.contains("is-searching")).toBe(false);
      expect(document.activeElement).toBe(opener);
      expect(openAtFocus).toBe(false);
    });
  }
});
