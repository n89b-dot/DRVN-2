// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A dialog has one Close, the one in its corner (DESIGN.md). "Offer a
 * refund" used to add a "Not now" under the form that only closed it.
 */

vi.mock("next/navigation", () => ({ unstable_rethrow: () => {}, useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/features/commerce/actions", () => ({
  acceptRefund: vi.fn(),
  closeDispute: vi.fn(),
  addDisputeEvidence: vi.fn(),
  escalateDispute: vi.fn(),
  offerRefund: vi.fn(),
}));
vi.mock("@/lib/media-upload", () => ({ uploadImages: vi.fn(), uploadFailureMessage: () => "" }));

const { RefundOfferDialog } = await import("./refund-offer-dialog");

let host: HTMLDivElement;
let root: Root | null = null;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  // jsdom has no modal dialogs; the shared Dialog opens through showModal().
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host.remove();
});

describe("Offer a refund", () => {
  it("opens in the centre with the form's own button and one Close", () => {
    act(() => {
      root = createRoot(host);
      root.render(<RefundOfferDialog orderId="order-1" totalCents={12000} variant="live" />);
    });
    act(() => host.querySelector<HTMLButtonElement>("button")!.click());
    const dialog = host.querySelector("dialog[open]")!;
    expect(dialog.className).toContain("sheetwrap--center");
    expect([...dialog.querySelectorAll("button")].map((b) => b.getAttribute("aria-label") ?? b.textContent?.trim())).toEqual([
      "Offer this refund",
      "Close Offer a refund",
    ]);
  });
});
