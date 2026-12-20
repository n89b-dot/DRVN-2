import type { ListingCardData } from "@/components/ui/listing-card-data";
import type { VehicleSummary } from "@/components/ui/vehicle-card";

/**
 * Fixed content for the component examples: real cars named by year, make
 * and model only, real parts, made-up members. Nothing here is read from a
 * database, a session or a server action, so every example draws the same
 * way signed in or out. Photos are the seed photos in `public/seed`.
 */

export const PHOTO = {
  golfR: "/seed/golf-r-1.jpg",
  golfRSide: "/seed/golf-r-2.jpg",
  golfRRear: "/seed/golf-r-3.jpg",
  golfRInterior: "/seed/golf-r-4.jpg",
  golfRWheel: "/seed/golf-r-5.jpg",
  mr2: "/seed/mr2-1.jpg",
  mr2Side: "/seed/mr2-2.jpg",
  mr2Rear: "/seed/mr2-3.jpg",
  exhaust: "/seed/part-exhaust.jpg",
  wheels: "/seed/part-wheels.jpg",
  /** An upright (3:4) photo of a part, cut from `wheels`: a card shows it square. */
  wheelsUpright: "/seed/part-wheels-upright.jpg",
} as const;

/** The long car name every layout is tried with (DESIGN.md, "Checking a page"). */
export const LONG_CAR_NAME = "2019 Alfa Romeo Giulia Quadrifoglio";

export const CARS = {
  golfR: {
    id: "car-golf-r",
    slug: "golf-r-2019",
    year: 2019,
    make: "Volkswagen",
    model: "Golf R",
    cover_image_url: PHOTO.golfR,
  },
  mr2: {
    id: "car-mr2",
    slug: "mr2-1991",
    year: 1991,
    make: "Toyota",
    model: "MR2 Turbo",
    cover_image_url: PHOTO.mr2,
  },
  /** The long name, and no photo: the hardest car to lay out. */
  giulia: {
    id: "car-giulia",
    slug: "giulia-2019",
    year: 2019,
    make: "Alfa Romeo",
    model: "Giulia Quadrifoglio",
    cover_image_url: null,
  },
} satisfies Record<string, VehicleSummary>;

export const MEMBERS = {
  kaito: { name: "Kaito Nakamura", username: "kaito", avatar_url: null },
  marisol: { name: "Marisol Reyes", username: "marisol", avatar_url: null },
  tommy: { name: "Tommy Okafor", username: "tommy", avatar_url: null },
} as const;

export const LISTINGS = {
  exhaust: {
    id: "listing-exhaust",
    title: "Akrapovič Slip-On Line titanium exhaust",
    price_cents: 189500,
    shipping_cents: 4500,
    condition: "used",
    location: "Portland, OR",
    cover_url: PHOTO.exhaust,
    brand: "Akrapovič",
    part_number: "S-VW/T/10H",
    source_car_name: "2019 Volkswagen Golf R",
    source_car_slug: CARS.golfR.slug,
    watch_count: 6,
    seller: { name: MEMBERS.kaito.name, username: MEMBERS.kaito.username, active_count: 11 },
  },
  wheels: {
    id: "listing-wheels",
    title: "Volk Racing TE37 18x9.5 +38, set of four",
    price_cents: 260000,
    shipping_cents: 0,
    condition: "used",
    location: "Austin, TX",
    cover_url: PHOTO.wheels,
    brand: "Volk Racing",
    fit: { kind: "seller_stated", car: { year: 2019, make: "Volkswagen", model: "Golf R" } },
    watch_count: 14,
    seller: { name: MEMBERS.marisol.name, username: MEMBERS.marisol.username, active_count: 3 },
  },
  /** A long title and no photo. */
  intake: {
    id: "listing-intake",
    title:
      "Genuine Alfa Romeo carbon fibre intake housing with heat shield, both sides, from a 2019 Alfa Romeo Giulia Quadrifoglio",
    price_cents: 72000,
    shipping_cents: null,
    condition: "used",
    location: "Newark, NJ",
    cover_url: null,
    source_car_name: LONG_CAR_NAME,
    seller: { name: MEMBERS.tommy.name, username: MEMBERS.tommy.username, active_count: 1 },
  },
  /** Sold: the state flag on the photo. */
  seats: {
    id: "listing-seats",
    title: "Recaro Pole Position bucket seats, pair",
    price_cents: 95000,
    shipping_cents: 6000,
    condition: "used",
    location: "Denver, CO",
    cover_url: PHOTO.golfRInterior,
    status_flag: "sold",
  },
} satisfies Record<string, ListingCardData>;

/** A run of plain text long enough to wrap twice at 390px. */
export const LONG_NOTE =
  "Pulled at 31,000 miles when the car went back to stock. No cracks or blued welds; the clamps and gaskets come with it.";
