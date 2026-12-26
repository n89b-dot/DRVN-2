// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Message seller, signed out: the one sign-in dialog, never a bare link to
 * /login. Back and signed in, the message is open to write. It is the
 * member's own words, so nothing is sent for them.
 */

const messageSeller = vi.fn();
vi.mock("./message-actions", () => ({ messageSeller }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  unstable_rethrow: () => {},
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { MessageSellerButton } = await import("./message-seller");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PATH = "/listings/p1?from=%2Fmarketplace";
let host: HTMLDivElement;
let root: Root;

function draw({ signedIn, resume = false }: { signedIn: boolean; resume?: boolean }) {
  act(() => root.render(<MessageSellerButton listingId="p1" sellerName="Kaito" isLoggedIn={signedIn} path={PATH} resume={resume} />));
}
const openDialog = (label: string) => host.querySelector(`dialog[open][aria-label="${label}"]`);

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
  window.history.replaceState(null, "", PATH);
  messageSeller.mockClear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("Message seller asks a visitor to sign in the way every action does", () => {
  it("signed out, it is a button that opens the sign-in dialog, not a link to the login page", () => {
    draw({ signedIn: false });
    expect(host.querySelector('a[href^="/login"]')).toBeNull();
    const button = [...host.querySelectorAll("button")].find((b) => b.textContent === "Message seller")!;
    act(() => button.click());
    const dialog = openDialog("Sign in to message the seller")!;
    expect(dialog.textContent).toContain("Account needed");
    const next = encodeURIComponent(`${PATH}&action=message`);
    expect([...dialog.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual([`/login?next=${next}`, `/signup?next=${next}`]);
  });

  it("back and signed in, the message is open to write, and nothing was sent", () => {
    window.history.replaceState(null, "", `${PATH}&action=message`);
    draw({ signedIn: true, resume: true });
    const dialog = openDialog("Message Kaito")!;
    expect(dialog.querySelector("textarea")).not.toBeNull();
    expect(messageSeller).not.toHaveBeenCalled();
    // The action comes off the address (the rest of it stays), so a reload doesn't reopen it.
    expect(window.location.pathname + window.location.search).toBe(PATH);
  });

  it("signed in without coming back from sign-in, the message stays closed until pressed", () => {
    draw({ signedIn: true });
    expect(openDialog("Message Kaito")).toBeNull();
  });

  it("a link with ?action=message opens nothing for a visitor who is still signed out", () => {
    draw({ signedIn: false, resume: true });
    expect(host.querySelector("dialog[open]")).toBeNull();
  });
});
