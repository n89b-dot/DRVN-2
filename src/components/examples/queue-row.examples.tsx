import { QueueRow, StatusChip } from "@/components/commerce";
import { RowList } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Facts and states/QueueRow", component: QueueRow } satisfies ExampleMeta;

export const Default: Example = {
  name: "Disputes waiting, oldest first",
  render: () => (
    <RowList>
      <QueueRow
        href="#order-a1b2c3d4"
        title="KW V3 coilover kit"
        reference="a1b2c3d4"
        who="Marisol against Tommy · Not as described"
        quote="The left strut is bent and the box was open when it came."
        money="$1,895.00"
        age="6 days"
        state={<StatusChip tone="danger">Over SLA</StatusChip>}
      />
      <QueueRow
        href="#order-e5f6a7b8"
        title="034 Motorsport downpipe"
        reference="e5f6a7b8"
        who="Kaito against Marisol · Not received"
        money="$450.00"
        age="2 days"
        state={<StatusChip tone="warn">Funds held</StatusChip>}
      />
    </RowList>
  ),
};

export const Bare: Example = {
  name: "Only the thing and who: nothing at stake yet",
  render: () => (
    <RowList>
      <QueueRow href="#report-1" title="Recaro Pole Position seat" who="Reported by Kaito · Counterfeit" testId="report-row" />
    </RowList>
  ),
};
