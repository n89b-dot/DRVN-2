/**
 * A car's first photo is its cover (ruling of 26 December 2026).
 *
 * The database keeps the two apart: `car_images.position` is the order, and
 * `cars.cover_image_url` is the cover every page draws. Until this ruling an
 * owner could mark any photo the cover without moving it, so on some cars
 * the cover is not the photo at the front.
 *
 * Nothing is rewritten for those cars. Their editor opens with the cover
 * shown first and the rest in their saved order, which is what the car's
 * pages already show. The first time the owner changes the order, that
 * order is saved and its first photo is written as the cover
 * (`reorderCarImages`), and from then on the two agree.
 */
export function coverFirst<T extends { url: string }>(photos: T[], coverUrl: string | null | undefined): T[] {
  if (!coverUrl) return photos;
  const cover = photoObject(coverUrl);
  const at = photos.findIndex((photo) => photoObject(photo.url) === cover);
  if (at <= 0) return photos;
  return [photos[at], ...photos.slice(0, at), ...photos.slice(at + 1)];
}

/**
 * The stored photo an address names, however it was handed out: as the
 * database stores it, signed for the hour, or as a published photo's public
 * copy (src/lib/photo-urls.ts). The cover and the gallery are read apart, so
 * the same photo can arrive under two of these. Anything else is itself.
 */
function photoObject(url: string): string {
  const match = /\/storage\/v1\/object\/(?:sign|public)\/(?:public-)?([^/?#]+)\/([^?#]+)/.exec(url);
  if (!match) return url;
  try {
    return `${match[1]}/${decodeURIComponent(match[2])}`;
  } catch {
    return url;
  }
}
