import { CategoryShape, FilterGroup, FilterLink } from "@/components/ui";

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

export const Unavailable: Example = {
  name: "Nothing behind it: dimmed, can be reached, does nothing",
  render: () => (
    <FilterGroup label="Kind">
      <FilterLink href="#engine">Engine</FilterLink>
      <FilterLink href="#interior" unavailable>
        Interior
      </FilterLink>
    </FilterGroup>
  ),
};

const TILES = [
  ["performance", "Performance"],
  ["engine", "Engine"],
  ["exterior-body", "Exterior & Body"],
  ["interior-lighting", "Interior & Lighting"],
  ["brakes-suspension", "Brakes & Suspension"],
  ["wheels-tires", "Wheels & Tires"],
] as const;

export const Tiles: Example = {
  name: "Category tiles: All parts across the row, then the six shapes",
  render: () => (
    <div className="max-w-[280px]">
      <FilterGroup as="nav" ariaLabel="Browse by category" tiles>
        <FilterLink href="#all">All parts</FilterLink>
        {TILES.map(([slug, name]) => (
          <FilterLink key={slug} href={`#${slug}`} tile selected={slug === "engine"}>
            <CategoryShape category={slug} />
            {name}
          </FilterLink>
        ))}
      </FilterGroup>
    </div>
  ),
};
