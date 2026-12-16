import { PhotoAction, PhotoGrid, PhotoTile } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Photos/PhotoTile", component: PhotoTile } satisfies ExampleMeta;

export const Default: Example = {
  name: "A link to the full photo, and one about to be attached",
  render: () => (
    <div className="grid max-w-[420px] gap-3">
      <PhotoGrid>
        <PhotoTile href="#" title="Scuff on the lip" />
      </PhotoGrid>
      <PhotoTile as="span" className="w-32 self-start">
        <PhotoAction aria-label="Remove photo">✕</PhotoAction>
      </PhotoTile>
    </div>
  ),
};
