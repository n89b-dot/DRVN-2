import { Button, ListingMosaicCell, Mosaic } from "@/components/ui";

import { LISTINGS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Cards and rows/ListingMosaicCell", component: ListingMosaicCell } satisfies ExampleMeta;

export const Default: Example = {
  name: "With a photo, a long title with no photo, and sold",
  render: () => (
    <Mosaic>
      <ListingMosaicCell listing={LISTINGS.exhaust} />
      <ListingMosaicCell listing={LISTINGS.intake} />
      <ListingMosaicCell listing={LISTINGS.seats} />
    </Mosaic>
  ),
};

export const WithActions: Example = {
  name: "With an action row under the card (nothing is saved)",
  render: () => (
    <div className="max-w-[300px]">
      <Mosaic commerce>
        <ListingMosaicCell
          listing={LISTINGS.wheels}
          actions={
            <Button variant="quiet" onClick={() => {}}>
              Unsave
            </Button>
          }
        />
      </Mosaic>
    </div>
  ),
};
