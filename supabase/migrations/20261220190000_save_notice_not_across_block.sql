-- Round 9: a save tells the owner nothing across a block, as a like already
-- doesn't (20261216110000). The save itself still stands, silently, as it
-- does for an unknown target or a vanished owner.
--
-- public.notify_on_save() is re-created as 20261208190000 left it, with only
-- the block check added, and its execute right narrowed to the service role
-- like notify_on_like's: it runs as a trigger, which needs no grant.
--
-- Safe in either order with the app: the app doesn't call it.

create or replace function public.notify_on_save()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_owner uuid;
  v_href text;
  v_title text;
  v_kind text := 'save';
  -- A saved *part* is market interest, not someone admiring your build. The PRD
  -- keeps the two columns separate, and the two have different preferences.
  v_section text := 'engagement';
begin
  if new.target_type = 'car' then
    select c.owner_id, '/cars/' || c.slug into v_owner, v_href
    from public.cars c where c.id = new.target_id;
    v_title := public.actor_name(new.user_id) || ' saved your build';
  elsif new.target_type = 'listing' then
    select l.seller_id, '/listings/' || l.id into v_owner, v_href
    from public.listings l where l.id = new.target_id;
    v_title := public.actor_name(new.user_id) || ' saved your part';
    v_kind := 'listing_save';
    v_section := 'marketplace';
  elsif new.target_type = 'profile' then
    v_owner := new.target_id;
    v_title := public.actor_name(new.user_id) || ' saved your profile';
    select '/u/' || username into v_href from public.profiles where id = new.user_id;
  end if;

  -- Unknown target or vanished owner: the save still stands, silently. So
  -- does one across a block, either way round.
  if v_owner is not null and not exists (
    select 1 from public.member_blocks b
     where (b.blocker_id = v_owner and b.blocked_id = new.user_id)
        or (b.blocker_id = new.user_id and b.blocked_id = v_owner)
  ) then
    perform public.notify(v_owner, v_kind, v_section, v_title, null, v_href, new.user_id);
  end if;
  return new;
end;
$function$;

revoke all on function public.notify_on_save() from public, anon, authenticated;
grant execute on function public.notify_on_save() to service_role;

comment on function public.notify_on_save() is
  'After a save: tells the owner "{name} saved your build", "{name} saved your part" or "{name} saved your profile". Never their own, never across a block. 20261220190000.';
