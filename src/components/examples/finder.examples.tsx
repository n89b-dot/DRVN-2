import { FilterLink, Finder, FinderClear, FinderLabel } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

/**
 * A Finder is a GET form. Here it searches this docs page (`/docs/components`)
 * so pressing Enter only adds `?q=` to this address; in the app it is the
 * page's own address (`/saved`, `/messages`).
 */
export default { title: "Moving around/Finder", component: Finder } satisfies ExampleMeta;

const ACTION = "/docs/components";

export const Default: Example = {
  name: "Empty: the search line only",
  render: () => <Finder action={ACTION} inputLabel="Search saved parts" placeholder="Search saved parts" />,
};

export const WithRefine: Example = {
  name: "Searching, with a sort row under it and a way to clear",
  render: () => (
    <Finder
      action={ACTION}
      inputLabel="Search saved parts"
      defaultValue="te37"
      hidden={{ tab: "saved", sort: "price" }}
      refine={
        <>
          <FinderLabel>Sort</FinderLabel>
          <FilterLink href="#newest">Newest</FilterLink>
          <FilterLink href="#price" selected>
            Price ↑
          </FilterLink>
          <FinderClear href="#saved" />
        </>
      }
    />
  ),
};

export const ClearBeside: Example = {
  name: "Clear beside the field, with filters that carry a count",
  render: () => (
    <Finder
      action={ACTION}
      inputLabel="Search people, parts and messages"
      placeholder="Search people, parts, messages"
      defaultValue="Golf R exhaust"
      clearHref="#messages"
      refine={
        <>
          <FilterLink href="#all" selected>
            All
          </FilterLink>
          <FilterLink href="#unread" count={2} live>
            Unread
          </FilterLink>
          <FilterLink href="#buying">Buying</FilterLink>
          <FilterLink href="#selling">Selling</FilterLink>
        </>
      }
    />
  ),
};
