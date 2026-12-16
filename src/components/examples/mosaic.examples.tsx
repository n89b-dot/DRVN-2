import { ListingMosaicCell, Mosaic, MosaicCell } from "@/components/ui";

import { CARS, LISTINGS, LONG_CAR_NAME, MEMBERS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Cards and rows/Mosaic", component: Mosaic } satisfies ExampleMeta;

export const Default: Example = {
  name: "A wall of parts: photos, a long title with no photo, sold",
  render: () => (
    <Mosaic label="Parts for sale">
      <ListingMosaicCell listing={LISTINGS.exhaust} />
      <ListingMosaicCell listing={LISTINGS.wheels} />
      <ListingMosaicCell listing={LISTINGS.intake} />
      <ListingMosaicCell listing={LISTINGS.seats} />
    </Mosaic>
  ),
};

export const Uniform: Example = {
  name: "Uniform: one footprint for every card, cars included",
  render: () => (
    <Mosaic uniform label="Kaito's cars">
      <MosaicCell
        href={`/cars/${CARS.golfR.slug}`}
        size="sq"
        src={CARS.golfR.cover_image_url}
        alt="2019 Volkswagen Golf R"
        eyebrow="Build"
        kind="car"
        headline="2019 Volkswagen Golf R"
        byline={{ name: MEMBERS.kaito.name }}
        meta="In the garage since 2021"
      />
      <MosaicCell
        href={`/cars/${CARS.mr2.slug}`}
        size="sq"
        src={CARS.mr2.cover_image_url}
        alt="1991 Toyota MR2 Turbo"
        eyebrow="Build"
        kind="car"
        headline="1991 Toyota MR2 Turbo"
        byline={{ name: MEMBERS.kaito.name }}
        meta="In the garage since 2019"
      />
      <MosaicCell
        href={`/cars/${CARS.giulia.slug}`}
        size="sq"
        src={CARS.giulia.cover_image_url}
        alt={LONG_CAR_NAME}
        eyebrow="Build"
        kind="car"
        headline={LONG_CAR_NAME}
        byline={{ name: MEMBERS.kaito.name }}
        meta="In the garage since 2024"
      />
    </Mosaic>
  ),
};

export const Commerce: Example = {
  name: "Commerce: the unit grows for an action row",
  render: () => (
    <Mosaic commerce label="Parts for your 2019 Volkswagen Golf R">
      <ListingMosaicCell listing={LISTINGS.exhaust} />
      <ListingMosaicCell listing={LISTINGS.wheels} />
    </Mosaic>
  ),
};
