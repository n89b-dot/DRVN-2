import { SkeletonRows } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Notes and loading/SkeletonRows", component: SkeletonRows } satisfies ExampleMeta;

export const Default: Example = {
  name: "Four rows",
  render: () => <SkeletonRows />,
};

export const One: Example = {
  name: "One row",
  render: () => <SkeletonRows rows={1} />,
};
