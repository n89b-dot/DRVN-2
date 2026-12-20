import { StatusChip } from "@/components/commerce";
import { Button, SettingGroup, SettingRow } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Moving around/SettingRow", component: SettingRow } satisfies ExampleMeta;

export const Default: Example = {
  name: "A group: each row says what it is set to now; the open one is grey",
  render: () => (
    <div className="max-w-[384px]">
      <SettingGroup label="Account">
        <SettingRow title="Sign-in" value="you@example.com · password set" href="#sign-in" current />
        <SettingRow title="Handle" value="@apexdriver — can't be changed" />
      </SettingGroup>
    </div>
  ),
};

export const Long: Example = {
  name: "A long value wraps under its name",
  render: () => (
    <div className="max-w-[320px]">
      <SettingGroup label="Selling">
        <SettingRow title="Shipping from" value="Rancho Santa Margarita, CA 92688 · 2 days to dispatch" href="#shipping" />
        <SettingRow title="Lowest offer, by default" value="80% of the asking price" href="#offers" />
      </SettingGroup>
    </div>
  ),
};

export const Control: Example = {
  name: "A control at the right: a button, a figure, a state's word after its dot",
  render: () => (
    <div className="max-w-[640px]">
      <SettingGroup label="Alerts">
        <SettingRow title="Delivery check" value="Posts a harmless test message down the webhook." control={<Button type="button">Send test alert</Button>} />
        <SettingRow title="Dispute SLA" value="Days of seller silence before a dispute is flagged." control={<b>4 days</b>} />
        <SettingRow title="Order emails" value="Last ran 2 min ago · last attempt failed 1 h ago." control={<StatusChip tone="warn">Retrying</StatusChip>} />
      </SettingGroup>
    </div>
  ),
};
