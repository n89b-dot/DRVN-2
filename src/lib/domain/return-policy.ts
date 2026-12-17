/**
 * Return/RMA policy constants (brief §27, migration 0055). Lib-level so both
 * the commerce feature and the shipping tracking layer share one source —
 * and importable by client code (the order sheet quotes the windows).
 *
 * These are applied ONCE, when a deadline is stamped onto a return row;
 * changing them later never changes an in-flight return.
 */

/** Buyer must ship an approved return within this window. */
export const RETURN_SHIP_DAYS = 7;

/** Seller inspection window once the return delivers; silence = the agreed
 *  refund proceeds. */
export const SELLER_INSPECT_HOURS = 48;

/** Statuses where the RMA is the live resolution path — these pause the
 *  original dispute's auto-refund clock (§28) and block a second RMA. Also
 *  private.order_has_active_return in the database. */
export const ACTIVE_RETURN_STATUSES = [
  "requested",
  "approved",
  "awaiting_shipment",
  "in_transit",
  "delivered",
  "received",
  "escalated",
] as const;

/** A return is under way: while it is, the dispute is settled by the
 *  return's own refund, and no refund offer can be made or accepted. */
export function returnUnderWay(status: string | null | undefined): boolean {
  return Boolean(status && (ACTIVE_RETURN_STATUSES as readonly string[]).includes(status));
}

/** Scans that show a parcel moving between the drop-off and the door. */
const MOVEMENT_SCANS = new Set(["in_transit", "out_for_delivery"]);

export type ReturnDeliveryVerdict =
  | { verified: true; deliveredAt: string; sellerRespondBy: string }
  | { verified: false };

/**
 * Whether a carrier's "delivered" for a return parcel is this return's part
 * coming back (Round 9). Timing alone is not proof: it counts only when the
 * parcel is tied to this return, by the tracker's own destination matching
 * where the return was authorized to go (by postcode, with nothing reported
 * contradicting it; a city alone never counts) or by travelling on a
 * label DRVN issued for it, AND the tracking shows movement after the return
 * was opened with the delivery not dated before that movement. Anything else
 * (no destination, another destination, a final scan alone, a parcel that
 * moved before the return existed, no opening time) goes to staff review,
 * and the seller can still confirm receipt by hand. When it counts, the
 * seller's inspection clock runs from `now`, when DRVN learned of it, never
 * from the carrier's older date: a late report can't leave the seller no time.
 */
export function returnDeliveryVerdict(input: {
  openedAt: string | null;
  deliveredAt: string | null;
  events: ReadonlyArray<{ state: string; occurredAt: string }>;
  now: Date;
  /** The tracker's destination against where the return was to go. */
  destination: "postcode" | "city" | "mismatch" | "missing";
  /** The parcel travels on a label DRVN issued for this return. */
  onDrvnLabel: boolean;
}): ReturnDeliveryVerdict {
  // A city alone never ties a parcel to a return: a same-named city
  // elsewhere would start the refund (Round 9).
  const tied = input.onDrvnLabel || input.destination === "postcode";
  if (!tied) return { verified: false };
  const opened = input.openedAt ? Date.parse(input.openedAt) : NaN;
  if (!Number.isFinite(opened)) return { verified: false };
  const movedAt = input.events
    .filter((event) => MOVEMENT_SCANS.has(event.state))
    .map((event) => Date.parse(event.occurredAt))
    .filter((time) => Number.isFinite(time) && time > opened);
  if (movedAt.length === 0) return { verified: false };
  const firstMove = Math.min(...movedAt);
  const carrierDelivered = input.deliveredAt ? Date.parse(input.deliveredAt) : NaN;
  if (Number.isFinite(carrierDelivered) && carrierDelivered < firstMove) return { verified: false };
  const nowIso = input.now.toISOString();
  return {
    verified: true,
    deliveredAt: Number.isFinite(carrierDelivered) ? new Date(carrierDelivered).toISOString() : nowIso,
    sellerRespondBy: new Date(input.now.getTime() + SELLER_INSPECT_HOURS * 3_600_000).toISOString(),
  };
}
