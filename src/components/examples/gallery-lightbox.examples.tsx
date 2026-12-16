"use client";

import { useState } from "react";

import { Button, GalleryLightbox } from "@/components/ui";

import { PHOTO } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Photos/GalleryLightbox", component: GalleryLightbox } satisfies ExampleMeta;

const MR2_PHOTOS = [
  { url: PHOTO.mr2, alt: "From the front" },
  { url: PHOTO.mr2Side, alt: "From the side" },
  { url: PHOTO.mr2Rear, alt: "From the rear" },
];

function OpenLightbox({ images, label }: { images: { url: string; alt?: string }[]; label: string }) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  return (
    <>
      <Button variant="ghost" onClick={() => setOpen(true)}>
        {images.length > 1 ? `Open ${images.length} photos full screen` : "Open the photo full screen"}
      </Button>
      <GalleryLightbox
        images={images}
        index={index}
        onIndexChange={setIndex}
        open={open}
        onClose={() => setOpen(false)}
        label={label}
      />
    </>
  );
}

export const Default: Example = {
  name: "Several photos: arrows, swipe and a count",
  render: () => <OpenLightbox images={MR2_PHOTOS} label="1991 Toyota MR2 Turbo" />,
};

export const OnePhoto: Example = {
  name: "One photo: no arrows",
  render: () => (
    <OpenLightbox images={[{ url: PHOTO.wheels }]} label="Volk Racing TE37 18x9.5 +38, set of four" />
  ),
};
