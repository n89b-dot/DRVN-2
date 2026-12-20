/**
 * What the order page can say about its parts and its returns when the
 * order's items may not have been read (review of the Tuner build, item 8).
 * An unread list is never "0 parts", and a policy that couldn't be read is
 * never no policy.
 */

/** The page's title: the one part's name, "3 parts", or null when the parts couldn't be read. */
export function partsTitle(items: { title: string | null }[] | null, unread: boolean): string | null {
  if (unread || !items) return null;
  return items.length === 1 ? (items[0].title ?? "One part") : `${items.length} parts`;
}

/**
 * Whether the buyer may still ask the shop for a return:
 * - `open`: a frozen policy accepts returns and its window hasn't closed;
 * - `unknown`: the parts (and with them the policy) couldn't be read, on an
 *   order a return could apply to;
 * - `none`: no policy accepts returns, the window has closed, or a return
 *   doesn't apply here.
 */
export type ShopReturnState = "open" | "unknown" | "none";

export function shopReturnState(input: {
  unread: boolean;
  applies: boolean;
  deadline: Date | null;
  nowMs: number;
}): ShopReturnState {
  if (!input.applies) return "none";
  if (input.unread) return "unknown";
  return input.deadline && input.nowMs < input.deadline.getTime() ? "open" : "none";
}

/**
 * Whether the seller can ask for the part back (Round 9): the database's own
 * answer (protection_return_state), the rule create_protection_return
 * applies, so the page never offers a return the action refuses. "refunding"
 * says why not; a case with no part to send back, or nothing left to refund,
 * shows nothing; an answer that couldn't be read says so rather than leaving
 * a gap.
 */
export type SellerReturnState = "form" | "refunding" | "unknown" | "none";

export function sellerReturnState(answer: string | null): SellerReturnState {
  if (answer === null) return "unknown";
  if (answer === "form") return "form";
  if (answer === "refunding") return "refunding";
  return "none";
}
