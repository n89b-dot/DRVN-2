/**
 * A part photo's shape on its card (Tuner 5.1; Neil's ruling of 13 December
 * 2026): a wide photo is shown at 4:3, a square or upright one square. An
 * upright phone photo (3:4) cut to 4:3 would keep 56% of it; square keeps
 * 75%. The size is what the member's browser reported when the photo was
 * added, so nothing else relies on it.
 */

export type PhotoShape = "wide" | "square";

/** A photo this much wider than tall, or more, is shown at 4:3: 5:4 is,
 *  1:1, 4:5 and 3:4 are not. */
export const WIDE_FROM = 1.15;

/** The largest side a stored size may have (the database's check). */
export const MAX_PHOTO_SIDE = 20_000;

export type PhotoSize = { width: number; height: number };

function side(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_PHOTO_SIDE ? value : null;
}

/** Both sides when both are whole numbers from 1 to 20,000, otherwise
 *  neither: the rule `public.listing_photo_size` applies when it stores one. */
export function photoSize(width: unknown, height: unknown): PhotoSize | null {
  const w = side(width);
  const h = side(height);
  return w && h ? { width: w, height: h } : null;
}

/** 4:3 when the photo is at least WIDE_FROM times as wide as it is tall,
 *  square otherwise. 4:3 when the size is not known. */
export function photoShape(width?: number | null, height?: number | null): PhotoShape {
  const size = photoSize(width, height);
  if (!size) return "wide";
  return size.width / size.height >= WIDE_FROM ? "wide" : "square";
}
