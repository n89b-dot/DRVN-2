-- 20261219090000: a photo's size written as a whole number with a decimal
-- point (1200.0) is kept, not refused.
--
-- public.listing_photo_size(jsonb) accepts a width or height that is a whole
-- number, 1200.0 included, and then read it with ::integer, which refuses the
-- text "1200.0"; save_listing_creation and update_listing_atomic call it for
-- every photo, so the whole listing save was refused. It now reads each side
-- through numeric. Nothing else changes: the same arguments, results, rights
-- and checks. Changes no row.

create or replace function public.listing_photo_size(p_photo jsonb)
returns table (width integer, height integer)
language sql
immutable
set search_path to 'pg_catalog'
as $$
  select case when ok then (p_photo->>'width')::numeric::integer end,
         case when ok then (p_photo->>'height')::numeric::integer end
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
  'A photo''s width and height from the sell form''s {url, alt, width, height}: both when both are whole numbers from 1 to 20,000 (1200.0 included), otherwise neither (20261216090000, 20261219090000).';

revoke all on function public.listing_photo_size(jsonb) from public;
grant execute on function public.listing_photo_size(jsonb) to authenticated, service_role;
