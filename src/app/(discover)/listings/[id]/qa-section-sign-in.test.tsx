// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Asking a question, signed out: a visitor used to be shown nothing. Now
 * "Ask a question" opens the one sign-in dialog. Back and signed in, the
 * question box has the cursor. A question is never asked for them.
 */

const askQuestion = vi.fn();
vi.mock("@/features/commerce/actions", () => ({ askQuestion }));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { QASection } = await import("./qa-section");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PATH = "/listings/p1";
let host: HTMLDivElement;
let root: Root;

function draw({ signedIn, seller = false, resume = false }: { signedIn: boolean; seller?: boolean; resume?: boolean }) {
  act(() => root.render(<QASection listingId="p1" items={[]} isLoggedIn={signedIn} isSeller={seller} path={PATH} resumeAsk={resume} />));
}
const box = () => host.querySelector<HTMLInputElement>('input[name="body"]');
const askButton = () => [...host.querySelectorAll("button")].find((b) => b.textContent === "Ask a question");

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
  window.history.replaceState(null, "", PATH);
  askQuestion.mockClear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("Ask a question asks a visitor to sign in the way every action does", () => {
  it("signed out, there is a way to ask: it opens the sign-in dialog", () => {
    draw({ signedIn: false });
    expect(box()).toBeNull();
    act(() => askButton()!.click());
    const dialog = host.querySelector('dialog[open][aria-label="Sign in to ask a question"]')!;
    expect(dialog.textContent).toContain("Account needed");
    const next = encodeURIComponent(`${PATH}?action=ask`);
    expect([...dialog.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual([`/login?next=${next}`, `/signup?next=${next}`]);
  });

  it("back and signed in, the question box has the cursor, and nothing was asked", () => {
    window.history.replaceState(null, "", `${PATH}?action=ask`);
    draw({ signedIn: true, resume: true });
    expect(box()).not.toBeNull();
    expect(document.activeElement).toBe(box());
    expect(askQuestion).not.toHaveBeenCalled();
    expect(window.location.search).toBe("");
    // A member has the box itself, not the button that asks for an account.
    expect(askButton()).toBeUndefined();
  });

  it("signed in without coming back from sign-in, the box is there and the cursor is left alone", () => {
    draw({ signedIn: true });
    expect(box()).not.toBeNull();
    expect(document.activeElement).not.toBe(box());
  });

  it("the seller is never asked to ask themselves a question", () => {
    draw({ signedIn: false, seller: true });
    expect(askButton()).toBeUndefined();
  });
});
