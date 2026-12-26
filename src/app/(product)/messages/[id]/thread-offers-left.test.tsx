// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/**
 * An offer answered inside a conversation is the same card the offer's page
 * draws, and it knows how many offers the buyer has left: it says so, and
 * leaves "Counter back" off at none (the server would refuse it).
 */

vi.mock("@/features/commerce/conversation-composer", () => ({ ConversationComposer: () => null }));
vi.mock("@/features/commerce/live-messages", () => ({ LiveConversation: () => null }));
vi.mock("@/features/commerce/actions", () => ({
  respondToOffer: vi.fn(),
  withdrawOffer: vi.fn(),
  acceptCounter: vi.fn(),
  counterOffer: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  unstable_rethrow: () => {},
}));

const { ThreadView } = await import("./thread-view");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

/** The reader is the buyer, answering the seller's counter. */
function draw(buyerOffersLeft: number | undefined) {
  act(() => {
    root.render(
      <ThreadView
        conversationId="c1"
        me="buyer"
        otherId="seller"
        otherName="Sam"
        messages={[]}
        events={[]}
        aboutLabels={{}}
        liveOffers={[
          {
            id: "00000000-0000-4000-8000-000000000001",
            status: "countered",
            amountCents: 8000,
            counterAmountCents: 9500,
            askingCents: 10000,
            incoming: false,
            title: "Garrett turbo",
            expiresAt: null,
            round: 2,
            buyerOffersLeft,
            amountShown: true,
          },
        ]}
        composerDeals={[]}
        composerDefault={null}
        hasEarlier={false}
        earliest={null}
        viewingHistory={false}
        basePath="/messages/c1"
        initialTimeZone="UTC"
      />,
    );
  });
}

const buttons = () => [...host.querySelectorAll("button")].map((b) => b.textContent?.trim());

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  Reflect.deleteProperty(Element.prototype, "scrollIntoView");
});

it("says how many offers are left, and offers Counter back while there are some", () => {
  draw(2);
  expect(host.textContent).toContain("2 of 3 offers left");
  expect(buttons()).toContain("Counter back");
});

it("with none left, says so and has no Counter back", () => {
  draw(0);
  expect(host.textContent).toContain("No offers left to counter with");
  expect(buttons()).not.toContain("Counter back");
  // Taking the counter and walking away are still there.
  expect(buttons().some((label) => /^Accept/.test(label ?? ""))).toBe(true);
});
