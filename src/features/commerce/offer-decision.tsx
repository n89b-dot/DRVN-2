"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";

import { OfferCard } from "@/components/commerce";
import { Button, ConfirmDialog, ResultNote, Ruler, TextField, useFieldErrors } from "@/components/ui";
import { timeLeftSaid } from "@/lib/format";
import { formatPrice } from "@/lib/marketplace/taxonomy";
import { readCents, whyNotMoney } from "@/lib/money";
import { expand } from "@/lib/motion";

import { acceptCounter, counterOffer, respondToOffer, withdrawOffer, type CommerceState } from "./actions";
import { useRecoverableAction } from "./use-recoverable-action";

/** Whether a live offer waits on the reader's decision: a seller's open
 *  offer, or a buyer's offer that came back countered. The card is then the
 *  view's black button (and a conversation's Send is grey). */
export function offerWaitsOnReader(offer: { incoming: boolean; status: string; counterAmountCents: number | null }): boolean {
  return offer.incoming ? offer.status === "open" : offer.status === "countered" && offer.counterAmountCents != null;
}

/**
 * The decision on a live offer, for whichever side is looking — shared by
 * the offer page and the conversation, so the negotiation can be settled
 * where it's being discussed.
 *
 *   seller, open       → Accept · Counter · Pass
 *   seller, countered  → waiting on the buyer (they hold the counter) · Pass
 *   buyer,  open       → waiting on the seller · Withdraw
 *   buyer,  countered  → Accept counter · Counter back · Withdraw
 *
 * Once the offer settles, only the result of this visit's move stays.
 *
 * Accept asks first, on either side (DESIGN.md, "Dialogs and sheets"): it
 * holds the part and opens an order, so a slip is not one tap. Counter, Pass
 * and Withdraw stay one tap.
 *
 * One black button at a time (DESIGN.md): while a counter is being written,
 * it replaces the choices, with Send as the black button and a grey Cancel
 * back to them. The counter's field says its two ends (their offer and your
 * asking price, or your offer and their counter) and a needle between them
 * shows where the amount typed sits; typing is always the way to set it.
 * An amount outside the ends is said in words before anything is sent.
 *
 * A countered offer never offers the seller "Accept": accepting there would
 * reserve the part at a price the buyer never agreed to. Turns alternate and
 * a buyer has 3 offers per part, counter-backs included (negotiation v2);
 * the database enforces both, so this only decides what to show.
 */
export function OfferDecision({
  offerId,
  status,
  amountCents,
  counterAmountCents,
  incoming,
  counterpartyName,
  partTitle,
  expiresAt,
  round,
  buyerOffersLeft,
  block = false,
  amountShown = true,
  askingCents,
}: {
  offerId: string;
  status: string;
  amountCents: number;
  counterAmountCents: number | null;
  /** The reader is the seller. */
  incoming: boolean;
  counterpartyName: string;
  /** Shown in the card eyebrow when the card sits in a conversation. */
  partTitle?: string;
  expiresAt?: string | null;
  /** The offer's round count: every move says which round it was made at. */
  round: number;
  /** Buyer offers left on this part (of 3), when known. */
  buyerOffersLeft?: number;
  /** Full-width plate (the offer page) rather than a card in a conversation. */
  block?: boolean;
  /** False where the page already shows the amount (the offer page's
   *  figure, a conversation's deal card): the card doesn't repeat it. Its
   *  buttons keep their amounts. */
  amountShown?: boolean;
  /** The part's asking price: the top of a seller's counter, when known. */
  askingCents?: number | null;
}) {
  const router = useRouter();
  const failure = "Couldn't confirm the offer update. Retry to check the saved result.";
  // A settled decision changes the whole page (status, history, the order it
  // became) — refresh it rather than waiting on revalidation.
  const refreshing =
    (action: (previous: CommerceState, data: FormData) => Promise<CommerceState>) =>
    async (previous: CommerceState, data: FormData) => {
      const result = await action(previous, data);
      if (result.ok) router.refresh();
      return result;
    };
  const [respondState, respond, responding] = useRecoverableAction<CommerceState>(refreshing(respondToOffer), failure);
  const [withdrawState, withdraw, withdrawing] = useRecoverableAction<CommerceState>(refreshing(withdrawOffer), failure);
  const [counterState, takeCounter, takingCounter] = useRecoverableAction<CommerceState>(refreshing(acceptCounter), failure);
  const [backState, counterBack, counteringBack] = useRecoverableAction<CommerceState>(refreshing(counterOffer), failure);
  const [showCounter, setShowCounter] = useState(false);
  // Accept's question is open, and the amount it was opened on. If the
  // amount on the card changes while it is open (a new counter arrives),
  // the question closes: a yes only ever answers the amount it named.
  const [askedCents, setAskedCents] = useState<number | null>(null);
  const [typed, setTyped] = useState("");
  const counterId = useId();
  const box = useRef<HTMLDivElement>(null);

  const results = { respond: respondState, back: backState, withdraw: withdrawState, counter: counterState };

  // The counter's two ends, in cents: a seller counters above the buyer's
  // offer and at most the asking price; a buyer counters back above their
  // own offer and below the seller's counter.
  const countered = status === "countered" && counterAmountCents != null;
  const sellerCounter = incoming && !countered;
  const range = sellerCounter
    ? { low: amountCents, high: askingCents ?? null, lowSaid: "Their offer", highSaid: "Your asking price", highIncluded: true }
    : { low: amountCents, high: counterAmountCents, lowSaid: "Your offer", highSaid: "Their counter", highIncluded: false };
  // Read as every typed amount is (src/lib/money.ts); nothing is not a counter.
  const typedCents = readCents(typed) || null;
  const at =
    typedCents == null || range.high == null || range.high <= range.low ? null : (typedCents - range.low) / (range.high - range.low);

  function check(cents: number | null): string | null {
    if (cents == null) return whyNotMoney(typed) ?? "Enter an amount.";
    if (cents <= range.low) return `A counter goes above ${range.lowSaid.toLowerCase()} of ${formatPrice(range.low)}.`;
    if (range.high != null && (range.highIncluded ? cents > range.high : cents >= range.high)) {
      return sellerCounter
        ? `A counter can never be above your asking price of ${formatPrice(range.high)}.`
        : `A counter-offer goes below their counter of ${formatPrice(range.high)}. To take it, accept.`;
    }
    return null;
  }

  // The shared way a form says a field is wrong (DESIGN.md, "Validation"):
  // the reason under the amount, the cursor back in it, gone when it changes.
  const counterFields = useFieldErrors({
    check: () => {
      const problem = check(typedCents);
      return problem ? { counter_amount: problem } : {};
    },
  });
  const tooFar = counterFields.errors.counter_amount;


  // A move that settles the offer returns with the settled page (the action
  // revalidates it, then the refresh above), so the status prop can flip in
  // the commit next to the one that delivers the move's result. If the card
  // vanished with its buttons, the result ("Offer accepted", or "couldn't
  // notify the buyer — message them") showed only for the gap between those
  // two commits. So the result outlives the buttons: callers keep this
  // mounted across the settle, and a settled offer keeps what this visit's
  // move said — all but the lost-response notice, whose "check the saved
  // result" the settled page now answers.
  if (status !== "open" && status !== "countered") {
    const kept = Object.entries(results).filter(([, result]) => result.ok || (result.error && result.error !== failure));
    if (!kept.length) return null;
    return (
      <>
        {kept.map(([move, result]) => (
          <ResultNote key={move} error={result.error} ok={result.ok} />
        ))}
      </>
    );
  }

  const live = countered ? counterAmountCents! : amountCents;
  const move = offerWaitsOnReader({ incoming, status, counterAmountCents });
  const expires = expiresAt ? expiryLabel(expiresAt) : null;
  const what = partTitle ? ` · ${partTitle}` : "";

  let eyebrow: string;
  let note: string;
  if (incoming && !countered) {
    eyebrow = `Offer from ${counterpartyName}${what}`;
    note = `${expires ? `Answer ${expires}.` : "Your move."} A counter can never be above your asking price.`;
  } else if (incoming) {
    eyebrow = `You countered${what}`;
    note = `Waiting on ${counterpartyName} to take your ${formatPrice(counterAmountCents!)} counter or walk away.`;
  } else if (countered) {
    eyebrow = `${counterpartyName} countered${what}`;
    note = `You offered ${formatPrice(amountCents)}.${expires ? ` Decide ${expires}.` : ""}${
      buyerOffersLeft != null ? ` ${buyerOffersLeft === 0 ? "No offers left to counter with" : `${buyerOffersLeft} of 3 offers left`}.` : ""
    }`;
  } else {
    eyebrow = `Your offer${what}`;
    note = `Waiting on ${counterpartyName}.${expires ? ` It expires ${expires}.` : ""}`;
  }

  function post(action: (data: FormData) => void, fields: Record<string, string>) {
    const data = new FormData();
    data.set("offer_id", offerId);
    data.set("round", String(round));
    for (const [key, value] of Object.entries(fields)) data.set(key, value);
    action(data);
  }

  // Cancel goes back to the choices, with focus on the button that opened it.
  function closeCounter() {
    setShowCounter(false);
    setTyped("");
    counterFields.show({});
    requestAnimationFrame(() => box.current?.querySelector<HTMLElement>("[data-opens-counter]")?.focus());
  }

  const counterForm = (
    <motion.form
      key="counter"
      variants={expand}
      initial="collapsed"
      animate="expanded"
      className="offercounter"
      {...counterFields.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (counterFields.refuses(event)) return;
        const data = new FormData(event.currentTarget);
        data.set("offer_id", offerId);
        data.set("round", String(round));
        // Sent as plain dollars, however it was typed ("$1,250" is 1250.00).
        data.set("counter_amount", (typedCents! / 100).toFixed(2));
        if (sellerCounter) {
          data.set("decision", "countered");
          respond(data);
        } else {
          counterBack(data);
        }
      }}
    >
      <TextField
        id={counterId}
        label={sellerCounter ? "Your counter" : "Your counter-offer"}
        name="counter_amount"
        type="text"
        inputMode="decimal"
        autoComplete="off"
        required
        money
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
        error={tooFar}
        autoFocus
      />
      <div className="offercounter__range">
        {range.high != null && <Ruler at={at} />}
        <p className="offercounter__ends">
          <span>
            {range.lowSaid} {formatPrice(range.low)}
          </span>
          {range.high != null && (
            <span>
              {range.highSaid} {formatPrice(range.high)}
            </span>
          )}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="live" loading={sellerCounter ? responding : counteringBack} pendingLabel="Sending…">
          {/* Says the amount it will send, as it will be sent. */}
          {sellerCounter ? "Send counter" : "Send counter-offer"}
          {typedCents != null && ` ${formatPrice(typedCents)}`}
        </Button>
        <Button onClick={closeCounter}>Cancel</Button>
      </div>
    </motion.form>
  );

  const canCounter = sellerCounter || (!incoming && countered && buyerOffersLeft !== 0);
  // On the offer page the decision is the page's one action: the large pill
  // (DESIGN.md). In a conversation it stays the ordinary size.
  const size = block ? ("l" as const) : undefined;

  return (
    // On the offer page the head already says who the offer is from and
    // where it stands, so the plate starts at the choices, and the rule is
    // said under them, as drawn.
    <OfferCard
      eyebrow={block ? undefined : eyebrow}
      amount={amountShown ? formatPrice(live) : undefined}
      note={block ? undefined : note}
      rule={block ? note : undefined}
      move={move}
      block={block}
    >
      <div ref={box} className="contents">
        {canCounter && showCounter ? (
          counterForm
        ) : (
          <div className="offercard__choices">
            {sellerCounter && (
              <>
                <Button size={size} variant="live" loading={responding} pendingLabel="Accepting…" onClick={() => setAskedCents(live)}>
                  Accept {formatPrice(amountCents)}
                </Button>
                <Button size={size} aria-expanded={false} data-opens-counter onClick={() => setShowCounter(true)}>
                  Counter
                </Button>
              </>
            )}
            {incoming && (
              <Button size={size} loading={responding} pendingLabel="Passing…" onClick={() => post(respond, { decision: "declined" })}>
                Pass
              </Button>
            )}
            {!incoming && countered && (
              <>
                <Button size={size} variant="live" loading={takingCounter} pendingLabel="Confirming…" onClick={() => setAskedCents(live)}>
                  Accept {formatPrice(counterAmountCents!)}
                </Button>
                {canCounter && (
                  <Button size={size} aria-expanded={false} data-opens-counter onClick={() => setShowCounter(true)}>
                    Counter back
                  </Button>
                )}
              </>
            )}
            {!incoming && (
              <Button variant="quiet" loading={withdrawing} pendingLabel="Withdrawing…" onClick={() => post(withdraw, {})}>
                Withdraw offer
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Accepting holds the part and opens an order at this price
          (offer-actions.ts), so it asks first. The answer closes the
          question, and the card goes on as it did: the button says it is
          working and the result is said under the choices. */}
      {(sellerCounter || (!incoming && countered)) && (
        <ConfirmDialog
          open={askedCents === live}
          onOpenChange={(open) => setAskedCents(open ? live : null)}
          title={
            sellerCounter
              ? `Accept ${formatPrice(live)} from ${counterpartyName}?`
              : `Accept the ${formatPrice(live)} counter from ${counterpartyName}?`
          }
          consequences={
            sellerCounter
              ? [
                  `Holds the part for ${counterpartyName} at ${formatPrice(live)} and gives them 24 hours to check out`,
                  "You can cancel only until they start checkout",
                ]
              : [
                  `Holds the part for you at ${formatPrice(live)} and takes you to checkout`,
                  "You have 24 hours to pay, or the part is released",
                ]
          }
          confirmLabel={`Accept ${formatPrice(live)}`}
          cancelLabel="Not now"
          onConfirm={() => {
            setAskedCents(null);
            if (sellerCounter) post(respond, { decision: "accepted" });
            else post(takeCounter, {});
          }}
        />
      )}

      <ResultNote error={respondState.error} ok={respondState.ok} />
      <ResultNote error={backState.error} ok={backState.ok} />
      <ResultNote error={withdrawState.error} ok={withdrawState.ok} />
      <ResultNote error={counterState.error} ok={counterState.ok} />
    </OfferCard>
  );
}

/** "in 20 hours", in the words timeLeftSaid uses everywhere; null once passed. */
function expiryLabel(iso: string): string | null {
  const left = timeLeftSaid(iso);
  return left ? `in ${left}` : null;
}
