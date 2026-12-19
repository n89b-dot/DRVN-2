-- A counted view is not a change to the listing.
--
-- listings.updated_at is the version a seller's edit, a status change and the
-- agent step are checked against. The touch trigger moved it on every update,
-- and bump_listing_view and record_listing_view update the row to add one to
-- view_count. So one signed-in member's look at a listing made the seller's
-- open edit fail as "changed since you opened it".
--
-- The trigger now stays out when the view count is what the update changes.
-- view_count is the only counter on the table, and only those two functions
-- change it: a member's own write to it is refused (guard_listing_member_write).
-- Every other update moves updated_at as before, also one that leaves the row's
-- own values alone: a photo-only or fitment-only edit updates the row for
-- exactly that. A counter column added later moves it too, until it is named
-- here.
create or replace trigger listings_touch_updated_at
  before update on public.listings
  for each row
  when (new.view_count = old.view_count)
  execute function public.touch_updated_at();
