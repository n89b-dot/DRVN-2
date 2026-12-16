import { StatusChip } from "@/components/commerce";
import type { OfferStatus, OrderStatus } from "@/lib/database.types";

import type { Example, ExampleMeta } from "./types";

export default { title: "Facts and states/StatusChip", component: StatusChip } satisfies ExampleMeta;

const ORDER_STATES: OrderStatus[] = [
  "pending",
  "requires_action",
  "paid",
  "shipped",
  "delivered",
  "completed",
  "cancelled",
  "payment_failed",
  "refunded",
  "disputed",
];

const OFFER_STATES: OfferStatus[] = ["open", "countered", "accepted", "declined", "withdrawn", "expired"];

export const Default: Example = {
  name: "Every order state",
  render: () => (
    <div className="flex flex-wrap items-center gap-2">
      {ORDER_STATES.map((status) => (
        <StatusChip key={status} status={status} />
      ))}
    </div>
  ),
};

export const Offers: Example = {
  name: "Every offer state",
  render: () => (
    <div className="flex flex-wrap items-center gap-2">
      {OFFER_STATES.map((status) => (
        <StatusChip key={status} status={status} />
      ))}
    </div>
  ),
};

export const Late: Example = {
  name: "Late: paid or on its way, past its date",
  render: () => <StatusChip status="shipped" late />,
};

export const OwnWords: Example = {
  name: "Own words: why a cart line can't be bought",
  render: () => (
    <div className="flex flex-wrap items-center gap-2">
      <StatusChip tone="danger">Already sold</StatusChip>
      <StatusChip tone="warn">Your checkout is holding this — finish paying to keep it</StatusChip>
      <StatusChip>Paused by the seller</StatusChip>
    </div>
  ),
};
