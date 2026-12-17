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
});
