import { OrderNext, StatusChip, orderSteps } from "@/components/commerce";
import { Button } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Buying and selling/OrderNext", component: OrderNext } satisfies ExampleMeta;

export const Default: Example = {
  name: "Your move, with a deadline (the seller, to dispatch)",
  render: () => (
    <OrderNext
      label={<StatusChip status="paid" />}
      when={{ value: 2, digits: 2, unit: "days", label: "left to dispatch, in business days" }}
      actions={
        <>
          <Button variant="live">Mark dispatched</Button>
          <Button>Message the buyer</Button>
        </>
      }
      steps={orderSteps("paid")}
    >
      <strong>Dispatch it</strong> by Thursday 18 December
    </OrderNext>
  ),
};

export const Waiting: Example = {
  name: "Waiting on the other side (the buyer, on its way)",
  render: () => (
    <OrderNext
      label={<StatusChip status="shipped" />}
      when={{ value: 6, digits: 2, unit: "days", label: "until the latest delivery date" }}
      actions={<Button variant="live">Mark as received</Button>}
      steps={orderSteps("shipped")}
    >
      <strong>On its way.</strong> Confirm when it arrives
    </OrderNext>
  ),
};

export const Stopped: Example = {
  name: "Stopped: refunded, no action and no deadline",
  render: () => (
    <OrderNext
      label={<StatusChip status="refunded" />}
      steps={orderSteps("refunded", { progressStatus: "delivered" })}
      note="Banks usually show it within 5 to 10 business days."
    >
      <strong>Refunded.</strong> $152.00 was sent back on Tue 16 December
    </OrderNext>
  ),
};

export const Collection: Example = {
  name: "Collected in person, with a long late order",
  render: () => (
    <OrderNext
      label={<StatusChip status="paid" late />}
      when={{ value: 29, digits: 2, unit: "days", label: "left to report it never arrived" }}
      actions={<Button variant="live">Report it never arrived</Button>}
      steps={orderSteps("paid", { collection: true })}
    >
      <strong>It&apos;s late.</strong> It should have been ready by Friday 12 December
    </OrderNext>
  ),
};

export const BodyFirst: Example = {
  name: "The black move in the body (a pickup pass), before the grey buttons",
  render: () => (
    <OrderNext
      label={<StatusChip status="paid" late />}
      when={{ value: 28, digits: 2, unit: "days", label: "left to report it never arrived" }}
      bodyFirst
      body={<Button variant="live">Show pickup pass</Button>}
      actions={
        <>
          <Button>Report it never arrived</Button>
          <Button>Message the seller</Button>
        </>
      }
      steps={orderSteps("paid", { collection: true })}
    >
      <strong>Show your Pickup Pass</strong> at handoff
    </OrderNext>
  ),
};
