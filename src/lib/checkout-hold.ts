/**
 * When a hold on a part ends (N97): an accepted offer's, or a cart
 * checkout's (review finding 13: the cart shows each hold's own end).
 *
 * The hold is persisted on the reserved listing (`listings.reserved_until`,
 * set by offer_accept_begin and purchase_begin); the expiry worker releases the
 * order once any of its parts' reservations lapse, so the earliest one is
 * the order's deadline. No readable value means no promise on the page —
 * never a date derived from when the order was created.
 */
export function reservationHoldEndsAt(listings: { reserved_until: string | null }[]): Date | null {
  let earliest: Date | null = null;
  for (const listing of listings) {
    if (!listing.reserved_until) continue;
    const at = new Date(listing.reserved_until);
    if (Number.isNaN(at.getTime())) continue;
    if (!earliest || at < earliest) earliest = at;
  }
  return earliest;
}

/**
 * A hold past its end is over (20261228100000), whether or not the expiry
 * jobs have given the part back yet. A reserved part with no readable end is
 * held.
 */
export function holdLapsed(listing: { status?: string | null; reserved_until?: string | null }, now = Date.now()): boolean {
  if (listing.status !== "reserved" || !listing.reserved_until) return false;
  return new Date(listing.reserved_until).getTime() < now;
}

/** Said when a hold past its time can't be given back yet: that buyer's payment
 *  is still settling, or someone else's request is giving it back now. */
export const STILL_HELD = "We're still checking whether an earlier buyer paid for this. Try again in a few minutes.";

/** A listing's state as a reader is told it: for sale again once the hold on
 *  it has run out. What is written to it is decided by the database, after
 *  `releaseLapsedHolds` (payments/reservation-expiry.ts). */
export function statusNow<S extends string | null | undefined>(
  listing: { status: S; reserved_until?: string | null },
  now = Date.now()
): S | "active" {
  return holdLapsed(listing, now) ? "active" : listing.status;
}

/**
 * What is left on the hold, as one whole figure for the page's readout:
 * whole hours while there is at least one, then whole minutes. Nothing once
 * it has ended (the page still says when it releases).
 */
export function holdLeft(endsAt: Date | null, now: number): { value: number; unit: "hours" | "hour" | "minutes" | "minute" } | null {
  if (!endsAt) return null;
  const ms = endsAt.getTime() - now;
  if (ms <= 0) return null;
  const hours = Math.floor(ms / 3_600_000);
  if (hours >= 1) return { value: hours, unit: hours === 1 ? "hour" : "hours" };
  const minutes = Math.max(1, Math.floor(ms / 60_000));
  return { value: minutes, unit: minutes === 1 ? "minute" : "minutes" };
}
