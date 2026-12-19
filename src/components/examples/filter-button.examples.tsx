"use client";

import { useState } from "react";

import { FilterButton, FilterGroup } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Moving around/FilterButton", component: FilterButton } satisfies ExampleMeta;

function Toggles() {
  const [fits, setFits] = useState(true);
  const [shipping, setShipping] = useState(false);
  return (
    <FilterGroup label="Refine">
      <FilterButton pressed={fits} onClick={() => setFits(!fits)}>
        For my cars
      </FilterButton>
      <FilterButton pressed={shipping} onClick={() => setShipping(!shipping)}>
        Free shipping
      </FilterButton>
    </FilterGroup>
  );
}

export const Default: Example = {
  name: "Toggles held on the page: press to switch",
  render: () => <Toggles />,
};

export const WithCount: Example = {
  name: "Pressed, with a live count",
  render: () => (
    <FilterGroup label="Offers">
      <FilterButton pressed count={2} live>
        Waiting on you
      </FilterButton>
      <FilterButton>Waiting on them</FilterButton>
    </FilterGroup>
  ),
};

export const Opens: Example = {
  name: "Opens a sheet; shows its filter is set",
  render: () => (
    <FilterGroup label="Browse">
      <FilterButton selected aria-haspopup="dialog">
        Categories
      </FilterButton>
    </FilterGroup>
  ),
};

export const Unavailable: Example = {
  name: "Nothing behind it: dimmed, can be reached, does nothing",
  render: () => (
    <FilterGroup label="Kind">
      <FilterButton>Engine</FilterButton>
      <FilterButton unavailable>Interior</FilterButton>
    </FilterGroup>
  ),
};

export const Clear: Example = {
  name: "Clear: names what is chosen and ends in a × that lets it go",
  render: () => (
    <FilterGroup label="Browse">
      <FilterButton selected clear={{ href: "#all-parts", label: "Show all parts" }} aria-haspopup="dialog">
        Brakes &amp; Suspension
      </FilterButton>
    </FilterGroup>
  ),
};
