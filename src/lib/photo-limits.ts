import { SERVER_UPLOAD_MAX_BYTES } from "@/lib/upload-limits";

/**
 * What each uploader takes, said before a photo is chosen (Neil's rulings of
 * 26 December 2026: limits up front, in one wording, everywhere).
 *
 * The numbers are the ones already enforced, not new ones:
 *  - a listing keeps 12 photos (`keepValidGalleryImages(…, 12, …)` in
 *    sell/actions.ts and `save_listing_creation`);
 *  - a car's gallery holds 48 (`edit_car_gallery` in the database);
 *  - each side of a dispute attaches 8 (`dispute_evidence_attach_cap`);
 *  - a photo sent through the photo route is at most 4 MB once the browser
 *    has made it smaller (`SERVER_UPLOAD_MAX_BYTES`); evidence is kept
 *    exactly as taken, so its own 10 MB limit (the bucket's, and
 *    uploadImages' default) is the limit on the file itself.
 * `photo-limits.test.ts` reads those places and fails if one moves.
 */
export const PHOTO_LIMITS = {
  listing: { max: 12, maxBytes: SERVER_UPLOAD_MAX_BYTES, shrunk: true },
  car: { max: 48, maxBytes: SERVER_UPLOAD_MAX_BYTES, shrunk: true },
  evidence: { max: 8, maxBytes: 10 * 1024 * 1024, shrunk: false },
} as const;

export type PhotoLimitKind = keyof typeof PHOTO_LIMITS;

/** The one line under every uploader: how many, which types, how large. */
export function photoLimitsLine(kind: PhotoLimitKind): string {
  const { max, maxBytes, shrunk } = PHOTO_LIMITS[kind];
  const mb = Math.round(maxBytes / (1024 * 1024));
  return `Up to ${max} photos. JPEG, PNG or WebP, ${mb} MB each.${shrunk ? " A larger photo is made smaller first." : ""}`;
}

/** Said when more photos were chosen than there is room for. */
export function photoLimitReached(kind: PhotoLimitKind): string {
  const what = kind === "listing" ? "A listing takes" : kind === "car" ? "A car takes" : "Each side of a dispute adds";
  return `${what} up to ${PHOTO_LIMITS[kind].max} photos.`;
}
