/**
 * A part photo's shape on its card (Tuner 5.1): a square photo is shown
 * square, every other photo at 4:3. The size is what the member's browser
 * reported when the photo was added, so nothing else relies on it.
 */

export type PhotoShape = "wide" | "square";

/** Sides within this share of each other count as square: a phone's 1:1
 *  crop, or a square photo a few pixels off. 4:5 and 5:4 are not. */
export const SQUARE_TOLERANCE = 0.04;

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

/** Square only when the sides are close to equal; 4:3 in every other case,
 *  including when the size is not known. */
export function photoShape(width?: number | null, height?: number | null): PhotoShape {
  const size = photoSize(width, height);
  if (!size) return "wide";
  const long = Math.max(size.width, size.height);
  const short = Math.min(size.width, size.height);
  return (long - short) / long <= SQUARE_TOLERANCE ? "square" : "wide";
}
