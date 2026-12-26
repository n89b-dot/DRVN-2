import { PhotoAction, PhotoGrid, PhotoSet, PhotoTile } from "@/components/ui";

import { PHOTO } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Photos/PhotoTile", component: PhotoTile } satisfies ExampleMeta;

export const Default: Example = {
  name: "One that opens in the viewer, and one about to be attached",
  render: () => (
    <div className="grid max-w-[420px] gap-3">
      <PhotoSet images={[{ url: PHOTO.wheels, alt: "Scuff on the lip" }]}>
        <PhotoGrid>
          <PhotoTile view={0} title="Scuff on the lip" />
        </PhotoGrid>
      </PhotoSet>
      <PhotoTile as="span" className="w-32 self-start">
        <PhotoAction aria-label="Remove photo">✕</PhotoAction>
      </PhotoTile>
    </div>
  ),
};
