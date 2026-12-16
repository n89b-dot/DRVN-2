import { FilterCount, FilterGroup, FilterLink } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Moving around/FilterCount", component: FilterCount } satisfies ExampleMeta;

export const Default: Example = {
  name: "A zero that shows, a waiting count, an unknown count",
  render: () => (
    <FilterGroup label="Status">
      <FilterLink href="?" selected>
        All <FilterCount className="ml-1">0</FilterCount>
      </FilterLink>
      <FilterLink href="?q=reports">
        Reports
        <FilterCount live role="img" aria-label="3 waiting">
          3
        </FilterCount>
      </FilterLink>
      <FilterLink href="?q=cases">
        Cases
        <FilterCount live role="img" aria-label="Count unavailable">
          ?
        </FilterCount>
      </FilterLink>
    </FilterGroup>
  ),
};
