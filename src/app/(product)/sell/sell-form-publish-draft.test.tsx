// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Publish on a draft being edited (7.2c): it saves what is typed and puts
 * that version on the market, in one request (round 9, finding 10). Either
 * half can fail, and the form says which and keeps what was typed. Save
 * draft only saves.
 */

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {}, useRouter: () => ({ push: vi.fn(), refresh }) }));
const updateListing = vi.fn();
const setListingStatus = vi.fn();
const checkListingEdit = vi.fn();
vi.mock("./actions", () => ({
  checkListingEdit: (...args: unknown[]) => checkListingEdit(...args),
  createListing: vi.fn(),
  updateListing: (...args: unknown[]) => updateListing(...args),
  setListingStatus: (...args: unknown[]) => setListingStatus(...args),
}));
vi.mock("@/lib/media-staging", () => ({ deleteStagedIfUnconsumed: vi.fn() }));
vi.mock("@/lib/media-upload", () => ({ uploadImages: vi.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

const { SellForm, editSaid } = await import("./sell-form");
type Props = Parameters<typeof SellForm>[0];

const USER = "00000000-0000-4000-8000-000000000001";
const DRAFT: NonNullable<Props["listing"]> = {
  id: "listing-1",
  title: "Garrett GT2871R turbo",
  description: "Shaft play in spec.",
  category: "performance",
  subcategory: null,
  condition: "used",
  grade: "b",
  condition_checklist: null,
  part_number: null,
  brand: "Garrett",
  part_miles: null,
  part_miles_unit: null,
  price_cents: 74000,
  shipping_cents: 2500,
  shipping_mode: "flat",
  weight_oz: null,
  length_in: null,
  width_in: null,
  height_in: null,
  offer_floor_cents: null,
  show_offer_floor: false,
  allows_collection: false,
  location: "Portland, OR",
  compatibility_notes: null,
  source_car_id: null,
  status: "draft",
  updated_at: "2026-12-16T10:00:00.000Z",
  images: [{ url: "https://example.test/p/1.jpg", alt: "The turbo", width: 1200, height: 900 }],
  fitments: [],
  alt_part_numbers: [],
};

let root: Root | null = null;
let host: HTMLDivElement;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  updateListing.mockReset();
  setListingStatus.mockReset();
  refresh.mockReset();
  checkListingEdit.mockReset();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host.remove();
});

async function draw(status: string = "draft") {
  await act(async () => {
    root = createRoot(host);
    root.render(<SellForm cars={[]} makes={[]} userId={USER} listing={{ ...DRAFT, status }} />);
  });
}

const button = (name: string) => [...host.querySelectorAll<HTMLButtonElement>("button[type=submit]")].find((b) => b.textContent === name);
const bar = () => host.querySelector<HTMLElement>("[data-testid=action-footer]")!;

async function press(name: string) {
  await act(async () => {
    button(name)!.click();
  });
  // The transition's awaits settle.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe("Publish on a draft being edited (7.2c)", () => {
  it("draws Save draft and Publish, and says once what each does", async () => {
    await draw();
    expect(button("Save draft")).toBeTruthy();
    expect(button("Publish")).toBeTruthy();
    expect(button("Save changes")).toBeUndefined();
    expect(bar().textContent).toContain("Saving keeps it a draft. Publishing puts it on the market.");
  });

  it("a live listing has one Save changes, and the line says changes show at once", async () => {
    await draw("active");
    expect(button("Save changes")).toBeTruthy();
    expect(button("Save draft")).toBeUndefined();
    expect(bar().textContent).toContain(editSaid("active"));
  });

  it("saves and publishes in one request, then reads the page again (round 9, finding 10)", async () => {
    await draw();
    updateListing.mockResolvedValueOnce({ ok: "Published. It's on the market now.", outcome: "saved", version: "2026-12-16T10:01:00.000Z" });
    await press("Publish");
    expect(updateListing).toHaveBeenCalledTimes(1);
    const saved = updateListing.mock.calls[0][1] as FormData;
    // The save asks for that very version to go live; no second request
    // could make another version live.
    expect(saved.get("publish")).toBe("1");
    expect(saved.get("expected_updated_at")).toBe(DRAFT.updated_at);
    expect(setListingStatus).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(bar().textContent).toContain("Published. It's on the market now.");
  });

  it("says when the agent's limits weren't set (round 9, finding 15)", async () => {
    await draw();
    updateListing.mockResolvedValueOnce({
      ok: "Published. It's on the market now, but your agent's limits weren't set: Your agent is off for now.",
      outcome: "saved",
      version: "2026-12-16T10:01:00.000Z",
    });
    await press("Publish");
    expect(bar().textContent).toContain("your agent's limits weren't set: Your agent is off for now.");
  });

  it("a failed save publishes nothing and says so", async () => {
    await draw();
    updateListing.mockResolvedValueOnce({ error: "Couldn't save your changes. Nothing was changed — try again.", outcome: "rejected" });
    await press("Publish");
    expect(setListingStatus).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    expect(bar().textContent).toContain("Nothing was changed — try again. Nothing was published.");
    expect((host.querySelector<HTMLInputElement>("#sell-title"))!.value).toBe(DRAFT.title);
  });

  it("a save that went through and a publish that didn't says it is saved as a draft, and why", async () => {
    await draw();
    updateListing.mockResolvedValueOnce({
      error: "Saved as a draft, but not published: Publishing needs payouts set up first, so a sale has somewhere to send your money.",
      needsOnboarding: true,
      outcome: "saved",
      version: "2026-12-16T10:01:00.000Z",
    });
    await press("Publish");
    expect(refresh).not.toHaveBeenCalled();
    expect(bar().textContent).toContain("Saved as a draft, but not published: Publishing needs payouts set up first");
    // The way to fix it is beside the words, as on a new listing.
    expect(bar().querySelector<HTMLAnchorElement>('a[href="/payouts"]')?.textContent).toBe("Set up payouts →");
  });

  it("Save draft only saves", async () => {
    await draw();
    updateListing.mockResolvedValueOnce({ ok: "Listing updated.", outcome: "saved", version: "2026-12-16T10:01:00.000Z" });
    await press("Save draft");
    expect(updateListing).toHaveBeenCalledTimes(1);
    expect((updateListing.mock.calls[0][1] as FormData).get("save_draft")).toBeNull();
    expect((updateListing.mock.calls[0][1] as FormData).get("publish")).toBeNull();
    expect(setListingStatus).not.toHaveBeenCalled();
  });

  describe("an answer lost after the save committed says which of publishing is in place (round 9, finding 11)", () => {
    const LOST = { error: "We couldn't confirm the save. Checking its status…", outcome: "unknown" };

    it("not live: saved as a draft, not published", async () => {
      await draw();
      updateListing.mockResolvedValueOnce(LOST);
      checkListingEdit.mockResolvedValueOnce({ outcome: "saved", version: "2026-12-16T10:01:00.000Z", live: false, agent: null });
      await press("Publish");
      expect(bar().textContent).toContain("Saved as a draft, but not published. Publish again to put it on the market.");
      expect(bar().textContent).not.toContain("Listing updated");
      expect(refresh).not.toHaveBeenCalled();
    });

    it("live: published, and the page is read again", async () => {
      await draw();
      updateListing.mockResolvedValueOnce(LOST);
      checkListingEdit.mockResolvedValueOnce({ outcome: "saved", version: "2026-12-16T10:01:00.000Z", live: true, agent: null });
      await press("Publish");
      expect(bar().textContent).toContain("Published. It's on the market now.");
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it("unread: says it couldn't check", async () => {
      await draw();
      updateListing.mockResolvedValueOnce(LOST);
      checkListingEdit.mockResolvedValueOnce({ outcome: "saved", version: "2026-12-16T10:01:00.000Z", live: null, agent: null });
      await press("Publish");
      expect(bar().textContent).toContain("Saved, but we couldn't check whether it was published.");
    });
  });
});
