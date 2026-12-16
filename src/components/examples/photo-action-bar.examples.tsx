import { PhotoAction, PhotoActionBar } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Actions/PhotoActionBar", component: PhotoActionBar } satisfies ExampleMeta;

export const Default: Example = {
  name: "Over an editable photo: hover or focus to see",
  render: () => (
    <div className="group relative aspect-square w-32 rounded-ctl bg-img-fallback">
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
