import { PhotoGrid, QueuedPhotoTile } from "@/components/ui";

import { PHOTO } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Photos/QueuedPhotoTile", component: QueuedPhotoTile } satisfies ExampleMeta;

export const Default: Example = {
  name: "Two photos on their way up, and one that failed",
  render: () => (
    <div className="max-w-[420px]">
      <PhotoGrid editing>
        <QueuedPhotoTile photo={{ id: "a", previewUrl: PHOTO.wheels, status: "uploading" }} />
        <QueuedPhotoTile photo={{ id: "b", previewUrl: PHOTO.exhaust, status: "queued" }} />
        <QueuedPhotoTile photo={{ id: "c", previewUrl: PHOTO.golfRWheel, status: "failed", error: "Upload failed.", retryable: true }} />
      </PhotoGrid>
    </div>
  ),
};
