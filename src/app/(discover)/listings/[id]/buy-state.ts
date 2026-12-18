import { PART_NOT_BUYABLE_YET_MESSAGE } from "@/lib/payments/payout-readiness";

const UNAVAILABLE_STATUS: Record<string, string> = {
  sold: "Sold",
  paused: "Paused by the seller",
  archived: "No longer listed",
  removed: "Taken down",
  draft: "Not published yet",
};

export type PartBuyState = {
  /** The page offers Buy now, Add to cart and an offer. */
  buyable: boolean;
  /** The status chip above the price, or nothing. */
  badge: string | null;
  /** The chip's tone: live, gone, or the viewer's own hold (amber, as in
   *  the cart). */
  tone: "live" | "spent" | "warn";
  /** One line under the chip, or nothing. */
  note: string | null;
  /** The viewer's own checkout holds the part: where to finish paying. */
  finishHref?: string;
};

/**
 * What the part page says about buying a part, from its status and who is
 * looking.
 *  - Walk-through issue 1: a live part whose seller can't be paid yet says
 *    so, and offers nothing to buy it with.
 *  - Walk-through issue 2: a part the viewer's own unfinished checkout holds
 *    is theirs to finish, never "someone is buying this".
 */
export function partBuyState(input: {
  status: string;
  isOwn: boolean;
  sellerCanTakePayment: boolean;
  /** Where the viewer's own live checkout for this part finishes. */
  ownHoldHref?: string | null;
  /** Review finding 12: an accepted offer holds it, not a cart checkout. */
  ownHoldIsOffer?: boolean;
}): PartBuyState {
  const { status, isOwn, sellerCanTakePayment, ownHoldHref, ownHoldIsOffer } = input;
  if (status === "reserved") {
    if (isOwn) {
      return {
        buyable: false,
        badge: "Reserved",
        tone: "spent",
        note: "A buyer is paying for this. It goes back on sale if the payment doesn't complete.",
      };
    }
    if (ownHoldHref && ownHoldIsOffer) {
      return {
        buyable: false,
        badge: "Your offer was accepted",
        tone: "warn",
        note: "Your accepted offer is holding this. Finish paying to keep it.",
        finishHref: ownHoldHref,
      };
    }
    if (ownHoldHref) {
      return {
        buyable: false,
        badge: "In your checkout",
        tone: "warn",
        note: "Your checkout is holding this. Finish paying to keep it.",
        finishHref: ownHoldHref,
      };
    }
    return {
      buyable: false,
      badge: "Reserved",
      tone: "spent",
      note: "Someone is buying this right now. If the sale doesn't go through, it goes back on sale.",
    };
  }
  if (status !== "active") {
    return { buyable: false, badge: UNAVAILABLE_STATUS[status] ?? "No longer available", tone: "spent", note: null };
  }
  if (isOwn) return { buyable: false, badge: "Your listing · Live", tone: "live", note: null };
  if (!sellerCanTakePayment) {
    return { buyable: false, badge: "Not for sale yet", tone: "spent", note: PART_NOT_BUYABLE_YET_MESSAGE };
  }
  return { buyable: true, badge: null, tone: "live", note: null };
}
