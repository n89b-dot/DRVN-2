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

export const Stock: Example = {
  name: "Stock: the seller's own parts, each a white row, its state always said",
  render: () => (
    <div className="grid gap-2">
      <ListingRow
        form="stock"
        listing={{ id: LISTINGS.exhaust.id, title: LISTINGS.exhaust.title, price: "$1,895", cover: LISTINGS.exhaust.cover_url, status: "active", delivery: "+ $85 shipping · Pickup available", sourceCar: "2024 Lotus Emira" }}
      />
      <ListingRow
        form="stock"
        listing={{ id: LISTINGS.intake.id, title: "Eventuri carbon intake with the heat shield and both filters, barely run, for the Mk7.5 Golf R", price: "$720", cover: null, status: "draft", delivery: "Pickup only", sourceCar: null }}
      />
      <ListingRow
        form="stock"
        listing={{ id: LISTINGS.wheels.id, title: LISTINGS.wheels.title, price: "$2,600", cover: LISTINGS.wheels.cover_url, status: "reserved", delivery: "+ $120 shipping", sourceCar: "2019 Volkswagen Golf R" }}
      />
      <ListingRow
        form="stock"
        listing={{ id: LISTINGS.seats.id, title: LISTINGS.seats.title, price: "$950", cover: LISTINGS.seats.cover_url, status: "paused", delivery: "Shipping calculated at checkout", sourceCar: "2024 Lotus Emira" }}
      />
    </div>
  ),
};
