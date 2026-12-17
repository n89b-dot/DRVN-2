/**
 * A payment that went through, whether refunded since or not. The seller may
 * see where the part goes only once an order has one (20261220170000:
 * public.order_delivery_details checks the same three).
 */
export const PAID_PAYMENT_STATUSES = ["succeeded", "refunded", "partially_refunded"] as const;
