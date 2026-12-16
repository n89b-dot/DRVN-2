"use client";

import Image from "next/image";

import { cx, initialOf } from "@/lib/format";
import { usePhotoFallback } from "./photo-image";

import { Icon } from "./icons";
import { Badge } from "./badge";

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

/** Documented `sizes` presets, matched to how this component is actually used
 *  around the app — a full-bleed hero, a card in a 2-4 col grid, a small
 *  fixed-size thumbnail, or a fixed-size avatar/monogram-scale crop. Callers
 *  can still pass any raw `sizes` string; these just name the common cases so
 *  a caller isn't guessing at a viewport-width formula. */
export const MEDIA_SIZES = {
  /** Page hero. Heroes sit inside `.wrap` (max 1200px less the 40px
   *  gutters), so past that width they never render wider than 1120px —
   *  a bare `100vw` made 2× desktops fetch the 3840px variant, the slowest
   *  encode the optimizer does. */
  hero: "(min-width: 1200px) 1120px, 100vw",
  /** Large in-column feature image (e.g. a PDP gallery hero at desktop). */
  feature: "(min-width: 981px) 60vw, 100vw",
  /** Garage/Home vehicle presentation — a leading section image, larger than
   *  a card but never a hero. */
  vehicle: "(min-width: 981px) 420px, (min-width: 640px) 50vw, 100vw",
  /** A card in a 2–4 column grid. */
  card: "(min-width: 768px) 33vw, 50vw",
  /** Compact row media in a ledger/list line (~56–90px box). */
  row: "96px",
  /** Small fixed-size thumbnail (~84–120px box). */
  thumb: "120px",
  /** Monogram-scale crop. */
  avatar: "88px",
} as const;

export type MediaRole = keyof typeof MEDIA_SIZES;

export function Media({
  src,
  alt,
  className = "",
  fallbackClassName = "",
  fallback,
  frame,
  role,
  sizes,
  focal,
  eager = false,
}: {
  src?: string;
  alt: string;
  className?: string;
  /** Extra classes for the no-photo plate only. Card covers pass
   *  `plate-undrawn` so an unphotographed listing reads as a plate that
   *  hasn't been drawn yet rather than a dead grey block. Thumbnails and
   *  inline media leave it off and keep the plain fallback. */
  fallbackClassName?: string;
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
}) {
  const resolvedSizes = sizes ?? MEDIA_SIZES[role ?? "card"];
  const leading = eager || role === "hero";
  // #105: a member photo that reached the page unsigned, or whose link the
  // storage layer refused (an expired or unsigned link), shows the no-photo
  // plate instead of a broken image. Keyed by src, so a new photo gets a try.
  const { shown, onError } = usePhotoFallback(src);
  const framed = cx(frame === "thumb" && "order__img", className);
  if (!shown) {
    // The plate variants carry a drawn mark; the plain fallback stays empty so
    // thumbnails and inline media don't sprout a badge at 40px.
    const marked = fallback !== undefined || fallbackClassName.includes("plate-undrawn");
    return (
      <span
        className={cx("block bg-img-fallback", marked && "plate-undrawn", fallbackClassName, framed)}
        // With no words (alt=""), the picture is decoration, as the photo would be.
        aria-label={alt || undefined}
        role={alt ? "img" : undefined}
        aria-hidden={alt ? undefined : true}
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
    <span className={cx("relative block overflow-hidden bg-img-fallback", framed)}>
      {/* Optimization is on: next.config.ts allows the Supabase storage host,
          so these resize and serve AVIF/WebP instead of full-size originals. */}
      <Image
        src={shown}
        alt={alt}
        fill
        sizes={resolvedSizes}
        loading={leading ? "eager" : "lazy"}
        fetchPriority={leading ? "high" : undefined}
        className="object-cover"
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

export function MetadataTags({ tags }: { tags: string[] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {tags.map((tag) => (
        <Badge tone="muted" key={tag}>
          {tag}
        </Badge>
      ))}
    </div>
  );
}
