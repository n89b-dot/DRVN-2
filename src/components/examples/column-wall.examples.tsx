import { PartCard } from "@/components/commerce";
import { ColumnWall } from "@/components/ui";

import { LISTINGS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Page frame/ColumnWall", component: ColumnWall } satisfies ExampleMeta;

const parts = [LISTINGS.exhaust, LISTINGS.wheels, LISTINGS.intake, LISTINGS.seats];

export const Parts: Example = {
  name: "Parts of different heights: the shortest column takes the next, and Tab still goes in their order",
  render: () => (
    <ColumnWall
      label="Parts for sale"
      items={[...parts, ...parts, ...parts].map((part, i) => ({
        key: `${part.id}-${i}`,
        content: <PartCard part={part} form="home" isLoggedIn viewerId="me" />,
      }))}
    />
  ),
};
