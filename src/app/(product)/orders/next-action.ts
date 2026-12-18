import type { OrderStatus } from "@/lib/database.types";
import { formatPrice } from "@/lib/payments/fee";

/**
 * A product-shaped view of the order state machine, not a dump of every raw
 * status. "Active" is everything still owed something; "Problems" is where an
 * order went sideways. The raw states stay reachable — `?status=<raw>` still
 * filters to exactly one of them — so an operational question doesn't need a
 * database console to answer.
 */
export const STATE_GROUPS = {
  active: ["pending", "requires_action", "paid", "shipped", "delivered"],
  completed: ["completed"],
  problems: ["disputed", "refunded", "cancelled", "payment_failed"],
} as const satisfies Record<string, readonly OrderStatus[]>;

export type StateGroup = keyof typeof STATE_GROUPS;

export const GROUP_LABELS: { key: StateGroup; label: string }[] = [
  { key: "active", label: "Active" },
  { key: "completed", label: "Completed" },
  { key: "problems", label: "Problems" },
];

export const RAW_STATUSES: OrderStatus[] = [
  "pending",
  "requires_action",
  "payment_failed",
  "paid",
  "shipped",
  "delivered",
  "completed",
  "cancelled",
  "refunded",
  "disputed",
];

export function isStateGroup(value: string | undefined): value is StateGroup {
  return value === "active" || value === "completed" || value === "problems";
}

export function isRawStatus(value: string | undefined): value is OrderStatus {
  return !!value && (RAW_STATUSES as string[]).includes(value);
}

export type NextActionInput = {
  status: OrderStatus;
  is_collection: boolean;
  tracking_number: string | null;
  /** 0054: seller marked a collection order ready for handoff. Optional so
   *  callers with pre-0054 row shapes keep working. */
  pickup_ready_at?: string | null;
  /** A dispute's own state, so the words say whose move it is. Optional:
   *  without them a dispute reads as open. */
  dispute_escalated_at?: string | null;
  refund_offer_cents?: number | null;
  refund_offered_at?: string | null;
  refund_offer_expires_at?: string | null;
};

/** Where a dispute stands, before any return: an accepted offer's refund
 *  being made, DRVN deciding, a refund offer standing (an expired offer is
 *  no offer, N92), or open. */
export type DisputeTurn =
  | { kind: "escalated" }
  | { kind: "offer"; cents: number; endsAt: Date | null }
  | { kind: "refunding"; cents: number }
  | { kind: "open" };

export function disputeTurn(order: NextActionInput, nowMs: number): DisputeTurn {
  const cents = order.refund_offer_cents ?? null;
  const endsAt = order.refund_offer_expires_at ? new Date(order.refund_offer_expires_at) : null;
  // An amount with no time is an offer the buyer accepted, claimed while its
  // refund is made (claim_refund_offer nulls the time): never offered again,
  // and it settles the case even when DRVN had been asked to step in.
  if (cents && !order.refund_offered_at) return { kind: "refunding", cents };
  if (order.dispute_escalated_at) return { kind: "escalated" };
  // An offer stands only with its own time and before it ends.
  if (cents && endsAt && endsAt.getTime() > nowMs) return { kind: "offer", cents, endsAt };
  return { kind: "open" };
}

/**
 * The one thing this order is waiting on, from this side of it. Everything
 * else on a row or a detail sheet is history; this is the only line that asks
 * for something, so both surfaces read it from here rather than each making
 * up their own wording.
 */
export function nextAction(order: NextActionInput, isSale: boolean, nowMs: number): string | null {
  switch (order.status) {
    case "pending":
      return isSale ? "Waiting on the buyer to pay" : "Finish checkout";
    case "requires_action":
      return isSale ? "Buyer's payment needs confirming" : "Your payment needs confirming";
    case "paid":
      if (order.is_collection) {
        if (order.pickup_ready_at) {
          return isSale
            ? "At handoff, scan the buyer's Pickup Pass"
            : "Ready — show your Pickup Pass at handoff";
        }
        return isSale ? "Mark it ready for pickup" : "Waiting on the seller to prepare pickup";
      }
      return isSale ? "Dispatch required" : "Waiting on dispatch";
    case "shipped":
      return isSale
        ? "In transit — waiting on delivery"
        : order.tracking_number
          ? "In transit — confirm when it arrives"
          : "On its way — confirm when it arrives";
    case "delivered":
      return isSale ? "Delivered — payout clearing" : "Delivered — rate the trade";
    case "disputed": {
      const turn = disputeTurn(order, nowMs);
      if (turn.kind === "escalated") return "DRVN support is deciding";
      if (turn.kind === "offer") {
        return isSale
          ? `You offered ${formatPrice(turn.cents)} — waiting on the buyer`
          : `The seller offered ${formatPrice(turn.cents)}`;
      }
      if (turn.kind === "refunding") return `The ${formatPrice(turn.cents)} refund is being made`;
      return isSale ? "Respond to the dispute" : "Dispute open";
    }
    default:
      return null;
  }
}

/**
 * Whether the next thing on this order is the reader's to do (drawn in ink
 * with a solid dot) or the other side's (grey, with a ring). Read with
 * `nextAction`: the two say the same thing about the same order.
 */
export function nextActionIsYours(order: NextActionInput, isSale: boolean, nowMs: number): boolean {
  switch (order.status) {
    case "pending":
    case "requires_action":
      return !isSale;
    case "paid":
      if (order.is_collection && order.pickup_ready_at) return true;
      return isSale;
    case "shipped":
    case "delivered":
      return !isSale;
    case "disputed": {
      const turn = disputeTurn(order, nowMs);
      if (turn.kind === "escalated") return false;
      if (turn.kind === "offer") return !isSale;
      if (turn.kind === "refunding") return false;
      return isSale;
    }
    default:
      return false;
  }
}

/**
 * Late: paid or on its way, and past the latest delivery date frozen at
 * purchase (`deliver_by`), or for a collection past the date it had to be
 * ready (`available_by`). Said on the row as "Late".
 */
export function isLate(
  order: { status: OrderStatus; is_collection: boolean; deliver_by: string | null; available_by: string | null },
  nowMs: number,
): boolean {
  if (order.status !== "paid" && order.status !== "shipped") return false;
  const by = order.is_collection ? order.available_by : order.deliver_by;
  if (!by) return false;
  const at = new Date(by).getTime();
  return Number.isFinite(at) && at < nowMs;
}

/**
 * OS-W17 (N87): where a pending order's "Finish checkout" goes. An accepted
 * offer is paid on its own page; a cart order resumes the cart checkout. The
 * button used to send both to the offer page, which refuses a cart order
 * ("This checkout link is no longer valid").
 *
 * A cart order carries its id: on another device /checkout has neither the
 * checkout's key cookie nor its cart, so it resumes the attempt that
 * reserved this order (after checking it is the buyer's) instead of
 * refusing because the buyer's own checkout already holds these parts.
 */
export function finishCheckoutHref(order: { id: string; origin_offer_id: string | null }): string {
  return order.origin_offer_id
    ? `/orders/${order.id}/checkout`
    : `/checkout?order=${encodeURIComponent(order.id)}`;
}
