import { PhotoAction, PhotoActionBar, PhotoTag, PhotoTile } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Actions/PhotoActionBar", component: PhotoActionBar } satisfies ExampleMeta;

export const Default: Example = {
  name: "Over an editable photo: hover or focus to see",
  render: () => (
    <div className="group relative aspect-square w-32 rounded-field bg-canvas-3">
      <PhotoActionBar>
        <PhotoActionBar row="group">
          <PhotoAction inBar aria-label="Move photo 2 earlier">
            ↑
          </PhotoAction>
          <PhotoAction inBar aria-label="Move photo 2 later">
            ↓
          </PhotoAction>
        </PhotoActionBar>
        <PhotoAction inBar aria-label="Set photo 2 as cover">
          ★
        </PhotoAction>
      </PhotoActionBar>
      <PhotoActionBar row="second">
        <PhotoAction inBar aria-label="Describe photo 2">
          ✎
        </PhotoAction>
        <PhotoAction inBar aria-label="Remove photo 2">
          ✕
        </PhotoAction>
      </PhotoActionBar>
    </div>
  ),
};

export const Under: Example = {
  name: "Under a car's photo: the photograph stays clear",
  render: () => (
    <div className="grid w-48 gap-2">
      <PhotoTile />
      <PhotoActionBar row="under">
        <PhotoTag under aria-hidden="true">
          Cover
        </PhotoTag>
        <PhotoAction inBar aria-label="Move photo 1 earlier" disabled>
          ↑
        </PhotoAction>
        <PhotoAction inBar aria-label="Move photo 1 later">
          ↓
        </PhotoAction>
        <PhotoAction inBar aria-label="Photo 1 is the cover" disabled>
          ★
        </PhotoAction>
        <PhotoAction inBar aria-label="Edit description for photo 1">
          ✎
        </PhotoAction>
        <PhotoAction inBar aria-label="Delete photo 1">
          ✕
        </PhotoAction>
      </PhotoActionBar>
    </div>
  ),
};
