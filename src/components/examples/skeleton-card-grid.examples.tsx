import { SkeletonCardGrid } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default {
  title: "Notes and loading/SkeletonCardGrid",
  component: SkeletonCardGrid,
  parameters: { layout: "fullscreen" },
} satisfies ExampleMeta;

export const Default: Example = {
  name: "Six cards",
  render: () => <SkeletonCardGrid label="Loading parts" />,
};

export const Few: Example = {
  name: "Three cards",
  render: () => <SkeletonCardGrid label="Loading saved parts" cards={3} />,
};

export const WithHead: Example = {
  name: "A whole page loading: title lines, then the cards",
  render: () => <SkeletonCardGrid label="Loading parts" cards={4} head />,
};
