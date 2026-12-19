/**
 * Whether an offer can still be answered. The database closes an expired
 * offer a little after its time, so a row can still say "open" or
 * "countered" when it is over: every list, count and chip asks here. The
 * same rule as `public.live_listing_offers`: no end, or one still ahead (an
 * offer that ends exactly now has ended).
 */
export function offerUnexpired(expiresAt: string | null, now: number): boolean {
  if (!expiresAt) return true;
  const end = Date.parse(expiresAt);
  // The database keeps microseconds and compares them; Date.parse drops
  // them. Within the same millisecond, what it dropped decides (third
  // review, finding 14), so a chip never disagrees with the query.
  return end > now || (end === now && /\.\d{3}\d*[1-9]/.test(expiresAt));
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

/**
 * Third review, finding 11: which offers were waiting at one moment, for a
 * list read a page at a time. An offer that ended after `at` still belongs
 * where it stood, so later pages neither repeat nor skip a row. Ended since
 * is either not marked yet (its row still says open or countered) or marked
 * "expired" after `at` (`responded_at`), by its time or because the part
 * sold. A counter's amount is what tells the two kinds apart by then.
 *
 * `offerWaitingFilter` and `offerNotWaitingFilter` split every offer in two:
 * nothing is in both or in neither. All three are PostgREST `or` filters.
 */
export function offerWaitingFilter(status: "open" | "countered", at: number): string {
  const unexpired = `or(${unexpiredFilter(at)})`;
  const closedSince = `status.eq.expired,counter_amount_cents.${status === "open" ? "is" : "not.is"}.null,responded_at.gt.${new Date(at).toISOString()}`;
  return `and(status.eq.${status},${unexpired}),and(${closedSince},${unexpired})`;
}

export function offerNotWaitingFilter(status: "open" | "countered", at: number): string {
  const moment = new Date(at).toISOString();
  const otherKind = `counter_amount_cents.${status === "open" ? "not.is" : "is"}.null`;
  return (
    `status.not.in.(${status},expired),expires_at.lte.${moment},` +
    `and(status.eq.expired,or(${otherKind},responded_at.is.null,responded_at.lte.${moment}))`
  );
}

/** The offers that had ended by `at`, marked so or not. */
export function offerExpiredFilter(at: number): string {
  const moment = new Date(at).toISOString();
  return (
    `and(status.in.(open,countered),expires_at.lte.${moment}),` +
    `and(status.eq.expired,or(expires_at.lte.${moment},responded_at.is.null,responded_at.lte.${moment}))`
  );
}
