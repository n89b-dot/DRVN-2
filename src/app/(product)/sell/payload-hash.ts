import { createHash } from "node:crypto";

import type { GalleryImageInput } from "@/lib/media-url";

/**
 * What a save's photos are, for telling one save from another: which photos,
 * in what order, with what words. A photo's size is left out (Tuner 5.1): the
 * form can measure one after a save was sent, and a retry of that save must
 * still be the same save. The sizes still go to the database with the photos.
 */
export function photosForHash(images: GalleryImageInput[]): { url: string; alt: string | null }[];
export function photosForHash(images: GalleryImageInput[] | null): { url: string; alt: string | null }[] | null;
export function photosForHash(images: GalleryImageInput[] | null) {
  return images && images.map(({ url, alt }) => ({ url, alt }));
}

const sha256 = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

/** A new listing's save, as `claim_listing_creation` compares it on a retry. */
export function creationPayloadHash(save: {
  asDraft: boolean;
  fields: unknown;
  fitments: unknown;
  altNumbers: unknown;
  images: GalleryImageInput[];
  modItemId: string;
  importId: string;
  /** The agent choice the form sent (review finding 5), or null when it drew none. */
  agent: unknown;
}): string {
  return sha256({
    asDraft: save.asDraft,
    fields: save.fields,
    fitments: save.fitments,
    altNumbers: save.altNumbers,
    images: photosForHash(save.images),
    modItemId: save.modItemId,
    importId: save.importId,
    agent: save.agent,
  });
}

/** An edit's save, as `update_listing_atomic`'s request record compares it on a retry. */
export function editPayloadHash(save: {
  listing: string;
  expected: unknown;
  fields: unknown;
  images: GalleryImageInput[] | null;
  fitments: unknown;
  altNumbers: unknown;
  /** The agent choice the form sent (review finding 5), or null when it drew none. */
  agent: unknown;
  /** Whether this save also publishes the draft. */
  publish: boolean;
}): string {
  return sha256({
    listing: save.listing,
    expected: save.expected,
    fields: save.fields,
    images: photosForHash(save.images),
    fitments: save.fitments,
    altNumbers: save.altNumbers,
    agent: save.agent,
    publish: save.publish,
  });
}
