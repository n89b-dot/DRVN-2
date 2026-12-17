-- 20261216090000: a part photo records its width and height, so the card can
-- show a square photo square (Tuner 5.1). Run as the member, as the sell
-- form's saves are: these functions run with the member's rights.
-- Disposable database only; everything rolls back.
begin;

do $$
declare
  seller uuid := gen_random_uuid();
  img text := 'https://proj.supabase.co/storage/v1/object/public/listing-images/' || seller || '/';
  request_id uuid := gen_random_uuid();
  listing uuid;
  saved jsonb;
  version timestamptz;
  fields jsonb := jsonb_build_object(
    'source_car_id', null, 'title', 'Photo size intake', 'description', null,
    'category', 'performance', 'subcategory', null, 'condition', 'used', 'grade', null,
    'condition_checklist', null, 'price_cents', 12500, 'shipping_cents', 0,
    'shipping_mode', 'flat', 'weight_oz', null, 'length_in', null, 'width_in', null,
    'height_in', null, 'offer_floor_cents', null, 'allows_collection', false,
    'location', null, 'compatibility_notes', null, 'part_number', null,
    'brand', null, 'part_miles', null, 'part_miles_unit', null
  );
  sizes text;
  refused boolean;
begin
  insert into public.job_config(key, value) values ('media_storage_origin', 'https://proj.supabase.co')
    on conflict (key) do update set value = excluded.value;
  insert into auth.users(id, email, raw_user_meta_data) values (seller, 'photo-size-seller@drvn.test', '{}');

  -- 1. The reader keeps both sides when both are whole numbers in range,
  --    and neither otherwise: never an error, whatever the browser sent.
  if (select row(width, height)::text from public.listing_photo_size('{"width": 1600, "height": 1200}')) <> '(1600,1200)'
     -- 20261219090000: a whole number written with a decimal point is kept.
     or (select row(width, height)::text from public.listing_photo_size('{"width": 1600.0, "height": 1200.00}')) is distinct from '(1600,1200)'
     or (select row(width, height)::text from public.listing_photo_size('{"width": 1600}')) <> '(,)'
     or (select row(width, height)::text from public.listing_photo_size('{"width": "1600", "height": "1200"}')) <> '(,)'
     or (select row(width, height)::text from public.listing_photo_size('{"width": 0, "height": 1200}')) <> '(,)'
     or (select row(width, height)::text from public.listing_photo_size('{"width": 1600.5, "height": 1200}')) <> '(,)'
     or (select row(width, height)::text from public.listing_photo_size('{"width": 20001, "height": 1200}')) <> '(,)'
     or (select row(width, height)::text from public.listing_photo_size('{"width": 1e30, "height": 1200}')) <> '(,)'
     or (select row(width, height)::text from public.listing_photo_size(null)) <> '(,)' then
    raise exception 'FAIL 1: listing_photo_size kept a size it should have dropped, or dropped a good one';
  end if;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', seller, 'role', 'authenticated')::text, true);

  -- 2. A new listing stores each photo's size; a missing or odd one is
  --    stored empty and the listing is saved all the same.
  perform public.claim_listing_creation(request_id, repeat('a', 64));
  saved := public.save_listing_creation(
    request_id, repeat('a', 64), fields || '{"status": "draft"}'::jsonb,
    jsonb_build_array(
      jsonb_build_object('url', img || 'square.webp', 'alt', null, 'width', 1080, 'height', 1080),
      jsonb_build_object('url', img || 'wide.webp', 'alt', null, 'width', 1600, 'height', 1200),
      jsonb_build_object('url', img || 'none.webp', 'alt', null),
      jsonb_build_object('url', img || 'odd.webp', 'alt', null, 'width', -4, 'height', 'tall')
    ),
    '[]'::jsonb, '[]'::jsonb, null
  );
  listing := (saved->>'listing_id')::uuid;
  select string_agg(position || ':' || coalesce(width::text, '-') || 'x' || coalesce(height::text, '-'), ',' order by position)
    into sizes from public.listing_images where listing_id = listing;
  if sizes is distinct from '0:1080x1080,1:1600x1200,2:-x-,3:-x-' then
    raise exception 'FAIL 2: the new listing stored %', sizes;
  end if;
  select updated_at into version from public.listings where id = listing;

  -- 3. An edit keeps a kept photo's size when the page sends none, takes a
  --    size it does send, and stores one for a photo that had none.
  saved := public.update_listing_atomic(
    listing, version, fields,
    jsonb_build_array(
      jsonb_build_object('url', img || 'wide.webp', 'alt', null),
      jsonb_build_object('url', img || 'square.webp', 'alt', null, 'width', 1200, 'height', 1180),
      jsonb_build_object('url', img || 'none.webp', 'alt', null, 'width', 900, 'height', 1200)
    ),
    '[]'::jsonb, '[]'::jsonb
  );
  select string_agg(position || ':' || coalesce(width::text, '-') || 'x' || coalesce(height::text, '-'), ',' order by position)
    into sizes from public.listing_images where listing_id = listing;
  if sizes is distinct from '0:1600x1200,1:1200x1180,2:900x1200' then
    raise exception 'FAIL 3: the edit stored %', sizes;
  end if;

  -- 4. The member may not change a stored size by itself, and a size the
  --    check refuses is refused however it is written.
  refused := false;
  begin
    update public.listing_images set width = 10 where listing_id = listing;
  exception when insufficient_privilege then refused := true;
  end;
  if not refused then raise exception 'FAIL 4a: a member changed a stored size'; end if;
  perform set_config('role', 'none', true);
  refused := false;
  begin
    insert into public.listing_images(listing_id, url, position, width, height) values (listing, img || 'bad.webp', 3, 1200, null);
  exception when check_violation then refused := true;
  end;
  if not refused then raise exception 'FAIL 4b: a photo with one side was stored'; end if;
  refused := false;
  begin
    insert into public.listing_images(listing_id, url, position, width, height) values (listing, img || 'bad.webp', 3, 0, 0);
  exception when check_violation then refused := true;
  end;
  if not refused then raise exception 'FAIL 4c: a photo with no area was stored'; end if;

  -- 5. Who may read and write the table is as it was: the two new columns
  --    are readable as every other is, insertable by a member, updatable by
  --    no member, and the functions still run with the member's rights.
  if not has_column_privilege('anon', 'public.listing_images', 'width', 'select')
     or not has_column_privilege('authenticated', 'public.listing_images', 'height', 'insert')
     or has_column_privilege('authenticated', 'public.listing_images', 'width', 'update')
     or has_column_privilege('anon', 'public.listing_images', 'width', 'insert')
     or has_function_privilege('anon', 'public.listing_photo_size(jsonb)', 'execute') then
    raise exception 'FAIL 5a: the rights on the photo size are not as intended';
  end if;
  if (select prosecdef from pg_proc where oid = 'public.save_listing_creation(uuid,text,jsonb,jsonb,jsonb,jsonb,uuid)'::regprocedure)
     or (select prosecdef from pg_proc where oid = 'public.update_listing_atomic(uuid,timestamptz,jsonb,jsonb,jsonb,jsonb)'::regprocedure) then
    raise exception 'FAIL 5b: a listing save now bypasses row-level security';
  end if;

  raise notice 'all listing photo size checks passed';
end $$;

rollback;
