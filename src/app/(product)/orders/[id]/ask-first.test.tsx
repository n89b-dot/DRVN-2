// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * An order's three actions that move money, or cannot be taken back, ask
 * first: accepting a refund, refunding the buyer on a return, and closing a
 * dispute. Pressing the button sends nothing; only the question's yes does,
 * with the same fields the button used to send.
 */

const mocks = vi.hoisted(() => ({
  acceptRefund: vi.fn(),
  closeDispute: vi.fn(),
  confirmReturnReceived: vi.fn(),
  reportReturnProblem: vi.fn(),
}));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {}, useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/features/commerce/actions", () => ({
  acceptRefund: mocks.acceptRefund,
  closeDispute: mocks.closeDispute,
  addDisputeEvidence: vi.fn(),
  escalateDispute: vi.fn(),
  offerRefund: vi.fn(),
}));
vi.mock("@/features/commerce/return-actions", () => ({
  confirmReturnReceived: mocks.confirmReturnReceived,
  reportReturnProblem: mocks.reportReturnProblem,
  cancelReturn: vi.fn(),
  createReturnLabel: vi.fn(),
  markReturnShipped: vi.fn(),
  proposeReturn: vi.fn(),
}));
vi.mock("@/features/commerce/shop-actions", () => ({
  approveShopReturn: vi.fn(),
  rejectShopReturn: vi.fn(),
  requestShopReturn: vi.fn(),
}));
vi.mock("@/lib/media-upload", () => ({ uploadImages: vi.fn(), uploadFailureMessage: () => "" }));

const { AcceptRefundButton, CloseDisputeButton } = await import("./disputes");
const { ReturnInspectionPanel } = await import("./return-controls");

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
  for (const mock of Object.values(mocks)) mock.mockReset().mockResolvedValue({});
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host.remove();
});

function draw(node: React.ReactNode) {
  act(() => {
    root = createRoot(host);
    root.render(node);
  });
}
const press = (words: RegExp) => {
  const button = [...host.querySelectorAll("button")].find((b) => !b.closest("dialog") && words.test(b.textContent ?? ""));
  if (!button) throw new Error(`No ${words} button`);
  act(() => button.click());
};
const question = () => host.querySelector<HTMLDialogElement>("dialog[open]");
const title = () => question()?.querySelector("h2")?.textContent;
/** The question's two answers, in order: the one that keeps things as they are, then the yes. */
const answers = () => [...(question()?.querySelectorAll(".sheet button") ?? [])].map((b) => b.textContent);
const answer = async (words: RegExp) => {
  const button = [...(question()?.querySelectorAll("button") ?? [])].find((b) => words.test(b.textContent ?? ""));
  if (!button) throw new Error(`No ${words} in the question`);
  await act(async () => {
    // A submit button's click submits its form in a browser; jsdom needs asking.
    if (button.getAttribute("type") === "submit") button.closest("form")!.requestSubmit();
    else button.click();
    await Promise.resolve();
  });
};
const sent = (mock: ReturnType<typeof vi.fn>) => Object.fromEntries(mock.mock.calls[0][1] as FormData);

describe("accepting a refund asks first", () => {
  const button = (
    <AcceptRefundButton orderId="order-1" offerCents={5000} offeredAt="2026-12-20T10:00:00.000Z" sellerName="Lena Park" variant="live" />
  );

  it("says the amount, who it is from and that the dispute closes for good; Not now sends nothing", async () => {
    draw(button);
    expect(question()).toBeNull();
    press(/^Accept \$50 refund$/);
    expect(mocks.acceptRefund).not.toHaveBeenCalled();
    expect(title()).toBe("Accept the $50 refund from Lena Park?");
    expect(question()!.textContent).toContain("Sends $50 back to the way you paid");
    expect(question()!.textContent).toContain("Closes the dispute for good: you can't open another on this order");
    expect(answers()).toEqual(["Not now", "Accept $50 refund"]);

    await answer(/^Not now$/);
    expect(question()).toBeNull();
    expect(mocks.acceptRefund).not.toHaveBeenCalled();
  });

  it("the yes accepts the offer the buyer saw, once", async () => {
    draw(button);
    press(/^Accept \$50 refund$/);
    await answer(/^Accept \$50 refund$/);
    expect(question()).toBeNull();
    expect(mocks.acceptRefund).toHaveBeenCalledTimes(1);
    expect(sent(mocks.acceptRefund)).toEqual({
      order_id: "order-1",
      refund_offered_at: "2026-12-20T10:00:00.000Z",
      refund_offer_cents: "5000",
    });
  });
});

describe("refunding the buyer on a return asks first", () => {
  it("says the amount and the buyer, and that it can't be undone; the yes confirms the return", async () => {
    draw(<ReturnInspectionPanel returnId="return-1" buyerName="Kaito Mori" refundCents={18000} />);
    press(/refund the buyer$/);
    expect(mocks.confirmReturnReceived).not.toHaveBeenCalled();
    expect(title()).toBe("Refund Kaito Mori $180?");
    expect(question()!.textContent).toContain("Says the part is back with you and as expected");
    expect(question()!.textContent).toContain("Sends $180 back to Kaito Mori, and can't be undone");
    expect(answers()).toEqual(["Not now", "Refund $180"]);

    await answer(/^Not now$/);
    expect(mocks.confirmReturnReceived).not.toHaveBeenCalled();

    press(/refund the buyer$/);
    await answer(/^Refund \$180$/);
    expect(question()).toBeNull();
    expect(mocks.confirmReturnReceived).toHaveBeenCalledTimes(1);
    expect(sent(mocks.confirmReturnReceived)).toEqual({ return_id: "return-1" });
  });

  it("with no refund to send, it says none is sent and offers no Refund button", () => {
    draw(<ReturnInspectionPanel returnId="return-1" buyerName="Kaito Mori" refundCents={null} />);
    press(/refund the buyer$/);
    expect(title()).toBe("Confirm the part is back?");
    expect(question()!.textContent).toContain("Closes the return with no refund sent, and can't be undone");
    expect(answers()).toEqual(["Not now", "Confirm it's back"]);
  });

  it("a refund that return postage used up is no refund either", () => {
    draw(<ReturnInspectionPanel returnId="return-1" buyerName="Kaito Mori" refundCents={0} />);
    press(/refund the buyer$/);
    expect(title()).toBe("Confirm the part is back?");
    expect(answers()).toEqual(["Not now", "Confirm it's back"]);
  });

  it("flagging a problem with what came back stays one step", () => {
    draw(<ReturnInspectionPanel returnId="return-1" buyerName="Kaito Mori" refundCents={18000} />);
    expect(host.textContent).toContain("Flag it for DRVN review");
    expect(question()).toBeNull();
  });
});

describe("closing a dispute asks first", () => {
  it("says it is final and makes no refund; the yes closes it", async () => {
    draw(<CloseDisputeButton orderId="order-1" />);
    press(/^Resolved/);
    expect(mocks.closeDispute).not.toHaveBeenCalled();
    expect(title()).toBe("Close this dispute?");
    expect(question()!.textContent).toContain("Closes the dispute with no refund");
    expect(question()!.textContent).toContain("It's final: you can't open another dispute on this order");
    expect(answers()).toEqual(["Not now", "Close the dispute"]);

    await answer(/^Not now$/);
    expect(mocks.closeDispute).not.toHaveBeenCalled();

    press(/^Resolved/);
    await answer(/^Close the dispute$/);
    expect(question()).toBeNull();
    expect(mocks.closeDispute).toHaveBeenCalledTimes(1);
    expect(sent(mocks.closeDispute)).toEqual({ order_id: "order-1" });
  });
});
