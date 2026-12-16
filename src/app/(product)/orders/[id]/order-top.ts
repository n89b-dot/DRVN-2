import type { OrderStatus } from "@/lib/database.types";
import { formatPrice } from "@/lib/payments/fee";

import { nextAction } from "../next-action";

/** The one button that is black at the top of an order: the reader's next move. */
export type TopAction =
  | "finish_checkout"
  | "dispatch"
  | "dispatch_jump"
  | "received"
  | "report_not_received"
  | "offer_refund"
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
  action?: TopAction;
  body?: TopBody;
  note?: TopNote;
};

export type OrderTopInput = {
  order: {
    status: OrderStatus;
    is_collection: boolean;
    tracking_number: string | null;
    pickup_ready_at: string | null;
    dispatch_by: string | null;
    deliver_by: string | null;
    available_by: string | null;
    dispute_escalated_at: string | null;
    refunded_cents: number | null;
    refunded_at: string | null;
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
  /** What the card provider says was refunded, when the payment is known. */
  paymentRefundedCents: number | null;
};

const DAY = 86_400_000;
const day = (date: Date) => date.toLocaleDateString();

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

/** "In transit — confirm when it arrives" → the black words and the grey. */
function split(text: string): Pick<OrderTop, "lead" | "rest"> {
  const [lead, ...rest] = text.split(" — ");
  return rest.length ? { lead, rest: rest.join(" — ") } : { lead };
}

/**
 * The top of an order (OrderNext): the sentence, the deadline and the one
 * black button, from the order's state and which side is reading. The words
 * are `nextAction`'s, with the date the order already holds added where there
 * is one; an order with nothing left to do says how it ended.
 */
export function orderTop(input: OrderTopInput): OrderTop {
  const { order, isSeller, nowMs } = input;
  const isBuyer = !isSeller;

  if (input.confirmingPayment) return { lead: "Confirming your payment", note: "confirming" };

  switch (order.status) {
    case "pending":
      return { ...split(nextAction(order, isSeller) ?? "Waiting on payment"), action: input.canFinishCheckout ? "finish_checkout" : undefined };
    case "requires_action":
      return split(nextAction(order, isSeller) ?? "Payment needs confirming");
    case "paid": {
      if (isSeller) {
        if (order.is_collection) {
          if (order.pickup_ready_at) return { lead: "Hand it over.", rest: "Scan the buyer's Pickup Pass, or type its code", body: "redeem_pickup" };
          const by = at(order.available_by);
          return {
            lead: "Mark it ready",
            rest: by ? `for pickup by ${day(by)}` : "for pickup",
            when: when(by, nowMs, "left to make it available"),
            action: "ready_pickup",
          };
        }
        const by = at(order.dispatch_by);
        return {
          lead: "Dispatch it",
          rest: by ? `by ${day(by)}` : undefined,
          when: when(by, nowMs, "left to dispatch"),
          action: input.canDispatch ? (input.hasLabel ? "dispatch_jump" : "dispatch") : undefined,
        };
      }
      // The buyer. A pass ready to show comes first: it is the way to the part.
      if (order.is_collection && order.pickup_ready_at) return { lead: "Show your Pickup Pass", rest: "at handoff", body: "pickup_pass" };
      if (input.notReceivedOpen) {
        const by = at(order.is_collection ? order.available_by : order.deliver_by);
        return {
          lead: "It's late.",
          rest: by ? `${order.is_collection ? "The seller should have made it available by" : "It should have arrived by"} ${day(by)}` : undefined,
          when: when(input.notReceivedClosesAt, nowMs, "left to report it never arrived"),
          action: "report_not_received",
          note: "not_received_open",
        };
      }
      const waiting = split(nextAction(order, false)!);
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
            ...split(nextAction(order, false)!),
            when: when(at(order.deliver_by), nowMs, "until the latest delivery date"),
            action: "received",
            note: "receipt",
          }
        : split(nextAction(order, true)!);
    case "delivered":
      return split(nextAction(order, isSeller)!);
    case "disputed": {
      if (isBuyer) return split(nextAction(order, false)!);
      const respond = order.dispute_escalated_at ? null : input.sellerResponseDueBy;
      const open = respond && respond.getTime() >= nowMs ? respond : null;
      return {
        lead: "Respond to the dispute",
        rest: open ? `by ${day(open)}` : undefined,
        when: when(open, nowMs, "left to respond"),
        action: input.liveOffer ? undefined : "offer_refund",
      };
    }
    case "refunded": {
      const cents = input.paymentRefundedCents || order.refunded_cents || null;
      const on = at(order.refunded_at);
      const sent = cents ? `${formatPrice(cents)} was sent back${isSeller ? " to the buyer" : ""}${on ? ` on ${day(on)}` : ""}` : undefined;
      return { lead: "Refunded.", rest: sent, note: isBuyer ? "refunded_bank" : undefined };
    }
    case "cancelled":
      return { lead: "Cancelled." };
    case "payment_failed":
      return { lead: "Payment failed." };
    case "completed":
      return { lead: "Completed." };
    default:
      return { lead: String(order.status) };
  }
}
