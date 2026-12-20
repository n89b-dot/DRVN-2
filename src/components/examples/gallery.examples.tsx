import { Gallery } from "@/components/ui";

import { PHOTO } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Photos/Gallery", component: Gallery } satisfies ExampleMeta;

export const Default: Example = {
  name: "Five photos: pick a thumbnail, press the photo for full screen",
  render: () => (
    <div className="max-w-[560px]">
      <Gallery
        label="2019 Volkswagen Golf R"
        sizes="560px"
        images={[
          { url: PHOTO.golfR, alt: "From the front" },
          { url: PHOTO.golfRSide, alt: "From the side" },
          { url: PHOTO.golfRRear, alt: "From the rear" },
          { url: PHOTO.golfRInterior, alt: "The interior" },
          { url: PHOTO.golfRWheel, alt: "A wheel" },
        ]}
      />
    </div>
  ),
};

export const OnePhoto: Example = {
  name: "One photo: no thumbnails",
  render: () => (
    <div className="max-w-[360px]">
      <Gallery label="Akrapovič Slip-On Line titanium exhaust" sizes="360px" images={[{ url: PHOTO.exhaust }]} />
    </div>
  ),
};

export const UprightCover: Example = {
  name: "An upright cover photo is framed square, as on its card",
  render: () => (
    <div className="max-w-[360px]">
      <Gallery
        label="OEM 15-inch alloy wheel with tyre"
        sizes="360px"
        images={[{ url: PHOTO.wheelsUpright, width: 600, height: 800 }, { url: PHOTO.wheels }]}
      />
    </div>
  ),
};
