import { SkeletonPdp } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default {
  title: "Notes and loading/SkeletonPdp",
  component: SkeletonPdp,
  parameters: { layout: "fullscreen" },
} satisfies ExampleMeta;

export const Default: Example = {
  name: "A part's page loading",
  render: () => <SkeletonPdp />,
};
