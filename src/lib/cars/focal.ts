/**
 * A car cover's framing (§S3, 0043): the 0..1 point its owner chose in
 * "Frame the cover", kept in frame by every crop of that photo. One framing,
 * used wherever the cover is drawn: the car page, the profile lead, the
 * Garage, Home's band, a car row. Null parts mean centred.
 */
export type CarFocal = { x: number | null; y: number | null };

/** The saved framing off a car row; null when none is saved. */
export function carFocal(car: { cover_focal_x?: number | null; cover_focal_y?: number | null } | null | undefined): CarFocal | null {
  if (!car || car.cover_focal_x == null || car.cover_focal_y == null) return null;
  return { x: car.cover_focal_x, y: car.cover_focal_y };
}

/** The shapes a cover is really drawn in, as "Frame the cover" previews
 *  them: change a shape in the stylesheet and change it here. */
export const COVER_FRAMES = [
  { label: "Car page", ratio: "aspect-[4/3]", pill: false },
  { label: "Profile", ratio: "aspect-video", pill: false },
  { label: "Garage", ratio: "aspect-square", pill: false },
  { label: "Home", ratio: "aspect-[3/2]", pill: true },
] as const;
