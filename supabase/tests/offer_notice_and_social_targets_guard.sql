-- 6.4a (20261217100000_offer_notice_dollars_and_visible_social_targets.sql).
-- A new offer's notice shows its dollars. A member likes and saves only what
-- they could read: a private car, a hidden part or a suspended member's
-- things are refused exactly as something that doesn't exist is, through the
-- action and straight into the table; the owner still can, a server path
-- still can, and a save made while a part was live can be taken back after it
-- is paused. Follows of a member are unchanged.
begin;

-- Runs one statement as a signed-in member; returns its SQLSTATE and message
-- ('ok' when it went through).
create function pg_temp.as_member(p_member uuid, p_sql text) returns text
language plpgsql as $$
declare
  v_state text;
  v_message text;
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_member, 'role', 'authenticated')::text, true);
  begin
    execute p_sql;
    v_state := 'ok';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
    v_state := v_state || ' ' || v_message;
  end;
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  return v_state;
end $$;
grant execute on all routines in schema pg_temp to public;

do $$
declare
  member uuid := gen_random_uuid();
  owner uuid := gen_random_uuid();
  banned uuid := gen_random_uuid();
  buyer uuid := gen_random_uuid();
  public_car uuid := gen_random_uuid();
  private_car uuid := gen_random_uuid();
  banned_car uuid := gen_random_uuid();
  live_part uuid := gen_random_uuid();
  reserved_part uuid := gen_random_uuid();
  sold_part uuid := gen_random_uuid();
  draft_part uuid := gen_random_uuid();
  paused_part uuid := gen_random_uuid();
  removed_part uuid := gen_random_uuid();
  banned_part uuid := gen_random_uuid();
  offered_part uuid := gen_random_uuid();
  missing uuid := gen_random_uuid();
  refused_as text := '23503 That is no longer there';
  r record;
  got text;
  missing_error text;
  n int;
  b text;
begin
  insert into auth.users(id, email, raw_user_meta_data) values
    (member, 'social-target-member@drvn.test', '{}'),
    (owner, 'social-target-owner@drvn.test', '{}'),
    (banned, 'social-target-banned@drvn.test', '{}'),
    (buyer, 'social-target-buyer@drvn.test', '{}');
  insert into public.cars(id, owner_id, slug, make, is_public) values
    (public_car, owner, 'social-target-public', 'Social target public build', true),
    (private_car, owner, 'social-target-private', 'Social target private build', false),
    (banned_car, banned, 'social-target-banned', 'Social target banned build', true);
  insert into public.listings(id, seller_id, title, category, price_cents, status) values
    (live_part, owner, 'Social target live', 'performance', 5000, 'active'),
    (reserved_part, owner, 'Social target reserved', 'performance', 5000, 'active'),
    (sold_part, owner, 'Social target sold', 'performance', 5000, 'active'),
    (draft_part, owner, 'Social target draft', 'performance', 5000, 'draft'),
    (paused_part, owner, 'Social target paused', 'performance', 5000, 'active'),
    (removed_part, owner, 'Social target removed', 'performance', 5000, 'active'),
    (banned_part, banned, 'Social target banned', 'performance', 5000, 'active'),
    (offered_part, owner, 'Social target offered', 'performance', 145000, 'active');
  update public.listings set status = 'reserved' where id = reserved_part;
  update public.listings set status = 'sold' where id = sold_part;
  update public.listings set status = 'paused' where id = paused_part;
  update public.listings set status = 'removed' where id = removed_part;
  update public.profiles set suspended_at = now(), suspended_reason = 'guard' where id = banned;

  -- 1. Something that doesn't exist: the error every refusal must match.
  missing_error := pg_temp.as_member(member, format('select public.set_social_relationship(%L, %L, %L, true)', 'save', 'car', missing));
  if missing_error <> refused_as then
    raise exception 'FAIL 1: saving a car that doesn''t exist gave "%", not "%"', missing_error, refused_as;
  end if;

  -- 2. A member can't like or save what they couldn't read, through the
  --    action or straight into the table, and the error is the same as for
  --    something that doesn't exist.
  for r in select * from (values
      ('car', private_car, 'a private car'),
      ('car', banned_car, 'a suspended member''s car'),
      ('listing', draft_part, 'a draft part'),
      ('listing', paused_part, 'a paused part'),
      ('listing', removed_part, 'a removed part'),
      ('listing', banned_part, 'a suspended member''s part')) v(target_type, target_id, what)
  loop
    for b in select unnest(array['save', 'like']) loop
      got := pg_temp.as_member(member, format('select public.set_social_relationship(%L, %L, %L, true)', b, r.target_type, r.target_id));
      if got <> missing_error then
        raise exception 'FAIL 2: a % of % through the action gave "%", not "%"', b, r.what, got, missing_error;
      end if;
      got := pg_temp.as_member(member, format('insert into public.%I(user_id, target_type, target_id) values (%L, %L, %L)',
        case b when 'save' then 'saves' else 'likes' end, member, r.target_type, r.target_id));
      if got <> missing_error then
        raise exception 'FAIL 3: a % of % straight into the table gave "%", not "%"', b, r.what, got, missing_error;
      end if;
    end loop;
  end loop;
  if exists (select 1 from public.saves where user_id = member) or exists (select 1 from public.likes where user_id = member) then
    raise exception 'FAIL 4: a refused like or save was stored';
  end if;

  -- 3. What a member can read, they can like and save: a public car, and a
  --    part that is active, reserved or sold.
  for r in select * from (values
      ('car', public_car), ('listing', live_part), ('listing', reserved_part), ('listing', sold_part)) v(target_type, target_id)
  loop
    for b in select unnest(array['save', 'like']) loop
      got := pg_temp.as_member(member, format('select public.set_social_relationship(%L, %L, %L, true)', b, r.target_type, r.target_id));
      if got <> 'ok' then raise exception 'FAIL 5: a % of a readable % gave "%"', b, r.target_type, got; end if;
    end loop;
  end loop;
  select count(*) into n from public.saves where user_id = member;
  if n <> 4 then raise exception 'FAIL 6: % of the 4 saves of readable things were stored', n; end if;

  -- 4. The owner likes and saves their own private car and draft part.
  for r in select * from (values ('car', private_car), ('listing', draft_part)) v(target_type, target_id) loop
    for b in select unnest(array['save', 'like']) loop
      got := pg_temp.as_member(owner, format('select public.set_social_relationship(%L, %L, %L, true)', b, r.target_type, r.target_id));
      if got <> 'ok' then raise exception 'FAIL 7: the owner''s % of their own % gave "%"', b, r.target_type, got; end if;
    end loop;
  end loop;

  -- 5. A save made while a part was live stays after it is paused, and the
  --    member can still take it back.
  update public.listings set status = 'paused' where id = live_part;
  if not exists (select 1 from public.saves where user_id = member and target_type = 'listing' and target_id = live_part) then
    raise exception 'FAIL 8: pausing a part took away a save made while it was live';
  end if;
  got := pg_temp.as_member(member, format('select public.set_social_relationship(%L, %L, %L, false)', 'save', 'listing', live_part));
  if got <> 'ok' or exists (select 1 from public.saves where user_id = member and target_type = 'listing' and target_id = live_part) then
    raise exception 'FAIL 9: a save of a part that was then paused could not be taken back ("%")', got;
  end if;
  got := pg_temp.as_member(member, format('select public.set_social_relationship(%L, %L, %L, false)', 'like', 'listing', live_part));
  if got <> 'ok' or exists (select 1 from public.likes where user_id = member and target_type = 'listing' and target_id = live_part) then
    raise exception 'FAIL 10: a like of a part that was then paused could not be taken back ("%")', got;
  end if;

  -- 6. A server path (no member in the request) still only needs the row.
  insert into public.saves(user_id, target_type, target_id) values (buyer, 'car', private_car);
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'service_role')::text, true);
  insert into public.saves(user_id, target_type, target_id) values (buyer, 'listing', draft_part);
  perform set_config('request.jwt.claims', '', true);

  -- 7. Following a member is unchanged.
  got := pg_temp.as_member(member, format('select public.set_social_relationship(%L, %L, %L, true)', 'follow', 'profile', owner));
  if got <> 'ok' or not exists (select 1 from public.follows where follower_id = member and target_id = owner) then
    raise exception 'FAIL 11: following a member gave "%"', got;
  end if;

  -- 8. A new offer's notice shows its dollars; one declined at once sends none.
  insert into public.offers(listing_id, buyer_id, amount_cents, status) values (offered_part, buyer, 130000, 'open');
  select max(body), count(*) into b, n from public.notifications where user_id = owner and kind = 'offer_new';
  if n <> 1 or b is distinct from '$1,300.00' then
    raise exception 'FAIL 12: the new offer''s notice reads "%" (% notices), not "$1,300.00"', b, n;
  end if;
  insert into public.offers(listing_id, buyer_id, amount_cents, status) values (offered_part, member, 1000, 'declined');
  select count(*) into n from public.notifications where user_id = owner and kind = 'offer_new';
  if n <> 1 then raise exception 'FAIL 13: an offer declined at once sent a notice'; end if;

  raise notice 'all offer notice and social target checks passed';
end $$;

rollback;
