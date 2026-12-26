// @vitest-environment jsdom
import { StrictMode, act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { rememberAuthIntent } from "@/lib/auth-intent";

// A plain in-memory Storage, so the test does not depend on which runtime
// provides `localStorage` (newer Node puts an empty one on the global).
function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() { return items.size; },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => { items.delete(key); },
    setItem: (key, value) => { items.set(key, String(value)); },
  };
}
Object.defineProperty(window, "localStorage", { value: memoryStorage(), configurable: true });

// A follow asked for while signed out finishes on the member's page after
// signing in (`?action=follow`), as a like and a save do: once, and only for
// the visitor who pressed Follow and went to sign in.
const toggleFollow = vi.fn(async () => ({ following: true }));
vi.mock("./actions", () => ({ toggleLike: vi.fn(), toggleSave: vi.fn(), toggleFollow }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { FollowButton } = await import("./buttons");

const PATH = "/u/kaito";
let host: HTMLDivElement;
let root: Root;

function draw({ resume = false, signedIn = true, following = false } = {}) {
  root.render(
    <StrictMode>
      <FollowButton primary targetType="profile" targetId="m1" path={PATH} resumeFollow={resume} initialFollowing={following} isLoggedIn={signedIn} />
    </StrictMode>,
  );
}
const follow = () => host.querySelector<HTMLButtonElement>("button[aria-pressed]")!;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
  window.localStorage.clear();
  window.history.replaceState(null, "", PATH);
  toggleFollow.mockClear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("Follow finishes after signing in, and only then", () => {
  it("signed out, Follow opens the one sign-in dialog, which comes back here to follow", async () => {
    await act(async () => draw({ signedIn: false }));
    await act(async () => follow().click());
    const dialog = host.querySelector('dialog[aria-label="Sign in to follow"]')!;
    expect(dialog.textContent).toContain("Account needed");
    const next = encodeURIComponent(`${PATH}?action=follow`);
    expect([...dialog.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual([`/login?next=${next}`, `/signup?next=${next}`]);
    expect(toggleFollow).not.toHaveBeenCalled();
  });

  it("follows once, after the visitor pressed Follow and signed in", async () => {
    rememberAuthIntent("follow", PATH);
    window.history.replaceState(null, "", `${PATH}?action=follow`);
    await act(async () => draw({ resume: true }));
    expect(follow().getAttribute("aria-pressed")).toBe("true");
    expect(follow().textContent).toContain("Following");
    expect(new URL(window.location.href).searchParams.get("action")).toBeNull();

    // The refreshed page: still following, and followed once.
    await act(async () => draw({ resume: false, following: true }));
    expect(toggleFollow).toHaveBeenCalledTimes(1);
    expect(toggleFollow).toHaveBeenCalledWith("profile", "m1", PATH, true);
  });

  it("follows no one from a shared ?action=follow link, and takes the action off the address", async () => {
    window.history.replaceState(null, "", `${PATH}?action=follow`);
    await act(async () => draw({ resume: true }));
    expect(follow().getAttribute("aria-pressed")).toBe("false");
    expect(toggleFollow).not.toHaveBeenCalled();
    expect(new URL(window.location.href).searchParams.get("action")).toBeNull();
  });

  it("never unfollows a member the visitor already followed", async () => {
    rememberAuthIntent("follow", PATH);
    await act(async () => draw({ resume: true, following: true }));
    expect(toggleFollow).not.toHaveBeenCalled();
    expect(follow().getAttribute("aria-pressed")).toBe("true");
  });

  it("says so when the follow couldn't be made", async () => {
    toggleFollow.mockImplementationOnce(async () => {
      throw new Error("network");
    });
    rememberAuthIntent("follow", PATH);
    await act(async () => draw({ resume: true }));
    expect(host.textContent).toContain("Couldn't follow this member. Try again.");
    expect(follow().getAttribute("aria-pressed")).toBe("false");
  });
});
