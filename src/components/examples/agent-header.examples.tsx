import { AgentHeader } from "@/components/commerce";

import type { Example, ExampleMeta } from "./types";

export default { title: "Buying and selling/AgentHeader", component: AgentHeader } satisfies ExampleMeta;

export const Default: Example = {
  name: "Working, two need you",
  render: () => <AgentHeader status="Handling offers on 3 listings · 2 need you" />,
};

export const Off: Example = {
  name: "Off",
  render: () => <AgentHeader status="Off · offers on your listings wait for you" />,
};
