"use client";

import { useState } from "react";

import { GalleryLightbox, VehicleGallery } from "@/components/ui";

import { PHOTO } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Photos/VehicleGallery", component: VehicleGallery } satisfies ExampleMeta;

const GOLF_R = [
  { url: PHOTO.golfR, alt: "From the front" },
  { url: PHOTO.golfRSide, alt: "From the side" },
  { url: PHOTO.golfRRear, alt: "From the rear" },
  { url: PHOTO.golfRInterior, alt: "The interior" },
  { url: PHOTO.golfRWheel, alt: "A wheel" },
];

/** Pressing a photo opens the lightbox on it; nothing opens on load. */
function GalleryWithLightbox() {
  const [index, setIndex] = useState<number | null>(null);
  return (
    <>
      <VehicleGallery images={GOLF_R} onSelect={setIndex} />
      <GalleryLightbox
        images={GOLF_R}
        index={index ?? 0}
        onIndexChange={setIndex}
        open={index !== null}
        onClose={() => setIndex(null)}
        label="2019 Volkswagen Golf R"
      />
    </>
  );
}

export const Default: Example = {
  name: "Five photos: press one to open it full screen",
  render: () => (
    <div className="max-w-[720px]">
      <GalleryWithLightbox />
    </div>
  ),
};

export const ThreePhotos: Example = {
  name: "Three photos, not pressable",
  render: () => (
    <div className="max-w-[720px]">
      <VehicleGallery
        images={[
          { url: PHOTO.mr2, alt: "From the front" },
          { url: PHOTO.mr2Side, alt: "From the side" },
          { url: PHOTO.mr2Rear, alt: "From the rear" },
        ]}
      />
    </div>
  ),
};
