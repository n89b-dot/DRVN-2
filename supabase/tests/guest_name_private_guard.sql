-- A guest's delivery name stays in the order's delivery details
-- (20261221200000). A guest checkout makes an unconfirmed account marked
-- drvn_guest; even if its metadata carries a name, the profile gets none,
-- and the order's buyer label says "Guest buyer". A member's own name still
-- labels their orders.
begin;

do $$
declare
  guest uuid := gen_random_uuid();
  member uuid := gen_random_uuid();
  seller uuid := gen_random_uuid();
  o uuid;
  m uuid;
  v text;
begin
  insert into auth.users(id, email, raw_user_meta_data) values
    (guest, 'guest-name-guest@example.test', jsonb_build_object('full_name', 'Jane Delivery', 'drvn_guest', true)),
    (member, 'guest-name-member@example.test', jsonb_build_object('full_name', 'Morgan Member')),
    (seller, 'guest-name-seller@example.test', '{}'::jsonb);

  -- 1. The guest's profile has no name.
  select display_name into v from public.profiles where id = guest;
  if v is not null then
    raise exception 'FAIL 1: a guest''s profile took the delivery name: %', v;
  end if;

  -- 2. The guest's order is labelled "Guest buyer", never the delivery name.
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency)
  values (guest, seller, 'pending', 5000, 500, 5000, 'USD') returning id into o;
  select buyer_label into v from public.orders where id = o;
  if v is distinct from 'Guest buyer' then
    raise exception 'FAIL 2: a guest''s order is labelled %', v;
  end if;

  -- 3. A member's order still carries their own name.
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency)
  values (member, seller, 'pending', 5000, 500, 5000, 'USD') returning id into m;
  select buyer_label into v from public.orders where id = m;
  if v is distinct from 'Morgan Member' then
    raise exception 'FAIL 3: a member''s order is labelled %', v;
  end if;
  raise notice 'all guest name checks passed';
end $$;

rollback;
