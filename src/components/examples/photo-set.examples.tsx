import { Media, PhotoGrid, PhotoSet, PhotoTile } from "@/components/ui";

import { PHOTO } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Photos/PhotoSet", component: PhotoSet } satisfies ExampleMeta;

const EVIDENCE = [
  { url: PHOTO.wheels, alt: "Kerb rash on the front left" },
  { url: PHOTO.golfRWheel, alt: "The same wheel on the car" },
  { url: PHOTO.exhaust, alt: "The box it arrived in" },
];

export const Default: Example = {
  name: "Three photos: press one to open the viewer over the page",
  render: () => (
    <div className="max-w-[420px]">
      <PhotoSet images={EVIDENCE} label="Dispute evidence">
        <PhotoGrid>
          {EVIDENCE.map((photo, index) => (
            <PhotoTile key={photo.url} view={index}>
              <Media src={photo.url} alt={photo.alt} className="h-full w-full" role="row" />
            </PhotoTile>
          ))}
        </PhotoGrid>
      </PhotoSet>
    </div>
  ),
};

export const One: Example = {
  name: "One photo: the viewer has no arrows and no counter",
  render: () => (
    <div className="max-w-[420px]">
      <PhotoSet images={EVIDENCE.slice(0, 1)} label="Photos at purchase">
        <PhotoGrid>
          <PhotoTile view={0}>
            <Media src={EVIDENCE[0].url} alt={EVIDENCE[0].alt} className="h-full w-full" role="row" />
          </PhotoTile>
        </PhotoGrid>
      </PhotoSet>
    </div>
  ),
};
