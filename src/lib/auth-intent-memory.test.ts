// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";

import { REMEMBERED_INTENT_TTL_MS, clearActionFromAddress, rememberAuthIntent, takeAuthIntent } from "./auth-intent";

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

// A link with ?action=like or ?action=save acts only for the visitor who
// pressed Like or Save and went to sign in, never for anyone who opens a
// link someone shared (LATER, 6.1).
describe("remembered sign-in intent", () => {
  beforeEach(() => window.localStorage.clear());

  it("is good once, for the same part, within the half hour", () => {
    rememberAuthIntent("like", "/listings/p1?from=%2Fmarketplace", 1_000);
    expect(takeAuthIntent("like", "/listings/p1", 1_000 + 60_000)).toBe(true);
    // Used up: a reload does not act again.
    expect(takeAuthIntent("like", "/listings/p1", 1_000 + 61_000)).toBe(false);
  });

  it("does nothing with no note, for another part, another action, or an old note", () => {
    expect(takeAuthIntent("like", "/listings/p1")).toBe(false);
    rememberAuthIntent("like", "/listings/p1", 0);
    expect(takeAuthIntent("like", "/listings/p2", 10)).toBe(false);
    expect(takeAuthIntent("save", "/listings/p1", 10)).toBe(false);
    expect(takeAuthIntent("like", "/listings/p1", REMEMBERED_INTENT_TTL_MS + 1)).toBe(false);
  });

  it("is for one search, not every search on the page", () => {
    rememberAuthIntent("save_search", "/marketplace/engine?q=turbo", 0);
    expect(takeAuthIntent("save_search", "/marketplace/engine?q=exhaust", 10)).toBe(false);
    expect(takeAuthIntent("save_search", "/marketplace/engine", 10)).toBe(false);
    expect(takeAuthIntent("save_search", "/marketplace/engine?q=turbo", 10)).toBe(true);
  });

  it("takes the action off the address", () => {
    window.history.replaceState(null, "", "/listings/p1?from=x&action=save");
    clearActionFromAddress("save", "/listings/p1?from=x");
    expect(window.location.search).toBe("?from=x");
  });
});
