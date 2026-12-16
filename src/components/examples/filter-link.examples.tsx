import { FilterGroup, FilterLink } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Moving around/FilterLink", component: FilterLink } satisfies ExampleMeta;

export const Default: Example = {
  name: "Selected and not: the choice is in the address",
  render: () => (
    <FilterGroup label="Sort">
      <FilterLink href="#newest" selected>
        Newest
      </FilterLink>
      <FilterLink href="#price">Price ↑</FilterLink>
    </FilterGroup>
  ),
};

export const WithCount: Example = {
  name: "With a count, plain and live",
  render: () => (
    <FilterGroup label="Show">
      <FilterLink href="#all" selected>
        All
      </FilterLink>
      <FilterLink href="#unread" count={3} live>
        Unread
      </FilterLink>
      <FilterLink href="#offers" count={2}>
        Offers
      </FilterLink>
    </FilterGroup>
  ),
};
