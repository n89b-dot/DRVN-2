import { Badge, Mosaic, MosaicCell } from "@/components/ui";

import { CARS, LISTINGS, LONG_CAR_NAME, MEMBERS, PHOTO } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Cards and rows/MosaicCell", component: MosaicCell } satisfies ExampleMeta;

export const Default: Example = {
  name: "Both kinds: a car, and a part for sale",
  render: () => (
    <div className="max-w-[600px]">
      <Mosaic>
        <MosaicCell
          href={`/cars/${CARS.golfR.slug}`}
          size="sq"
          src={CARS.golfR.cover_image_url}
          alt="2019 Volkswagen Golf R"
          eyebrow="Build"
          kind="car"
          corner="1w ago"
          headline="2019 Volkswagen Golf R"
          byline={{ name: MEMBERS.kaito.name }}
          meta="In the garage since 2021"
        />
        <MosaicCell
          href={`/listings/${LISTINGS.exhaust.id}`}
          size="sq"
          src={PHOTO.exhaust}
          alt={LISTINGS.exhaust.title}
          eyebrow="For sale"
          kind="part"
          corner="2d ago"
          headline={LISTINGS.exhaust.title}
          price="$1,895.00"
          detail={
            <>
              <Badge>Used</Badge> · Grade B
            </>
          }
          detailBesidePrice
          byline={{ name: MEMBERS.kaito.name }}
          sub="2019 Volkswagen Golf R"
        />
      </Mosaic>
    </div>
  ),
};

export const NoPhoto: Example = {
  name: "No photo: the long car name and a long part title",
  render: () => (
    <div className="max-w-[600px]">
      <Mosaic>
        <MosaicCell
          href={`/cars/${CARS.giulia.slug}`}
          size="sq"
          src={null}
          alt={LONG_CAR_NAME}
          eyebrow="Build"
          kind="car"
          headline={LONG_CAR_NAME}
          byline={{ name: MEMBERS.tommy.name }}
          meta="In the garage since 2024"
        />
        <MosaicCell
          href={`/listings/${LISTINGS.intake.id}`}
          size="sq"
          src={null}
          alt={LISTINGS.intake.title}
          eyebrow="For sale"
          kind="part"
          headline={LISTINGS.intake.title}
          price="$720.00"
          detail={<Badge>Used</Badge>}
          byline={{ name: MEMBERS.tommy.name }}
          sub={LONG_CAR_NAME}
        />
      </Mosaic>
    </div>
  ),
};

export const Sold: Example = {
  name: "Sold: the state flag replaces the kind",
  render: () => (
    <div className="max-w-[300px]">
      <Mosaic>
        <MosaicCell
          href={`/listings/${LISTINGS.seats.id}`}
          size="sq"
          src={PHOTO.golfRInterior}
          alt={LISTINGS.seats.title}
          flag="Sold"
          headline={LISTINGS.seats.title}
          price="$950.00"
          detail={<Badge>Used</Badge>}
          byline={{ name: MEMBERS.marisol.name }}
        />
      </Mosaic>
    </div>
  ),
};
