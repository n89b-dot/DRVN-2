import { SkeletonLedger } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default {
  title: "Notes and loading/SkeletonLedger",
  component: SkeletonLedger,
  parameters: { layout: "fullscreen" },
} satisfies ExampleMeta;

export const Default: Example = {
  name: "Six rows",
  render: () => <SkeletonLedger />,
};

export const Short: Example = {
  name: "Two rows",
  render: () => <SkeletonLedger rows={2} />,
};
