// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { keptKey } from "@/lib/kept-listing";

/**
 * Keeping unfinished work (6.3e): what is typed on a new listing is kept in
 * this browser and picked up again, the lowest offer never is, photos come
 * back only while the server still holds them, and a save that goes through
 * forgets the copy.
 */

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({ unstable_rethrow: (error: unknown) => { throw error; }, useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
const createListing = vi.fn();
vi.mock("./actions", () => ({ checkListingEdit: vi.fn(), createListing: (...args: unknown[]) => createListing(...args), updateListing: vi.fn() }));
const pickUpPhotos = vi.fn();
vi.mock("./kept-actions", () => ({ pickUpPhotos: (urls: string[]) => pickUpPhotos(urls) }));
vi.mock("@/lib/media-staging", () => ({ deleteStagedIfUnconsumed: vi.fn() }));
vi.mock("@/lib/media-upload", () => ({ uploadImages: vi.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

Element.prototype.scrollIntoView ??= function scrollIntoView() {};
// This jsdom gives no localStorage: a plain one, kept in memory.
const memory = new Map<string, string>();
Object.defineProperty(window, "localStorage", {
  configurable: true,
  value: {
    get length() {
      return memory.size;
    },
    key: (i: number) => [...memory.keys()][i] ?? null,
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => void memory.set(key, String(value)),
    removeItem: (key: string) => void memory.delete(key),
    clear: () => memory.clear(),
  } satisfies Storage,
});

const { KeptSellForm } = await import("./kept-sell-form");
const { SellForm } = await import("./sell-form");

const USER = "00000000-0000-4000-8000-000000000001";
const KEY = keptKey(USER);
const CARS = [{ id: "car-1", make: "Lotus", model: "Emira", year: 2024 }];

let root: Root | null = null;
let host: HTMLDivElement;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  vi.setSystemTime(Date.UTC(2026, 11, 16, 12));
  window.localStorage.clear();
  pickUpPhotos.mockReset();
  createListing.mockReset();
  host = document.createElement("div");
  document.body.append(host);
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host.remove();
  vi.useRealTimers();
});

async function draw(element: ReactNode) {
  await act(async () => {
    root = createRoot(host);
    root.render(element);
  });
  // The pick-up asks the server about photos, then redraws.
  await act(async () => {});
}

function redraw() {
  act(() => root?.unmount());
  root = null;
}

const field = (selector: string) => host.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;

function type(selector: string, value: string) {
  const element = field(selector);
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")!.set!;
  act(() => {
    setter.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function choose(name: string, value: string) {
  act(() => host.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`)!.click());
}

function wait(ms: number) {
  act(() => vi.advanceTimersByTime(ms));
}

const posted = () =>
  [...new FormData(host.querySelector("form")!).entries()]
    .map(([name, value]) => [name, String(value)] as [string, string])
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

describe("keeping an unfinished listing in this browser (6.3e)", () => {
  it("keeps what is typed a second after the member stops, never the lowest offer, and picks it up as it was", async () => {
    await draw(<KeptSellForm seed="" cars={CARS} makes={["Lotus"]} userId={USER} />);
    type("#sell-title", "034 Motorsport downpipe");
    choose("category", "performance");
    choose("condition", "like_new");
    type("#sell-price", "450.00");
    type("#sell-offer_floor", "300.00");
    wait(900);
    expect(window.localStorage.getItem(KEY)).toBeNull();
    wait(200);
    const stored = window.localStorage.getItem(KEY)!;
    expect(JSON.parse(stored)).toMatchObject({ seed: "", hadFloor: true, fields: { title: "034 Motorsport downpipe", category: "performance", condition: "like_new", price: "450.00" } });
    expect(stored).not.toContain("300.00");
    expect(stored).not.toContain("offer_floor");
    const before = posted();

    redraw();
    await draw(<KeptSellForm seed="" cars={CARS} makes={["Lotus"]} userId={USER} />);
    expect(host.textContent).toContain("Picked up where you left off, just now.");
    expect(host.textContent).toContain("Your lowest offer is never kept on this device: type it again.");
    // Everything comes back but the lowest offer.
    const without = (entries: [string, string][]) => entries.filter(([name]) => name !== "offer_floor");
    expect(without(posted())).toEqual(without(before));
    expect((field("#sell-offer_floor") as HTMLInputElement).value).toBe("");
    expect(pickUpPhotos).not.toHaveBeenCalled();
  });

  it("brings back only the photos the server still holds, and says what it left out", async () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({
        v: 1,
        savedAt: Date.now() - 3 * 60 * 60 * 1000,
        seed: "",
        fields: { title: "Intercooler" },
        photos: [
          { url: "https://store.test/a.jpg?token=old", alt: "Front" },
          { url: "https://store.test/b.jpg?token=old", alt: null },
        ],
        hadFloor: false,
      }),
    );
    pickUpPhotos.mockResolvedValue({ "https://store.test/a.jpg?token=old": "https://store.test/a.jpg?token=new" });
    await draw(<KeptSellForm seed="" cars={CARS} makes={["Lotus"]} userId={USER} />);
    expect(pickUpPhotos).toHaveBeenCalledWith(["https://store.test/a.jpg?token=old", "https://store.test/b.jpg?token=old"]);
    expect(host.textContent).toContain("Picked up where you left off, 3 hours ago.");
    expect(host.textContent).toContain("1 of your photos wasn't kept: photos not saved in a listing are cleared after two days. Add it again.");
    expect(JSON.parse(String(new FormData(host.querySelector("form")!).get("image_urls")))).toEqual([
      { url: "https://store.test/a.jpg?token=new", alt: "Front" },
    ]);
  });

  it("Start again forgets the copy and draws the page's own form", async () => {
    window.localStorage.setItem(KEY, JSON.stringify({ v: 1, savedAt: Date.now() - 60_000, seed: "", fields: { title: "Intercooler" }, photos: [], hadFloor: false }));
    await draw(<KeptSellForm seed="" cars={CARS} makes={["Lotus"]} userId={USER} />);
    expect((field("#sell-title") as HTMLInputElement).value).toBe("Intercooler");
    const again = [...host.querySelectorAll("button")].find((button) => button.textContent === "Start again")!;
    act(() => again.click());
    expect(window.localStorage.getItem(KEY)).toBeNull();
    expect(host.textContent).not.toContain("Picked up");
    expect((field("#sell-title") as HTMLInputElement).value).toBe("");
  });

  it("a page begun from another part leaves the copy alone, and another member never sees it", async () => {
    const kept = JSON.stringify({ v: 1, savedAt: Date.now() - 60_000, seed: "mod:1", fields: { title: "Intercooler" }, photos: [], hadFloor: false });
    window.localStorage.setItem(KEY, kept);
    await draw(<KeptSellForm seed="mod:2" cars={CARS} makes={["Lotus"]} userId={USER} initialValues={{ origin: "garage", title: "APR intake", modItemId: "2" }} />);
    expect(host.textContent).not.toContain("Picked up");
    expect((field("#sell-title") as HTMLInputElement).value).toBe("APR intake");
    redraw();
    await draw(<KeptSellForm seed="" cars={CARS} makes={["Lotus"]} userId="00000000-0000-4000-8000-000000000002" />);
    expect(host.textContent).not.toContain("Picked up");
    expect(window.localStorage.getItem(KEY)).toBe(kept);
  });

  it("forgets the copy once the save goes through, and keeps it when it doesn't", async () => {
    await draw(<KeptSellForm seed="" cars={CARS} makes={["Lotus"]} userId={USER} />);
    type("#sell-title", "Coilovers");
    choose("category", "brakes-suspension");
    type("#sell-price", "900.00");
    wait(1000);
    expect(window.localStorage.getItem(KEY)).not.toBeNull();
    const saveDraft = () => {
      const button = [...host.querySelectorAll<HTMLButtonElement>("button[type=submit]")].find((b) => b.name === "save_draft")!;
      return act(async () => {
        button.click();
      });
    };
    createListing.mockResolvedValueOnce({ error: "Something went wrong." });
    await saveDraft();
    expect(createListing).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(KEY)).not.toBeNull();
    createListing.mockRejectedValueOnce(Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;push;/listings/abc/edit?saved=draft;303;" }));
    try {
      await saveDraft();
    } catch {
      // The redirect is Next's to follow; here it only ends the save.
    }
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });

  it("the edit page keeps nothing, even when handed somewhere to keep it", async () => {
    const onWork = vi.fn();
    await draw(
      <SellForm
        cars={CARS}
        makes={["Lotus"]}
        userId={USER}
        keep={{ onWork, onSaved: vi.fn() }}
        listing={{
          id: "listing-2",
          title: "Seats",
          description: null,
          category: "interior-lighting",
          subcategory: null,
          condition: "new",
          grade: null,
          condition_checklist: null,
          part_number: null,
          brand: null,
          part_miles: null,
          part_miles_unit: null,
          price_cents: 50000,
          shipping_cents: 0,
          shipping_mode: "pickup_only",
          offer_floor_cents: null,
          allows_collection: true,
          location: null,
          compatibility_notes: null,
          source_car_id: null,
          status: "draft",
          images: [],
          fitments: [],
        }}
      />,
    );
    type("#sell-title", "Seats, a pair");
    wait(2000);
    expect(onWork).not.toHaveBeenCalled();
    expect(window.localStorage.length).toBe(0);
  });
});
