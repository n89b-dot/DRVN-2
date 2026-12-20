import { PhotoTag, PhotoTile } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Photos/PhotoTag", component: PhotoTag } satisfies ExampleMeta;

export const Default: Example = {
  name: "On a photo's corner",
  render: () => (
    <PhotoTile className="w-40">
      <PhotoTag aria-hidden="true">Cover</PhotoTag>
    </PhotoTile>
  ),
};
