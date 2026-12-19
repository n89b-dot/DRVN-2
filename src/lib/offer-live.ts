/**
 * Whether an offer can still be answered. The database closes an expired
 * offer a little after its time, so a row can still say "open" or
 * "countered" when it is over: every list, count and chip asks here. The
 * same rule as `public.live_listing_offers`: no end, or one still ahead (an
 * offer that ends exactly now has ended).
 */
export function offerUnexpired(expiresAt: string | null, now: number): boolean {
  return !expiresAt || Date.parse(expiresAt) > now;
}

/** The status to show: "expired" once an unanswered offer's time is up. */
export function offerStatusNow(offer: { status: string; expires_at: string | null }, now: number): string {
  const unanswered = offer.status === "open" || offer.status === "countered";
  return unanswered && !offerUnexpired(offer.expires_at, now) ? "expired" : offer.status;
}

/** `offerUnexpired` as a PostgREST `or` filter. */
export function unexpiredFilter(now: number): string {
  return `expires_at.is.null,expires_at.gt.${new Date(now).toISOString()}`;
}
