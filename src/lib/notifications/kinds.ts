import { prefKeyForKind, type NotificationPrefKey } from "@/lib/notification-prefs";

/**
 * The notification-domain registry (brief §D): every kind DRVN raises, its
 * section, its governing preference and where it originates. The DB triggers
 * (0009 onward) remain the writers for reactive kinds; app-delivered kinds
 * (worker alerts) go through deliver.ts. Docs derive from this table — adding
 * a kind here is the one registration step.
 */

export type NotificationSection = "engagement" | "marketplace";

export type NotificationKind = {
  kind: string;
  section: NotificationSection;
  /** Governing preference (null = always shown). */
  pref: NotificationPrefKey | null;
  /** Who writes it: a database trigger, or app code via deliver(). */
  source: "trigger" | "app";
  description: string;
};

export const NOTIFICATION_KINDS: NotificationKind[] = [
  { kind: "follow", section: "engagement", pref: "profile_follows", source: "trigger", description: "Someone followed your profile." },
  { kind: "save", section: "engagement", pref: "car_engagement", source: "trigger", description: "Someone saved your car or profile." },
  { kind: "review", section: "engagement", pref: "reviews", source: "trigger", description: "A review after a completed trade." },
  { kind: "like", section: "engagement", pref: "car_engagement", source: "trigger", description: "Someone liked your car: \"{name} liked your car\", opening its page. Once a day per member and car; never a private car or across a block (notify_on_like, 20261216110000)." },
  { kind: "listing_save", section: "marketplace", pref: "listing_saves", source: "trigger", description: "Someone saved your listing." },
  { kind: "listing_like", section: "marketplace", pref: "listing_saves", source: "trigger", description: "Someone liked your part: \"{name} liked your part\", opening the part. Once a day per member and part; never across a block (notify_on_like, 20261216110000)." },
  { kind: "question", section: "marketplace", pref: "questions", source: "trigger", description: "A question on one of your parts." },
  { kind: "offer_new", section: "marketplace", pref: "offers_sales", source: "trigger", description: "A new offer on your listing." },
  { kind: "offer_countered", section: "marketplace", pref: "offers_sales", source: "trigger", description: "The seller countered your offer — opens the offer." },
  { kind: "offer_declined", section: "marketplace", pref: "offers_sales", source: "trigger", description: "The seller declined your offer — opens the offer." },
  { kind: "offer_accepted", section: "marketplace", pref: "offers_sales", source: "app", description: "The seller accepted your offer — opens checkout (offer-actions.ts; the trigger no longer writes a second one)." },
  { kind: "offer_counter_accepted", section: "marketplace", pref: "offers_sales", source: "trigger", description: "The buyer accepted your counter — opens the order." },
  { kind: "offer_withdrawn", section: "marketplace", pref: "offers_sales", source: "trigger", description: "An offer was withdrawn." },
  { kind: "offer_countered_back", section: "marketplace", pref: "offers_sales", source: "trigger", description: "The buyer countered your counter — opens the offer (negotiation v2, 20261017160000)." },
  { kind: "offer_expired", section: "marketplace", pref: "offers_sales", source: "trigger", description: "A turn ran out and the offer expired — sent to both sides (20261017160000)." },
  { kind: "offer_agent_recommends_accept", section: "marketplace", pref: "offers_sales", source: "trigger", description: "Your agent needs your answer: as seller, an offer reached your target or the buyer's final offer clears your minimum; as buyer, the seller's counter is over your max — opens the offer (A3a/A3b, 20261022100000–110000)." },
  { kind: "offer_agent_deal_reached", section: "marketplace", pref: "offers_sales", source: "trigger", description: "A deal your agent reached: as seller, the buyer accepted its counter (opens the offer, where Cancel before checkout lives); as buyer, it accepted the seller's counter within your max (opens checkout) (A3a/A3b)." },
  { kind: "offer_agent_out_of_rounds", section: "marketplace", pref: "offers_sales", source: "trigger", description: "Out of rounds, with the gap: as seller, the buyer has no offers left and is below your minimum; as buyer, the seller's counter is over your max (A3a/A3b)." },
  { kind: "order_sold", section: "marketplace", pref: "offers_sales", source: "trigger", description: "Your part sold." },
  { kind: "order_paid", section: "marketplace", pref: "offers_sales", source: "trigger", description: "Payment confirmed on an order." },
  { kind: "order_shipped", section: "marketplace", pref: "order_updates", source: "trigger", description: "Your order shipped." },
  { kind: "order_delivered", section: "marketplace", pref: "order_updates", source: "trigger", description: "Delivery confirmed." },
  { kind: "order_disputed", section: "marketplace", pref: "order_updates", source: "trigger", description: "A dispute opened on an order." },
  { kind: "order_partially_refunded", section: "marketplace", pref: "order_updates", source: "trigger", description: "Part of an order was refunded, with the amount: to the buyer and the seller (20261111090000). The email is always sent." },
  { kind: "returned_part_draft", section: "marketplace", pref: null, source: "trigger", description: "A returned, refunded part is the seller's again, as a draft: once per return, opening the part, or their drafts when there are several (complete_return, 20261228110000)." },
  { kind: "dispatch_reminder", section: "marketplace", pref: null, source: "trigger", description: "A paid order is due to be dispatched within a day: once per order, to the seller (database job, 20261111090000)." },
  { kind: "payout_setup_reminder", section: "marketplace", pref: null, source: "trigger", description: "Payouts are not set up and a sale is waiting: one a day on days 3, 7 and 12 (database job, 20261111090000)." },
  { kind: "receipt_due", section: "marketplace", pref: null, source: "trigger", description: "Your untracked order will be marked delivered in a few days unless you confirm receipt or report a problem (database job, 20261006100100; only when the owner turns auto-confirm on). Never muted: it is the buyer's notice." },
  { kind: "receipt_auto_confirmed", section: "marketplace", pref: null, source: "trigger", description: "No problem was reported in time, so your order was marked delivered (database job, 20261006100100)." },
  { kind: "dispute_resolved", section: "marketplace", pref: "order_updates", source: "trigger", description: "A dispute was resolved." },
  { kind: "dispute_escalated", section: "marketplace", pref: "order_updates", source: "trigger", description: "A dispute was escalated to support." },
  { kind: "report_reviewed", section: "engagement", pref: null, source: "app", description: "A report you filed was reviewed (marketplace section for listing/user reports)." },
  { kind: "account_suspended", section: "marketplace", pref: null, source: "app", description: "Your account was suspended, with the reason. Listing a part, messaging, questions and offers are blocked." },
  { kind: "account_restored", section: "marketplace", pref: null, source: "app", description: "Your suspension was lifted." },
  { kind: "password_changed", section: "marketplace", pref: null, source: "app", description: "Your password was changed from Settings (readiness 53). Always sent: Supabase Auth's own password-changed email is off unless the project turns it on. Never muted." },
  { kind: "saved_search", section: "marketplace", pref: "saved_searches", source: "app", description: "New inventory matching a saved search with alerts on." },
  { kind: "followed_seller_listing", section: "marketplace", pref: "followed_sellers", source: "trigger", description: "A seller you follow listed parts: one notice per seller per run of the half-hourly job, with the count, opening the part or the seller's store (database function deliver_followed_seller_notices, called by /api/jobs/saved-searches; 20261208150000)." },
  { kind: "copyright_takedown", section: "marketplace", pref: null, source: "app", description: "Your listing or photos were removed after a copyright notice, with the admin's note and how to dispute it (R69-dmca, 20261107231002). Never muted." },
  { kind: "policy_updated", section: "marketplace", pref: null, source: "trigger", description: "DRVN's Terms or Privacy Policy changed materially: the in-app announcement both pages promise, linking to what changed (announce_policy_update, 20261107231003). Never muted." },
];

/** Sanity: the registry's pref mapping and prefKeyForKind must agree. */
export function kindRegistryConsistent(): { kind: string; expected: string | null; got: string | null }[] {
  return NOTIFICATION_KINDS.map((entry) => ({
    kind: entry.kind,
    expected: entry.pref,
    got: prefKeyForKind(entry.kind),
  })).filter((row) => row.expected !== row.got);
}
