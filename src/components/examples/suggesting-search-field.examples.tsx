"use client";

import { SuggestingSearchField, type SearchSuggestGroup } from "@/components/ui";

import { CARS, LISTINGS, LONG_CAR_NAME, MEMBERS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/SuggestingSearchField", component: SuggestingSearchField } satisfies ExampleMeta;

/**
 * Fixed suggestions in place of the suggest endpoint: the `fetcher` prop
 * replaces the fetch, so typing here never calls the server. Every link
 * points back at this page, and the form below never submits.
 */
const HERE = "#suggesting-search-field";

const GROUPS: SearchSuggestGroup[] = [
  {
    kind: "parts",
    label: "Parts",
    items: [
      { id: LISTINGS.exhaust.id, label: LISTINGS.exhaust.title, sub: "$1,895.00", href: HERE },
      { id: LISTINGS.wheels.id, label: LISTINGS.wheels.title, sub: "$2,600.00", href: HERE },
      { id: LISTINGS.intake.id, label: LISTINGS.intake.title, sub: "$720.00", href: HERE },
    ],
  },
  {
    kind: "sellers",
    label: "Sellers",
    items: [
      { id: MEMBERS.kaito.username, label: MEMBERS.kaito.name, sub: "11 parts for sale", href: HERE },
      { id: MEMBERS.marisol.username, label: MEMBERS.marisol.name, sub: "3 parts for sale", href: HERE },
    ],
  },
  {
    kind: "cars",
    label: "Cars",
    items: [
      { id: CARS.golfR.id, label: "2019 Volkswagen Golf R", sub: null, href: HERE },
      { id: CARS.giulia.id, label: LONG_CAR_NAME, sub: null, href: HERE },
    ],
  },
];

async function fixedSuggestions(q: string): Promise<SearchSuggestGroup[]> {
  const needle = q.toLowerCase();
  const matched = GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => `${item.label} ${item.sub ?? ""}`.toLowerCase().includes(needle)),
  })).filter((group) => group.items.length > 0);
  // Anything typed shows something, so the popover can be seen.
  return matched.length ? matched : GROUPS;
}

function SearchForm({ defaultValue }: { defaultValue?: string }) {
  return (
    <form role="search" className="flex w-full" onSubmit={(event) => event.preventDefault()}>
      <SuggestingSearchField
        label="Search parts, sellers and cars"
        placeholder="Search parts, sellers and cars"
        endpoint="/api/search/suggest"
        fetcher={fixedSuggestions}
        defaultValue={defaultValue}
      />
    </form>
  );
}

export const Default: Example = {
  name: "Empty (type two letters to see suggestions)",
  render: () => <SearchForm />,
};

export const Filled: Example = {
  name: "With a query already in the box",
  render: () => <SearchForm defaultValue="Golf R" />,
};
