import { CarPill } from "@/components/commerce";

import { CARS } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Buying and selling/CarPill", component: CarPill } satisfies ExampleMeta;

const pill = (car: (typeof CARS)[keyof typeof CARS]) => (
  <CarPill
    key={car.id}
    href={`/garage?car=${car.id}&view=mods`}
    car={{ year: car.year, make: car.make, model: car.model, cover: car.cover_image_url }}
  />
);

export const Default: Example = {
  name: "A member's cars; the long name with no photo wraps",
  render: () => <div className="flex max-w-[340px] flex-wrap gap-2">{[CARS.golfR, CARS.mr2, CARS.giulia].map(pill)}</div>,
};
