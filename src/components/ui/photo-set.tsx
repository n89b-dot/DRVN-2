"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

import { GalleryLightbox, type GalleryImage } from "./gallery";

type PhotoSetContext = { images: GalleryImage[]; open: (index: number) => void };

const SetContext = createContext<PhotoSetContext | null>(null);

/**
 * A set of photos that open in the full-screen viewer (GalleryLightbox),
 * over the page: the photos of one message, the evidence on one dispute, a
 * part's photos at purchase. Enlarging a photo never opens a browser tab
 * (Neil's rulings of 26 December 2026: the viewer everywhere).
 *
 * `images` is the set, in order, and what the viewer steps through with its
 * arrows, swipe and counter. The page draws the photos itself, as
 * `PhotoTile view={index}` in a PhotoGrid (a message's photos are drawn by
 * MessageBubble the same way); PhotoSet adds no box of its own. Escape
 * closes the viewer and focus returns to the photo that was pressed, as the
 * viewer does everywhere.
 */
export function PhotoSet({ images, label = "Photo", children }: { images: GalleryImage[]; label?: string; children: ReactNode }) {
  const [at, setAt] = useState<number | null>(null);
  const value = useMemo(() => ({ images, open: (index: number) => setAt(index) }), [images]);
  return (
    <SetContext.Provider value={value}>
      {children}
      <GalleryLightbox images={images} index={at ?? 0} onIndexChange={setAt} open={at !== null} onClose={() => setAt(null)} label={label} />
    </SetContext.Provider>
  );
}

/**
 * One photo of a PhotoSet that opens the viewer at that photo. The photo is
 * drawn as the caller draws it (a `.thumb`, a `.bubble__photo`), and a clear
 * button lies over the whole of it (`.photo-open`), so a photo that opens
 * looks exactly like one that does not. The button's name says which photo
 * of how many, as the viewer's other openers do.
 */
export function PhotoSetButton({ index, title, className, children }: { index: number; title?: string; className?: string; children?: ReactNode }) {
  const set = useContext(SetContext);
  const image = set?.images[index];
  const count = set?.images.length ?? 0;
  return (
    <div className={className}>
      {children}
      <button
        type="button"
        className="photo-open"
        title={title}
        aria-label={`View full-screen — image ${index + 1} of ${count}${image?.alt ? `, ${image.alt}` : ""}`}
        onClick={() => set?.open(index)}
      />
    </div>
  );
}
