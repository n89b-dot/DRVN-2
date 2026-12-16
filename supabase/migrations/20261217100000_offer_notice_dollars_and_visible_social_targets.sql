-- Two small fixes found while drawing 6.4 (offers, messages and the agent).
--
-- 1. The notice for a new offer wrote its amount as a bare number
--    ("1,160.00"). It now writes it the way the agent's notices do
--    ("$1,160.00"). Listings are in dollars only (listings_currency_usd).
--    Everything else is unchanged: the title, the early return for an
--    offer declined at once, the kind, section, link and actor. Notices
--    already written are left as they are.
--
-- 2. A like or save only asked whether the car or part existed. The check
--    runs with the owner's rights, so it saw what a member can't, and a
--    member could like or save a private car or a part that is a draft,
--    paused, archived or removed, or whose seller is suspended, by its id.
--    A member's like or save now needs what they could read: a car that is
--    public (or theirs) with an owner who isn't suspended (or theirs), a part
--    that is active, reserved or sold with a seller who isn't suspended (or
--    theirs). The refusal is the same as for something that doesn't exist
--    (23503 "That is no longer there"), so the two can't be told apart.
--    A server path carrying no member (no request claims, or the service
--    role) still only needs the row to exist. Removing a like or save is a
--    delete, which this trigger doesn't see: a save made while a part was
--    live can be taken back after it is paused. Follows share the function:
--    their row names its member as follower_id, not user_id, so the member
--    is read from the row whichever table it is. A follow of anything but a
--    member is still refused by follows_target_type_check after this check.
--    The profile branch is unchanged.
--
-- Both functions are restated from their newest definitions
-- (notify_on_offer: 20261111130000_baseline; social_target_must_exist:
-- 20261208180000_drop_post_tables). The triggers that call them are not
-- touched, and create or replace keeps their grants.

create or replace function public.notify_on_offer()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_seller uuid;
  v_title text;
begin
  -- An attempt declined at once (below the minimum) isn't news (20261017160000).
  if new.status <> 'open' then return new; end if;
  select l.seller_id, l.title into v_seller, v_title
  from public.listings l where l.id = new.listing_id;

  perform public.notify(
    v_seller, 'offer_new', 'marketplace',
    'New offer on ' || v_title,
    '$' || to_char(new.amount_cents / 100.0, 'FM999,999,990.00'),
    '/offers/' || new.id, new.buyer_id
  );
  return new;
end;
$function$;

create or replace function public.social_target_must_exist()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  -- A member's request: what they could read is what they may like or save.
  -- Read from the request's claims and role setting, not current_user (this
  -- function's owner here) and not auth.role() (which some copies default to
  -- 'anon' with no claims). A server path (no claims, or the service role)
  -- only needs the row.
  v_member boolean :=
    coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') in ('authenticated', 'anon')
    or coalesce(current_setting('role', true), '') in ('authenticated', 'anon');
  -- Who is liking, saving or following: likes and saves say user_id,
  -- follows say follower_id.
  v_actor uuid := coalesce(to_jsonb(new) ->> 'user_id', to_jsonb(new) ->> 'follower_id')::uuid;
begin
  if new.target_type = 'listing' then
    perform 1 from public.listings l
    where l.id = new.target_id
      and (not v_member
           or l.seller_id = v_actor
           or (l.status in ('active', 'reserved', 'sold')
               and not exists (select 1 from public.profiles s where s.id = l.seller_id and s.suspended_at is not null)))
    for key share of l;
  elsif new.target_type = 'car' then
    perform 1 from public.cars c
    where c.id = new.target_id
      and (not v_member
           or c.owner_id = v_actor
           or (c.is_public
               and not exists (select 1 from public.profiles o where o.id = c.owner_id and o.suspended_at is not null)))
    for key share of c;
  elsif new.target_type = 'profile' then
    perform 1 from public.profiles pr where pr.id = new.target_id for key share;
  else
    -- Each table's own check says which kinds it takes.
    return new;
  end if;
  if not found then
    raise exception 'That is no longer there' using errcode = '23503';
  end if;
  return new;
end;
$function$;
