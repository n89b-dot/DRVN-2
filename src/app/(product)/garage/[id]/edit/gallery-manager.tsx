"use client";

import { useRef, useState, useTransition } from "react";

import { COVER_FRAMES } from "@/lib/cars/focal";
import type { CarImage } from "@/lib/database.types";
import { uploadFailureMessage, uploadImages } from "@/lib/media-upload";
import {
  Block,
  Button,
  ConfirmDialog,
  Dialog,
  DialogActions,
  DialogPanel,
  DialogTitle,
  DropZone,
  FieldError,
  FieldHint,
  Media,
  PhotoAction,
  PhotoActionBar,
  photoActionClass,
  photoGridClass,
  PhotoImage,
  PhotoTag,
  PhotoTile,
  PlainInput,
  Pressable,
  SectionLabel,
  SortableGrid,
  SortableItem,
  TextLink,
  TileHead,
} from "@/components/ui";

import {
  addCarImage,
  deleteCarImage,
  reorderCarImages,
  setCoverFocal,
  setCoverImage,
  updateCarImageAlt,
} from "../../actions";

export function GalleryManager({
  carId,
  userId,
  images,
  coverImageUrl,
  coverFocal,
}: {
  carId: string;
  userId: string;
  images: CarImage[];
  coverImageUrl: string | null;
  /** Current framing focal point (0043), null = centered. */
  coverFocal?: { x: number | null; y: number | null };
}) {
  const [framing, setFraming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedFiles, setFailedFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [transitionPending, startTransition] = useTransition();
  const [mutationPending, setMutationPending] = useState(false);
  const pending = transitionPending || mutationPending;
  const mutationBusy = useRef(false);
  const [pendingUploads, setPendingUploads] = useState<{ url: string; file: File }[]>([]);
  const [editingAlt, setEditingAlt] = useState<string | null>(null);

  // Local order for optimistic drag-and-drop; server order wins on refresh
  // (the render-time "adjust state when props change" pattern).
  const [ordered, setOrdered] = useState(images);
  const [prevImages, setPrevImages] = useState(images);
  if (images !== prevImages) {
    setPrevImages(images);
    setOrdered(images);
  }

  const currentCoverUrl = coverImageUrl ?? ordered[0]?.url ?? null;

  async function mutate(action: () => Promise<{ error?: string }>, after?: () => void) {
    if (mutationBusy.current) return;
    mutationBusy.current = true;
    setMutationPending(true);
    setError(null);
    try {
      const result = await action();
      if (result.error) { setError(result.error); return false; }
      after?.();
      return true;
    } catch {
      setError("Couldn't confirm the gallery change. Try again or refresh to check it.");
      return false;
    } finally { mutationBusy.current = false; setMutationPending(false); }
  }

  function saveOrder(ids: string[]) {
    if (pending || uploading || mutationBusy.current) return;
    const previous = ordered;
    const byId = new Map(previous.map((image) => [image.id, image]));
    setOrdered(ids.flatMap((id) => byId.has(id) ? [byId.get(id)!] : []));
    startTransition(async () => {
      if (!await mutate(() => reorderCarImages(carId, ids))) setOrdered(previous);
    });
  }

  function move(index: number, offset: number) {
    const ids = ordered.map(image => image.id);
    [ids[index], ids[index + offset]] = [ids[index + offset], ids[index]];
    saveOrder(ids);
  }

  async function attachUploads(uploads: { url: string; file: File }[]) {
    const remaining: typeof uploads = [];
    for (const upload of uploads) {
      try {
        const saved = await addCarImage(carId, upload.url);
        if (saved.error || !saved.image) {
          setError(saved.error ?? "Couldn't confirm this photo was added. Try again.");
          remaining.push(upload);
        } else {
          const image = saved.image;
          setOrdered(current => current.some(item => item.id === image.id) ? current : [...current, image]);
        }
      } catch {
        setError("Your photo uploaded, but the gallery save wasn't confirmed. Retry to finish adding it.");
        remaining.push(upload);
      }
    }
    setPendingUploads(remaining);
  }

  async function handleFiles(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    setFailedFiles([]);
    setUploading(true);
    const failed: File[] = [];

    try {
      const result = await uploadImages({
        files,
        bucket: "car-images",
        pathPrefix: `${userId}/${carId}`,
        // Public photography (§S4): orientation, resize, EXIF/GPS strip.
        normalize: true,
      });
      // Every photo that didn't make it, by name and reason — not just the
      // last one (N64).
      if (result.failed.length) setError(uploadFailureMessage(result.failed));
      for (const failure of result.failed) {
        // Only failures a retry could actually fix feed the Retry list —
        // an oversize or non-image file will fail again identically.
        if (failure.retryable) failed.push(failure.file);
      }
      await attachUploads(result.uploaded);
    } catch {
      setError("Couldn't finish uploading. Select the files again or retry.");
      failed.push(...Array.from(files));
    } finally {
      setUploading(false);
      setFailedFiles(failed);
    }
  }

  function retryFailed() {
    if (uploading || pending) return;
    startTransition(async () => {
      setError(null);
      if (pendingUploads.length) { await attachUploads(pendingUploads); return; }
      if (failedFiles.length) {
        const dt = new DataTransfer();
        failedFiles.forEach(file => dt.items.add(file));
        await handleFiles(dt.files);
      }
    });
  }

  return (
    <Block as="section" aria-label="Photos">
      {/* The instructions were the heading, and on a phone they pushed
          "Frame the cover" into a three-line column beside them. */}
      <TileHead
        as="h2"
        label="Photos"
        end={
          currentCoverUrl ? (
            <TextLink onClick={() => setFraming(true)} press>
              Frame the cover
            </TextLink>
          ) : undefined
        }
      />
      <FieldHint className="-mt-2 mb-3">Drag to reorder. The first is the cover; each photo&apos;s own buttons move it, make it the cover, describe it or delete it.</FieldHint>

      {currentCoverUrl && (
        <FramingDialog
          open={framing}
          onClose={() => setFraming(false)}
          carId={carId}
          coverUrl={currentCoverUrl}
          initial={coverFocal ?? { x: null, y: null }}
        />
      )}
      {error && (
        <FieldError as="div" aria-live="polite" className="mt-3 flex items-center gap-3">
          <span>{error}</span>
          {(failedFiles.length > 0 || pendingUploads.length > 0) && (
            <TextLink
              onClick={retryFailed}
              className="pointer-coarse:inline-flex pointer-coarse:min-h-10 pointer-coarse:items-center"
            >
              Retry
            </TextLink>
          )}
        </FieldError>
      )}
      {ordered.length > 0 ? (
        <SortableGrid
          ids={ordered.map((image) => image.id)}
          onReorder={saveOrder}
          className={photoGridClass({ editing: true }, "list-none p-0 m-0")}
        >
          {ordered.map((image, index) => {
            const isCover = currentCoverUrl === image.url;
            return (
              <SortableItem
                key={image.id}
                id={image.id}
                label={`Photo ${index + 1}`}
                className="grid content-start gap-2"
              >
                {/* The photograph stays clear (G-8): its word and its
                    controls sit in the row beneath it, shown at every
                    pointer, and the description is written below that. */}
                <PhotoTile>
                  <Media src={image.url} alt={image.alt ?? "Car photo"} className="h-full w-full" role="thumb" />
                </PhotoTile>

                <PhotoActionBar row="under">
                  {isCover && <PhotoTag under aria-hidden="true">Cover</PhotoTag>}
                  <PhotoAction inBar onClick={() => move(index, -1)} disabled={pending || uploading || index === 0} aria-label={`Move photo ${index + 1} earlier`}>
                    ↑
                  </PhotoAction>
                  <PhotoAction inBar onClick={() => move(index, 1)} disabled={pending || uploading || index === ordered.length - 1} aria-label={`Move photo ${index + 1} later`}>
                    ↓
                  </PhotoAction>
                  <PhotoAction inBar onClick={() => {
                      const fd = new FormData();
                      fd.set("car_id", carId);
                      fd.set("url", image.url);
                      startTransition(async () => { await mutate(() => setCoverImage(fd)); });
                    }} disabled={pending || uploading || isCover} aria-label={isCover ? `Photo ${index + 1} is the cover` : `Set photo ${index + 1} as cover`}>
                    ★
                  </PhotoAction>
                  <PhotoAction inBar onClick={() => setEditingAlt(editingAlt === image.id ? null : image.id)} aria-label={`Edit description for photo ${index + 1}`}>
                    ✎
                  </PhotoAction>
                  {/* The app's one confirmation idiom. */}
                  <ConfirmDialog
                    title={`Delete photo ${index + 1}?`}
                    consequences={[
                      "Removes this photo from the gallery permanently",
                      isCover ? "The next photo becomes the cover" : "Other photos are unaffected",
                    ]}
                    confirmLabel="Delete photo"
                    destructive
                    formAction={async (fd) => { await mutate(() => deleteCarImage(fd)); }}
                    pending={pending}
                    error={error}
                    triggerDisabled={pending || uploading}
                    hidden={{ image_id: image.id, car_id: carId }}
                    triggerClassName={photoActionClass(true)}
                  >
                    ✕
                  </ConfirmDialog>
                </PhotoActionBar>

                {editingAlt === image.id && (
                  <AltEditor image={image} carId={carId} onSaved={() => setEditingAlt(null)} />
                )}
              </SortableItem>
            );
          })}
        </SortableGrid>
      ) : null}

      {/* The documented `.drop` pattern is the upload control — it doubles
          as the section's empty-state invitation. */}
      <DropZone
        onFiles={(files) => startTransition(async () => { await handleFiles(files); })}
        busy={uploading || pending || pendingUploads.length > 0}
        className="mt-4"
        title={ordered.length ? "Add more photos" : "Add the first photos"}
        body={
          ordered.length
            ? "Drop images here, or click to choose. 4 MB max each; larger photos are shrunk first."
            : "Drop images here, or click to choose. The first upload becomes the cover."
        }
      />
    </Block>
  );
}

  /**
 * Cover framing (§S3): tap/click where the car is; every crop keeps that
 * point in frame via object-position. Non-destructive — the photo itself is
 * never touched.
 */
function FramingDialog({
  open,
  onClose,
  carId: framingCarId,
  coverUrl,
  initial,
}: {
  open: boolean;
  onClose: () => void;
  carId: string;
  coverUrl: string;
  initial: { x: number | null; y: number | null };
}) {
  const [point, setPoint] = useState({ x: initial.x ?? 0.5, y: initial.y ?? 0.5 });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, startSave] = useTransition();
  return (
    <Dialog open={open} onClose={onClose} label="Frame the cover" align="center">
      <DialogPanel className="text-left">
        <DialogTitle>Frame the cover</DialogTitle>
        <FieldHint className="mt-1" id={`${framingCarId}-framing-hint`}>
          Click where the car is, or move the mark with the arrow keys: the car page, your profile, the Garage and Home
          all keep that point in frame. The photo itself is never cropped.
        </FieldHint>
        <Pressable
          type="button"
          className="relative mt-3 block w-full cursor-crosshair overflow-hidden rounded-field p-0"
          aria-label="Pick the focal point"
          aria-describedby={`${framingCarId}-framing-hint ${framingCarId}-framing-at`}
          onClick={(event) => {
            // Enter or Space clicks with no pointer: the arrow keys move the mark.
            if (event.detail === 0) return;
            const rect = event.currentTarget.getBoundingClientRect();
            setPoint({
              x: clampFocal((event.clientX - rect.left) / rect.width),
              y: clampFocal((event.clientY - rect.top) / rect.height),
            });
          }}
          onKeyDown={(event) => {
            const step = nudge(event.key);
            if (!step) return;
            event.preventDefault();
            const by = event.shiftKey ? 0.01 : 0.05;
            setPoint((at) => ({ x: clampFocal(at.x + step[0] * by), y: clampFocal(at.y + step[1] * by) }));
          }}
        >
          { }
          <PhotoImage plain src={coverUrl} alt="Cover" className="block w-full" draggable={false} />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--on-ink)] shadow-[0_0_0_2px_var(--scrim)]"
            style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%` }}
          />
        </Pressable>
        {/* Each shape the cover is really drawn in, framed as it will be. */}
        <p id={`${framingCarId}-framing-at`} className="sr-only" aria-live="polite">
          {framingWords(point)}
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Framing previews">
          {COVER_FRAMES.map(({ ratio, label, pill }) => (
            <figure key={label} className="m-0">
              <span className={`block overflow-hidden ${pill ? "rounded-pill" : "rounded-field"} ${ratio}`}>
                <PhotoImage
                  plain
                  src={coverUrl}
                  alt=""
                  className="h-full w-full object-cover"
                  style={{ objectPosition: `${point.x * 100}% ${point.y * 100}%` }}
                />
              </span>
              <SectionLabel as="figcaption" className="!mb-0 mt-1">{label}</SectionLabel>
            </figure>
          ))}
        </div>
        {error && <FieldError>{error}</FieldError>}
        <DialogActions>
          <Button
            variant="live"
            className="flex-1"
            loading={saving}
            pendingLabel="Saving…"
            onClick={() => {
              setSaving(true);
              const fd = new FormData();
              fd.set("car_id", framingCarId);
              fd.set("focal_x", String(point.x));
              fd.set("focal_y", String(point.y));
              startSave(async () => {
                setError(null);
                try {
                  const result = await setCoverFocal(fd);
                  if (result.error) setError(result.error);
                  else onClose();
                } catch { setError("Couldn't save framing. Your choice is still here; try again."); }
                finally { setSaving(false); }
              });
            }}
          >
            Save framing
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </DialogActions>
      </DialogPanel>
    </Dialog>
  );
}

/** An arrow key's step for the framing mark, across and down; null for any other key. */
function nudge(key: string): [number, number] | null {
  if (key === "ArrowLeft") return [-1, 0];
  if (key === "ArrowRight") return [1, 0];
  if (key === "ArrowUp") return [0, -1];
  if (key === "ArrowDown") return [0, 1];
  return null;
}

/** Kept on the photo, at whole hundredths. */
function clampFocal(n: number): number {
  return Math.round(Math.min(1, Math.max(0, n)) * 100) / 100;
}

/** Where the mark is, as a screen reader hears it after each move. */
function framingWords(point: { x: number; y: number }): string {
  return `Framed at ${Math.round(point.x * 100)}% across, ${Math.round(point.y * 100)}% down.`;
}

function AltEditor({ image, carId, onSaved }: { image: CarImage; carId: string; onSaved: () => void }) {
  const [alt, setAlt] = useState(image.alt ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return <form onSubmit={event => {
    event.preventDefault();
    if (pending) return;
    const data = new FormData();
    data.set("car_id", carId); data.set("image_id", image.id); data.set("alt", alt);
    start(async () => {
      setError(null);
      try { const result = await updateCarImageAlt(data); if (result.error) setError(result.error); else onSaved(); }
      catch { setError("Couldn't save the description. Try again."); }
    });
  }} className="grid gap-1">
    <label htmlFor={`alt-${image.id}`} className="sr-only">Photo description</label>
    <PlainInput id={`alt-${image.id}`} name="alt" aria-invalid={error ? true : undefined} aria-describedby={error ? `alt-${image.id}-err` : undefined} value={alt} onChange={event => setAlt(event.target.value)} maxLength={200} readOnly={pending} placeholder="Describe this photo" className="max-w-none text-label pointer-coarse:min-h-10 pointer-coarse:text-body" autoFocus />
    <Button type="submit" variant="quiet" loading={pending} pendingLabel="Saving…">Save</Button>
    {error && <FieldError id={`alt-${image.id}-err`}>{error}</FieldError>}
  </form>;
}
