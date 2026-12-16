import { ListingCard, Mosaic } from "@/components/ui";

import { LISTINGS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Cards and rows/ListingCard", component: ListingCard } satisfies ExampleMeta;

export const Default: Example = {
  name: "Feed: photo, long title with no photo, sold",
  render: () => (
    <Mosaic>
      <ListingCard listing={LISTINGS.exhaust} />
      <ListingCard listing={LISTINGS.intake} />
      <ListingCard listing={LISTINGS.seats} />
    </Mosaic>
  ),
};

export const Shopping: Example = {
  name: "Shopping: the Marketplace form, with a fit line",
  render: () => (
    <div role="list" className="grid grid-cols-2 gap-2 md:grid-cols-3">
      <ListingCard variant="shopping" listing={LISTINGS.wheels} />
      <ListingCard variant="shopping" listing={LISTINGS.exhaust} />
      <ListingCard variant="shopping" listing={LISTINGS.intake} />
    </div>
  ),
};
