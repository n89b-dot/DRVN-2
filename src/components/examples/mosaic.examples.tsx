import { Mosaic, MosaicCell } from "@/components/ui";

import { CARS, LONG_CAR_NAME, MEMBERS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Cards and rows/Mosaic", component: Mosaic } satisfies ExampleMeta;

export const Default: Example = {
  name: "A wall of cars: photos, a long name",
  render: () => (
    <Mosaic label="Cars on DRVN">
      <MosaicCell href={`/cars/${CARS.golfR.slug}`} size="sq" src={CARS.golfR.cover_image_url} alt="" eyebrow="Build" kind="car" headline="2019 Volkswagen Golf R" />
      <MosaicCell href={`/cars/${CARS.mr2.slug}`} size="wide" src={CARS.mr2.cover_image_url} alt="" eyebrow="Build" kind="car" headline="1991 Toyota MR2 Turbo" />
      <MosaicCell href={`/cars/${CARS.giulia.slug}`} size="sq" src={CARS.giulia.cover_image_url} alt="" eyebrow="Build" kind="car" headline={LONG_CAR_NAME} />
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
