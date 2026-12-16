import { ListingRow } from "@/components/commerce";

import { LISTINGS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Cards and rows/ListingRow", component: ListingRow } satisfies ExampleMeta;

export const Default: Example = {
  name: "Live, sold, reserved, paused; a long title with no photo",
  render: () => (
    <div className="grid max-w-[460px] grid-cols-1 gap-2">
      <ListingRow listing={{ id: LISTINGS.exhaust.id, title: LISTINGS.exhaust.title, price: "$1,895.00", cover: LISTINGS.exhaust.cover_url, status: "active" }} />
      <ListingRow listing={{ id: LISTINGS.seats.id, title: LISTINGS.seats.title, price: "$950.00", cover: LISTINGS.seats.cover_url, status: "sold" }} />
      <ListingRow listing={{ id: LISTINGS.wheels.id, title: LISTINGS.wheels.title, price: "$2,600.00", cover: LISTINGS.wheels.cover_url, status: "reserved" }} />
      <ListingRow listing={{ id: LISTINGS.intake.id, title: LISTINGS.intake.title, price: "$720.00", cover: null, status: "paused" }} />
    </div>
  ),
};

export const NoStatus: Example = {
  name: "A list that never shows a state",
  render: () => (
    <div className="grid max-w-[460px] grid-cols-1 gap-2">
      <ListingRow
        showStatus={false}
        listing={{ id: LISTINGS.seats.id, title: LISTINGS.seats.title, price: "$950.00", cover: LISTINGS.seats.cover_url, status: "sold" }}
      />
    </div>
  ),
};
