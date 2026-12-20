import { PhotoAction } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Actions/PhotoAction", component: PhotoAction } satisfies ExampleMeta;

export const Default: Example = {
  name: "Alone, in a photo's corner",
  render: () => (
    <div className="relative aspect-square w-32 rounded-field bg-canvas-3">
      <PhotoAction aria-label="Remove photo">✕</PhotoAction>
    </div>
  ),
};
