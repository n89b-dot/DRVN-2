/**
 * Which of Like and Save a part's page offers a member who isn't its seller.
 *
 * The database takes a new Like or Save on a part that is for sale, reserved
 * or sold (public.social_target_must_exist), and refuses one on any other
 * part: paused, archived or a draft, which a member with a deal on it can
 * still open. There the button is offered only to take back one already
 * made, since taking one back is never refused.
 */
export const MARKABLE_STATUSES = ["active", "reserved", "sold"] as const;

export function listingMarks({ status, liked, saved }: { status: string; liked: boolean; saved: boolean }) {
  const markable = (MARKABLE_STATUSES as readonly string[]).includes(status);
  return { like: markable || liked, save: markable || saved };
}
