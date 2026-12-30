// @vitest-environment jsdom
import { StrictMode, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { rememberAuthIntent } from "@/lib/auth-intent";

import { SaveSearchButton } from "./save-search-button";

// A plain in-memory Storage: newer Node puts an empty one on the global.
const items = new Map<string, string>();
Object.defineProperty(window, "localStorage", { configurable: true, value: {
  getItem: (key: string) => items.get(key) ?? null,
  setItem: (key: string, value: string) => { items.set(key, value); },
  removeItem: (key: string) => { items.delete(key); },
} });

const PARAMS = { q: "coilovers", max: "300" };
const SEARCH = "/marketplace?q=coilovers&max=300";
const saves = vi.fn(async () => Response.json({ ok: "Saved." }));
let host: HTMLDivElement;
let root: Root;

/** The page as it loads for a signed-in member, from an address that asks. */
async function open(onCarCard = false) {
  act(() => root.unmount());
  root = createRoot(host);
  const url = new URL(window.location.href);
  await act(async () => root.render(
    <StrictMode><SaveSearchButton params={PARAMS} signedIn resume={url.searchParams.get("action") === "save_search"} onCarCard={onCarCard} /></StrictMode>,
  ));
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) { this.removeAttribute("open"); };
  // On screen, which jsdom never says anything is.
  vi.spyOn(HTMLFormElement.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
  vi.stubGlobal("fetch", saves);
  saves.mockClear();
  items.clear();
  window.history.replaceState(null, "", `${SEARCH}&action=save_search`);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("a search is saved after signing in only for whoever pressed Save", () => {
  it.each([["on the list", false], ["on the front's car card", true]])("%s: saved once, and never again from the same address", async (_, onCarCard) => {
    rememberAuthIntent("save_search", SEARCH);
    await open(onCarCard);
    expect(saves).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain("Search saved");
    expect(window.location.search).toBe("?q=coilovers&max=300");
    window.history.replaceState(null, "", `${SEARCH}&action=save_search`);
    await open(onCarCard);
    expect(saves).toHaveBeenCalledTimes(1);
  });

  it("saves nothing from a link somebody else wrote", async () => {
    await open();
    expect(saves).not.toHaveBeenCalled();
    expect(window.location.search).toBe("?q=coilovers&max=300");
  });

  it("saves nothing when what was pressed was Save on another search", async () => {
    rememberAuthIntent("save_search", "/marketplace?q=turbo");
    await open();
    expect(saves).not.toHaveBeenCalled();
  });

  it("remembers the press as the visitor leaves to sign in", async () => {
    await act(async () => root.render(<SaveSearchButton params={PARAMS} signedIn={false} />));
    await act(async () => { host.querySelector("button")!.click(); });
    const signIn = [...document.querySelectorAll<HTMLAnchorElement>("a")].find((link) => link.getAttribute("href")?.startsWith("/login"))!;
    signIn.addEventListener("click", (event) => event.preventDefault());
    await act(async () => { signIn.click(); });
    await open();
    expect(saves).toHaveBeenCalledTimes(1);
  });
});
