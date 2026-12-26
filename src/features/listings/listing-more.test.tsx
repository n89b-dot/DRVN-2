// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 7.2b: a listing's More. Mark sold asks first ("Mark it sold?") and is
 * sent only from the dialog; Delete is offered only while nobody has made an
 * offer; Withdraw is the one name. This is the test that presses Mark sold.
 */

const mocks = vi.hoisted(() => ({ status: vi.fn(), withdraw: vi.fn(), del: vi.fn() }));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));
vi.mock("@/app/(product)/sell/actions", () => ({ setListingStatus: mocks.status, withdrawListing: mocks.withdraw, deleteListing: mocks.del }));

const { ListingMore } = await import("./listing-more");

let container: HTMLDivElement;
let root: Root | null = null;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  HTMLElement.prototype.showPopover ??= function () {};
  HTMLElement.prototype.hidePopover ??= function () {};
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
  container = document.createElement("div");
  document.body.appendChild(container);
  mocks.status.mockReset().mockResolvedValue({ ok: "Marked sold." });
  mocks.withdraw.mockReset();
  mocks.del.mockReset();
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  container.remove();
  document.body.innerHTML = "";
});

async function draw(props: { status: string; hasOffers: boolean | null; offerWaiting?: boolean; version?: string | null }) {
  root = createRoot(container);
  await act(async () => root!.render(<ListingMore id="l1" title="992 GT3 wheels" version="2026-12-17T10:00:00+00:00" {...props} />));
}
const openMore = async () => act(async () => container.querySelector<HTMLButtonElement>('[aria-label="More for 992 GT3 wheels"]')!.click());
const items = () => Array.from(document.querySelectorAll<HTMLElement>("[data-menu-row]")).map((r) => r.querySelector(".menu__label")!.firstChild!.textContent);

describe("ListingMore (7.2b)", () => {
  it("offers Edit, Pause, Mark sold, Withdraw and Delete on a live listing nobody has offered on", async () => {
    await draw({ status: "active", hasOffers: false });
    await openMore();
    expect(items()).toEqual(["Edit", "Pause", "Mark sold", "Withdraw", "Delete"]);
    expect(document.querySelector<HTMLAnchorElement>('a[data-menu-row][href="/listings/l1/edit"]')).not.toBeNull();
  });

  it("holds everything but the row's one button: Edit on a paused part too, never on a draft, whose button is its editor", async () => {
    await draw({ status: "paused", hasOffers: false });
    await openMore();
    expect(items()).toEqual(["Edit", "Relist", "Mark sold", "Withdraw", "Delete"]);
  });

  it("a draft: Publish and Delete", async () => {
    await draw({ status: "draft", hasOffers: false });
    await openMore();
    expect(items()).toEqual(["Publish", "Delete"]);
  });

  it("leads to a part's offers, filtered to it, once somebody has made one; unread offers count as some", async () => {
    await draw({ status: "paused", hasOffers: null });
    await openMore();
    expect(items()).toEqual(["Edit", "See its offers", "Relist", "Mark sold", "Withdraw"]);
    const offers = Array.from(document.querySelectorAll<HTMLAnchorElement>("a[data-menu-row]")).find((a) => a.textContent?.startsWith("See its offers"));
    expect(offers?.getAttribute("href")).toBe("/offers?role=received&listing=l1");
  });

  it("does not say the way to the offers a second time while one waits: that is the row's own button", async () => {
    await draw({ status: "active", hasOffers: true, offerWaiting: true });
    await openMore();
    expect(items()).toEqual(["Edit", "Pause", "Mark sold", "Withdraw"]);
  });

  it("a reserved, sold or removed part somebody offered on keeps the one way to its offers", async () => {
    await draw({ status: "sold", hasOffers: true });
    await openMore();
    expect(items()).toEqual(["See its offers"]);
  });

  it("never offers Delete once someone has made an offer; a withdrawn one offers Relist", async () => {
    await draw({ status: "archived", hasOffers: true });
    await openMore();
    expect(items()).toEqual(["See its offers", "Relist"]);
  });

  it("Mark sold asks first, and only the dialog's Mark sold sends it", async () => {
    await draw({ status: "active", hasOffers: false });
    await openMore();
    const row = Array.from(document.querySelectorAll<HTMLElement>("[data-menu-row]")).find((r) => r.textContent?.startsWith("Mark sold"))!;
    await act(async () => row.click());
    expect(mocks.status).not.toHaveBeenCalled();
    const dialog = document.querySelector('[aria-label="Mark it sold?"]') ?? document.querySelector("dialog");
    expect(dialog?.textContent).toContain("It shows as sold on your profile and leaves the market");
    expect(dialog?.textContent).toContain("The 992 GT3 wheels.");
    const confirm = Array.from(dialog!.querySelectorAll("button")).find((b) => b.textContent === "Mark sold")!;
    await act(async () => confirm.closest("form")!.requestSubmit(confirm));
    expect(mocks.status).toHaveBeenCalledTimes(1);
    const sent = mocks.status.mock.calls[0][1] as FormData;
    expect([sent.get("id"), sent.get("status")]).toEqual(["l1", "sold"]);
  });

  it.each(["reserved", "sold", "removed"])("draws nothing for a %s listing nobody offered on", async (status) => {
    await draw({ status, hasOffers: false });
    expect(container.innerHTML).toBe("");
  });

  it.each([
    ["draft", "Publish"],
    ["paused", "Relist"],
    ["archived", "Relist"],
  ])("%s: %s sends the version the row shows (round 9)", async (status, label) => {
    mocks.status.mockResolvedValue({ ok: "Live — it's on the market." });
    await draw({ status, hasOffers: true, version: "2026-12-17T10:00:00+00:00" });
    await openMore();
    const row = Array.from(document.querySelectorAll<HTMLElement>("[data-menu-row]")).find((r) => r.textContent?.startsWith(label))!;
    await act(async () => row.click());
    const sent = mocks.status.mock.calls[0][1] as FormData;
    expect([sent.get("status"), sent.get("expected_updated_at")]).toEqual(["active", "2026-12-17T10:00:00+00:00"]);
  });
});
