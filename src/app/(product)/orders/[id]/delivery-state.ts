/**
 * What the order page says under Delivery (round 9, finding 7). The buyer's
 * name, address and phone come from `order_delivery_details`, which gives
 * them to the seller only once the order is paid, so the page says which of
 * these it is rather than "No address recorded" for all of them.
 */

import { PAID_PAYMENT_STATUSES } from "@/lib/paid-payments";

export type DeliveryAddress = {
  name: string | null;
  line1: string | null;
  line2: string | null;
  city: string | null;
  state: string | null;
  postcode: string | null;
  country: string | null;
  phone: string | null;
};

export type DeliveryState =
  | { kind: "collection" }
  | { kind: "address"; address: DeliveryAddress }
  | { kind: "after_payment" }
  | { kind: "unread" }
  | { kind: "none" };


export function deliveryState(input: {
  isCollection: boolean;
  isSeller: boolean;
  paymentStatus: string | null;
  rows: DeliveryAddress[] | null;
  failed: boolean;
}): DeliveryState {
  if (input.isCollection) return { kind: "collection" };
  if (input.failed) return { kind: "unread" };
  const address = input.rows?.[0];
  if (address?.line1) return { kind: "address", address };
  const paid = (PAID_PAYMENT_STATUSES as readonly string[]).includes(input.paymentStatus ?? "");
  if (input.isSeller && !paid) return { kind: "after_payment" };
  return { kind: "none" };
}
