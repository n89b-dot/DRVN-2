// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Second review, finding 3: an open edit form and the version its save
 * expects are one read of the listing and its agent. A refresh of the page
 * replaces both or neither, so a save never puts older values back over a
 * newer listing or stops an agent that was turned on elsewhere.
 */

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {}, useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
const updateListing = vi.fn();
const checkListingEdit = vi.fn();
vi.mock("./actions", () => ({
  checkListingEdit: (...args: unknown[]) => checkListingEdit(...args),
  createListing: vi.fn(),
  updateListing: (...args: unknown[]) => updateListing(...args),
}));
vi.mock("@/lib/media-staging", () => ({ deleteStagedIfUnconsumed: vi.fn(async () => {}) }));
vi.mock("@/lib/media-upload", () => ({ uploadImages: vi.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

const { SellForm } = await import("./sell-form");
type Props = Parameters<typeof SellForm>[0];
type Read = Pick<Props, "agentStamp" | "listingAgent" | "suggestedPriceCents"> & { listing: NonNullable<Props["listing"]> };

const V1 = "2026-12-27T10:00:00.000001+00:00";
const V2 = "2026-12-27T10:01:00.000001+00:00";
const V3 = "2026-12-27T10:02:00.000001+00:00";

const LISTING: Read["listing"] = {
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
  offer_floor_cents: 50000,
  show_offer_floor: false,
  allows_collection: false,
  location: "Portland, OR",
  compatibility_notes: null,
  source_car_id: null,
  status: "active",
  updated_at: V1,
  images: [{ url: "https://example.test/p/1.jpg", alt: "The turbo", width: 1200, height: 900 }],
  fitments: [],
  alt_part_numbers: [],
};
const OFF: Read = { listing: LISTING, agentStamp: "none", listingAgent: null };
/** Another tab lowered the price and the minimum, and turned the agent on. */
const ON: Read = {
  listing: { ...LISTING, updated_at: V2, title: "Garrett GT2871R turbo, rebuilt", price_cents: 70000, offer_floor_cents: 61000 },
  agentStamp: "s2",
  listingAgent: { targetCents: 66000, style: "firm", acknowledged: true },
};

let root: Root | null = null;
let host: HTMLDivElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  updateListing.mockReset();
  checkListingEdit.mockReset();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host.remove();
});

/** Draws the page's form, or the same mounted one again with what a refresh read. */
async function read(now: Read) {
  await act(async () => {
    root ??= createRoot(host);
    root.render(<SellForm cars={[]} userId="00000000-0000-4000-8000-000000000001" agentBeta {...now} />);
  });
}
const field = <T extends HTMLElement = HTMLInputElement>(id: string) => host.querySelector<T>(`#${id}`)!;
/** Opens photo n's one control, its menu, and presses a row. */
async function photoMenu(n: number, label: string) {
  await act(async () => host.querySelector<HTMLButtonElement>(`#sell-photos button[aria-label^="More for photo ${n}"]`)!.click());
  const row = [...host.querySelectorAll<HTMLElement>('#sell-photos [role="menuitem"]')].find((item) => item.textContent === label);
  if (!row) throw new Error(`Photo ${n}'s menu has no "${label}"`);
  await act(async () => row.click());
}
const button = (name: string) => [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === name);
const bar = () => host.querySelector<HTMLElement>("[data-testid=action-footer]")!;

async function type(id: string, value: string) {
  const el = field<HTMLInputElement | HTMLTextAreaElement>(id);
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}
async function press(name: string) {
  await act(async () => button(name)!.click());
  await settle();
}
const sent = (call = 0) => Object.fromEntries((updateListing.mock.calls[call][1] as FormData).entries());

const SAID_MOVED = "This listing changed since you opened it, so it can't be saved from here. Reload it to carry on. Your unsaved changes will be lost.";

describe("an open form and its version stay together (second review, finding 3)", () => {
  it("a refresh cannot pair an old off switch with a new mandate stamp", async () => {
    await read(OFF);
    await read(ON);
    await type("sell-description", "Freshly rebuilt.");
    updateListing.mockResolvedValueOnce({ ok: "Listing updated.", outcome: "saved", version: V3, agentStamp: "s2" });
    await press("Save changes");
    expect(sent()).toMatchObject({
      expected_updated_at: V2,
      agent_stamp: "s2",
      agent_on: "on",
      agent_target: "660.00",
      agent_style: "firm",
      agent_ack: "on",
      offer_floor: "610.00",
      price: "700.00",
      title: "Garrett GT2871R turbo, rebuilt",
      description: "Freshly rebuilt.",
    });
  });

  it("unsaved work is kept through a refresh, saves nothing, and reload draws all of the newer listing", async () => {
    await read(OFF);
    await type("sell-title", "My half-finished title");
    await read(ON);
    expect(field("sell-title").value).toBe("My half-finished title");
    expect(bar().textContent).toContain(SAID_MOVED);
    expect(button("Save changes")).toBeUndefined();
    // Enter in a field, or anything else that submits, saves nothing either.
    await act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    await settle();
    expect(updateListing).not.toHaveBeenCalled();

    await press("Reload latest listing");
    expect(field("sell-title").value).toBe("Garrett GT2871R turbo, rebuilt");
    expect(field("sell-price").value).toBe("700.00");
    expect(field("sell-agent_on").checked).toBe(true);
    expect(bar().textContent).not.toContain("changed since you opened it");
    updateListing.mockResolvedValueOnce({ ok: "Listing updated.", outcome: "saved", version: V3 });
    await press("Save changes");
    expect(sent()).toMatchObject({ expected_updated_at: V2, agent_stamp: "s2", agent_on: "on", offer_floor: "610.00" });
  });

  it("a photo moved or removed is unsaved work too", async () => {
    await read(OFF);
    await photoMenu(1, "Delete");
    await read(ON);
    expect(bar().textContent).toContain(SAID_MOVED);
    expect(host.querySelector<HTMLInputElement>('input[name="image_urls"]')!.value).toBe("[]");
  });

  it("the agent alone changing is a change: the same version with another stamp", async () => {
    const agentOnly: Read = { ...ON, listing: LISTING };
    await read(OFF);
    await read(agentOnly);
    expect(field("sell-agent_on").checked).toBe(true);
    expect(field("sell-agent_target").value).toBe("660.00");

    await type("sell-description", "Freshly rebuilt.");
    await read({ ...agentOnly, agentStamp: "s3", listingAgent: null });
    expect(bar().textContent).toContain(SAID_MOVED);
  });

  it("the seller's own save is taken in place, with work typed since, and the next save carries its version and stamp", async () => {
    await read(OFF);
    await act(async () => field("sell-agent_on").click());
    await act(async () => field("sell-agent_ack").click());
    updateListing.mockResolvedValueOnce({ ok: "Listing updated.", outcome: "saved", version: V2, agentStamp: "s2" });
    await press("Save changes");
    expect(sent()).toMatchObject({ expected_updated_at: V1, agent_stamp: "none", agent_target: "740.00", agent_ack: "on" });

    await type("sell-description", "Typed after saving.");
    await read({ listing: { ...LISTING, updated_at: V2 }, agentStamp: "s2", listingAgent: { targetCents: 74000, style: "balanced", acknowledged: true } });
    expect(field<HTMLTextAreaElement>("sell-description").value).toBe("Typed after saving.");
    expect(bar().textContent).not.toContain("changed since you opened it");
    updateListing.mockResolvedValueOnce({ ok: "Listing updated.", outcome: "saved", version: V3, agentStamp: "s2" });
    await press("Save changes");
    expect(sent(1)).toMatchObject({ expected_updated_at: V2, agent_stamp: "s2", agent_on: "on", description: "Typed after saving." });
  });

  it("a save whose agent step found other settings draws those settings, and still says so", async () => {
    await read(OFF);
    const said = "Listing updated. Your agent settings changed. Open the listing to check them.";
    updateListing.mockResolvedValueOnce({ ok: said, outcome: "saved", version: V2 });
    await press("Save changes");
    await read({ ...ON, listing: { ...LISTING, updated_at: V2 } });
    expect(field("sell-agent_on").checked).toBe(true);
    expect(bar().textContent).toContain(said);
  });

  it("a counted view moves the version and nothing else: the work goes on, at the new version", async () => {
    await read(OFF);
    await type("sell-description", "Still typing.");
    await read({ ...OFF, listing: { ...LISTING, updated_at: V2 } });
    expect(bar().textContent).not.toContain("changed since you opened it");
    updateListing.mockResolvedValueOnce({ ok: "Listing updated.", outcome: "saved", version: V3 });
    await press("Save changes");
    expect(sent()).toMatchObject({ expected_updated_at: V2, description: "Still typing." });
  });

  it("an agent that couldn't be read is never taken as off", async () => {
    const shown: Read = { ...ON, listing: LISTING };
    await read(shown);
    await read({ ...shown, agentStamp: null, listingAgent: null });
    expect(field("sell-agent_on").checked).toBe(true);
    await read({ listing: ON.listing, agentStamp: null, listingAgent: null });
    updateListing.mockResolvedValueOnce({ ok: "Listing updated.", outcome: "saved", version: V3 });
    await press("Save changes");
    expect(sent()).toMatchObject({ expected_updated_at: V2 });
    expect(sent()).not.toHaveProperty("agent_present");
    expect(sent()).not.toHaveProperty("agent_stamp");
  });

  it("a save still unconfirmed can be sent again after a refresh, as the same request", async () => {
    await read(OFF);
    await type("sell-title", "Garrett GT2871R turbo, rebuilt");
    const lost = { error: "We couldn't confirm the save.", outcome: "unknown" };
    updateListing.mockResolvedValueOnce(lost);
    checkListingEdit.mockResolvedValueOnce({ outcome: "unavailable" });
    await press("Save changes");
    // It had committed: the refresh reads what this form sent.
    await read({ ...OFF, listing: { ...LISTING, updated_at: V2, title: "Garrett GT2871R turbo, rebuilt" } });
    expect(button("Save changes")).toBeTruthy();
    updateListing.mockResolvedValueOnce({ ok: "Listing updated.", outcome: "saved", version: V2, agentStamp: "none" });
    await press("Save changes");
    expect(sent(1).request_id).toBe(sent(0).request_id);
    expect(sent(1).expected_updated_at).toBe(V1);
    expect(bar().textContent).toContain("Listing updated.");
    expect(bar().textContent).not.toContain("changed since you opened it");
  });

  /** A draft, its Publish sent and the answer lost; the check is held open. */
  async function publishLost() {
    const draft = { ...LISTING, status: "draft" };
    await read({ ...OFF, listing: draft });
    await type("sell-description", "Sent with the publish.");
    updateListing.mockResolvedValueOnce({ error: "We couldn't confirm the save.", outcome: "unknown" });
    let answer!: (check: unknown) => void;
    checkListingEdit.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await press("Publish");
    expect(checkListingEdit).toHaveBeenCalledTimes(1);
    return async () => {
      // The edit's own version; publishing has moved the listing on since.
      await act(async () => answer({ outcome: "saved", version: V2, live: true, agent: null }));
      await settle();
      await read({ ...OFF, listing: { ...draft, status: "active", description: "Sent with the publish.", updated_at: V3 } });
    };
  }

  it("typing done while a lost publish is being checked is kept when the listing is read again (third review, finding 1)", async () => {
    const recovered = await publishLost();
    await type("sell-description", "Typed while it was checking.");
    await recovered();
    expect(field<HTMLTextAreaElement>("sell-description").value).toBe("Typed while it was checking.");
    expect(bar().textContent).toContain(SAID_MOVED);
  });

  it("a lost publish with nothing typed since draws the published listing", async () => {
    const recovered = await publishLost();
    await recovered();
    expect(field<HTMLTextAreaElement>("sell-description").value).toBe("Sent with the publish.");
    expect(button("Save changes")).toBeTruthy();
    expect(bar().textContent).not.toContain("changed since you opened it");
  });

  it("a newer saved price is a change even while a suggested price is filled in over it (third review, finding 2)", async () => {
    const at = (price_cents: number, updated_at: string): Read => ({ ...OFF, suggestedPriceCents: 8000, listing: { ...LISTING, price_cents, offer_floor_cents: null, updated_at } });
    await read(at(10000, V1));
    expect(field("sell-price").value).toBe("80.00");
    await type("sell-description", "Typed over the suggestion.");
    await read(at(12000, V2));
    expect(field<HTMLTextAreaElement>("sell-description").value).toBe("Typed over the suggestion.");
    expect(bar().textContent).toContain(SAID_MOVED);
    expect(button("Save changes")).toBeUndefined();
  });
});

describe("the brand field (Neil's rulings of 26 December 2026)", () => {
  it("suggests the brands with parts for sale, and still takes any other", async () => {
    await act(async () => {
      root ??= createRoot(host);
      root.render(<SellForm cars={[]} userId="00000000-0000-4000-8000-000000000001" brands={["Öhlins", "KW"]} {...OFF} />);
    });
    const brand = field("sell-brand");
    const list = host.querySelector<HTMLDataListElement>(`datalist[id="${brand.getAttribute("list")}"]`)!;
    expect([...list.querySelectorAll("option")].map((option) => option.value)).toEqual(["Öhlins", "KW"]);
    // Free text: nothing restricts the field to the list.
    expect(brand.tagName).toBe("INPUT");
    expect(brand.getAttribute("type") ?? "text").toBe("text");
  });

  it("the first photo is the cover: Make cover moves a photo to first, and that order is what is saved (Neil's ruling of 26 December 2026)", async () => {
    const three = ["1", "2", "3"].map((n) => ({ url: `https://example.test/p/${n}.jpg`, alt: `Photo ${n} of the turbo`, width: 1200, height: 900 }));
    await read({ ...OFF, listing: { ...LISTING, images: three } });
    const saved = () => (JSON.parse(host.querySelector<HTMLInputElement>('input[name="image_urls"]')!.value) as { url: string }[]).map((img) => img.url.slice(-5));
    const tiles = () => [...host.querySelectorAll<HTMLElement>('#sell-photos [aria-label^="Photo "]')];
    expect(tiles().map((tile) => tile.querySelector(".thumb__tag")?.textContent ?? null)).toEqual(["Cover", null, null]);
    // One control on each photo, and one line under them.
    for (const tile of tiles()) expect(tile.querySelectorAll("button")).toHaveLength(1);
    expect(host.querySelector("#sell-photos")!.textContent).toContain("Drag to reorder. The first photo is the cover.");
    expect(host.querySelector("#sell-sec-photos")!.textContent).not.toContain("★");

    await photoMenu(3, "Make cover");
    expect(saved()).toEqual(["3.jpg", "1.jpg", "2.jpg"]);
    expect(tiles()[0].querySelector("img")!.getAttribute("alt")).toBe("Photo 3 of the turbo");
    expect(tiles()[0].querySelector(".thumb__tag")!.textContent).toBe("Cover");

    await photoMenu(1, "Move later");
    expect(saved()).toEqual(["1.jpg", "3.jpg", "2.jpg"]);

    // Describe opens the one field under the photos, for that photo.
    await photoMenu(2, "Describe this photo");
    expect(host.querySelector('label[for="sell-photo-alt"]')!.textContent).toContain("Describe photo 2");
    expect(field("sell-photo-alt").value).toBe("Photo 3 of the turbo");
    // The cursor goes to the field, not back to the photo's More.
    expect(document.activeElement).toBe(field("sell-photo-alt"));
  });

  it("says what photos it takes before one is chosen", async () => {
    await read(OFF);
    expect(host.querySelector("#sell-photos .drop")!.textContent).toContain("Up to 12 photos. JPEG, PNG or WebP, 4 MB each. A larger photo is made smaller first.");
  });
});

