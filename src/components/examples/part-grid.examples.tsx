import { PartCard, PartGrid } from "@/components/commerce";

import { LISTINGS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Cards and rows/PartGrid", component: PartGrid } satisfies ExampleMeta;

export const Default: Example = {
  name: "Four parts: two across on a phone, as many as fit on a wider screen",
  render: () => (
    <PartGrid label="Parts for sale">
      {[LISTINGS.exhaust, LISTINGS.wheels, LISTINGS.intake, LISTINGS.seats].map((part) => (
        <PartCard key={part.id} part={part} isLoggedIn viewerId="me" />
      ))}
    </PartGrid>
  ),
};

export const One: Example = {
  name: "One part alone in a row keeps a card's width",
  render: () => (
    <PartGrid label="Parts for sale">
      <PartCard key="a" part={LISTINGS.wheels} isLoggedIn viewerId="me" />
    </PartGrid>
  ),
};

export const Dense: Example = {
  name: "Dense: beside a column of filters a card may be 192px, so one more fits across",
  render: () => (
    <PartGrid label="Parts for sale" dense>
      {[LISTINGS.exhaust, LISTINGS.wheels, LISTINGS.intake, LISTINGS.seats].map((part) => (
        <PartCard key={part.id} part={part} isLoggedIn viewerId="me" />
      ))}
    </PartGrid>
  ),
};
