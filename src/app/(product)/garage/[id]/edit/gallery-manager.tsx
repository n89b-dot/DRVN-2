"use client";

import { useRef, useState, useTransition } from "react";

import { COVER_FRAMES } from "@/lib/cars/focal";
import type { CarImage } from "@/lib/database.types";
import { PHOTO_LIMITS, photoLimitReached, photoLimitsLine } from "@/lib/photo-limits";
import { useUploadQueue } from "@/lib/use-upload-queue";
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
  QueuedPhotoFailures,
  QueuedPhotoTile,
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
  /** Said when a drop or a choice brought more photos than there is room for. */
  const [photoNote, setPhotoNote] = useState<string | null>(null);
  const [transitionPending, startTransition] = useTransition();
  const [mutationPending, setMutationPending] = useState(false);
  const pending = transitionPending || mutationPending;
  const mutationBusy = useRef(false);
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

  // The upload queue, as on the sell form: each photo shows at once with
  // its own progress, and a failure is that photo's own, with its own Retry.
  // A photo is saved to the gallery the moment it is up. If that save isn't
  // confirmed, Retry saves the same upload again (the database adopts a
  // photo it already holds by its address), so nothing is sent twice.
  const queue = useUploadQueue({
    bucket: "car-images",
    pathPrefix: `${userId}/${carId}`,
    // One at a time: photos join the gallery in the order they were chosen,
    // so the first one chosen for an empty gallery is the cover.
    inOrder: true,
    onUploaded: async ({ url }) => {
      try {
        const saved = await addCarImage(carId, url);
        if (saved.error || !saved.image) return { error: saved.error ?? "Couldn't confirm this photo was added. Try again." };
        const image = saved.image;
        setOrdered((current) => (current.some((item) => item.id === image.id) ? current : [...current, image]));
      } catch {
        return { error: "Your photo uploaded, but the gallery save wasn't confirmed. Retry to finish adding it." };
      }
    },
  });
  const uploading = queue.uploading;
  const queued = queue.items.filter((item) => item.status !== "done");

  /** More than there is room for: the first that fit are taken, and the
   *  owner is told, as on the sell form. */
  function handleFiles(files: FileList | null) {
    if (!files?.length) return;
    const room = Math.max(0, PHOTO_LIMITS.car.max - ordered.length - queued.length);
    const taken = Array.from(files).slice(0, room);
    setPhotoNote(taken.length < files.length ? photoLimitReached("car") : null);
    if (taken.length) queue.addFiles(taken);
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
        </FieldError>
      )}
      {ordered.length > 0 || queued.length > 0 ? (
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
          {queued.map((item) => (
            <QueuedPhotoTile key={item.id} photo={item} />
          ))}
        </SortableGrid>
      ) : null}
      <div className="mt-3 grid gap-3 empty:hidden">
        <QueuedPhotoFailures photos={queued} onRetry={queue.retry} onRemove={queue.remove} />
      </div>

      {/* The documented `.drop` pattern is the upload control — it doubles
          as the section's empty-state invitation. */}
      {ordered.length + queued.length < PHOTO_LIMITS.car.max && (
        <DropZone
          onFiles={handleFiles}
          busy={uploading || pending}
          className="mt-4"
          title={ordered.length ? "Add more photos" : "Add the first photos"}
          body={ordered.length ? "Drop images here, or click to choose." : "Drop images here, or click to choose. The first upload becomes the cover."}
          limits={photoLimitsLine("car")}
        />
      )}
      {photoNote && <FieldHint aria-live="polite">{photoNote}</FieldHint>}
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
