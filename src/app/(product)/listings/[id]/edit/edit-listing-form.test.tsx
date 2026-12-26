// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Third review, finding 3: a buyer starting to pay while this page is open
 * in a hidden tab turns the listing reserved, and the page then has no form
 * to draw. The edit being typed must still be there when the buyer gives up.
 * The whole page is drawn, because it is the page that decides what stays.
 */

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  unstable_rethrow: () => {},
  useRouter: () => ({ push: vi.fn(), refresh }),
  notFound: () => {
    throw new Error("not found");
  },
  redirect: () => {
    throw new Error("redirected");
  },
}));
let listing: Record<string, unknown>;
let photos: Record<string, unknown>[] = [];
const ANSWER: Record<string, () => unknown> = { listings: () => listing, listing_images: () => photos };
function query(table: string) {
  const answer = { data: ANSWER[table]?.() ?? [], error: null, count: 0 };
  const chain: unknown = new Proxy(() => chain, {
    get: (_, key) => {
      if (key === "then") return (done: (value: unknown) => void) => done(answer);
      if (key === "maybeSingle") return async () => ({ ...answer, data: ANSWER[table]?.() ?? null });
      return () => chain;
    },
  });
  return chain;
}
vi.mock("@/lib/supabase/page-context", () => ({
  getPageClient: async () => ({ from: query, rpc: async () => ({ data: null, error: null }) }),
  getViewer: async () => ({ id: "seller-1" }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/viewer-timezone-server", () => ({ readerTimeZone: async () => "UTC" }));
vi.mock("@/features/commerce/fulfillment", () => ({ fulfillmentProfileReady: () => false, loadFulfillmentProfile: async () => null }));
vi.mock("@/lib/shipping/provider", () => ({ integratedShippingEnabled: () => false }));
vi.mock("@/lib/agent/beta", () => ({ agentStepOpen: async () => false }));
vi.mock("@/lib/agent/member-mode", () => ({ loadAgentMode: async () => "act" }));
vi.mock("../../delete-listing", () => ({ DeleteListing: () => null }));
const updateListing = vi.hoisted(() => vi.fn());
vi.mock("../../../sell/actions", () => ({ checkListingEdit: vi.fn(), createListing: vi.fn(), updateListing }));
vi.mock("@/lib/media-staging", () => ({ deleteStagedIfUnconsumed: vi.fn(async () => {}) }));
vi.mock("@/lib/media-upload", () => ({ uploadImages: vi.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const { default: EditListingPage } = await import("./page");

let root: Root | null = null;
let host: HTMLDivElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  refresh.mockReset();
  updateListing.mockReset();
  photos = [];
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host.remove();
});

/** Reads the page with the listing as it is now; a second read is a refresh. */
async function read(status: string, minute: number, more: Record<string, unknown> = {}, search: { suggest?: string } = {}) {
  listing = {
    id: "listing-1", seller_id: "seller-1", title: "Garrett turbo", description: "Shaft play in spec.", category: "performance",
    condition: "used", price_cents: 74000, shipping_cents: 0, status, updated_at: `2026-12-19T10:0${minute}:00.000001+00:00`, ...more,
  };
  const page = await EditListingPage({ params: Promise.resolve({ id: "listing-1" }), searchParams: Promise.resolve(search) });
  await act(async () => {
    root ??= createRoot(host);
    root.render(page);
  });
}
const description = () => host.querySelector<HTMLTextAreaElement>("#sell-description");
async function type(value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(description(), value);
    description()!.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("an edit open while a buyer starts to pay", () => {
  it("is kept out of sight, said to be kept, and comes back when the buyer gives up", async () => {
    await read("active", 0);
    await type("Half an edit.");
    await read("reserved", 1);
    expect(description()!.closest("[hidden]")).not.toBeNull();
    expect(host.textContent).toContain("Your unsaved changes are kept");
    expect(host.textContent).toContain("A buyer is paying for it now");
    await act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === "Check again")!.click());
    expect(refresh).toHaveBeenCalledTimes(1);

    await read("active", 2);
    expect(description()!.value).toBe("Half an edit.");
    expect(description()!.closest("[hidden]")).toBeNull();
    expect(host.textContent).not.toContain("Your unsaved changes are kept");
    expect(host.textContent).not.toContain("changed since you opened it");
    expect(host.querySelector<HTMLInputElement>('input[name="expected_updated_at"]')!.value).toContain("10:02");
  });

  it("with nothing typed, only the reservation is said", async () => {
    await read("active", 0);
    await read("reserved", 1);
    expect(host.textContent).not.toContain("Your unsaved changes are kept");
  });

  it("opened while reserved, there is no form", async () => {
    await read("reserved", 0);
    expect(description()).toBeNull();
  });

  it("a sale ends the edit", async () => {
    await read("active", 0);
    await type("Half an edit.");
    await read("reserved", 1);
    await read("sold", 2);
    expect(description()).toBeNull();
    expect(host.textContent).not.toContain("Your unsaved changes are kept");
  });
});

describe("an edit open with a suggested price filled in", () => {
  it("is not saved over a price changed elsewhere (third review, finding 2)", async () => {
    await read("active", 0, { price_cents: 10000 }, { suggest: "8000" });
    expect(host.querySelector<HTMLInputElement>("#sell-price")!.value).toBe("80.00");
    await type("Half an edit.");
    await read("active", 1, { price_cents: 12000 }, { suggest: "8000" });
    expect(description()!.value).toBe("Half an edit.");
    expect(host.textContent).toContain("This listing changed since you opened it");
  });
});

/** Would the browser ask before this page is left? Its own prompt opens
 *  when a `beforeunload` listener prevents the event. */
function asksBeforeLeaving() {
  const leaving = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(leaving);
  return leaving.defaultPrevented;
}

describe("leaving Edit listing with changes not saved", () => {
  it("asks first once something has changed, as Edit car does, and not before", async () => {
    await read("active", 0);
    expect(asksBeforeLeaving()).toBe(false);
    await type("Half an edit.");
    expect(asksBeforeLeaving()).toBe(true);
  });

  it("does not ask after the changes are saved", async () => {
    // A listing on the market has a photo; a save is refused without one.
    photos = [{ url: "https://example.com/turbo.jpg", alt: null, width: 1200, height: 900 }];
    await read("active", 0);
    await type("Shaft play in spec. Comes with the oil lines.");
    expect(asksBeforeLeaving()).toBe(true);
    updateListing.mockResolvedValue({ ok: "Changes saved.", outcome: "saved", version: "2026-12-19T10:05:00.000001+00:00" });
    await act(async () => {
      host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(updateListing).toHaveBeenCalledTimes(1);
    expect(asksBeforeLeaving()).toBe(false);
    // The next change is new work, so it asks again.
    await type("Shaft play in spec. Comes with the oil lines and the gasket.");
    expect(asksBeforeLeaving()).toBe(true);
  });

  it("stops asking once the page is gone", async () => {
    await read("active", 0);
    await type("Half an edit.");
    act(() => root?.unmount());
    root = null;
    expect(asksBeforeLeaving()).toBe(false);
  });
});
