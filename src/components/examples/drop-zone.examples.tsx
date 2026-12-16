"use client";

import { useState } from "react";

import { DropZone } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Photos/DropZone", component: DropZone } satisfies ExampleMeta;

/** Chosen files are only named here: nothing is uploaded. */
function PickPhotos() {
  const [names, setNames] = useState<string[]>([]);
  return (
    <div className="grid max-w-[480px] gap-3">
      <DropZone
        onFiles={(files) => setNames(Array.from(files, (file) => file.name))}
        title={names.length ? "Add more photos" : "Add photos"}
        body="Drop them here or choose files. Show the actual part, from a few angles."
      />
      <p aria-live="polite">
        {names.length ? `Chosen, not uploaded: ${names.join(", ")}` : "No photos chosen yet."}
      </p>
    </div>
  );
}

export const Default: Example = {
  name: "Choose or drop photos (nothing is uploaded)",
  render: () => <PickPhotos />,
};

export const Busy: Example = {
  name: "Busy: an upload in flight refuses more",
  render: () => (
    <div className="max-w-[480px]">
      <DropZone
        busy
        onFiles={() => {}}
        title="Add photos"
        busyTitle="Uploading 3 photos…"
        body="Drop them here or choose files."
      />
    </div>
  ),
};
