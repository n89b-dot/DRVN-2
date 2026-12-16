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
const MOD1 = keptKey(USER, "mod:1");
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

  it("opens a picked-up form at the top, where its notice is, and leaves a fresh one where it is", async () => {
    const scrollTo = vi.fn();
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
    await draw(<KeptSellForm seed="" cars={CARS} makes={["Lotus"]} userId={USER} />);
    expect(scrollTo).not.toHaveBeenCalled();
    redraw();
    window.localStorage.setItem(KEY, JSON.stringify({ v: 1, savedAt: Date.now() - 60_000, seed: "", fields: { title: "Intercooler" }, photos: [], hadFloor: false }));
    await draw(<KeptSellForm seed="" cars={CARS} makes={["Lotus"]} userId={USER} />);
    expect(host.textContent).toContain("Picked up where you left off");
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "instant" });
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
    pickUpPhotos.mockResolvedValue({ checked: true, back: { "https://store.test/a.jpg?token=old": "https://store.test/a.jpg?token=new" } });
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
    window.localStorage.setItem(MOD1, kept);
    await draw(<KeptSellForm seed="mod:2" cars={CARS} makes={["Lotus"]} userId={USER} initialValues={{ origin: "garage", title: "APR intake", modItemId: "2" }} />);
    expect(host.textContent).not.toContain("Picked up");
    expect((field("#sell-title") as HTMLInputElement).value).toBe("APR intake");
    redraw();
    await draw(<KeptSellForm seed="" cars={CARS} makes={["Lotus"]} userId="00000000-0000-4000-8000-000000000002" />);
    expect(host.textContent).not.toContain("Picked up");
    expect(window.localStorage.getItem(MOD1)).toBe(kept);
  });

  it("a page begun from a part or a car leaves the plain listing's copy alone, on a click and on typing", async () => {
    const plain = JSON.stringify({ v: 1, savedAt: Date.now() - 60_000, seed: "", fields: { title: "Intercooler", price: "300.00" }, photos: [], hadFloor: false });
    window.localStorage.setItem(KEY, plain);
    const CAR = keptKey(USER, "car:car-1");
    await draw(<KeptSellForm seed="car:car-1" cars={CARS} makes={["Lotus"]} userId={USER} initialValues={{ origin: "garage", carId: "car-1" }} />);
    expect(host.textContent).not.toContain("Picked up");
    // A click with nothing done: no work here, and the plain copy is untouched.
    act(() => host.querySelector<HTMLElement>("#sell-title")!.click());
    wait(1500);
    expect(window.localStorage.getItem(KEY)).toBe(plain);
    expect(window.localStorage.getItem(CAR)).toBeNull();
    // Typing keeps this page's own copy beside it.
    type("#sell-title", "Brake ducts");
    wait(1500);
    expect(window.localStorage.getItem(KEY)).toBe(plain);
    expect(JSON.parse(window.localStorage.getItem(CAR)!)).toMatchObject({ seed: "car:car-1", fields: { title: "Brake ducts" } });
    // Clearing the field again removes only this page's copy.
    type("#sell-title", "");
    wait(1500);
    expect(window.localStorage.getItem(CAR)).toBeNull();
    expect(window.localStorage.getItem(KEY)).toBe(plain);
  });

  it("a plain new listing picks up the newest copy, keeps working on it, and saving clears only that one", async () => {
    const plain = JSON.stringify({ v: 1, savedAt: Date.now() - 2 * 60 * 60 * 1000, seed: "", fields: { title: "Intercooler" }, photos: [], hadFloor: false });
    window.localStorage.setItem(KEY, plain);
    window.localStorage.setItem(MOD1, JSON.stringify({ v: 1, savedAt: Date.now() - 60_000, seed: "mod:1", fields: { title: "APR intake", category: "performance", price: "250.00" }, photos: [], hadFloor: false }));
    await draw(<KeptSellForm seed="" cars={CARS} makes={["Lotus"]} userId={USER} />);
    expect((field("#sell-title") as HTMLInputElement).value).toBe("APR intake");
    type("#sell-title", "APR intake, boxed");
    wait(1100);
    expect(JSON.parse(window.localStorage.getItem(MOD1)!)).toMatchObject({ seed: "mod:1", fields: { title: "APR intake, boxed" } });
    expect(window.localStorage.getItem(KEY)).toBe(plain);
    createListing.mockRejectedValueOnce(Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;push;/listings/abc/edit?saved=draft;303;" }));
    const button = [...host.querySelectorAll<HTMLButtonElement>("button[type=submit]")].find((b) => b.name === "save_draft")!;
    try {
      await act(async () => {
        button.click();
      });
    } catch {
      // Next follows the redirect.
    }
    expect(window.localStorage.getItem(MOD1)).toBeNull();
    expect(window.localStorage.getItem(KEY)).toBe(plain);
  });

  it("Start again on a picked-up copy gives an empty form whose work never touches an older listing the member wasn't shown", async () => {
    const plain = JSON.stringify({ v: 1, savedAt: Date.now() - 2 * 60 * 60 * 1000, seed: "", fields: { title: "Intercooler" }, photos: [], hadFloor: false });
    const CAR = keptKey(USER, "car:car-1");
    window.localStorage.setItem(KEY, plain);
    window.localStorage.setItem(CAR, JSON.stringify({ v: 1, savedAt: Date.now() - 60_000, seed: "car:car-1", fields: { title: "Brake ducts" }, photos: [], hadFloor: false }));
    await draw(<KeptSellForm seed="" cars={CARS} makes={["Lotus"]} userId={USER} />);
    expect((field("#sell-title") as HTMLInputElement).value).toBe("Brake ducts");
    const again = [...host.querySelectorAll("button")].find((button) => button.textContent === "Start again")!;
    act(() => again.click());
    expect(window.localStorage.getItem(CAR)).toBeNull();
    expect((field("#sell-title") as HTMLInputElement).value).toBe("");
    // A click with nothing done, then typing: the older plain copy is untouched.
    act(() => host.querySelector<HTMLElement>("#sell-title")!.click());
    wait(1500);
    expect(window.localStorage.getItem(KEY)).toBe(plain);
    type("#sell-title", "Front lip");
    wait(1100);
    expect(window.localStorage.getItem(KEY)).toBe(plain);
    const fresh = Object.keys(Object.fromEntries([...Array(window.localStorage.length)].map((_, i) => [window.localStorage.key(i)!, 1]))).filter((k) => k.startsWith(`${KEY}-`));
    expect(fresh).toHaveLength(1);
    expect(JSON.parse(window.localStorage.getItem(fresh[0])!)).toMatchObject({ seed: "", fields: { title: "Front lip" } });
    // Clearing it again removes only the fresh work.
    type("#sell-title", "");
    wait(1100);
    expect(window.localStorage.getItem(fresh[0])).toBeNull();
    expect(window.localStorage.getItem(KEY)).toBe(plain);
    // The older listing comes back on the next visit.
    redraw();
    await draw(<KeptSellForm seed="" cars={CARS} makes={["Lotus"]} userId={USER} />);
    expect((field("#sell-title") as HTMLInputElement).value).toBe("Intercooler");
  });

  it("a plain page that picked nothing up never removes a copy it didn't write", async () => {
    // A copy with no work of its own is never picked up, and never removed by a fresh form.
    const blank = JSON.stringify({ v: 1, savedAt: Date.now() - 60_000, seed: "", fields: { condition: "used" }, photos: [], hadFloor: false });
    window.localStorage.setItem(KEY, blank);
    await draw(<KeptSellForm seed="" cars={CARS} makes={["Lotus"]} userId={USER} />);
    expect(host.textContent).not.toContain("Picked up");
    act(() => host.querySelector<HTMLElement>("#sell-title")!.click());
    wait(1500);
    expect(window.localStorage.getItem(KEY)).toBe(blank);
  });

  it("keeps at most five unfinished listings, the oldest going first", async () => {
    for (let i = 1; i <= 5; i += 1) {
      window.localStorage.setItem(keptKey(USER, `mod:${i}`), JSON.stringify({ v: 1, savedAt: Date.now() - i * 60_000, seed: `mod:${i}`, fields: { title: `Part ${i}` }, photos: [], hadFloor: false }));
    }
    await draw(<KeptSellForm seed="car:car-1" cars={CARS} makes={["Lotus"]} userId={USER} initialValues={{ origin: "garage", carId: "car-1" }} />);
    type("#sell-title", "Brake ducts");
    wait(1100);
    const left = [1, 2, 3, 4, 5].filter((i) => window.localStorage.getItem(keptKey(USER, `mod:${i}`)) !== null);
    expect(left).toEqual([1, 2, 3, 4]);
    expect(window.localStorage.getItem(keptKey(USER, "car:car-1"))).not.toBeNull();
  });

  it("when the server can't check the photos, keeps them on this device, says so, and Try again brings them back", async () => {
    const photos = [
      { url: "https://store.test/a.jpg?token=old", alt: "Front" },
      { url: "https://store.test/b.jpg?token=old", alt: null },
    ];
    window.localStorage.setItem(KEY, JSON.stringify({ v: 1, savedAt: Date.now() - 60 * 60 * 1000, seed: "", fields: { title: "Intercooler" }, photos, hadFloor: false }));
    pickUpPhotos.mockResolvedValueOnce({ checked: false });
    await draw(<KeptSellForm seed="" cars={CARS} makes={["Lotus"]} userId={USER} />);
    expect(host.textContent).toContain("Your 2 photos couldn't be loaded just now. They're still kept on this device.");
    expect(host.textContent).not.toContain("cleared after two days");
    // Working on it keeps the photos in the copy.
    type("#sell-title", "Intercooler, front mount");
    wait(1100);
    expect(JSON.parse(window.localStorage.getItem(KEY)!)).toMatchObject({ fields: { title: "Intercooler, front mount" }, photos });
    // A request that fails outright says the same.
    pickUpPhotos.mockRejectedValueOnce(new Error("offline"));
    const tryAgain = () => [...host.querySelectorAll("button")].find((button) => button.textContent === "Try again")!;
    await act(async () => tryAgain().click());
    expect(host.textContent).toContain("Your 2 photos couldn't be loaded just now.");
    // Then the server answers: one is back, one is gone, and now that is said.
    pickUpPhotos.mockResolvedValueOnce({ checked: true, back: { "https://store.test/a.jpg?token=old": "https://store.test/a.jpg?token=new" } });
    await act(async () => tryAgain().click());
    expect(host.textContent).not.toContain("couldn't be loaded");
    expect(host.textContent).toContain("1 of your photos wasn't kept: photos not saved in a listing are cleared after two days. Add it again.");
    expect((field("#sell-title") as HTMLInputElement).value).toBe("Intercooler, front mount");
    expect(JSON.parse(String(new FormData(host.querySelector("form")!).get("image_urls")))).toEqual([{ url: "https://store.test/a.jpg?token=new", alt: "Front" }]);
    wait(1100);
    expect(JSON.parse(window.localStorage.getItem(KEY)!).photos).toEqual([{ url: "https://store.test/a.jpg?token=new", alt: "Front" }]);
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
