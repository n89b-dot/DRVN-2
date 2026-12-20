import { QueueRow, StatusChip } from "@/components/commerce";
import { Button, RowList, TextLink } from "@/components/ui";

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

export const Controls: Example = {
  name: "Bookkeeping in the row (a case to claim): the title opens the record",
  render: () => (
    <RowList>
      <QueueRow
        href="#case-1"
        title="Recaro Pole Position seat"
        who="Report · Counterfeit · unclaimed"
        age="1 day"
        state={<StatusChip tone="warn">Unclaimed</StatusChip>}
        controls={<Button type="button">Claim</Button>}
        testId="case-row"
      />
    </RowList>
  ),
};

export const NamesAsLinks: Example = {
  name: "Who holds links (a dispute's two people): the title opens the record",
  render: () => (
    <RowList>
      <QueueRow
        href="#order-a1b2c3d4"
        title="KW V3 coilover kit"
        reference="a1b2c3d4"
        who={
          <>
            <TextLink href="#user-marisol">Marisol</TextLink> against <TextLink href="#user-tommy">Tommy</TextLink> · Not as described
          </>
        }
        money="$1,895.00"
        age="6 days"
        state={<StatusChip tone="danger">Over SLA</StatusChip>}
        titleOpens
      />
    </RowList>
  ),
};
