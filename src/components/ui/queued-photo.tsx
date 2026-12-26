import { FieldError } from "./field-message";
import { PhotoTag, PhotoTile } from "./photo-grid";
import { TextLink } from "./text-link";

/** A photo on its way up, as the upload queue (`useUploadQueue`) holds it. */
export type QueuedPhoto = {
  id: string;
  /** The local preview, shown the moment the photo is chosen. */
  previewUrl: string;
  status: "queued" | "uploading" | "done" | "failed";
  error?: string;
  retryable?: boolean;
};

/**
 * One chosen photo while it uploads: its own preview, dimmed, with the word
 * for where it is ("Uploading…", "Failed"). It sits in the photo grid beside
 * the photos already added, so each photo shows at once and reports for
 * itself. Every uploader draws it: the sell form, a car's gallery, dispute
 * evidence.
 */
export function QueuedPhotoTile({ photo, as, className }: { photo: QueuedPhoto; as?: "div" | "span"; className?: string }) {
  return (
    <PhotoTile as={as} className={className}>
      {/* A local blob: preview, so a plain img. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo.previewUrl} alt="" className="h-full w-full object-cover opacity-75" />
      <PhotoTag>{photo.status === "failed" ? "Failed" : "Uploading…"}</PhotoTag>
    </PhotoTile>
  );
}

const PRESS = "pointer-coarse:inline-flex pointer-coarse:min-h-10 pointer-coarse:items-center";

/**
 * Why each failed photo failed, with its own Retry and Remove, beside the
 * grid rather than squeezed under a small tile. Retry is offered only where
 * trying again can work (a file that is too large fails the same way twice).
 * Draws nothing when no photo has failed.
 */
export function QueuedPhotoFailures({
  photos,
  onRetry,
  onRemove,
}: {
  photos: QueuedPhoto[];
  onRetry: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <>
      {photos
        .filter((photo) => photo.status === "failed")
        .map((photo) => (
          <FieldError key={photo.id} className="flex-wrap">
            <span>{photo.error}</span>
            {photo.retryable && (
              <TextLink onClick={() => onRetry(photo.id)} className={PRESS}>
                Retry
              </TextLink>
            )}
            <TextLink onClick={() => onRemove(photo.id)} className={PRESS}>
              Remove
            </TextLink>
          </FieldError>
        ))}
    </>
  );
}
