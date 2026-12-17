import { SkeletonTable } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default {
  title: "Notes and loading/SkeletonTable",
  component: SkeletonTable,
  parameters: { layout: "fullscreen" },
} satisfies ExampleMeta;

export const Default: Example = {
  name: "Six rows",
  render: () => <SkeletonTable label="Loading the console" />,
};

export const Short: Example = {
  name: "Two rows",
  render: () => <SkeletonTable rows={2} />,
};
