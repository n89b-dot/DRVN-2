import { OrderPipeline } from "@/components/commerce";
import type { OrderStatus } from "@/lib/database.types";

import type { Example, ExampleMeta } from "./types";

export default { title: "Buying and selling/OrderPipeline", component: OrderPipeline } satisfies ExampleMeta;

/** Every order state the pipeline knows, in lifecycle order. */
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

export const Default: Example = {
  name: "Every order state",
  render: () => (
    <div className="grid gap-3">
      {ORDER_STATES.map((status) => (
        <div key={status} className="flex items-center gap-4">
          <span className="w-[136px]">{status.replace(/_/g, " ")}</span>
          <OrderPipeline status={status} />
        </div>
      ))}
    </div>
  ),
};

export const AfterDispatch: Example = {
  name: "Disputed and refunded after delivery",
  render: () => (
    <div className="grid gap-3">
      <OrderPipeline status="disputed" progressStatus="delivered" />
      <OrderPipeline status="refunded" progressStatus="shipped" />
    </div>
  ),
};
