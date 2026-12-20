// @vitest-environment jsdom
import { StrictMode, act } from "react";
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

// A like asked for from a card while signed out finishes on the part page
// (`?action=like`): the page's own Like button is filled, once. It acts only
// for the visitor who pressed Like and went to sign in, never for someone
// who opens a link with `?action=like` that another member shared (LATER,
// 6.1). The like's own save refreshes the page without `action`, so the page
// passes `resumeLike` whatever the address says later.
const toggleLike = vi.fn(async () => ({ liked: true }));
const toggleSave = vi.fn(async () => ({ saved: true }));
vi.mock("./actions", () => ({ toggleLike, toggleFollow: vi.fn(), toggleSave }));

const { LikeButton, SaveButton } = await import("./buttons");

const PATH = "/listings/p1?from=%2Fmarketplace";
let host: HTMLDivElement;
let root: Root;

function drawLike(resume: boolean) {
  root.render(
    <StrictMode>
      <LikeButton targetId="p1" path={PATH} resumeLike={resume} initialLiked={false} isLoggedIn variant="round" itemLabel="Akrapovič titanium exhaust" />
    </StrictMode>,
  );
}
function drawSave(resume: boolean) {
  root.render(
    <StrictMode>
      <SaveButton targetType="listing" targetId="p1" path={PATH} resumeSave={resume} initialSaved={false} isLoggedIn variant="round" itemLabel="Akrapovič titanium exhaust" />
    </StrictMode>,
  );
}
const pressed = () => host.querySelector("button")?.getAttribute("aria-pressed");

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.localStorage.clear();
  toggleLike.mockClear();
  toggleSave.mockClear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("Like and Save finish after signing in, and only then", () => {
  it("fills the Like button once, after the visitor pressed Like and signed in", async () => {
    rememberAuthIntent("like", PATH);
    window.history.replaceState(null, "", `${PATH}&action=like`);
    await act(async () => drawLike(true));
    expect(pressed()).toBe("true");
    expect(new URL(window.location.href).searchParams.get("action")).toBeNull();

    // The refreshed page: still liked, and liked once.
    await act(async () => drawLike(false));
    expect(pressed()).toBe("true");
    expect(toggleLike).toHaveBeenCalledTimes(1);
    expect(toggleLike).toHaveBeenCalledWith("listing", "p1", PATH, true);
  });

  it("likes nothing from a shared ?action=like link, and takes the action off the address", async () => {
    window.history.replaceState(null, "", `${PATH}&action=like`);
    await act(async () => drawLike(true));
    expect(pressed()).toBe("false");
    expect(toggleLike).not.toHaveBeenCalled();
    expect(new URL(window.location.href).searchParams.get("action")).toBeNull();
  });

  it("saves once after the visitor pressed Save and signed in", async () => {
    rememberAuthIntent("save", PATH);
    window.history.replaceState(null, "", `${PATH}&action=save`);
    await act(async () => drawSave(true));
    expect(pressed()).toBe("true");
    expect(toggleSave).toHaveBeenCalledTimes(1);
  });

  it("saves nothing from a shared ?action=save link", async () => {
    window.history.replaceState(null, "", `${PATH}&action=save`);
    await act(async () => drawSave(true));
    expect(pressed()).toBe("false");
    expect(toggleSave).not.toHaveBeenCalled();
    expect(new URL(window.location.href).searchParams.get("action")).toBeNull();
  });
});

describe("Like on a car (W-9, Tuner 6.2)", () => {
  const CAR_PATH = "/cars/2019-alfa-romeo-giulia";

  it("likes the car, not a part, and says so when it fails", async () => {
    await act(async () =>
      root.render(
        <LikeButton targetType="car" targetId="c1" path={CAR_PATH} initialLiked={false} isLoggedIn itemLabel="2019 Alfa Romeo Giulia Quadrifoglio" />,
      ),
    );
    await act(async () => host.querySelector("button")?.click());
    expect(toggleLike).toHaveBeenCalledWith("car", "c1", CAR_PATH, true);

    toggleLike.mockImplementationOnce(async () => {
      throw new Error("network");
    });
    rememberAuthIntent("like", CAR_PATH);
    window.history.replaceState(null, "", `${CAR_PATH}?action=like`);
    act(() => root.unmount());
    root = createRoot(host);
    await act(async () =>
      root.render(
        <LikeButton targetType="car" targetId="c1" path={CAR_PATH} resumeLike initialLiked={false} isLoggedIn itemLabel="2019 Alfa Romeo Giulia Quadrifoglio" />,
      ),
    );
    expect(host.textContent).toContain("Couldn't like this car. Try again.");
  });
});

describe("review finding 21: a remove-only Save removes, and never saves", () => {
  function drawRemoveOnly(resume = false) {
    root.render(
      <StrictMode>
        <SaveButton targetType="listing" targetId="p1" path="/saved" resumeSave={resume} initialSaved isLoggedIn variant="icon" itemLabel="Akrapovič titanium exhaust" removeOnly />
      </StrictMode>,
    );
  }

  it("never saves on a return from signing in", async () => {
    rememberAuthIntent("save", "/saved");
    await act(async () => drawRemoveOnly(true));
    expect(toggleSave).not.toHaveBeenCalled();
    expect(pressed()).toBe("true");
  });

  it("removes the save, and is gone only once the removal is confirmed", async () => {
    let confirm!: (value: { saved: boolean }) => void;
    toggleSave.mockImplementationOnce(() => new Promise((resolve) => { confirm = resolve; }));
    await act(async () => drawRemoveOnly());
    await act(async () => host.querySelector("button")?.click());
    expect(toggleSave).toHaveBeenCalledWith("listing", "p1", "/saved", false);
    expect(host.querySelector("button")).not.toBeNull();
    await act(async () => confirm({ saved: false }));
    expect(host.querySelector("button")).toBeNull();
  });

  it("a failed removal keeps the button, to try again", async () => {
    toggleSave.mockImplementationOnce(async () => ({ error: "Couldn't update that. Try again." }) as never);
    await act(async () => drawRemoveOnly());
    await act(async () => host.querySelector("button")?.click());
    expect(host.querySelector("button")).not.toBeNull();
    expect(host.textContent).toContain("Couldn't update that. Try again.");
  });
});
