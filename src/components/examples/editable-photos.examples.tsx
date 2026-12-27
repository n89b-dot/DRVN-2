"use client";

import { useState } from "react";

import { EditablePhotos, type EditablePhoto } from "@/components/ui";

import { PHOTO } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Photos/EditablePhotos", component: EditablePhotos } satisfies ExampleMeta;

const PART: EditablePhoto[] = [
  { id: "exhaust", url: PHOTO.exhaust, alt: "The exhaust, laid out" },
  { id: "wheels", url: PHOTO.wheels, alt: "The set of four wheels" },
  { id: "upright", url: PHOTO.wheelsUpright, alt: null },
];

const CAR: EditablePhoto[] = [
  { id: "front", url: PHOTO.golfR, alt: "Front three-quarter" },
  { id: "side", url: PHOTO.golfRSide, alt: "Side on" },
  { id: "rear", url: PHOTO.golfRRear, alt: null },
  { id: "interior", url: PHOTO.golfRInterior, alt: null },
];

/** The order lives in local state only: drag a photo, or use its menu. */
function Photos({ start, car = false }: { start: EditablePhoto[]; car?: boolean }) {
  const [photos, setPhotos] = useState(start);
  const [said, setSaid] = useState("");
  const byId = new Map(photos.map((photo) => [photo.id, photo]));
  return (
    <div className="max-w-[560px]">
      <EditablePhotos
        photos={photos}
        coverLarge={!car}
        onReorder={(ids) => setPhotos(ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : [])))}
        onDescribe={(id) => setSaid(`Describe ${id}`)}
        onDelete={(id) => setPhotos((current) => current.filter((photo) => photo.id !== id))}
        onFrameCover={car ? () => setSaid("Frame the cover") : undefined}
        className="m-0 list-none p-0"
      />
      <p aria-live="polite">{said}</p>
    </div>
  );
}

export const Default: Example = {
  name: "A part's photos: the cover drawn large",
  render: () => <Photos start={PART} />,
};

export const Car: Example = {
  name: "A car's photos: Frame the cover in the first photo's menu",
  render: () => <Photos start={CAR} car />,
};

export const One: Example = {
  name: "One photo: nothing to move",
  render: () => <Photos start={PART.slice(0, 1)} />,
};
