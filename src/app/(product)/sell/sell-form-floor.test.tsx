// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Round 9, finding 17: the seller's default offer floor follows the asking
 * price until they type in the minimum themselves, or clear it.
 */

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {}, useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("./actions", () => ({ checkListingEdit: vi.fn(), createListing: vi.fn(), updateListing: vi.fn() }));
vi.mock("@/lib/media-staging", () => ({ deleteStagedIfUnconsumed: vi.fn() }));
vi.mock("@/lib/media-upload", () => ({ uploadImages: vi.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const { SellForm } = await import("./sell-form");

let root: Root | null = null;
let host: HTMLDivElement;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host.remove();
});

async function draw() {
  await act(async () => {
    root = createRoot(host);
    root.render(<SellForm cars={[]} makes={[]} userId="00000000-0000-4000-8000-000000000001" defaultOfferFloorPct={80} />);
  });
}

const field = (id: string) => host.querySelector<HTMLInputElement>(`#${id}`)!;

async function type(id: string, value: string) {
  await act(async () => {
    const input = field(id);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("the default offer floor (round 9, finding 17)", () => {
  it("follows the asking price on a new listing", async () => {
    await draw();
    expect(field("sell-offer_floor").value).toBe("");
    await type("sell-price", "500");
    expect(field("sell-offer_floor").value).toBe("400.00");
    await type("sell-price", "600");
    expect(field("sell-offer_floor").value).toBe("480.00");
  });

  it("stops following once the seller types their own minimum", async () => {
    await draw();
    await type("sell-price", "500");
    await type("sell-offer_floor", "350");
    await type("sell-price", "700");
    expect(field("sell-offer_floor").value).toBe("350");
  });

  it("stays empty once the seller clears it", async () => {
    await draw();
    await type("sell-price", "500");
    await type("sell-offer_floor", "");
    await type("sell-price", "700");
    expect(field("sell-offer_floor").value).toBe("");
  });
});
