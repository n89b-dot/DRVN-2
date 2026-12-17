/**
 * The one name a part's photo travels under, on the card and its page
 * (SharedPhoto). A plain module, not a client one, so a page drawn on the
 * server can name the photo too.
 */
export function partPhotoName(partId: string): string {
  return `part-photo-${partId}`;
}
