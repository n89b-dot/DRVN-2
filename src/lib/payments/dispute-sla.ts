import { refundOrder } from "./refunds";
import { unsettledRefundKeys } from "./unsettled-refunds";
import { AUTO_REFUND_AFTER_DAYS } from "@/features/commerce/disputes";
import { orderHasActiveReturn } from "@/features/commerce/returns";
import { createAdminClient } from "@/lib/supabase/admin";
import { reportError } from "@/lib/monitoring";
import { sendAdminAlert } from "@/lib/admin/alerts";

/**
 * The day-10 half of the dispute SLA (0021): disputes the seller has ignored
 * — escalated at day 4, still no refund offer outstanding — are refunded to
 * the buyer automatically through the one refund path, so transfer reversal
 * and fee reconciliation apply exactly as they would for an admin refund.
 *
 * Deliberately conservative about what "ignored" means: a live refund offer
 * (refund_offered_at set) is the seller engaging, so those wait for the
 * buyer; an offer the buyer is accepting right now (its amount set, its
 * time cleared by the claim), or any refund still on its way, is not
 * silence either; an admin who resolves the case moves the order out of
 * `disputed` and it never matches. Runs from the same worker pass as
 * transfers.
 */

type Admin = ReturnType<typeof createAdminClient>;

export type DisputeSlaSummary = { autoRefunded: number; failed: number; slaAlerts: number };

const SLA_DAYS = 4;

/**
 * Webhook alert for every dispute newly past the 4-day SLA — stamped in
 * `dispute_sla_alerted_at` (0022) so each case alerts exactly once, however
 * often the worker runs. Runs before the auto-refund sweep so day-4 noise
 * precedes day-10 consequences.
 */
async function alertNewSlaBreaches(admin: Admin): Promise<number> {
  const cutoff = new Date(Date.now() - SLA_DAYS * 86_400_000).toISOString();
  const { data: breached } = await admin
    .from("orders")
    .select("id, total_cents, dispute_category, disputed_at")
    .eq("status", "disputed")
    .is("dispute_sla_alerted_at", null)
    .lt("disputed_at", cutoff)
    .order("updated_at").limit(5).throwOnError();

  let sent = 0;
  for (const order of breached ?? []) {
    const ageDays = order.disputed_at
      ? Math.floor((Date.now() - new Date(order.disputed_at).getTime()) / 86_400_000)
      : SLA_DAYS;
    await sendAdminAlert({
      kind: "dispute_over_sla",
      title: `Dispute over SLA (${ageDays}d without resolution)`,
      detail: (order.dispute_category ?? "other").replaceAll("_", " "),
      orderId: order.id,
      amountCents: order.total_cents,
      // The outbox owns delivery and retry (0026); the dedup key makes a
      // crashed pass's re-enqueue collapse instead of duplicating.
      dedupKey: `dispute_over_sla:${order.id}`,
    });
    // Stamp AFTER the durable enqueue: delivery failures are now the
    // outbox's retries, not a silently lost alert.
    await admin
      .from("orders")
      .update({ dispute_sla_alerted_at: new Date().toISOString() })
      .eq("id", order.id);
    sent += 1;
  }
  return sent;
}

export async function processDisputeSla(admin: Admin): Promise<DisputeSlaSummary> {
  const cutoff = new Date(Date.now() - AUTO_REFUND_AFTER_DAYS * 86_400_000).toISOString();
  const summary: DisputeSlaSummary = {
    autoRefunded: 0,
    failed: 0,
    slaAlerts: await alertNewSlaBreaches(admin),
  };

  // Overdue cases with no live offer and no open bank dispute, by the one
  // rule the clocks use (dispute_sla_due, Round 9): a chargeback is the
  // bank's process, and Stripe refuses refunds on a disputed charge; one the
  // seller won blocks nothing, though the order keeps its dispute id.
  const { data: stale, error: staleError } = await admin.rpc("dispute_sla_due", { p_cutoff: cutoff, p_limit: 5 });
  if (staleError) throw staleError;

  for (const order of stale ?? []) {
    await admin.from("orders").update({ updated_at: new Date().toISOString() }).eq("id", order.id).throwOnError();
    // §28 (0055): an active RMA supersedes the dispute clock. Auto-refunding
    // while the returned part is physically in transit would refund-and-keep
    // by accident — the return's own deadlines govern until it resolves.
    if (await orderHasActiveReturn(admin, order.id)) {
      continue;
    }
    // A refund already on its way (an accepted offer the bank hasn't
    // confirmed, whose 48 hours may since have passed): refunding "the rest"
    // now would act on a balance that is about to change. Unknown reads as
    // on its way, like the checks around it.
    const unsettled = await unsettledRefundKeys(admin, order.id);
    if (unsettled === null) {
      reportError("[dispute-sla] unsettled refund check failed", { orderId: order.id });
      continue;
    }
    if (unsettled.length) continue;
    // An accepted offer (its amount kept, its time cleared) is not silence.
    // Its refund is reserved as it is claimed; one the card provider refused
    // is started again by the dispute clocks (claimed_refund_offers_due).
    if (order.refund_offer_cents != null) continue;
    // N6 (20261107210300): adding valid tracking is the seller's answer to a
    // not-received case, so it isn't silence. The case is with support.
    // Unknown reads as answered, like the return check above.
    if (order.dispute_category === "item_not_received") {
      const { data: tracked, error: trackedError } = await admin.rpc("order_has_valid_tracking", { p_order: order.id });
      if (trackedError) reportError("[dispute-sla] tracking check failed", { orderId: order.id, trackedError });
      if (trackedError || tracked) continue;
    }
    if (!order.disputed_at) continue;
    // The checks above skip what is plainly not due. The reservation checks
    // it all again under the order's lock (begin_dispute_sla_refund): a case
    // closed, resolved or answered since it was read is not refunded.
    const outcome = await refundOrder(admin, {
      orderId: order.id,
      reason: `Auto-refund: dispute unanswered for ${AUTO_REFUND_AFTER_DAYS} days (SLA)`,
      initiator: { kind: "dispute_sla" },
      resolveDispute: true,
      disputeSla: { disputedAt: order.disputed_at, afterDays: AUTO_REFUND_AFTER_DAYS },
    });
    if (outcome.ok) {
      summary.autoRefunded += 1;
    } else if (outcome.ineligible || outcome.pending || outcome.waiting) {
      // No longer due, or the card provider's refusals stopped automatic
      // attempts (nothing was reserved), or the refund is being confirmed
      // with the card provider and the resume worker finishes it, or a
      // refused refund is waiting out its gap.
      continue;
    } else {
      summary.failed += 1;
      // A refusal the card provider made is on the order's one recovery,
      // which told staff; this log is the operator trail for the sweep.
      reportError("[dispute-sla] auto-refund failed", { orderId: order.id, error: outcome.error });
      if (outcome.recorded) continue;
      await sendAdminAlert({
        kind: "dispute_auto_refund_failed",
        title: "SLA auto-refund failed",
        detail: outcome.error,
        orderId: order.id,
        dedupKey: `dispute_auto_refund_failed:${order.id}`,
      });
    }
  }
  return summary;
}
