import type { createAdminClient } from "@/lib/supabase/admin";
import { reportError } from "@/lib/monitoring";

/** Refund operations whose money has not yet landed on the order. */
export const UNSETTLED_REFUND_STATUSES = [
  "requested",
  "provider_pending",
  "provider_succeeded",
  "effects_pending",
  "recovery_required",
] as const;

/**
 * The request keys of this order's refunds that are still on their way
 * (null when the read fails). An accepted offer whose refund the card
 * provider has not confirmed leaves the order in dispute with that refund
 * unsettled; a second refund started meanwhile (a different offer accepted,
 * or the day-10 sweep) would go on top of it, and the buyer would be paid
 * both.
 */
export async function unsettledRefundKeys(
  admin: ReturnType<typeof createAdminClient>,
  orderId: string
): Promise<(string | null)[] | null> {
  // rows-bounded: one order's refunds still on their way, a handful at most.
  const { data, error } = await admin
    .from("refund_operations")
    .select("request_key")
    .eq("order_id", orderId)
    .in("status", [...UNSETTLED_REFUND_STATUSES]);
  if (error || !data) {
    reportError("[refunds] unsettled refund lookup failed", { orderId, error });
    return null;
  }
  return data.map((row) => row.request_key);
}
