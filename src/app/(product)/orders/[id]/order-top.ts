import type { OrderStatus } from "@/lib/database.types";
import { dayIn, dayTimeIn } from "@/lib/format";
import { formatPrice } from "@/lib/payments/fee";
import { returnUnderWay } from "@/lib/domain/return-policy";
import { lateCaptureState } from "@/lib/payments/order-refund-state";

import { disputeTurn, nextAction } from "../next-action";

/** The one button that is black at the top of an order: the reader's next move. */
export type TopAction =
  | "finish_checkout"
  | "dispatch"
  | "dispatch_jump"
  | "received"
  | "report_not_received"
  | "offer_refund"
  | "accept_refund"
  | "return_jump"
  | "ready_pickup";

/** What the next move needs shown in place, at the top. */
export type TopBody = "redeem_pickup" | "pickup_pass";

/** The grey line under it, said word for word by the page. */
export type TopNote =
  | "confirming"
  | "receipt"
  | "not_received_open"
  | "not_received_before"
  | "not_received_closed"
  | "refunded_bank";

export type OrderTop = {
  /** The sentence: `lead` carries it (black), `rest` is the grey after it. */
  lead: string;
  rest?: string;
  /** By when, as whole days still to go. */
  when?: { value: number; unit: "days" | "day"; label: string };
  /** The one black button. */
  action?: TopAction;
  /** Grey buttons beside it: moves still open that aren't the one to make. */
  quiet?: TopAction[];
  body?: TopBody;
  note?: TopNote;
  /** A checkout nobody paid for: no sale, so nothing to message about. */
  unpaid?: true;
};

export type OrderTopInput = {
  /** The reader's zone (readerTimeZone()), for every date and time said;
   *  null when it isn't known yet: days are UTC's, and a time says UTC. */
  zone: string | null;
  order: {
    status: OrderStatus;
    is_collection: boolean;
    tracking_number: string | null;
    pickup_ready_at: string | null;
    dispatch_by: string | null;
    deliver_by: string | null;
    available_by: string | null;
    dispute_escalated_at: string | null;
    total_cents: number;
    refunded_cents: number | null;
    refunded_at: string | null;
    /** Why it was refunded in full, as DRVN recorded it (never free text). */
    refund_cause: string | null;
    refund_offer_cents: number | null;
    refund_offered_at: string | null;
    refund_offer_expires_at: string | null;
  };
  isSeller: boolean;
  nowMs: number;
  /** Stripe sent the buyer back before the order settled. */
  confirmingPayment: boolean;
  canFinishCheckout: boolean;
  /** The seller can dispatch a shipping order. */
  canDispatch: boolean;
  /** A DRVN Shipping label is waiting to be bought, or is bought. */
  hasLabel: boolean;
  /** The buyer may report it never arrived, until `notReceivedClosesAt`. */
  notReceivedOpen: boolean;
  notReceivedOpensAt: Date | null;
  notReceivedClosesAt: Date | null;
  sellerResponseDueBy: Date | null;
  /** A refund offer stands: the seller has nothing more to offer. */
  liveOffer: boolean;
  /** The return that still matters (0055), if one is under way. */
  activeReturn: { status: string; ship_by: string | null; seller_respond_by: string | null } | null;
  /** What the card provider says was refunded, when the payment is known. */
  paymentRefundedCents: number | null;
};

const DAY = 86_400_000;
/** A day as the app says it, in the reader's zone: "Dec 18" (the year only
 *  when not this one). With the zone not known, UTC's day. */
const day = (date: Date, zone: string | null) => dayIn(date, zone);

/** Whole days from now until `date`, or nothing once it has passed. */
function daysUntil(date: Date | null, nowMs: number): number | null {
  if (!date) return null;
  const left = date.getTime() - nowMs;
  if (!Number.isFinite(left) || left < 0) return null;
  return Math.ceil(left / DAY);
}

function when(date: Date | null, nowMs: number, label: string): OrderTop["when"] {
  const value = daysUntil(date, nowMs);
  return value === null ? undefined : { value, unit: value === 1 ? "day" : "days", label };
}

const at = (iso: string | null) => (iso ? new Date(iso) : null);

/** "In transit — confirm when it arrives" → "In transit." in black and
 *  "Confirm when it arrives" in grey: two sentences, so the first ends with
 *  a full stop and the second starts with a capital. */
function split(text: string): Pick<OrderTop, "lead" | "rest"> {
  const [lead, ...rest] = text.split(" — ");
  if (!rest.length) return { lead };
  const after = rest.join(" — ");
  return { lead: `${lead}.`, rest: after.charAt(0).toUpperCase() + after.slice(1) };
}

/**
 * The top of an order (OrderNext): the sentence, the deadline and the one
 * black button, from the order's state and which side is reading. The words
 * are `nextAction`'s, with the date the order already holds added where there
 * is one; an order with nothing left to do says how it ended.
 */
export function orderTop(input: OrderTopInput): OrderTop {
  const { order, isSeller, nowMs, zone } = input;
  const isBuyer = !isSeller;

  if (input.confirmingPayment) return { lead: "Confirming your payment", note: "confirming" };

  // Review finding 3: a payment that arrived after checkout had ended is
  // returned to the buyer. There was never a sale: nothing to dispatch or
  // pay out, and nothing to pay again.
  const compensation = lateCaptureState(order);
  if (compensation) {
    if (isSeller) return { lead: "Checkout ended.", rest: "There is nothing to dispatch or pay out.", unpaid: true };
    return compensation === "refunded"
      ? { lead: "Payment refunded.", rest: "Your payment arrived after checkout ended and was returned.", note: "refunded_bank", unpaid: true }
      : { lead: "Your payment arrived after checkout ended.", rest: "We're returning it. You don't need to pay again.", unpaid: true };
  }

  switch (order.status) {
    case "pending":
      return { ...split(nextAction(order, isSeller, nowMs) ?? "Waiting on payment"), action: input.canFinishCheckout ? "finish_checkout" : undefined };
    case "requires_action":
      return split(nextAction(order, isSeller, nowMs) ?? "Payment needs confirming");
    case "paid": {
      if (isSeller) {
        if (order.is_collection) {
          if (order.pickup_ready_at) return { lead: "Hand it over.", rest: "Scan the buyer's Pickup Pass, or type its code", body: "redeem_pickup" };
          const by = at(order.available_by);
          return {
            lead: "Mark it ready",
            rest: by ? `for pickup by ${day(by, zone)}` : "for pickup",
            when: when(by, nowMs, "left to make it available"),
            action: "ready_pickup",
          };
        }
        const by = at(order.dispatch_by);
        return {
          lead: "Dispatch it",
          rest: by ? `by ${day(by, zone)}` : undefined,
          when: when(by, nowMs, "left to dispatch"),
          action: input.canDispatch ? (input.hasLabel ? "dispatch_jump" : "dispatch") : undefined,
        };
      }
      // The buyer. A pass ready to show comes first: it is the way to the part.
      // A part marked ready may still never be handed over, so the window to
      // report it stays reachable beside the pass, in grey.
      if (order.is_collection && order.pickup_ready_at) {
        const pass: OrderTop = { lead: "Show your Pickup Pass", rest: "at handoff", body: "pickup_pass" };
        if (input.notReceivedOpen) {
          return {
            ...pass,
            when: when(input.notReceivedClosesAt, nowMs, "left to report it never arrived"),
            quiet: ["report_not_received"],
            note: "not_received_open",
          };
        }
        if (input.notReceivedOpensAt && nowMs < input.notReceivedOpensAt.getTime()) {
          return { ...pass, note: "not_received_before" };
        }
        return { ...pass, note: input.notReceivedOpensAt ? "not_received_closed" : undefined };
      }
      if (input.notReceivedOpen) {
        const by = at(order.is_collection ? order.available_by : order.deliver_by);
        return {
          lead: "It's late.",
          rest: by ? `${order.is_collection ? "The seller should have made it available by" : "It should have arrived by"} ${day(by, zone)}` : undefined,
          when: when(input.notReceivedClosesAt, nowMs, "left to report it never arrived"),
          action: "report_not_received",
          note: "not_received_open",
        };
      }
      const waiting = split(nextAction(order, false, nowMs)!);
      if (input.notReceivedOpensAt && nowMs < input.notReceivedOpensAt.getTime()) {
        return {
          ...waiting,
          when: when(input.notReceivedOpensAt, nowMs, order.is_collection ? "until it should be available" : "until the latest delivery date"),
          note: "not_received_before",
        };
      }
      return { ...waiting, note: input.notReceivedOpensAt ? "not_received_closed" : undefined };
    }
    case "shipped":
      return isBuyer
        ? {
            ...split(nextAction(order, false, nowMs)!),
            when: when(at(order.deliver_by), nowMs, "until the latest delivery date"),
            action: "received",
            note: "receipt",
          }
        : split(nextAction(order, true, nowMs)!);
    case "delivered":
      return split(nextAction(order, isSeller, nowMs)!);
    case "disputed":
      return disputeTop(input);
    case "refunded": {
      // Review finding 4: the words follow why it was refunded, as DRVN
      // recorded it, never a reason anyone typed. A bank's decision is not a
      // refund from DRVN: nothing is said to be on its way.
      if (order.refund_cause === "card_dispute_lost") {
        return isSeller ? { lead: "The buyer's bank took the payment back." } : { lead: "Your bank returned your payment." };
      }
      if (order.refund_cause === "payout_deadline") {
        return isSeller
          ? { lead: "Order cancelled.", rest: "Your payouts weren't set up in time" }
          : { lead: "Order cancelled.", rest: "Your refund is on its way", note: "refunded_bank" };
      }
      const cents = input.paymentRefundedCents || order.refunded_cents || null;
      const on = at(order.refunded_at);
      const sent = cents ? `${formatPrice(cents)} was sent back${isSeller ? " to the buyer" : ""}${on ? ` on ${day(on, zone)}` : ""}` : undefined;
      return { lead: "Refunded.", rest: sent, note: isBuyer ? "refunded_bank" : undefined };
    }
    case "cancelled":
      return { lead: "Cancelled." };
    case "payment_failed":
      // Walk-through issue 3: the checkout ended before anyone paid (walked
      // away from, or ended before payment). Review finding 14: only what the
      // checkout itself did. It released its hold; whether a part is on sale
      // again is not its to say (a suspended seller's is not), and a payment
      // can still arrive late (finding 3, above).
      return { lead: "Checkout ended.", rest: "The hold was released.", unpaid: true };
    case "completed":
      return { lead: "Completed." };
    default:
      return { lead: String(order.status) };
  }
}

/** A return's state in words, for its tile's badge (0055's states). */
const RETURN_WORDS: Record<string, string> = {
  requested: "Requested",
  approved: "Agreed",
  awaiting_shipment: "To be sent back",
  in_transit: "On its way back",
  delivered: "Back with the seller",
  received: "Refund pending",
  completed: "Completed",
  rejected: "Declined",
  expired: "Lapsed",
  cancelled: "Withdrawn",
  escalated: "With DRVN support",
};

/** Walk-through issue 6: the return's refund, as it stands now. Null when
 *  there is no refund to speak of (none agreed, or the return ended
 *  without one). */
export function returnRefundNote(ret: {
  status: string;
  refund_amount_cents: number | null;
  label_deduction_cents: number;
}): string | null {
  if (ret.refund_amount_cents == null) return null;
  const amount =
    formatPrice(ret.refund_amount_cents) +
    (ret.label_deduction_cents > 0 ? ` − ${formatPrice(ret.label_deduction_cents)} return postage` : "");
  switch (ret.status) {
    case "completed":
      return `Refunded ${amount}.`;
    case "approved":
    case "awaiting_shipment":
    case "in_transit":
      return `Agreed refund ${amount} — moves once the part is back with the seller.`;
    case "delivered":
      return `Agreed refund ${amount} — moves once the seller has checked the part.`;
    // Review finding 15: the seller has confirmed the part; only the refund
    // is left, with the card provider or waiting to be tried again.
    case "received":
      return `Agreed refund ${amount} — the return was confirmed and the refund is pending.`;
    case "escalated":
      return `Agreed refund ${amount} — DRVN support decides.`;
    default:
      return null;
  }
}

export function returnStateWord(status: string): string {
  const words = RETURN_WORDS[status] ?? status.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A return's next step, whose it is, and by when. */
function returnStep(
  ret: NonNullable<OrderTopInput["activeReturn"]>,
  isSeller: boolean,
  zone: string | null,
): { lead: string; rest?: string; yours: boolean; by: Date | null } | null {
  const shipBy = at(ret.ship_by);
  const respondBy = at(ret.seller_respond_by);
  switch (ret.status) {
    case "requested":
      return isSeller
        ? { lead: "Approve or decline the return.", yours: true, by: null }
        : { lead: "Return requested.", rest: "Waiting on the seller to approve it", yours: false, by: null };
    case "approved":
    case "awaiting_shipment":
      return isSeller
        ? { lead: "Return agreed.", rest: `Waiting on the buyer to send it back${shipBy ? ` by ${day(shipBy, zone)}` : ""}`, yours: false, by: shipBy }
        : { lead: "Send the part back", rest: shipBy ? `by ${day(shipBy, zone)}` : undefined, yours: true, by: shipBy };
    case "in_transit":
      return isSeller
        ? { lead: "The part is on its way back to you.", rest: "Check it when it arrives", yours: true, by: null }
        : { lead: "The part is on its way back.", rest: "Waiting on the seller to check it", yours: false, by: null };
    case "received":
      return {
        lead: "Return confirmed.",
        rest: isSeller ? "We're processing the buyer's refund. You don't need to check the part again" : "We're processing your refund",
        yours: false,
        by: null,
      };
    case "delivered":
      return isSeller
        ? { lead: "Check the returned part", rest: respondBy ? `and confirm it or flag a problem by ${dayTimeIn(respondBy, zone)}` : "and confirm it or flag a problem", yours: true, by: respondBy }
        : { lead: "The part is back with the seller.", rest: "Waiting on them to check it", yours: false, by: respondBy };
    case "escalated":
      return { lead: "DRVN support is checking the returned part.", yours: false, by: null };
    default:
      return null;
  }
}

/**
 * The top of a disputed order says whose move it really is. In order:
 * DRVN deciding (escalated), then a return under way, then a refund offer
 * standing, then the dispute open. Nothing is black while DRVN decides or a
 * part is on its way back; while DRVN decides the seller can still offer a
 * refund, as a grey button, while no offer stands. While a return is under
 * way no refund is offered or accepted: the return's refund settles it.
 */
function disputeTop(input: OrderTopInput): OrderTop {
  const { order, isSeller, nowMs, zone } = input;
  const turn = disputeTurn(order, nowMs);
  // While a return is under way its own refund settles the case: no refund
  // offer is made or accepted then (the database refuses both too).
  const returning = returnUnderWay(input.activeReturn?.status);
  const canOffer = isSeller && !input.liveOffer && !returning;
  const canAccept = !isSeller && input.liveOffer && !returning;
  const grey = (...actions: (TopAction | false)[]) => {
    const list = actions.filter((a): a is TopAction => Boolean(a));
    return list.length ? list : undefined;
  };

  // An accepted offer is being refunded: nothing to accept or offer.
  if (turn.kind === "refunding") {
    return {
      lead: isSeller
        ? `The buyer accepted your ${formatPrice(turn.cents)} refund.`
        : `Your ${formatPrice(turn.cents)} refund is being made.`,
      rest: isSeller ? "It's being made" : "It completes on its own",
    };
  }

  if (turn.kind === "escalated") {
    return { lead: "DRVN support is deciding.", quiet: grey(canOffer && "offer_refund", canAccept && "accept_refund") };
  }

  const step = input.activeReturn ? returnStep(input.activeReturn, isSeller, zone) : null;
  if (step) {
    return {
      lead: step.lead,
      rest: step.rest,
      when: step.yours ? when(step.by, nowMs, "left") : undefined,
      quiet: grey("return_jump", canOffer && "offer_refund", canAccept && "accept_refund"),
    };
  }

  if (turn.kind === "offer") {
    const ends = turn.endsAt && turn.endsAt.getTime() > nowMs ? turn.endsAt : null;
    return isSeller
      ? { lead: `You offered ${formatPrice(turn.cents)}.`, rest: "Waiting on the buyer", when: when(ends, nowMs, "left for the buyer to accept") }
      : {
          lead: `The seller offered ${formatPrice(turn.cents)}.`,
          rest: ends ? `The offer ends ${dayTimeIn(ends, zone)}` : undefined,
          when: when(ends, nowMs, "left to accept"),
          action: "accept_refund",
        };
  }

  if (!isSeller) return split(nextAction(order, false, nowMs)!);
  const respond = input.sellerResponseDueBy;
  const open = respond && respond.getTime() >= nowMs ? respond : null;
  return {
    lead: "Respond to the dispute",
    rest: open ? `by ${day(open, zone)}` : undefined,
    when: when(open, nowMs, "left to respond"),
    action: canOffer ? "offer_refund" : undefined,
  };
}
