import { QueuedPhotoFailures } from "@/components/ui";

import { PHOTO } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Photos/QueuedPhotoFailures", component: QueuedPhotoFailures } satisfies ExampleMeta;

export const Default: Example = {
  name: "One that can be tried again, and one that can't",
  render: () => (
    <div className="grid max-w-[480px] gap-3">
      <QueuedPhotoFailures
        photos={[
          { id: "a", previewUrl: PHOTO.wheels, status: "failed", error: "wheels.jpg failed to upload — check your connection and retry.", retryable: true },
          { id: "b", previewUrl: PHOTO.exhaust, status: "failed", error: "Photos only — notes.txt isn't an image.", retryable: false },
          { id: "c", previewUrl: PHOTO.golfRWheel, status: "uploading" },
        ]}
        onRetry={() => {}}
        onRemove={() => {}}
      />
    </div>
  ),
};
