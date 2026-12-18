import { FilterButton, FilterGroup, FilterLink } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Moving around/FilterGroup", component: FilterGroup } satisfies ExampleMeta;

export const Default: Example = {
  name: "One labelled axis that wraps",
  render: () => (
    <FilterGroup label="Category">
      <FilterLink href="#exhaust" selected>
        Exhaust
      </FilterLink>
      <FilterLink href="#suspension">Suspension</FilterLink>
      <FilterLink href="#brakes">Brakes</FilterLink>
      <FilterLink href="#wheels">Wheels</FilterLink>
      <FilterLink href="#seats">Seats</FilterLink>
    </FilterGroup>
  ),
};

export const PrimaryAndSub: Example = {
  name: "A primary axis with a quieter one under it",
  render: () => (
    <div>
      <FilterGroup label="Category" stack>
        <FilterLink href="#wheels" selected>
          Wheels
        </FilterLink>
        <FilterLink href="#brakes">Brakes</FilterLink>
        <FilterLink href="#suspension">Suspension</FilterLink>
      </FilterGroup>
      <FilterGroup label="Condition" sub>
        <FilterLink href="#any" selected>
          Any
        </FilterLink>
        <FilterLink href="#used">Used</FilterLink>
        <FilterLink href="#new">New</FilterLink>
      </FilterGroup>
    </div>
  ),
};

export const Scroll: Example = {
  name: "Scrolls sideways on a phone instead of wrapping",
  render: () => (
    <div className="max-w-[390px]">
      <FilterGroup label="Category" scroll sub>
        <FilterLink href="#all">All parts</FilterLink>
        <FilterLink href="#exhaust">Exhaust</FilterLink>
        <FilterLink href="#intake">Intake</FilterLink>
        <FilterLink href="#suspension">Suspension</FilterLink>
        <FilterLink href="#brakes" selected>
          Brakes
        </FilterLink>
        <FilterLink href="#wheels">Wheels</FilterLink>
        <FilterLink href="#lighting">Lighting</FilterLink>
      </FilterGroup>
    </div>
  ),
};

export const Fit: Example = {
  name: "A short fixed set that shares one phone row",
  render: () => (
    <div className="max-w-[390px]">
      <FilterGroup label="Show" fit>
        <FilterButton pressed>All</FilterButton>
        <FilterButton>Buying</FilterButton>
        <FilterButton>Selling</FilterButton>
      </FilterGroup>
    </div>
  ),
};

export const Sticky: Example = {
  name: "Stays under the top bar as the page scrolls, with room at its start",
  render: () => (
    <div className="max-w-[390px]">
      <FilterGroup
        label="Category"
        ariaLabel="Category"
        sticky
        scroll
        lead={<FilterButton pressed>Your 2004 Honda S2000</FilterButton>}
      >
        <FilterLink href="#all" selected>
          All parts
        </FilterLink>
        <FilterLink href="#exhaust">Exhaust</FilterLink>
        <FilterLink href="#intake">Intake</FilterLink>
        <FilterLink href="#suspension">Suspension</FilterLink>
        <FilterLink href="#brakes">Brakes</FilterLink>
        <FilterLink href="#wheels">Wheels</FilterLink>
      </FilterGroup>
      <p className="text-small text-ink-2">The parts scroll under the row; the row and its own button stay in view.</p>
    </div>
  ),
};

export const Question: Example = {
  name: "A row that asks, in the page's own words",
  render: () => (
    <FilterGroup question="Shopping for a vehicle?">
      <FilterButton>Parts for my 2018 BMW 330i</FilterButton>
      <FilterButton>Choose vehicle</FilterButton>
    </FilterGroup>
  ),
};

export const Segmented: Example = {
  name: "Two links that split one list, as one grey pill",
  render: () => (
    <div className="grid max-w-[340px] gap-3">
      <FilterGroup ariaLabel="Offer role" segmented>
        <FilterLink href="#received" selected>
          Received
        </FilterLink>
        <FilterLink href="#made">Made</FilterLink>
      </FilterGroup>
    </div>
  ),
};

export const SegmentedHug: Example = {
  name: "A segmented pair as wide as its words, on the left (hug)",
  render: () => (
    <div className="grid max-w-[720px] gap-3">
      <FilterGroup ariaLabel="Saved or following" segmented hug as="nav">
        <FilterLink href="#saved">Saved</FilterLink>
        <FilterLink href="#following" selected>
          Following
        </FilterLink>
      </FilterGroup>
    </div>
  ),
};

export const Dealt: Example = {
  name: "Dealt in: the pills arrive one after another, from the left",
  render: () => (
    // As if opened by a control at the page's left edge.
    <FilterGroup ariaLabel="Which Performance part" sub scroll deal dealFrom={() => 0}>
      <FilterButton pressed>All Performance</FilterButton>
      <FilterButton>Exhaust</FilterButton>
      <FilterButton>Intakes</FilterButton>
      <FilterButton>Turbos</FilterButton>
      <FilterButton>Cooling</FilterButton>
    </FilterGroup>
  ),
};
