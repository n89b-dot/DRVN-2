import { Foot } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Page frame/Foot", component: Foot } satisfies ExampleMeta;

export const Default: Example = {
  name: "Both ends: what DRVN is, and the way back",
  render: () => <Foot left="DRVN — used parts from modified cars" right="← Back to the marketplace" />,
};

export const LeftOnly: Example = {
  name: "Left end only",
  render: () => <Foot left="DRVN — used parts from modified cars" />,
};
