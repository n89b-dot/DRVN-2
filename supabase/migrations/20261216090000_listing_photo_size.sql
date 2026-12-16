-- A part photo records its width and height (Tuner build 5.1, the photo
-- shape). The card shows a wide photo at 4:3 and a square or upright one
-- square; to know which, it needs the photo's size.
--
-- What it does:
--   1. public.listing_images gets two columns, width and height, in pixels.
--      Both empty, or both a whole number from 1 to 20,000 (the check). No
--      default and no backfill: a photo already there keeps both empty and
--      shows at 4:3, as it does today.
--   2. public.listing_photo_size(jsonb) reads a size from one photo as the
--      sell form sends it ({"url", "alt", "width", "height"}): both sides
--      when both are whole numbers in range, otherwise neither. The size comes
--      from the member's browser, so a missing or odd one is dropped, never
--      refused: a listing is never refused for its photo's size.
--   3. save_listing_creation and update_listing_atomic store that size with
--      each photo. Nothing else in either function changes. An edit keeps the
--      stored size of a photo it keeps when the page sends none.
--   4. A member may write the two new columns when they add a photo, as
--      they already write the url, alt text and position; the read policies
--      and the update grant are unchanged. These two functions run as the
--      member, so without this grant every save that carried a size would be
--      refused.
--
-- Nothing reads the size except to choose the card's shape, and nothing
-- relies on it being right: a wrong size draws a square photo at 4:3, or a
-- 4:3 one square.
--
-- Order with the app: either way round. The app before this one sends no
-- size and reads no size; these functions take the same arguments and store
-- empty sizes for it. The app with this file reads the photo row whole
-- (`select *`) for the cards, so it also works on a database without it.

alter table public.listing_images
  add column width integer,
  add column height integer;

-- Both columns are new and empty, so this holds for every row; checked
-- separately so adding it takes no stronger lock than a read needs.
alter table public.listing_images
  add constraint listing_images_size_sensible check (
    (width is null and height is null)
    or (width is not null and height is not null
        and width between 1 and 20000 and height between 1 and 20000)
  ) not valid;
alter table public.listing_images validate constraint listing_images_size_sensible;

grant insert (width, height) on table public.listing_images to authenticated;

create or replace function public.listing_photo_size(p_photo jsonb)
returns table (width integer, height integer)
language sql
immutable
set search_path to 'pg_catalog'
as $$
  select case when ok then (p_photo->>'width')::integer end,
         case when ok then (p_photo->>'height')::integer end
  from (
    -- CASE, so the numbers are read only once both are known to be numbers.
    select case
      when jsonb_typeof(p_photo->'width') = 'number' and jsonb_typeof(p_photo->'height') = 'number' then
        (p_photo->>'width')::numeric between 1 and 20000
        and (p_photo->>'height')::numeric between 1 and 20000
        and (p_photo->>'width')::numeric = trunc((p_photo->>'width')::numeric)
        and (p_photo->>'height')::numeric = trunc((p_photo->>'height')::numeric)
      else false
    end as ok
  ) as size;
$$;

comment on function public.listing_photo_size(jsonb) is
  'A photo''s width and height from the sell form''s {url, alt, width, height}: both when both are whole numbers from 1 to 20,000, otherwise neither (20261216090000).';

revoke all on function public.listing_photo_size(jsonb) from public;
grant execute on function public.listing_photo_size(jsonb) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.save_listing_creation(p_request uuid, p_payload_hash text, p_listing jsonb, p_images jsonb, p_fitments jsonb, p_alt_numbers jsonb, p_mod_item uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_claim jsonb;
  v_id uuid;
  v_existing public.listings%rowtype;
  v_status text;
  v_inserted integer;
begin
  if v_actor is null then raise exception 'Sign in first' using errcode='42501'; end if;
  if jsonb_typeof(p_listing) is distinct from 'object'
     or jsonb_typeof(p_images) is distinct from 'array'
     or jsonb_typeof(p_fitments) is distinct from 'array'
     or jsonb_typeof(p_alt_numbers) is distinct from 'array'
     or jsonb_array_length(p_images) > 12
     or jsonb_array_length(p_fitments) > 10
     or jsonb_array_length(p_alt_numbers) > 5 then
    raise exception 'Invalid listing projection' using errcode='22023';
  end if;
  v_status := p_listing->>'status';
  if v_status not in ('draft','active') then
    raise exception 'Invalid initial listing status' using errcode='22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_actor::text || ':' || p_request::text, 0));
  v_claim := public.claim_listing_creation(p_request,p_payload_hash);
  v_id := (v_claim->>'listing_id')::uuid;
  if (v_claim->>'completed')::boolean then
    return jsonb_build_object('listing_id',v_id,'completed',true,'replayed',true);
  end if;

  insert into public.listings(
    id,seller_id,source_car_id,title,description,category,subcategory,condition,
    grade,condition_checklist,price_cents,shipping_cents,shipping_mode,
    weight_oz,length_in,width_in,height_in,show_offer_floor,allows_collection,
    location,compatibility_notes,part_number,status,
    brand,part_miles,part_miles_unit
  ) values (
    v_id,v_actor,nullif(p_listing->>'source_car_id','')::uuid,
    p_listing->>'title',nullif(p_listing->>'description',''),p_listing->>'category',
    nullif(p_listing->>'subcategory',''),nullif(p_listing->>'condition',''),
    nullif(p_listing->>'grade',''),nullif(p_listing->'condition_checklist','null'::jsonb),
    (p_listing->>'price_cents')::integer,(p_listing->>'shipping_cents')::integer,
    p_listing->>'shipping_mode',nullif(p_listing->>'weight_oz','')::numeric,
    nullif(p_listing->>'length_in','')::numeric,nullif(p_listing->>'width_in','')::numeric,
    nullif(p_listing->>'height_in','')::numeric,
    coalesce((p_listing->>'show_offer_floor')::boolean,false),
    (p_listing->>'allows_collection')::boolean,nullif(p_listing->>'location',''),
    nullif(p_listing->>'compatibility_notes',''),nullif(p_listing->>'part_number',''),v_status,
    nullif(btrim(p_listing->>'brand'),''),
    nullif(p_listing->>'part_miles','')::integer,
    nullif(p_listing->>'part_miles_unit','')
  ) on conflict(id) do nothing;
  -- The minimum goes to listing_private_terms through its setter, and only when
  -- this call created the listing; a retry is compared by the check below.
  get diagnostics v_inserted = row_count;
  if v_inserted = 1 then
    perform public.set_listing_offer_floor(v_id, nullif(p_listing->>'offer_floor_cents','')::integer);
  end if;

  select * into strict v_existing from public.listings where id=v_id for update;
  if v_existing.seller_id is distinct from v_actor
     or v_existing.source_car_id is distinct from nullif(p_listing->>'source_car_id','')::uuid
     or v_existing.title is distinct from p_listing->>'title'
     or v_existing.description is distinct from nullif(p_listing->>'description','')
     or v_existing.category is distinct from p_listing->>'category'
     or v_existing.subcategory is distinct from nullif(p_listing->>'subcategory','')
     or v_existing.condition is distinct from nullif(p_listing->>'condition','')
     or v_existing.grade is distinct from nullif(p_listing->>'grade','')
     or v_existing.condition_checklist is distinct from nullif(p_listing->'condition_checklist','null'::jsonb)
     or v_existing.price_cents is distinct from (p_listing->>'price_cents')::integer
     or v_existing.shipping_cents is distinct from (p_listing->>'shipping_cents')::integer
     or v_existing.shipping_mode is distinct from p_listing->>'shipping_mode'
     or v_existing.weight_oz is distinct from nullif(p_listing->>'weight_oz','')::numeric
     or v_existing.length_in is distinct from nullif(p_listing->>'length_in','')::numeric
     or v_existing.width_in is distinct from nullif(p_listing->>'width_in','')::numeric
     or v_existing.height_in is distinct from nullif(p_listing->>'height_in','')::numeric
     or public.my_listing_offer_floor(v_id) is distinct from nullif(p_listing->>'offer_floor_cents','')::integer
     or v_existing.show_offer_floor is distinct from coalesce((p_listing->>'show_offer_floor')::boolean,false)
     or v_existing.allows_collection is distinct from (p_listing->>'allows_collection')::boolean
     or v_existing.location is distinct from nullif(p_listing->>'location','')
     or v_existing.compatibility_notes is distinct from nullif(p_listing->>'compatibility_notes','')
     or v_existing.part_number is distinct from nullif(p_listing->>'part_number','')
     or v_existing.brand is distinct from nullif(btrim(p_listing->>'brand'),'')
     or v_existing.part_miles is distinct from nullif(p_listing->>'part_miles','')::integer
     or v_existing.part_miles_unit is distinct from nullif(p_listing->>'part_miles_unit','')
     or v_existing.status is distinct from v_status then
    raise exception 'Listing changed after this request began; refresh before continuing'
      using errcode='40001';
  end if;

  delete from public.listing_images where listing_id=v_id;
  insert into public.listing_images(listing_id,url,alt,position,width,height)
  select v_id,item->>'url',nullif(item->>'alt',''),ordinality-1,sent.width,sent.height
  from jsonb_array_elements(p_images) with ordinality as image(item,ordinality)
  cross join lateral public.listing_photo_size(item) as sent;

  delete from public.listing_fitments where listing_id=v_id;
  insert into public.listing_fitments(listing_id,make,model,year_start,year_end)
  select v_id,item->>'make',item->>'model',nullif(item->>'year_start','')::integer,
         nullif(item->>'year_end','')::integer
  from jsonb_array_elements(p_fitments) as fitment(item);

  delete from public.listing_part_numbers where listing_id=v_id;
  insert into public.listing_part_numbers(listing_id,number)
  select v_id,value from jsonb_array_elements_text(p_alt_numbers) as number(value);

  if p_mod_item is not null and v_existing.source_car_id is not null then
    update public.mod_items m set linked_listing_id=v_id
    where m.id=p_mod_item and m.car_id=v_existing.source_car_id
      and exists(select 1 from public.cars c where c.id=m.car_id and c.owner_id=v_actor);
    if not found then
      raise exception 'Build line does not belong to this listing source car' using errcode='42501';
    end if;
  end if;

  perform public.complete_listing_creation(p_request,p_payload_hash,v_id);
  return jsonb_build_object('listing_id',v_id,'completed',true,'replayed',false);
end;
$function$;

CREATE OR REPLACE FUNCTION public.update_listing_atomic(p_listing uuid, p_expected_updated_at timestamp with time zone, p_fields jsonb, p_images jsonb, p_fitments jsonb, p_alt_numbers jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_row public.listings%rowtype;
  v_removed text[];
  v_updated_at timestamptz;
  v_sizes jsonb;
  v_floor integer;
begin
  if v_actor is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if jsonb_typeof(p_fields) is distinct from 'object'
     or (p_images is not null and jsonb_typeof(p_images) is distinct from 'array')
     or jsonb_typeof(p_fitments) is distinct from 'array'
     or jsonb_typeof(p_alt_numbers) is distinct from 'array'
     or (p_images is not null and jsonb_array_length(p_images) > 12)
     or jsonb_array_length(p_fitments) > 10
     or jsonb_array_length(p_alt_numbers) > 5
     or p_expected_updated_at is null then
    raise exception 'Invalid listing edit' using errcode = '22023';
  end if;

  select * into v_row from public.listings where id = p_listing for update;
  if not found or v_row.seller_id is distinct from v_actor then
    raise exception 'Listing not found' using errcode = 'P0002';
  end if;
  if public.is_suspended(v_actor) then
    raise exception 'account is suspended' using errcode = '42501';
  end if;
  if v_row.status in ('sold', 'reserved', 'removed') then
    raise exception 'A sold, reserved or removed listing can''t be edited' using errcode = '55000';
  end if;
  if v_row.updated_at is distinct from p_expected_updated_at then
    raise exception 'Listing changed after this edit began; reload before saving'
      using errcode = '40001';
  end if;
  if v_row.status = 'active' and p_images is not null and jsonb_array_length(p_images) = 0 then
    raise exception 'A live listing needs at least one photo' using errcode = '23514';
  end if;

  -- The minimum lives in listing_private_terms. It is written on whichever side
  -- of a price change keeps it at or below the price at every step.
  v_floor := nullif(p_fields->>'offer_floor_cents', '')::integer;
  if v_floor is not null and (v_floor <= 0 or v_floor > (p_fields->>'price_cents')::integer) then
    raise exception 'The offer minimum must be above zero and no more than the asking price'
      using errcode = '23514';
  end if;
  if v_floor is null or v_floor <= v_row.price_cents then
    perform public.set_listing_offer_floor(p_listing, v_floor);
  end if;

  update public.listings set
    source_car_id = nullif(p_fields->>'source_car_id', '')::uuid,
    title = p_fields->>'title',
    description = nullif(p_fields->>'description', ''),
    category = p_fields->>'category',
    subcategory = nullif(p_fields->>'subcategory', ''),
    condition = nullif(p_fields->>'condition', ''),
    grade = nullif(p_fields->>'grade', ''),
    condition_checklist = nullif(p_fields->'condition_checklist', 'null'::jsonb),
    price_cents = (p_fields->>'price_cents')::integer,
    shipping_cents = (p_fields->>'shipping_cents')::integer,
    shipping_mode = p_fields->>'shipping_mode',
    weight_oz = nullif(p_fields->>'weight_oz', '')::numeric,
    length_in = nullif(p_fields->>'length_in', '')::numeric,
    width_in = nullif(p_fields->>'width_in', '')::numeric,
    height_in = nullif(p_fields->>'height_in', '')::numeric,
    show_offer_floor = coalesce((p_fields->>'show_offer_floor')::boolean, false),
    allows_collection = (p_fields->>'allows_collection')::boolean,
    location = nullif(p_fields->>'location', ''),
    compatibility_notes = nullif(p_fields->>'compatibility_notes', ''),
    part_number = nullif(p_fields->>'part_number', ''),
    brand = nullif(btrim(p_fields->>'brand'), ''),
    part_miles = nullif(p_fields->>'part_miles', '')::integer,
    part_miles_unit = nullif(p_fields->>'part_miles_unit', '')
  where id = p_listing
  returning updated_at into v_updated_at;
  -- RLS can turn an update into zero rows without an error; zero rows is
  -- not a save.
  if not found then
    raise exception 'Listing not found' using errcode = 'P0002';
  end if;
  if v_floor > v_row.price_cents then
    perform public.set_listing_offer_floor(p_listing, v_floor);
  end if;

  if p_images is not null then
    select coalesce(array_agg(li.url), '{}') into v_removed
    from public.listing_images li
    where li.listing_id = p_listing
      and li.url not in (select item->>'url' from jsonb_array_elements(p_images) as image(item));

    -- A photo kept from before keeps its size when the edit doesn't send one
    -- (a photo saved before sizes were recorded, or an older page).
    select coalesce(jsonb_object_agg(li.url, jsonb_build_object('width', li.width, 'height', li.height)), '{}')
      into v_sizes
    from public.listing_images li
    where li.listing_id = p_listing and li.width is not null;

    delete from public.listing_images where listing_id = p_listing;
    insert into public.listing_images(listing_id, url, alt, position, width, height)
    select p_listing, item->>'url', nullif(item->>'alt', ''), ordinality - 1,
           coalesce(sent.width, kept.width), coalesce(sent.height, kept.height)
    from jsonb_array_elements(p_images) with ordinality as image(item, ordinality)
    cross join lateral public.listing_photo_size(item) as sent
    cross join lateral public.listing_photo_size(v_sizes->(item->>'url')) as kept;
  end if;

  delete from public.listing_fitments where listing_id = p_listing;
  insert into public.listing_fitments(listing_id, make, model, year_start, year_end)
  select p_listing, item->>'make', item->>'model', nullif(item->>'year_start', '')::integer,
         nullif(item->>'year_end', '')::integer
  from jsonb_array_elements(p_fitments) as fitment(item);

  delete from public.listing_part_numbers where listing_id = p_listing;
  insert into public.listing_part_numbers(listing_id, number)
  select p_listing, value from jsonb_array_elements_text(p_alt_numbers) as number(value);

  return jsonb_build_object(
    'listing_id', p_listing,
    'updated_at', v_updated_at,
    'removed_image_urls', to_jsonb(coalesce(v_removed, '{}'))
  );
end;
$function$;
