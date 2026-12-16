import { FilterLink, Finder, FinderClear, FinderLabel } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Moving around/FinderClear", component: FinderClear } satisfies ExampleMeta;

export const Default: Example = {
  name: "At the end of the refine row while a search is on",
  render: () => (
    <Finder
      action="/docs/components"
      inputLabel="Search saved parts"
      defaultValue="recaro"
      refine={
        <>
          <FinderLabel>Sort</FinderLabel>
          <FilterLink href="#newest" selected>
            Newest
          </FilterLink>
          <FilterLink href="#price">Price ↑</FilterLink>
          <FinderClear href="#saved" />
        </>
      }
    />
  ),
};

export const OwnWords: Example = {
  name: "With its own words",
  render: () => <FinderClear href="#orders">Show every order</FinderClear>,
};
