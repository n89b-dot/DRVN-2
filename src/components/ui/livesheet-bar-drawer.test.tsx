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
  it("says its button is not ready while the page is drawn on the server, and is once live", async () => {
    const { renderToString } = await import("react-dom/server");
    const html = renderToString(<LivesheetBar signedIn me={{ name: "Kaito", avatarUrl: null }} />);
    expect(/<button[^>]*aria-controls="phone-menu"[^>]*>/.exec(html)?.[0]).toMatch(/aria-disabled="true"/);
    act(() => root.render(<LivesheetBar signedIn me={{ name: "Kaito", avatarUrl: null }} />));
    expect(host.querySelector('[aria-controls="phone-menu"]')!.hasAttribute("aria-disabled")).toBe(false);
  });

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

  it("ends with Sign out and the theme's moon on one line, outside the list that scrolls", () => {
    act(() => root.render(<LivesheetBar signedIn me={{ name: "Kaito Watanabe-Hollingsworth", avatarUrl: null }} />));
    act(() => host.querySelector<HTMLButtonElement>('[aria-controls="phone-menu"]')!.click());
    const menu = host.querySelector('[role="dialog"][aria-label="Menu"]')!;
    // The first row holds the member and Close; no theme there.
    const head = menu.firstElementChild!;
    expect([...head.querySelectorAll("a, button")].map((el) => el.getAttribute("aria-label") ?? el.textContent)).toEqual([
      "KKaito Watanabe-Hollingsworth",
      "Close the menu",
    ]);
    // The last row, after the list: Sign out, then the moon.
    const foot = menu.lastElementChild!;
    expect(menu.querySelector("nav")!.contains(foot)).toBe(false);
    expect([...foot.querySelectorAll("button")].map((el) => el.getAttribute("aria-label") ?? el.textContent)).toEqual([
      "Sign out",
      "Switch to dark theme",
    ]);
    // List a part is in the bottom bar, not in the menu.
    expect(menu.textContent).not.toContain("List a part");
    // One theme switch in the menu, and it turns the page over.
    const themes = [...menu.querySelectorAll("button")].filter((b) => /theme/i.test(b.getAttribute("aria-label") ?? ""));
    expect(themes).toHaveLength(1);
    act(() => themes[0].click());
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(themes[0].getAttribute("aria-label")).toBe("Switch to light theme");
    expect(themes[0].getAttribute("aria-pressed")).toBe("true");
    // The same words as Settings.
    expect(menu.textContent).not.toContain("Log out");
    delete document.documentElement.dataset.theme;
  });

  it("signed out, the moon is at the foot too", () => {
    act(() => root.render(<LivesheetBar signedIn={false} />));
    act(() => host.querySelector<HTMLButtonElement>('[aria-controls="phone-menu"]')!.click());
    const menu = host.querySelector('[role="dialog"][aria-label="Menu"]')!;
    expect(menu.firstElementChild!.querySelector('a[href="/"]')).not.toBeNull();
    expect([...menu.lastElementChild!.querySelectorAll("button")].map((el) => el.getAttribute("aria-label"))).toEqual(["Switch to dark theme"]);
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

/** On a phone the bar gives its room to the search: the cart is the icon
 *  beside the menu button, and Saved is a row in the menu (PRD N-2, N-7). */
describe("the phone bar's icons, and Saved in the menu", () => {
  it("draws the search, notifications, saved, then the cart, then the menu button", () => {
    act(() => root.render(<LivesheetBar signedIn me={{ name: "Kaito", avatarUrl: null }} />));
    const acts = host.querySelector(".topbar__acts")!;
    expect([...acts.children].map((el) => el.getAttribute("aria-label"))).toEqual([
      "Search parts",
      "Notifications",
      "Saved",
      "Cart",
      "Switch to dark theme",
      "Open the menu",
    ]);
    // Saved is the one the phone's stylesheet takes out of the bar.
    expect([...acts.querySelectorAll(".topbar__saved")].map((el) => el.getAttribute("href"))).toEqual(["/saved"]);
  });

  it("says what the search button opens, in words a screen reader hears once", () => {
    act(() => root.render(<LivesheetBar signedIn me={{ name: "Kaito", avatarUrl: null }} />));
    const button = host.querySelector<HTMLButtonElement>('header button[aria-label="Search parts"]')!;
    const word = button.querySelector(".topbar__searchword")!;
    expect(word.textContent).toBe("Search parts");
    expect(word.getAttribute("aria-hidden")).toBe("true");
  });

  it("lists Saved in the menu after Messages when signed in, and not when signed out", () => {
    act(() => root.render(<LivesheetBar signedIn me={{ name: "Kaito", avatarUrl: null }} />));
    const rows = () => [...host.querySelectorAll('[role="dialog"][aria-label="Menu"] nav a')].map((a) => a.getAttribute("href"));
    expect(rows().slice(rows().indexOf("/messages"), rows().indexOf("/messages") + 3)).toEqual(["/messages", "/saved", "/profile"]);
    act(() => root.render(<LivesheetBar signedIn={false} />));
    expect(rows()).toEqual(["/marketplace", "/cart", "/login"]);
  });
});
