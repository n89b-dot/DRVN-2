import { SkeletonPage } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default {
  title: "Notes and loading/SkeletonPage",
  component: SkeletonPage,
  parameters: { layout: "fullscreen" },
} satisfies ExampleMeta;

export const Default: Example = {
  name: "Named for the page",
  render: () => <SkeletonPage label="Loading orders" />,
};

export const Short: Example = {
  name: "Two rows",
  render: () => <SkeletonPage label="Loading messages" rows={2} />,
};
