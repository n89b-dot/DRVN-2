import type { AdminAlert } from "@/lib/admin/alerts";

/** Every event the webhook carries, in words: each AdminAlert kind but the
 *  test. A new kind fails the type check until it is named here. */
const TRIGGER_WORDS: Record<Exclude<AdminAlert["kind"], "test">, string> = {
  dispute_over_sla: "dispute over SLA",
  dispute_escalated: "dispute escalated",
  dispute_auto_refund_failed: "auto-refund failed",
  accepted_refund_not_started: "accepted refund never started",
  recovery_case_opened: "recovery case opened",
  refund_attempts_stopped: "automatic refund stopped",
  transfer_stuck: "transfer stuck",
  return_delivery_unverified: "return delivery to check",
  media_cleanup_stuck: "upload cleanup stuck",
  copyright_notice: "copyright notice",
  order_email_provider: "email provider down",
  order_email_failed: "order email failed",
};
export const ALERT_TRIGGERS = Object.values(TRIGGER_WORDS);

/** Each background job in the words an operator would use for it. */
export const JOB_LABEL: Record<string, string> = {
  expiries: "Release expired holds",
  captures: "Confirm captured payments",
  transfers: "Pay out sellers",
  transferReconciliation: "Reconcile payouts",
  refunds: "Finish interrupted refunds",
  labelVoids: "Void unused shipping labels, register carrier tracking",
  returns: "Advance return timers",
  disputes: "Dispute deadlines and auto-refunds",
  payoutDeadlines: "Payout setup deadline (14 days)",
  orderEmails: "Order emails",
  alerts: "Deliver admin alerts",
  receipts: "Send guest receipts",
  analytics: "Purchase analytics",
  search: "Search index",
  deletions: "Account deletions and exports",
  savedSearches: "Saved-search and followed-seller notices",
  savedSearchDigests: "Saved-search email digests",
  media: "Clean up unused uploads",
  deliveryAutoConfirm: "Auto-confirm untracked deliveries",
  agent: "Selling agent",
  ledgerReconciliation: "Reconcile the money ledger",
  listingImports: "Listing imports",
};
