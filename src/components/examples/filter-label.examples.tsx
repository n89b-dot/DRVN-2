import { ActiveFilterChip, FilterLabel } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Moving around/FilterLabel", component: FilterLabel } satisfies ExampleMeta;

export const Default: Example = {
  name: "At the start of the applied filters",
  render: () => (
    <div className="flex flex-wrap items-center gap-2">
      <FilterLabel>Filtered by</FilterLabel>
      <ActiveFilterChip href="?" label="Clear condition filter">
        Used
      </ActiveFilterChip>
    </div>
  ),
};
