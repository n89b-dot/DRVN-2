import { HorizontalGallery } from "@/components/ui";

import { PHOTO } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Photos/HorizontalGallery", component: HorizontalGallery } satisfies ExampleMeta;

const GOLF_R = [PHOTO.golfR, PHOTO.golfRSide, PHOTO.golfRRear, PHOTO.golfRInterior, PHOTO.golfRWheel, PHOTO.exhaust];

export const Default: Example = {
  name: "More photos than fit: edge fades and paddles",
  render: () => (
    <div className="max-w-[360px]">
      <HorizontalGallery images={GOLF_R} alt="2019 Volkswagen Golf R" />
    </div>
  ),
};

export const Large: Example = {
  name: "Large thumbnails",
  render: () => (
    <div className="max-w-[480px]">
      <HorizontalGallery large images={[PHOTO.mr2, PHOTO.mr2Side, PHOTO.mr2Rear]} alt="1991 Toyota MR2 Turbo" />
    </div>
  ),
};

export const Few: Example = {
  name: "Two photos that fit: no paddles",
  render: () => <HorizontalGallery images={[PHOTO.exhaust, PHOTO.wheels]} alt="Parts" />,
};
