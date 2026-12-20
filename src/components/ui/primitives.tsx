"use client";

import Image from "next/image";

import { MEDIA_SIZES } from "./media-sizes";

import { cx, initialOf } from "@/lib/format";
import { usePhotoFallback } from "./photo-image";
import { useDevelop } from "./use-develop";

import { Icon } from "./icons";

/** A person: their photo, or the first letter of their name when they have
 *  none, always in a circle (a part is a rounded square; a person is round).
 *  Named scale — xs 24 · s 32 · sm 40 · md 48 · ml 56 · lg 64 · xl 88. Sizes
 *  live in CSS (`.monogram--*`) so call sites can't invent off-system
 *  dimensions. */
const AVATAR_SIZES = {
  xs: "monogram--xs",
  s: "monogram--s",
  sm: "monogram--sm",
  md: "monogram--md",
  ml: "monogram--ml",
  lg: "", // base .monogram is 64px
  xl: "monogram--xl",
} as const;

export type AvatarSize = keyof typeof AVATAR_SIZES;

export function Avatar({
  size = "md",
  name,
  src,
  alt = "",
  className,
}: {
  size?: AvatarSize;
  /** Whose face it is: its first letter shows when there is no photo. */
  name: string | null | undefined;
  /** The member's photo. */
  src?: string | null;
  /** Says who it is, where nothing beside it does. Without it the face is
   *  decorative and hidden from screen readers: the name next to it speaks. */
  alt?: string;
  className?: string;
}) {
  return (
    <span className={cx("monogram shrink-0", AVATAR_SIZES[size], className)} aria-hidden={alt ? undefined : true}>
      {src ? <Media src={src} alt={alt} className="h-full w-full" role="avatar" /> : initialOf(name)}
    </span>
  );
}


export type MediaRole = keyof typeof MEDIA_SIZES;

export function Media({
  src,
  alt,
  className = "",
  fallback,
  frame,
  role,
  sizes,
  focal,
  eager = false,
  develops = false,
}: {
  src?: string;
  alt: string;
  className?: string;
  /** What the no-photo block stands for. `part`: the plain grey block with
   *  the picture mark (a part's card or page). `car`: the same block with the
   *  garage mark (DESIGN.md, Shape: "a plain grey block with the garage
   *  mark"). Left off, a missing photo is the plain fallback with no mark,
   *  for thumbnails too small to carry one. */
  fallback?: "part" | "car";
  /** `thumb`: the 64×48 row thumbnail at the field's corners, as a row's
   *  photo is drawn, for a photo set in a line outside an ObjectRow (a table
   *  cell, a page head). */
  frame?: "thumb";
  /** Semantic delivery hint — which rendered-size family this image belongs
   *  to. Prefer this over a raw `sizes` string so a row thumbnail can't
   *  silently fetch a card-sized asset (or a hero fetch a thumbnail). */
  role?: MediaRole;
  /** Raw `sizes` escape hatch for a layout the role presets don't cover.
   *  Wins over `role` when both are passed. */
  sizes?: string;
  /** Only the leading visible image should compete for early bandwidth.
   *  `role="hero"` implies it: a hero is the page's leading image by
   *  definition, and loading it lazily held back the largest paint. */
  eager?: boolean;
  /** Non-destructive framing (0043): 0..1 focal point kept in frame at every
   *  crop via object-position. Null/undefined = centered as before. */
  focal?: { x: number | null; y: number | null } | null;
  /** The one large photo at the head of a page: it develops as it lands
   *  (DESIGN.md, Movement). Never a thumbnail, or a photo in a list. */
  develops?: boolean;
}) {
  const resolvedSizes = sizes ?? MEDIA_SIZES[role ?? "card"];
  const leading = eager || role === "hero";
  // #105: a member photo that reached the page unsigned, or whose link the
  // storage layer refused (an expired or unsigned link), shows the no-photo
  // plate instead of a broken image. Keyed by src, so a new photo gets a try.
  const { shown, onError } = usePhotoFallback(src);
  const { key, className: developing, ref } = useDevelop(shown, develops);
  const framed = cx(frame === "thumb" && "order__img", className);
  if (!shown) {
    // The plate variants carry a drawn mark; the plain fallback stays empty so
    // thumbnails and inline media don't sprout a badge at 40px.
    const marked = fallback !== undefined;
    return (
      <span
        className={cx("block bg-canvas-3", marked && "plate-undrawn", framed)}
        /* A photo with no words of its own (alt="", its name beside it) is
           decoration either way: the block is hidden from a screen reader,
           not announced as a picture with no name. */
        {...(alt ? { role: "img", "aria-label": alt } : { "aria-hidden": true })}
      >
        {/* The mark on the plain block (`.undrawn__mark`, drawn without its
            circle here), so a missing photograph is held the same way
            everywhere: the picture for a part, the garage for a car. */}
        {marked && (
          <span className="undrawn__mark" aria-hidden="true" data-testid="no-photo">
            <Icon name={fallback === "car" ? "garage" : "image"} />
          </span>
        )}
      </span>
    );
  }

  return (
    <span className={cx("relative block overflow-hidden bg-canvas-3", framed)}>
      {/* Optimization is on: next.config.ts allows the Supabase storage host,
          so these resize and serve AVIF/WebP instead of full-size originals. */}
      <Image
        key={key}
        ref={ref}
        src={shown}
        alt={alt}
        fill
        sizes={resolvedSizes}
        loading={leading ? "eager" : "lazy"}
        fetchPriority={leading ? "high" : undefined}
        className={cx("object-cover", developing)}
        onError={onError}
        style={
          focal && focal.x !== null && focal.y !== null
            ? { objectPosition: `${Math.round(focal.x * 100)}% ${Math.round(focal.y * 100)}%` }
            : undefined
        }
      />
    </span>
  );
}
