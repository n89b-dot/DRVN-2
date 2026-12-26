// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 7.2: a saved card's Remove asks first, and only the confirm removes it.
 * This is the test that presses card Remove.
 */

const mocks = vi.hoisted(() => ({ remove: vi.fn(), setup: vi.fn() }));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {}, useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@stripe/react-stripe-js", () => ({
  Elements: ({ children }: { children: React.ReactNode }) => children,
  PaymentElement: () => null,
  useElements: () => null,
  useStripe: () => null,
}));
vi.mock("@stripe/stripe-js", () => ({ loadStripe: () => null }));
vi.mock("@/features/commerce/payment-methods", () => ({ removeSavedCard: mocks.remove, createCardSetupIntent: mocks.setup }));

const { PaymentMethods } = await import("./payment-methods");

let container: HTMLDivElement;
let root: Root | null = null;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
  container = document.createElement("div");
  document.body.appendChild(container);
  mocks.remove.mockReset();
  mocks.setup.mockReset();
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  container.remove();
});

const button = (name: string) => [...container.querySelectorAll("button")].find((b) => b.textContent?.trim() === name)!;

describe("Settings → Saved cards (7.2)", () => {
  it("asks before removing a card, and the confirm removes that card", async () => {
    mocks.remove.mockResolvedValue({ ok: "Card removed" });
    await act(async () => {
      root = createRoot(container);
      root.render(<PaymentMethods cards={[{ id: "pm_1", kind: "card", brand: "visa", last4: "4242", expMonth: 1, expYear: 2030, email: null }]} />);
    });
    await act(async () => button("Remove").dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(mocks.remove).not.toHaveBeenCalled();
    expect(container.querySelector("dialog")!.textContent).toContain("Remove Visa •••• 4242?");
    await act(async () => {
      container.querySelector("dialog form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(mocks.remove).toHaveBeenCalledOnce();
    expect((mocks.remove.mock.calls[0][1] as FormData).get("payment_method_id")).toBe("pm_1");
  });

  it("Add a card has one Close, the dialog's own: nothing under the form only closes it", async () => {
    mocks.setup.mockResolvedValue({ clientSecret: "setup-one" });
    await act(async () => {
      root = createRoot(container);
      root.render(<PaymentMethods cards={[]} />);
    });
    await act(async () => button("+ Add a card").dispatchEvent(new MouseEvent("click", { bubbles: true })));
    const dialog = container.querySelector("dialog[open]")!;
    expect(dialog.getAttribute("aria-label")).toBe("Add a card");
    expect([...dialog.querySelectorAll("button")].map((b) => b.getAttribute("aria-label") ?? b.textContent?.trim())).toEqual([
      "Save card",
      "Close Add a card",
    ]);
  });
});
