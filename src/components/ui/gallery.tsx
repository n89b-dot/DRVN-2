"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { cx } from "@/lib/format";
import { photoShape } from "@/lib/photo-shape";

import { Dialog } from "./dialog";
import { PhotoImage } from "./photo-image";
import { Ruler } from "./ruler";
import { SharedPhoto } from "./shared-photo";

/** A photo, with the size the member's browser stored when it was added
 *  (`listing_images.width` / `height`), when there is one. */
export type GalleryImage = { url: string; alt?: string | null; width?: number | null; height?: number | null };

/**
 * Interactive gallery: a selected hero image with clickable thumbnail
 * buttons, plus a full-screen lightbox (next/prev, keyboard nav, position
 * indicator, touch swipe, a zoom step). Built on Dialog
 * (src/components/ui/dialog.tsx) for the accessibility plumbing — focus
 * trap, Escape, focus restore, scroll lock — this only adds the
 * gallery-specific chrome.
 *
 * The hero and lightbox reuse `next/image` (via the existing media pipeline
 * — next.config.ts allows the Supabase storage host, so these still resize
 * and serve AVIF/WebP) for the on-page image; the lightbox's zoomed state
 * swaps to a plain `<img>` so the zoom can exceed the box the optimizer
 * would otherwise crop it to.
 */
export function Gallery({
  images,
  sizes = "(max-width: 768px) 100vw, 50vw",
  label = "Photo",
  share,
}: {
  images: GalleryImage[];
  sizes?: string;
  label?: string;
  /** A SharedPhoto name: the part card's photo grows into this one. */
  share?: string;
}) {
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);

  if (images.length === 0) return null;

  const clampedActive = Math.min(active, images.length - 1);
  const hero = images[clampedActive];
  // The frame takes the cover photo's shape, as the part's card does: 4:3
  // for a wide photo (or one whose size isn't stored), square for a square
  // or upright one. Known before anything loads, so the frame holds its
  // space, and it stays put while the member looks through the others.
  const shape = photoShape(images[0]?.width, images[0]?.height);

  // On a part's page the card's photo grows into this one (SharedPhoto).
  const heroButton = (
    <button
      type="button"
      className={cx("gallery__hero", shape === "square" && "gallery__hero--square")}
      onClick={() => setOpen(true)}
      aria-label={`View full-screen — image ${clampedActive + 1} of ${images.length}${
        hero.alt ? `, ${hero.alt}` : ""
      }`}
    >
      <PhotoImage
        key={hero.url}
        src={hero.url}
        alt={hero.alt ?? label}
        fill
        sizes={sizes}
        // `priority` is deprecated in Next 16; the first hero is the
        // listing page's largest paint, so it loads eagerly at high priority.
        loading={clampedActive === 0 ? "eager" : "lazy"}
        fetchPriority={clampedActive === 0 ? "high" : undefined}
        className="object-cover"
      />
      {images.length > 1 && (
        <span className="gallery__count" aria-hidden="true">
          {clampedActive + 1} / {images.length}
        </span>
      )}
    </button>
  );

  return (
    <div className="gallery">
      {share ? <SharedPhoto name={share}>{heroButton}</SharedPhoto> : heroButton}

      {/* The thumbnails scroll sideways with the next one showing, and the
          Ruler's needle stands under the photo that is shown. */}
      {images.length > 1 && (
        <Ruler className="gallery__ruler">
        <div className="gallery__thumbs" role="tablist" aria-label={`${label} thumbnails`}>
          {images.map((image, index) => (
            <button
              key={`${image.url}-${index}`}
              type="button"
              role="tab"
              aria-selected={index === clampedActive}
              aria-label={`Show image ${index + 1} of ${images.length}`}
              onClick={() => setActive(index)}
              className={`gallery__thumb ${index === clampedActive ? "is-active" : ""}`}
            >
              <PhotoImage src={image.url} alt="" fill sizes="64px" className="object-cover" />
            </button>
          ))}
        </div>
        </Ruler>
      )}

      <GalleryLightbox
        images={images}
        index={clampedActive}
        onIndexChange={setActive}
        open={open}
        onClose={() => setOpen(false)}
        label={label}
      />
    </div>
  );
}

/**
 * The lightbox on its own — split out so galleries with a different on-page
 * layout (the asymmetric `VehicleGallery`, activity image grids) can drive
 * the same full-screen viewer from their own thumbnail chrome instead of
 * duplicating nav/keyboard/swipe/zoom logic.
 */
export function GalleryLightbox({
  images,
  index,
  onIndexChange,
  open,
  onClose,
  label = "Photo",
}: {
  images: GalleryImage[];
  index: number;
  onIndexChange: (index: number) => void;
  open: boolean;
  onClose: () => void;
  label?: string;
}) {
  const [zoomed, setZoomed] = useState(false);
  const touchStartX = useRef<number | null>(null);

  // Reset the zoom step whenever `open` changes, without a setState-in-effect
  // (which would cascade an extra render) — this is the render-time "adjust
  // state" pattern React recommends in its place (a ref can't be read during
  // render, so this tracks the previous value in state instead).
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (!open && zoomed) setZoomed(false);
  }

  const count = images.length;
  const safeIndex = count ? ((index % count) + count) % count : 0;
  const current = images[safeIndex];

  const goto = useCallback(
    (next: number) => {
      if (!count) return;
      onIndexChange(((next % count) + count) % count);
      setZoomed(false);
    },
    [count, onIndexChange]
  );

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft") goto(safeIndex - 1);
      if (event.key === "ArrowRight") goto(safeIndex + 1);
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [open, safeIndex, goto]);

  if (!open || !current) return null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      label={`${label} — full-screen gallery`}
      align="center"
      className="lightbox"
    >
      <div
        className="lightbox__stage"
        onTouchStart={(event) => {
          touchStartX.current = event.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(event) => {
          const start = touchStartX.current;
          touchStartX.current = null;
          if (start === null) return;
          const end = event.changedTouches[0]?.clientX;
          if (end === undefined) return;
          const delta = end - start;
          // A short tap shouldn't be read as a swipe.
          if (Math.abs(delta) < 40) return;
          if (delta > 0) goto(safeIndex - 1);
          else goto(safeIndex + 1);
        }}
      >
        {count > 1 && (
          <button
            type="button"
            className="lightbox__nav lightbox__nav--prev"
            onClick={() => goto(safeIndex - 1)}
            aria-label="Previous photo"
          >
            ‹
          </button>
        )}

        <button
          type="button"
          className={`lightbox__img ${zoomed ? "is-zoomed" : ""}`}
          onClick={() => setZoomed((z) => !z)}
          aria-label={zoomed ? "Zoom out" : "Zoom in"}
        >
          {/* A plain img, not next/image: zoom needs to render past whatever
              box the optimizer would otherwise fit it to. */}
          <PhotoImage plain src={current.url} alt={current.alt ?? label} />
        </button>

        {count > 1 && (
          <button
            type="button"
            className="lightbox__nav lightbox__nav--next"
            onClick={() => goto(safeIndex + 1)}
            aria-label="Next photo"
          >
            ›
          </button>
        )}
      </div>

      <div className="lightbox__foot">
        <p className="lightbox__alt">{current.alt ?? label}</p>
        {count > 1 && (
          <span className="lightbox__count" aria-live="polite">
            {safeIndex + 1} / {count}
          </span>
        )}
      </div>
    </Dialog>
  );
}

/**
 * A car's photos as an even grid (the Photos tab of a car's page): one under
 * another on a phone, two across from 640px, three from 1024px, tops level.
 * Each tile takes its photo's shape, as a part's card does: 4:3 for a wide
 * photo, square for a square or upright one. A car's photos have no stored
 * size, so the shape is read when the photo loads (4:3 until then). Nothing
 * depends on how many photos there are. With `onSelect`, a tile is a button
 * that opens the larger view.
 */
export function VehicleGallery({
  images,
  onSelect,
}: {
  images: GalleryImage[];
  onSelect?: (index: number) => void;
}) {
  if (!images.length) return null;
  return (
    <ul className="vgallery" aria-label="Photos">
      {images.map((image, index) => (
        <li key={`${image.url}-${index}`}>
          <VehicleTile image={image} index={index} count={images.length} onSelect={onSelect} />
        </li>
      ))}
    </ul>
  );
}

function VehicleTile({
  image,
  index,
  count,
  onSelect,
}: {
  image: GalleryImage;
  index: number;
  count: number;
  onSelect?: (index: number) => void;
}) {
  const stored = image.width && image.height ? photoShape(image.width, image.height) : null;
  const [loaded, setLoaded] = useState<"wide" | "square" | null>(null);
  const shape = stored ?? loaded ?? "wide";
  const alt = image.alt ?? "Car photo";
  const photo = (
    <PhotoImage
      src={image.url}
      alt={onSelect ? "" : alt}
      fill
      sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 33vw"
      loading={index < 3 ? "eager" : "lazy"}
      className="object-cover"
      onLoad={(event) => {
        const img = event.currentTarget;
        if (!stored && img.naturalWidth && img.naturalHeight) setLoaded(photoShape(img.naturalWidth, img.naturalHeight));
      }}
    />
  );
  const className = cx("vgallery__tile", shape === "square" && "vgallery__tile--square");
  if (!onSelect) return <div className={className}>{photo}</div>;
  return (
    <button
      type="button"
      className={className}
      onClick={() => onSelect(index)}
      aria-label={`View full-screen — image ${index + 1} of ${count}${image.alt ? `, ${image.alt}` : ""}`}
    >
      {photo}
    </button>
  );
}
