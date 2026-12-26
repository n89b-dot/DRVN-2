// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CommerceState } from "./action-types";

/**
 * A move that settles an offer returns with the settled page, so the status
 * prop flips beside the move's result. The result note must survive that,
 * in either commit order — e2e/offer-action-recovery.spec.ts failed when
 * the card unmounted with its buttons and "Offer accepted" only flashed.
 */

type Pending = { resolve: (state: CommerceState) => void; reject: (error: unknown) => void };
const moves: Pending[] = [];
const pendingMove = () =>
  new Promise<CommerceState>((resolve, reject) => {
    moves.push({ resolve, reject });
  });

vi.mock("./actions", () => ({
  respondToOffer: vi.fn(pendingMove),
  withdrawOffer: vi.fn(pendingMove),
  acceptCounter: vi.fn(pendingMove),
  counterOffer: vi.fn(pendingMove),
}));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
  unstable_rethrow: () => {},
}));

const { OfferDecision, offerWaitsOnReader } = await import("./offer-decision");

let root: Root | null = null;
let host: HTMLDivElement;

function render(status: string) {
  act(() => {
    root ??= createRoot(host);
    root.render(
      <OfferDecision
        offerId="00000000-0000-4000-8000-000000000001"
        status={status}
        amountCents={8000}
        counterAmountCents={null}
        incoming
        counterpartyName="@buyer"
        round={1}
        block
      />,
    );
  });
}

async function flush(fn: () => void) {
  await act(async () => {
    fn();
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** The card's Accept, which opens the question. */
const askToAccept = (words: RegExp = /accept \$80/i) => {
  const button = [...host.querySelectorAll("button")].find((b) => words.test(b.textContent ?? ""));
  if (!button) throw new Error("No accept button");
  act(() => button.click());
};
const question = () => host.querySelector<HTMLDialogElement>("dialog[open]");
const answer = (words: RegExp) => {
  const button = [...(question()?.querySelectorAll("button") ?? [])].find((b) => words.test(b.textContent ?? ""));
  if (!button) throw new Error(`No ${words} in the question`);
  act(() => button.click());
};
/** Accept, and say yes to the question it asks. */
const accept = () => {
  askToAccept();
  answer(/^accept \$80$/i);
};
/** What the action said: "it worked" is a status, an error an alert. */
const alerts = () => [...host.querySelectorAll('[role="alert"], [role="status"]')].map((n) => n.textContent);
const accepted = "Offer accepted — the buyer has 24 hours to complete checkout.";

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  moves.length = 0;
  refresh.mockClear();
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

describe("OfferDecision after the move that settles the offer", () => {
  it("keeps the accept result when the settled page lands after it", async () => {
    render("open");
    accept();
    await flush(() => moves[0].resolve({ ok: accepted }));
    expect(refresh).toHaveBeenCalledTimes(1);
    render("accepted");
    expect(alerts()).toEqual([accepted]);
    expect(host.querySelector("button")).toBeNull();
  });

  it("keeps the accept result when the settled page lands first", async () => {
    render("open");
    accept();
    render("accepted");
    await flush(() => moves[0].resolve({ ok: accepted }));
    expect(alerts()).toEqual([accepted]);
  });

  it("keeps an accept that couldn't notify the buyer, so the seller can message them", async () => {
    const warning = "Offer accepted. We couldn't notify the buyer just now — message them so they check out within 24 hours.";
    render("open");
    accept();
    await flush(() => moves[0].resolve({ ok: warning }));
    render("accepted");
    expect(alerts()).toEqual([warning]);
  });

  it("drops the lost-response notice once the page shows the saved result", async () => {
    render("open");
    accept();
    await flush(() => moves[0].reject(new TypeError("Failed to fetch")));
    expect(alerts()).toEqual(["Couldn't confirm the offer update. Retry to check the saved result."]);
    render("accepted");
    expect(host.innerHTML).toBe("");
  });

  it("renders nothing for an offer that was already settled", () => {
    render("declined");
    expect(host.innerHTML).toBe("");
  });
});

describe("OfferDecision's amount on the offer page (6.4b)", () => {
  function draw(amountShown?: boolean) {
    act(() => {
      root ??= createRoot(host);
      root.render(
        <OfferDecision
          offerId="00000000-0000-4000-8000-000000000001"
          status="open"
          amountCents={130000}
          counterAmountCents={null}
          incoming
          counterpartyName="@buyer"
          round={1}
          block
          amountShown={amountShown}
        />,
      );
    });
  }

  it("shows the amount in a conversation", () => {
    draw();
    expect(host.querySelector(".offercard__amount")?.textContent).toBe("$1,300");
  });

  it("leaves the card's amount out where the page leads with it, and the buttons keep theirs", () => {
    draw(false);
    expect(host.querySelector(".offercard__amount")).toBeNull();
    expect(Array.from(host.querySelectorAll("button")).map((b) => b.textContent)).toContain("Accept $1,300");
  });
});

describe("offerWaitsOnReader: the decision is the reader's (6.4c)", () => {
  it("a seller's open offer and a buyer's countered offer wait on the reader", () => {
    expect(offerWaitsOnReader({ incoming: true, status: "open", counterAmountCents: null })).toBe(true);
    expect(offerWaitsOnReader({ incoming: false, status: "countered", counterAmountCents: 125000 })).toBe(true);
  });
  it("a seller's own counter and a buyer's open offer wait on the other person", () => {
    expect(offerWaitsOnReader({ incoming: true, status: "countered", counterAmountCents: 125000 })).toBe(false);
    expect(offerWaitsOnReader({ incoming: false, status: "open", counterAmountCents: null })).toBe(false);
  });
});

/** An offer waiting on the reader says how long they have, not just "Your move." (6.4e). */
describe("the time left to answer", () => {
  it("says it in timeLeftSaid's words", () => {
    act(() => {
      root ??= createRoot(host);
      root.render(
        <OfferDecision
          offerId="00000000-0000-4000-8000-000000000001"
          status="open"
          amountCents={8000}
          counterAmountCents={null}
          expiresAt={new Date(Date.now() + 20.5 * 3_600_000).toISOString()}
          incoming
          counterpartyName="@buyer"
          round={1}
          block
        />,
      );
    });
    expect(host.textContent).toContain("Answer in 20 hours.");
    expect(host.textContent).not.toContain("Your move.");
  });
});

/** The offer page's plate, as drawn: no second "Offer from", Accept the
 *  wide black button with Counter and Pass beside it, the rule under them
 *  (round 9, C1 review). */
describe("the offer page's decision", () => {
  it("starts at the choices and says the rule under them", () => {
    act(() => {
      root ??= createRoot(host);
      root.render(
        <OfferDecision
          offerId="00000000-0000-4000-8000-000000000001"
          status="open"
          amountCents={130000}
          counterAmountCents={null}
          expiresAt={new Date(Date.now() + 20.5 * 3_600_000).toISOString()}
          incoming
          counterpartyName="Sam Buyer"
          round={1}
          block
          amountShown={false}
          askingCents={145000}
        />,
      );
    });
    expect(host.textContent).not.toContain("Offer from");
    const choices = host.querySelector(".offercard__choices");
    expect([...(choices?.querySelectorAll("button") ?? [])].map((b) => b.textContent)).toEqual(["Accept $1,300", "Counter", "Pass"]);
    expect(choices?.querySelector("button")?.className).toContain("btn--live");
    const rule = host.querySelector(".offercard")?.lastElementChild;
    expect(choices!.compareDocumentPosition(rule!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(rule?.textContent).toBe("Answer in 20 hours. A counter can never be above your asking price.");
  });

  it("in a conversation still says who it is from, above the choices", () => {
    act(() => {
      root ??= createRoot(host);
      root.render(
        <OfferDecision
          offerId="00000000-0000-4000-8000-000000000001"
          status="open"
          amountCents={130000}
          counterAmountCents={null}
          incoming
          counterpartyName="Sam Buyer"
          round={1}
        />,
      );
    });
    expect(host.textContent).toContain("Offer from Sam Buyer");
  });
});

/** The counter replaces the choices, one black button at a time, and says
 *  its two ends with a needle between them (round 9, findings 15 and 16). */
describe("writing a counter", () => {
  const actions = async () => vi.mocked((await import("./actions")).respondToOffer);
  const back = async () => vi.mocked((await import("./actions")).counterOffer);

  function draw(over: Partial<Parameters<typeof OfferDecision>[0]> = {}) {
    act(() => {
      root ??= createRoot(host);
      root.render(
        <OfferDecision
          offerId="00000000-0000-4000-8000-000000000001"
          status="open"
          amountCents={8000}
          counterAmountCents={null}
          incoming
          counterpartyName="@buyer"
          round={1}
          askingCents={10000}
          block
          {...over}
        />,
      );
    });
  }
  const button = (words: RegExp) => [...host.querySelectorAll("button")].find((b) => words.test(b.textContent ?? ""));
  const black = () => [...host.querySelectorAll("button.btn--live")].map((b) => b.textContent);
  const type = (value: string) =>
    act(() => {
      const input = host.querySelector<HTMLInputElement>('input[name="counter_amount"]')!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  const send = () =>
    act(() => {
      host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

  it("replaces Accept, Counter and Pass with the counter: Send is the one black button, Cancel is grey", async () => {
    draw();
    expect(black()).toEqual(["Accept $80"]);
    act(() => button(/^Counter$/)!.click());
    expect(button(/^Accept/)).toBeUndefined();
    expect(button(/^Pass$/)).toBeUndefined();
    expect(black()).toEqual(["Send counter"]);
    expect(button(/^Cancel$/)?.className).not.toContain("btn--live");
    expect(host.textContent).toContain("Their offer $80");
    expect(host.textContent).toContain("Your asking price $100");
  });

  it("puts the needle where the typed amount sits between their offer and the asking price", () => {
    draw();
    act(() => button(/^Counter$/)!.click());
    const gauge = () => host.querySelector<HTMLElement>(".ruler--gauge .ruler__in")!;
    expect(gauge().hasAttribute("data-at")).toBe(false);
    type("$90");
    expect(gauge().hasAttribute("data-at")).toBe(true);
    expect(gauge().style.getPropertyValue("--at")).toBe("0.5");
  });

  it("says an amount above the asking price in words and sends nothing; a good one is sent as dollars", async () => {
    const respond = await actions();
    respond.mockClear();
    draw();
    act(() => button(/^Counter$/)!.click());
    type("120");
    send();
    expect(host.textContent).toContain("A counter can never be above your asking price of $100.");
    expect(respond).not.toHaveBeenCalled();
    type("$95.50");
    send();
    expect(respond).toHaveBeenCalledTimes(1);
    const data = respond.mock.calls[0][1] as FormData;
    expect(data.get("counter_amount")).toBe("95.50");
    expect(data.get("decision")).toBe("countered");
  });

  it("Cancel brings the choices back", () => {
    draw();
    act(() => button(/^Counter$/)!.click());
    act(() => button(/^Cancel$/)!.click());
    expect(black()).toEqual(["Accept $80"]);
    expect(host.querySelector("form")).toBeNull();
  });

  it("a buyer's counter-back runs between their own offer and the seller's counter", async () => {
    const counterBack = await back();
    counterBack.mockClear();
    draw({ incoming: false, status: "countered", counterAmountCents: 9500, buyerOffersLeft: 2 });
    act(() => button(/^Counter back$/)!.click());
    expect(black()).toEqual(["Send counter-offer"]);
    expect(host.textContent).toContain("Your offer $80");
    expect(host.textContent).toContain("Their counter $95");
    type("95");
    send();
    expect(host.textContent).toContain("below their counter of $95");
    expect(counterBack).not.toHaveBeenCalled();
  });

  it("refuses a comma that isn't a thousands mark in words, and the button says the amount it will send (round 9, finding 9)", async () => {
    const respond = await actions();
    respond.mockClear();
    draw();
    act(() => button(/^Counter$/)!.click());
    type("12,50");
    expect(black()).toEqual(["Send counter"]);
    send();
    expect(host.textContent).toContain("A comma only marks thousands, as in 1,250. For cents, use a point, as in 12.50.");
    expect(respond).not.toHaveBeenCalled();
    type("90");
    expect(black()).toEqual(["Send counter $90"]);
    type("92.50");
    expect(black()).toEqual(["Send counter $92.50"]);
    send();
    expect((respond.mock.calls[0][1] as FormData).get("counter_amount")).toBe("92.50");
  });
});

describe("accepting an offer asks first", () => {
  const actions = async () => vi.mocked(await import("./actions"));

  function draw(over: Partial<Parameters<typeof OfferDecision>[0]> = {}) {
    act(() => {
      root ??= createRoot(host);
      root.render(
        <OfferDecision
          offerId="00000000-0000-4000-8000-000000000001"
          status="open"
          amountCents={8000}
          counterAmountCents={null}
          incoming
          counterpartyName="Lena Park"
          round={2}
          askingCents={10000}
          {...over}
        />,
      );
    });
  }
  const press = (words: RegExp) => act(() => [...host.querySelectorAll("button")].find((b) => words.test(b.textContent ?? ""))!.click());

  it("the question closes if the amount changes while it is open, so a yes never answers a different amount", async () => {
    const { respondToOffer } = await actions();
    respondToOffer.mockClear();
    draw();
    askToAccept();
    expect(question()!.querySelector("h2")!.textContent).toBe("Accept $80 from Lena Park?");
    // The buyer sends a new offer while the question is open.
    draw({ amountCents: 8500, round: 3 });
    expect(question()).toBeNull();
    expect(respondToOffer).not.toHaveBeenCalled();
    // Asking again names the new amount.
    askToAccept(/accept \$85/i);
    expect(question()!.querySelector("h2")!.textContent).toBe("Accept $85 from Lena Park?");
  });

  it("a seller's Accept sends nothing until the question is answered, and says what accepting does", async () => {
    const { respondToOffer } = await actions();
    respondToOffer.mockClear();
    draw();
    expect(question()).toBeNull();
    askToAccept();
    expect(respondToOffer).not.toHaveBeenCalled();
    expect(question()!.querySelector("h2")!.textContent).toBe("Accept $80 from Lena Park?");
    expect(question()!.textContent).toContain("Holds the part for Lena Park at $80 and gives them 24 hours to check out");
    expect(question()!.textContent).toContain("You can cancel only until they start checkout");
    // Its two answers: keep things as they are, or the verb and the amount.
    expect([...question()!.querySelectorAll(".sheet button")].map((b) => b.textContent)).toEqual(["Not now", "Accept $80"]);

    answer(/^Not now$/);
    expect(question()).toBeNull();
    expect(respondToOffer).not.toHaveBeenCalled();

    askToAccept();
    answer(/^Accept \$80$/);
    expect(question()).toBeNull();
    expect(respondToOffer).toHaveBeenCalledTimes(1);
    const sent = respondToOffer.mock.calls[0][1] as FormData;
    expect(Object.fromEntries(sent)).toEqual({ offer_id: "00000000-0000-4000-8000-000000000001", round: "2", decision: "accepted" });
  });

  it("a buyer accepting a counter is asked too, in the buyer's words", async () => {
    const { acceptCounter } = await actions();
    acceptCounter.mockClear();
    draw({ incoming: false, status: "countered", counterAmountCents: 9500, buyerOffersLeft: 2 });
    askToAccept(/^Accept \$95$/);
    expect(acceptCounter).not.toHaveBeenCalled();
    expect(question()!.querySelector("h2")!.textContent).toBe("Accept the $95 counter from Lena Park?");
    expect(question()!.textContent).toContain("Holds the part for you at $95 and takes you to checkout");
    expect(question()!.textContent).toContain("You have 24 hours to pay, or the part is released");
    answer(/^Accept \$95$/);
    expect(acceptCounter).toHaveBeenCalledTimes(1);
    expect(Object.fromEntries(acceptCounter.mock.calls[0][1] as FormData)).toEqual({ offer_id: "00000000-0000-4000-8000-000000000001", round: "2" });
  });

  it("Pass and Withdraw stay one tap", async () => {
    const { respondToOffer, withdrawOffer } = await actions();
    respondToOffer.mockClear();
    withdrawOffer.mockClear();
    draw();
    press(/^Pass$/);
    expect(question()).toBeNull();
    expect((respondToOffer.mock.calls[0][1] as FormData).get("decision")).toBe("declined");

    act(() => root?.unmount());
    root = null;
    draw({ incoming: false });
    press(/^Withdraw offer$/);
    expect(question()).toBeNull();
    expect(withdrawOffer).toHaveBeenCalledTimes(1);
  });
});
