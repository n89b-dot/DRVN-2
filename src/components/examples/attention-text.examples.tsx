import { AttentionText } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Page frame/AttentionText", component: AttentionText } satisfies ExampleMeta;

export const Default: Example = {
  name: "Words inside a summary line",
  render: () => (
    <p>
      4 offers this month · <AttentionText>2 received open</AttentionText>
    </p>
  ),
};

export const Orders: Example = {
  name: "An order waiting to ship",
  render: () => (
    <p>
      3 orders sold · <AttentionText>1 waiting to ship</AttentionText> · 2 delivered
    </p>
  ),
};
