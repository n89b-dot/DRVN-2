/**
 * Where an update's card leads.
 *
 * A post had a page of its own until December 2026. Those pages are gone
 * (PRD 2026-12 W-7), and the feeds that still show update cards go with Home's
 * rebuild. Until then a card opens the car the update is about, and an update
 * with no car has nowhere to lead, so the feeds leave its card out.
 */
export function updateCardHref(post: { carSlug?: string | null }): string | null {
  return post.carSlug ? `/cars/${post.carSlug}` : null;
}
