import { Media, SharedPhoto, partPhotoName } from "@/components/ui";

import { PHOTO } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

/**
 * SharedPhoto draws nothing of its own: it names a photo so the browser can
 * carry it from a part's card into the part's page, and back. Open a part
 * from Home or the Marketplace to see it; this example only shows what it
 * wraps.
 */
export default { title: "Page frame/SharedPhoto", component: SharedPhoto } satisfies ExampleMeta;

export const Default: Example = {
  name: "A part card's photo, named for its part",
  render: () => (
    <SharedPhoto name={partPhotoName("example-part")}>
      <Media src={PHOTO.exhaust} alt="" role="card" className="aspect-[4/3] w-60 rounded-field" />
    </SharedPhoto>
  ),
};
