-- A car's photo order and its cover are saved by one write.
--
-- Neil's ruling of 26 December 2026: a car's first photo is its cover. The
-- database keeps the two apart (car_images.position, cars.cover_image_url),
-- and edit_car_gallery had a change for each: 'reorder' and 'cover'. The app
-- saved an order with two calls, the order and then the first photo as the
-- cover. Between them the pair could come apart: two tabs saving different
-- orders of one car at the same moment could end with one tab's order and
-- the other's cover, and a cover write that failed left the old cover on a
-- photo that was no longer first.
--
-- 'reorder' now writes the cover too: once the positions are saved, the photo
-- now first is the car's cover. It is one call, so one transaction, and it
-- runs under the row lock the function already takes on the car, so two
-- reorders of one car go one after the other and each leaves the pair in
-- step. A refused order (a stale list, a photo that is not this car's)
-- raises before anything is written, as before, and leaves the cover alone.
-- The cover is written only when it changes.
--
-- 'cover' stays for an app that has not been updated, which still calls it
-- after its own 'reorder'. It now writes only when the photo it names is the
-- first one. Asked for any other photo of the gallery it succeeds and writes
-- nothing: that request is out of date (another save has put a different
-- photo first), and writing it would part the cover from the order again. A
-- photo that is not in the gallery is refused as before. The app after this
-- change does not call it.
--
-- 'add' (the first photo of an empty gallery becomes the cover) and 'delete'
-- (deleting the cover promotes the photo then first) are as they were, to
-- the letter. The function's signature, its owner and its grants are
-- unchanged (create or replace keeps them), and it still runs as its caller,
-- under row security.
--
-- Apply this before the app that relies on it is released: that app makes
-- the one call, and against the old function its order would save without
-- its cover.
--
-- No row is rewritten by this file. A car whose cover is not its first photo
-- today keeps that cover until its owner next saves an order.

create or replace function public.edit_car_gallery(p_car uuid, p_operation text, p_payload jsonb)
returns jsonb
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
declare
  car public.cars;
  photo public.car_images;
  ids uuid[];
  v_url text;
  deleted_url text;
  changed integer;
  actor uuid;
begin
  actor:=case when current_user='service_role' then (p_payload->>'actor')::uuid else auth.uid() end;
  if p_operation='add' and current_user<>'service_role' then raise exception 'Uploads must be attached through the verified server action' using errcode='42501'; end if;
  if actor is null or p_car is null or p_payload is null or jsonb_typeof(p_payload)<>'object' then
    raise exception 'Invalid gallery change';
  end if;
  if current_user='service_role' then
    if not exists(select 1 from public.profiles where id=actor and suspended_at is null) then raise exception 'Account unavailable' using errcode='42501'; end if;
  end if;
  -- Named columns: the caller may not read every column of cars (vin, 20261004160000).
  select c.id, c.owner_id, c.cover_image_url into car.id, car.owner_id, car.cover_image_url
  from public.cars c where c.id=p_car and c.owner_id=actor for update;
  if not found then raise exception 'Car not found or unavailable' using errcode='42501'; end if;

  if p_operation='add' then
    v_url:=p_payload->>'url';
    if v_url is null or v_url !~ ('^https?://[^/]+/storage/v1/object/public/car-images/'||actor::text||'/') then
      raise exception 'Image must belong to your uploads';
    end if;
    select * into photo from public.car_images where car_id=p_car and car_images.url=v_url order by position,id limit 1;
    if not found then
      if (select count(*) from public.car_images where car_id=p_car)>=48 then raise exception 'A gallery can hold up to 48 photos'; end if;
      insert into public.car_images(car_id,url,position)
      select p_car,v_url,coalesce(max(position)+1,0) from public.car_images where car_id=p_car returning * into photo;
    end if;
    if car.cover_image_url is null then
      update public.cars set cover_image_url=photo.url where id=p_car;
      if not found then raise exception 'Gallery update was not permitted'; end if;
    end if;
  elsif p_operation='reorder' then
    if jsonb_typeof(p_payload->'ids') is distinct from 'array' then raise exception 'Image order is required'; end if;
    select coalesce(array_agg(value::uuid),'{}'::uuid[]) into ids from jsonb_array_elements_text(p_payload->'ids');
    if cardinality(ids)>48 or cardinality(ids)<>(select count(distinct value) from unnest(ids) value)
      or cardinality(ids)<>(select count(*) from public.car_images where car_id=p_car)
      or exists(select 1 from unnest(ids) item where not exists(select 1 from public.car_images where id=item and car_id=p_car)) then
      raise exception 'Gallery changed. Refresh before reordering';
    end if;
    update public.car_images i set position=ordered.ordinality-1
    from unnest(ids) with ordinality ordered(id,ordinality) where i.id=ordered.id and i.car_id=p_car;
    get diagnostics changed=row_count;
    if changed<>cardinality(ids) then raise exception 'Gallery update was not permitted'; end if;
    -- The first photo is the cover (ruling of 26 December 2026), written here
    -- with the order, under the lock taken on the car above.
    if cardinality(ids)>0 then
      select i.url into v_url from public.car_images i where i.id=ids[1] and i.car_id=p_car;
      if v_url is distinct from car.cover_image_url then
        update public.cars set cover_image_url=v_url where id=p_car;
        if not found then raise exception 'Cover update was not permitted'; end if;
      end if;
    end if;
  elsif p_operation='delete' then
    select * into photo from public.car_images where id=(p_payload->>'id')::uuid and car_id=p_car for update;
    if found then
      deleted_url:=photo.url;
      delete from public.car_images where id=photo.id and car_id=p_car;
      if not found then raise exception 'Photo deletion was not permitted'; end if;
      if car.cover_image_url=photo.url then
        update public.cars set cover_image_url=(select i.url from public.car_images i where car_id=p_car order by position,id limit 1) where id=p_car;
        if not found then raise exception 'Cover update was not permitted'; end if;
      end if;
    end if;
  elsif p_operation='cover' then
    select * into photo from public.car_images where car_id=p_car and car_images.url=p_payload->>'url' order by position,id limit 1;
    if not found then raise exception 'Choose a photo from this gallery'; end if;
    -- The first photo is the cover, and 'reorder' writes it. Only an app from
    -- before 20261230120000 still asks for a cover, after its own reorder. If
    -- another save has since put a different photo first, the request is out
    -- of date: it succeeds and writes nothing, so it cannot part the cover
    -- from the order.
    if photo.id=(select i.id from public.car_images i where i.car_id=p_car order by i.position,i.id limit 1)
      and photo.url is distinct from car.cover_image_url then
      update public.cars set cover_image_url=photo.url where id=p_car;
      if not found then raise exception 'Cover update was not permitted'; end if;
    end if;
  else raise exception 'Unsupported gallery change';
  end if;
  return jsonb_build_object('ok',true,'image',case when p_operation='add' then to_jsonb(photo) else null end,'deleted_url',deleted_url);
end $function$;
