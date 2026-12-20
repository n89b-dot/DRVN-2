import { PhotoGrid, PhotoTag, PhotoTile } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Photos/PhotoGrid", component: PhotoGrid } satisfies ExampleMeta;

export const Default: Example = {
  name: "Evidence on an order",
  render: () => (
    <div className="max-w-[420px]">
      <PhotoGrid>
        <PhotoTile />
        <PhotoTile />
        <PhotoTile />
      </PhotoGrid>
    </div>
  ),
};

export const Editing: Example = {
  name: "Being edited, the cover drawn large",
  render: () => (
    <div className="max-w-[560px]">
      <PhotoGrid editing coverFirst>
        <PhotoTile editing>
          <PhotoTag>Cover</PhotoTag>
        </PhotoTile>
        <PhotoTile editing />
        <PhotoTile editing />
        <PhotoTile>
          <PhotoTag>Uploading…</PhotoTag>
        </PhotoTile>
      </PhotoGrid>
    </div>
  ),
};
