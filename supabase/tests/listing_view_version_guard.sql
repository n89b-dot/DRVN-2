-- Second review (20261227110000): a counted view leaves listings.updated_at,
-- the version an edit is checked against, where it was; a change moves it.
--   1. bump_listing_view and record_listing_view each count and don't move it
--   2. an edit opened before those views still saves, and moves it
--   3. an edit holding the version from before that save is refused
--   4. a price change, a photo-only edit, a fitment-only edit and a status
--      change each move it
-- now() stands still inside a transaction, so before each step the version is
-- set back, with triggers off, to a time no write here could give it.
-- Disposable database only; one transaction, rolled back.
begin;

create function pg_temp.act(p_member uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true), set_config('request.jwt.claims', jsonb_build_object('sub', p_member, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.reset() returns void language sql as $$
  select set_config('role', 'none', true), set_config('request.jwt.claims', '', true);
$$;
-- Sets the version back and returns it.
create function pg_temp.set_back(p_listing uuid) returns timestamptz language plpgsql as $$
declare v constant timestamptz := '2026-01-01 00:00:00+00';
begin
  perform set_config('session_replication_role', 'replica', true);
  update public.listings set updated_at = v where id = p_listing;
  perform set_config('session_replication_role', 'origin', true);
  return v;
end $$;
create function pg_temp.version(p_listing uuid) returns timestamptz language sql as $$
  select updated_at from public.listings where id = p_listing;
$$;
grant execute on all routines in schema pg_temp to public;

do $$
declare
  seller uuid := gen_random_uuid();
  viewer uuid := gen_random_uuid();
  other_viewer uuid := gen_random_uuid();
  part uuid := gen_random_uuid();
  img text := 'https://proj.supabase.co/storage/v1/object/public/listing-images/' || seller || '/';
  opened timestamptz;
  saved jsonb;
  refused boolean := false;
  fields jsonb := jsonb_build_object(
    'source_car_id', null, 'title', 'Viewed intake', 'description', 'New copy',
    'category', 'performance', 'subcategory', null, 'condition', 'used', 'grade', null,
    'condition_checklist', null, 'price_cents', 12000, 'shipping_cents', 0,
    'shipping_mode', 'flat', 'weight_oz', null, 'length_in', null, 'width_in', null,
    'height_in', null, 'offer_floor_cents', null, 'allows_collection', false,
    'location', null, 'compatibility_notes', null, 'part_number', null,
    'brand', null, 'part_miles', null, 'part_miles_unit', null
  );
  photos jsonb := jsonb_build_array(jsonb_build_object('url', img || 'one.webp', 'alt', null));
  fitments jsonb := jsonb_build_array(jsonb_build_object('make', 'Audi', 'model', 'S4', 'year_start', 2018, 'year_end', 2020));
begin
  insert into public.job_config(key, value) values ('media_storage_origin', 'https://proj.supabase.co')
    on conflict (key) do update set value = excluded.value;
  insert into auth.users(id, email, raw_user_meta_data) values
    (seller, 'view-version-seller@drvn.test', '{}'),
    (viewer, 'view-version-viewer@drvn.test', '{}'),
    (other_viewer, 'view-version-other@drvn.test', '{}');
  update public.profiles set payouts_enabled = true where id = seller;
  insert into public.listings(id, seller_id, title, category, price_cents, shipping_cents, status)
    values (part, seller, 'Viewed intake', 'performance', 12000, 0, 'active');
  insert into public.listing_images(listing_id, url, position) values (part, img || 'one.webp', 0);

  -- 1. Each function counts one view and leaves the version alone.
  opened := pg_temp.set_back(part);
  perform pg_temp.act(viewer);
  perform public.bump_listing_view(part);
  perform pg_temp.reset();
  if (select view_count from public.listings where id = part) <> 1 then
    raise exception 'FAIL 1a: bump_listing_view did not count the view';
  end if;
  if pg_temp.version(part) <> opened then
    raise exception 'FAIL 1b: a view counted by bump_listing_view moved updated_at';
  end if;
  perform pg_temp.act(other_viewer);
  perform public.record_listing_view(part, 'marketplace');
  perform pg_temp.reset();
  if (select view_count from public.listings where id = part) <> 2 then
    raise exception 'FAIL 1c: record_listing_view did not count the view';
  end if;
  if pg_temp.version(part) <> opened then
    raise exception 'FAIL 1d: a view counted by record_listing_view moved updated_at';
  end if;

  -- 2. The seller opened the form before those views: it still saves.
  perform pg_temp.act(seller);
  saved := public.update_listing_atomic(part, opened, fields, photos, '[]'::jsonb, '[]'::jsonb);
  perform pg_temp.reset();
  if pg_temp.version(part) = opened or (saved->>'updated_at')::timestamptz is distinct from pg_temp.version(part) then
    raise exception 'FAIL 2: an edit did not move updated_at to the version it returned';
  end if;

  -- 3. A form from before that save is refused.
  perform pg_temp.act(seller);
  begin
    perform public.update_listing_atomic(part, opened, fields || '{"title": "From an old form"}'::jsonb, photos, '[]'::jsonb, '[]'::jsonb);
  exception when serialization_failure then
    refused := true;
  end;
  perform pg_temp.reset();
  if not refused or (select title from public.listings where id = part) <> 'Viewed intake' then
    raise exception 'FAIL 3: an edit from before a real change was saved over it';
  end if;

  -- 4. Every kind of change moves it, also one that leaves the row's own
  -- values as they were.
  opened := pg_temp.set_back(part);
  fields := fields || '{"price_cents": 11000}'::jsonb;
  perform pg_temp.act(seller);
  perform public.update_listing_atomic(part, opened, fields, photos, '[]'::jsonb, '[]'::jsonb);
  perform pg_temp.reset();
  if pg_temp.version(part) = opened then raise exception 'FAIL 4a: a price change did not move updated_at'; end if;

  opened := pg_temp.set_back(part);
  photos := photos || jsonb_build_array(jsonb_build_object('url', img || 'two.webp', 'alt', null));
  perform pg_temp.act(seller);
  perform public.update_listing_atomic(part, opened, fields, photos, '[]'::jsonb, '[]'::jsonb);
  perform pg_temp.reset();
  if pg_temp.version(part) = opened then raise exception 'FAIL 4b: a photo-only edit did not move updated_at'; end if;

  opened := pg_temp.set_back(part);
  perform pg_temp.act(seller);
  perform public.update_listing_atomic(part, opened, fields, photos, fitments, '[]'::jsonb);
  perform pg_temp.reset();
  if pg_temp.version(part) = opened then raise exception 'FAIL 4c: a fitment-only edit did not move updated_at'; end if;

  opened := pg_temp.set_back(part);
  perform pg_temp.act(seller);
  update public.listings set status = 'paused' where id = part and updated_at = opened;
  perform pg_temp.reset();
  if (select status from public.listings where id = part) <> 'paused' then
    raise exception 'FAIL 4d: the seller could not pause the listing';
  end if;
  if pg_temp.version(part) = opened then raise exception 'FAIL 4e: a status change did not move updated_at'; end if;

  raise notice 'all listing view version checks passed';
end $$;

rollback;
