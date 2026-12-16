import { Block, SummaryLine } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Facts and states/SummaryLine", component: SummaryLine } satisfies ExampleMeta;

export const Default: Example = {
  name: "A cart's sum",
  render: () => (
    <Block className="max-w-[400px]">
      <SummaryLine label="Parts" value="$1,895.00" />
      <SummaryLine label="Shipping" value="Free" />
      <SummaryLine total label="You pay" value="$1,895.00" />
    </Block>
  ),
};
