-- 20261220160000: actor_name is for DRVN's own notice functions only.
--
-- public.actor_name(uuid) is security definer and reads a profile's name by
-- id, past the profile rules (a suspended member's profile is hidden from
-- everyone but themself, staff and the people they dealt with). It is called
-- only from the notice trigger functions (notify_on_follow, notify_on_like,
-- notify_on_save, notify_on_question, notify_on_review, notify_on_message,
-- deliver_followed_seller_notices), which are security definer themselves
-- and run as the owner, so they keep it. No member, signed in or not, may
-- call it directly now. Changes no row.
--
-- The other security-definer functions a member can call with an id were
-- checked: none returns a member's name, contact or address
-- (profile_is_visible and is_suspended answer yes or no; username_available
-- takes a name, not an id).

revoke all on function public.actor_name(uuid) from public, anon, authenticated;
grant execute on function public.actor_name(uuid) to service_role;
