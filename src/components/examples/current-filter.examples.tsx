import { CurrentFilter, FilterGroup, FilterLink } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Moving around/CurrentFilter", component: CurrentFilter } satisfies ExampleMeta;

export const Default: Example = {
  name: "A status reached from elsewhere, at the end of the row",
  render: () => (
    <FilterGroup label="Orders">
      <FilterLink href="?">All</FilterLink>
      <FilterLink href="?state=open">Open</FilterLink>
      <CurrentFilter>refund requested</CurrentFilter>
    </FilterGroup>
  ),
};
