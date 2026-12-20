"use client";

import { useState } from "react";

import { Badge, Button, Media, SortableGrid, SortableItem } from "@/components/ui";

import { PHOTO } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Photos/SortableGrid", component: SortableGrid } satisfies ExampleMeta;

const START = [
  { id: "exhaust", url: PHOTO.exhaust, alt: "The exhaust from above" },
  { id: "rear", url: PHOTO.golfRRear, alt: "Fitted, from the rear" },
  { id: "side", url: PHOTO.golfRSide, alt: "Fitted, from the side" },
  { id: "wheel", url: PHOTO.golfRWheel, alt: "The tips beside the wheel" },
];

/** Reorders in local state only: nothing is saved or uploaded. */
function ReorderPhotos() {
  const [photos, setPhotos] = useState(START);
  const byId = new Map(photos.map((photo) => [photo.id, photo]));
  const coverLast = () => setPhotos(([first, ...rest]) => [...rest, first]);
  return (
    <div className="grid max-w-[480px] gap-3">
      <p>Drag a photo, or focus one and use Space and the arrow keys. The first photo is the cover.</p>
      <SortableGrid
        ids={photos.map((photo) => photo.id)}
        onReorder={(ids) => setPhotos(ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : [])))}
        className="grid grid-cols-2 gap-2 sm:grid-cols-4"
      >
        {photos.map((photo, index) => (
          <SortableItem key={photo.id} id={photo.id} label={`Photo ${index + 1}`} className="grid gap-2">
            <Media src={photo.url} alt={photo.alt} role="thumb" className="aspect-square w-full rounded-field" />
            {index === 0 && <Badge>Cover</Badge>}
          </SortableItem>
        ))}
      </SortableGrid>
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" onClick={coverLast}>
          Move the cover to the end
        </Button>
        <Button variant="quiet" onClick={() => setPhotos(START)}>
          Reset the order
        </Button>
      </div>
    </div>
  );
}

export const Default: Example = {
  name: "A listing's photos, with buttons beside the drag",
  render: () => <ReorderPhotos />,
};
