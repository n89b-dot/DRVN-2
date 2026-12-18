/**
 * Review finding 3: a payment that arrived after its checkout had ended.
 * The order keeps its ended status (nothing is dispatched or paid out); the
 * payment is returned to the buyer. Whether it has been returned is read
 * from the money, every time: the recorded cause alone says only why
 * (a refund the provider later fails takes its cents back off the order).
 */
export function lateCaptureState(order: {
  refund_cause: string | null;
  refunded_cents: number | null;
  total_cents: number;
}): "pending" | "refunded" | null {
  if (order.refund_cause !== "late_capture") return null;
  return (order.refunded_cents ?? 0) >= order.total_cents ? "refunded" : "pending";
}
