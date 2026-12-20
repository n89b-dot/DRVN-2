import { Media } from "@/components/ui";

import { LISTINGS, LONG_CAR_NAME, PHOTO } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Photos/Media", component: Media } satisfies ExampleMeta;

export const Default: Example = {
  name: "A card photo",
  render: () => (
    <div className="max-w-[320px]">
      <Media src={PHOTO.exhaust} alt={LISTINGS.exhaust.title} role="card" className="aspect-[4/3] w-full rounded-field" />
    </div>
  ),
};

export const NoPhoto: Example = {
  name: "No photo: a part's block, a car's block, and the plain one for a thumbnail",
  render: () => (
    <div className="flex flex-wrap items-start gap-4">
      <Media alt={LISTINGS.intake.title} role="card" fallback="part" className="aspect-[4/3] w-60 rounded-field" />
      <Media alt={LONG_CAR_NAME} role="vehicle" fallback="car" className="aspect-[4/3] w-60 rounded-field" />
      <Media alt={LISTINGS.intake.title} role="thumb" className="h-20 w-20 rounded-field" />
    </div>
  ),
};

export const Thumb: Example = {
  name: "The row thumbnail, outside a row (a table cell, a page head)",
  render: () => (
    <div className="flex flex-wrap items-center gap-4">
      <Media src={PHOTO.exhaust} alt={LISTINGS.exhaust.title} role="row" frame="thumb" />
      <Media alt={LISTINGS.intake.title} role="row" frame="thumb" />
    </div>
  ),
};

export const Focal: Example = {
  name: "A focal point kept in a narrow crop",
  render: () => (
    <div className="flex flex-wrap gap-4">
      <Media src={PHOTO.golfRSide} alt="2019 Volkswagen Golf R" role="thumb" className="h-40 w-24 rounded-field" />
      <Media
        src={PHOTO.golfRSide}
        alt="2019 Volkswagen Golf R, kept to the left"
        role="thumb"
        focal={{ x: 0.2, y: 0.5 }}
        className="h-40 w-24 rounded-field"
      />
    </div>
  ),
};

export const Develops: Example = {
  name: "The one large photo at a page's head, which develops as it lands",
  render: () => <Media src={PHOTO.golfRSide} alt="2019 Volkswagen Golf R" role="feature" develops className="aspect-[3/2] w-full max-w-[640px] rounded-stage" />,
};
