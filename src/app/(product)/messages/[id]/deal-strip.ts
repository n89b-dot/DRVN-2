import type { Deal } from "@/features/commerce/deals";

/** How many deals the header shows before the rest live on their pages. */
export const STRIP_MAX = 3;

/** The deals the conversation's header shows: the open ones, three at most,
 *  or the latest one when none is open. */
export function stripDeals(deals: Deal[]): Deal[] {
  const active = deals.filter((d) => d.active);
  return (active.length ? active : deals.slice(0, 1)).slice(0, STRIP_MAX);
}

/**
 * Whether a live offer's decision in the thread says its amount: only when
 * the header doesn't, so it is said once. With more open deals than the
 * header holds, an offer left out of it still has its accept and counter in
 * the thread, and there its amount is the one place it is said.
 */
export function amountShownInThread(offerId: string, deals: Deal[]): boolean {
  return !stripDeals(deals).some((deal) => deal.key === `offer:${offerId}`);
}
