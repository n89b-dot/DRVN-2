-- 20261221200000: a guest's delivery name stays in the order's delivery
-- details.
--
-- Guest checkout made the new account with the delivery name as its full
-- name: handle_new_user copied it into the public profile, and
-- snapshot_order_parties copied that into orders.buyer_label, which the
-- seller reads before payment. The app no longer passes a name for a guest
-- account; in the database, an account marked drvn_guest gets no profile name
-- whatever its metadata says, and an order whose buyer is a guest not yet
-- claimed (address unproven) is labelled 'Guest buyer'. The seller sees the
-- delivery name through order_delivery_details once the order is paid, like
-- any other delivery detail. A member's own name still labels their orders.
-- Restates two functions; changes no row.

create or replace function public.handle_new_user()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    case
      -- A guest checkout's account has no public name until its owner picks
      -- one; its delivery name is never copied here (20261221200000).
      when coalesce(new.raw_user_meta_data ->> 'drvn_guest', '') = 'true' then null
      else coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name')
    end,
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$function$;

create or replace function public.snapshot_order_parties()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if new.buyer_label is null then
    -- A guest whose account isn't claimed yet is 'Guest buyer', never a name
    -- from checkout (20261221200000).
    if exists (
      select 1 from auth.users u
       where u.id = new.buyer_id
         and u.email_confirmed_at is null
         and coalesce(u.raw_user_meta_data ->> 'drvn_guest', '') = 'true'
    ) then
      new.buyer_label := 'Guest buyer';
    else
      select coalesce(display_name, username, 'DRVN member') into new.buyer_label
      from public.profiles where id = new.buyer_id;
    end if;
  end if;
  if new.seller_label is null then
    select coalesce(display_name, username, 'DRVN member') into new.seller_label
    from public.profiles where id = new.seller_id;
  end if;
  return new;
end;
$function$;
