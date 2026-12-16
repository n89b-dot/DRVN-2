import { FilterLink, Finder, FinderLabel } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Moving around/FinderLabel", component: FinderLabel } satisfies ExampleMeta;

export const Default: Example = {
  name: "Introducing the sort row inside a Finder",
  render: () => (
    <Finder
      action="/docs/components"
      inputLabel="Search sellers you follow"
      placeholder="Search sellers you follow"
      refine={
        <>
          <FinderLabel>Sort</FinderLabel>
          <FilterLink href="#recent" selected>
            Recently active
          </FilterLink>
          <FilterLink href="#name">Name</FilterLink>
        </>
      }
    />
  ),
};
