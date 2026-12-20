import type { Tables } from "./database.generated";

/**
 * Who reads each orders column straight off the row (20261220170000).
 *
 * - `parties`: the buyer, the seller and staff, under the row rules.
 * - `delivery`: the buyer's name, address and phone, and checkout's copy of
 *   them. No member reads these off the row; `order_delivery_details` returns
 *   them to the buyer and staff always, and to the seller once the order is
 *   paid. Server code with the service role still reads them.
 *
 * Every column is named here, so a new one fails the type check until it is
 * placed; a test checks this against the database's grants.
 */
export const ORDER_COLUMN_READERS = {
  id: "parties",
  buyer_id: "parties",
  seller_id: "parties",
  status: "parties",
  subtotal_cents: "parties",
  platform_fee_cents: "parties",
  total_cents: "parties",
  currency: "parties",
  created_at: "parties",
  updated_at: "parties",
  shipping_cents: "parties",
  is_collection: "parties",
  carrier: "parties",
  tracking_number: "parties",
  shipped_at: "parties",
  delivered_at: "parties",
  completed_at: "parties",
  cancelled_at: "parties",
  cancel_reason: "parties",
  buyer_label: "parties",
  seller_label: "parties",
  dispute_category: "parties",
  dispute_reason: "parties",
  disputed_at: "parties",
  disputed_by: "parties",
  dispute_resolved_at: "parties",
  pre_dispute_status: "parties",
  refund_offer_cents: "parties",
  refund_offered_at: "parties",
  transfer_reference: "parties",
  transferred_at: "parties",
  refunded_cents: "parties",
  platform_fee_refunded_cents: "parties",
  refunded_at: "parties",
  dispute_escalated_at: "parties",
  dispute_sla_alerted_at: "parties",
  dispute_escalated_by: "parties",
  dispute_outcome: "parties",
  origin_offer_id: "parties",
  correlation_id: "parties",
  shipping_quote: "parties",
  pickup_ready_at: "parties",
  analytics_consent_version: "parties",
  stripe_dispute_id: "parties",
  seller_cancellation_relisted_at: "parties",
  dispatch_by: "parties",
  deliver_by: "parties",
  available_by: "parties",
  delivery_estimate_source: "parties",
  dispute_respond_by: "parties",
  dispute_escalate_until: "parties",
  refund_offer_expires_at: "parties",
  refund_cause: "parties",
  ship_name: "delivery",
  ship_line1: "delivery",
  ship_line2: "delivery",
  ship_city: "delivery",
  ship_postcode: "delivery",
  ship_country: "delivery",
  ship_phone: "delivery",
  ship_state: "delivery",
  accepted_checkout_shipping: "delivery",
} as const satisfies Record<keyof Tables<"orders">, "parties" | "delivery">;

/** Every orders column a party to it may select: the whole row but delivery. */
export const ORDER_PARTY_SELECT =
  "id, buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency, created_at, updated_at, shipping_cents, is_collection, carrier, tracking_number, shipped_at, delivered_at, completed_at, cancelled_at, cancel_reason, buyer_label, seller_label, dispute_category, dispute_reason, disputed_at, disputed_by, dispute_resolved_at, pre_dispute_status, refund_offer_cents, refund_offered_at, transfer_reference, transferred_at, refunded_cents, platform_fee_refunded_cents, refunded_at, dispute_escalated_at, dispute_sla_alerted_at, dispute_escalated_by, dispute_outcome, origin_offer_id, correlation_id, shipping_quote, pickup_ready_at, analytics_consent_version, stripe_dispute_id, seller_cancellation_relisted_at, dispatch_by, deliver_by, available_by, delivery_estimate_source, dispute_respond_by, dispute_escalate_until, refund_offer_expires_at, refund_cause" as const;
