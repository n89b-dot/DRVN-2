-- ============================================================================
-- 20261128210000 — a car no longer has a name
--
-- A car carried a free-text name beside its year, make and model. Left blank
-- it was filled with the same words ("2019 Volkswagen Golf R"), so most
-- surfaces showed the vehicle twice or needed a rule for hiding the repeat.
-- Neil ruled on 28 November 2026 that the field goes: a car is called what
-- it is, everywhere.
--
--   * public.cars.name is dropped, with the index and the length check on it.
--   * public.cars.make becomes required (1 to 120 characters): with no name,
--     the make is what a car is called at the least. A car that had a name
--     and no make keeps those words as its make, so no row is left untitled.
--   * public.car_title(year, make, model) is the words a car is called by,
--     for typo-tolerant search. It takes the place of the name in
--     search_car_ids, with the same kind of index behind it.
--   * public.car_search_doc loses its name argument; its index, the update
--     trigger that queues a car for the search index, search_car_ids and
--     search_update_ids follow.
--   * public.explore_build_rows, public.feed_hydration and
--     public.listing_commercial_snapshot stop returning a name. A snapshot
--     already stored on an order keeps the name it was written with; nothing
--     reads it.
--
-- Destructive: the names are deleted and cannot be brought back from this
-- database. Every existing account is a test account.
-- ============================================================================

-- A car with no make is called by the name it was given.
update public.cars set make = left(btrim(name), 120) where make is null or btrim(make) = '';

drop trigger search_car_update on public.cars;
drop index public.cars_search_doc_trgm_idx;
drop index public.cars_name_trgm_idx;
alter table public.cars drop constraint cars_text_bounds;
drop function public.car_search_doc(text, text, text, integer, text[], text);

alter table public.cars drop column name;
alter table public.cars alter column make set not null;
alter table public.cars add constraint cars_text_bounds check (
  (char_length(make) between 1 and 120)
  and (char_length(coalesce(about, ''::text)) <= 4000)
  and (char_length(coalesce(color, ''::text)) <= 60)
  and (coalesce(array_length(tags, 1), 0) <= 20)
);

-- The whole searchable text of a car, as before without the name.
CREATE FUNCTION public.car_search_doc(p_make text, p_model text, p_year integer, p_tags text[], p_about text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
AS $function$ select concat_ws(' ', p_make, p_model, p_year::text, array_to_string(p_tags, ' '), p_about) $function$;

revoke all on function public.car_search_doc(text, text, integer, text[], text) from public;
revoke all on function public.car_search_doc(text, text, integer, text[], text) from agent_worker, anon, authenticated, service_role;
grant execute on function public.car_search_doc(text, text, integer, text[], text) to anon;
grant execute on function public.car_search_doc(text, text, integer, text[], text) to authenticated;
grant execute on function public.car_search_doc(text, text, integer, text[], text) to public;
grant execute on function public.car_search_doc(text, text, integer, text[], text) to service_role;

-- What a car is called: "2019 Volkswagen Golf R". Used where search once
-- compared a word with the car's name.
CREATE FUNCTION public.car_title(p_year integer, p_make text, p_model text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
AS $function$ select concat_ws(' ', p_year::text, p_make, p_model) $function$;

comment on function public.car_title(integer, text, text) is 'What a car is called, from its year, make and model. Indexed on public.cars for typo-tolerant search (20261128210000).';

revoke all on function public.car_title(integer, text, text) from public;
revoke all on function public.car_title(integer, text, text) from agent_worker, anon, authenticated, service_role;
grant execute on function public.car_title(integer, text, text) to anon;
grant execute on function public.car_title(integer, text, text) to authenticated;
grant execute on function public.car_title(integer, text, text) to public;
grant execute on function public.car_title(integer, text, text) to service_role;

create index cars_search_doc_trgm_idx on public.cars using gin (public.car_search_doc(make, model, year, tags, about) public.gin_trgm_ops) where is_public;
create index cars_title_trgm_idx on public.cars using gin (public.car_title(year, make, model) public.gin_trgm_ops);

create trigger search_car_update after update on public.cars for each row
  when (
    (old.make is distinct from new.make) or (old.model is distinct from new.model)
    or (old.year is distinct from new.year) or (old.tags is distinct from new.tags)
    or (old.about is distinct from new.about) or (old.is_public is distinct from new.is_public)
    or (old.owner_id is distinct from new.owner_id) or (old.created_at is distinct from new.created_at)
  )
  execute function public.queue_search_change('car', 'id');

CREATE OR REPLACE FUNCTION public.explore_build_rows(p_query text)
 RETURNS SETOF cars
 LANGUAGE sql
 STABLE
AS $function$
 select c.id, c.owner_id, c.slug, c.make, c.model, c.year, c.color, c.about, c.tags,
        c.cover_image_url, c.is_public, c.created_at, c.updated_at, null::text as vin, c.trim,
        c.engine, c.drivetrain, c.body_class, c.vin_decoded_at, c.catalog_make_id, c.catalog_model_id,
        c.identity_source, c.cover_focal_x, c.cover_focal_y, c.make_key, c.model_key,
        c.generation_id, c.generation_source
 from public.search_car_ids(p_query) with ordinality ranked(id,rank)
 join public.cars c on c.id=ranked.id where c.is_public order by ranked.rank,c.id;
$function$;

CREATE OR REPLACE FUNCTION public.search_car_ids(p_query text)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER ROWS 100
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET "pg_trgm.word_similarity_threshold" TO '0.45'
AS $function$
  with terms as (
    select distinct t
    from regexp_split_to_table(lower(coalesce(p_query, '')), '\s+') as t
    where length(t) >= 1
  ),
  -- One row per (car, word it matched). Each arm is answered by a trigram
  -- index, so only matching rows are ever read.
  hits as (
    select c.id, t.t from terms t join public.cars c
      on public.car_search_doc(c.make, c.model, c.year, c.tags, c.about) ilike '%' || t.t || '%'
     where c.is_public
    union
    select m.car_id, t.t from terms t join public.mod_items m
      on public.mod_search_doc(m.brand, m.product, m.part_number) ilike '%' || t.t || '%'
     where m.status = 'installed'
    union
    select c.id, t.t from terms t join public.cars c on t.t <% public.car_title(c.year, c.make, c.model)
     where c.is_public
  ),
  scored as (
    select
      c.id,
      count(*) as hits,
      bool_or(public.car_title(c.year, c.make, c.model) ilike '%' || h.t || '%') as title_hit,
      similarity(public.car_title(c.year, c.make, c.model), lower(coalesce(p_query, ''))) as sim
    from hits h
    join public.cars c on c.id = h.id
    join public.profiles o on o.id = c.owner_id
    where c.is_public and o.suspended_at is null
    group by c.id, c.year, c.make, c.model
  )
  select id from scored
  order by hits desc, title_hit desc, sim desc, id
$function$;

CREATE OR REPLACE FUNCTION public.search_update_ids(p_query text)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER ROWS 100
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET "pg_trgm.word_similarity_threshold" TO '0.45'
AS $function$
  with terms as (
    select distinct t
    from regexp_split_to_table(lower(coalesce(p_query, '')), '\s+') as t
    where length(t) >= 1
  ),
  -- Cars whose make, model or year carry the word. The index covers the
  -- whole car document, so the narrower test is applied to what it finds.
  car_hits as (
    select c.id, t.t from terms t join public.cars c
      on public.car_search_doc(c.make, c.model, c.year, c.tags, c.about) ilike '%' || t.t || '%'
     where c.is_public
       and public.car_title(c.year, c.make, c.model) ilike '%' || t.t || '%'
  ),
  -- One row per (update, word it matched), each arm answered by an index.
  hits as (
    select p.id, t.t from terms t join public.activity_posts p
      on public.post_search_doc(p.title, p.intro, p.search_text) ilike '%' || t.t || '%'
     where p.published_at is not null
    union
    select p.id, ch.t from car_hits ch join public.activity_posts p on p.car_id = ch.id
     where p.published_at is not null
    union
    select p.id, t.t from terms t join public.activity_posts p on t.t <% p.title
     where p.published_at is not null
  ),
  scored as (
    select
      p.id,
      p.published_at,
      count(*) as hits,
      bool_or(p.title ilike '%' || h.t || '%') as title_hit,
      similarity(coalesce(p.title, ''), lower(coalesce(p_query, ''))) as sim
    from hits h
    join public.activity_posts p on p.id = h.id
    left join public.cars c on c.id = p.car_id
    left join public.profiles o on o.id = c.owner_id
    where p.published_at is not null
      and (p.car_id is null or (c.is_public and o.suspended_at is null))
    group by p.id, p.title, p.published_at
  )
  select id from scored
  order by hits desc, title_hit desc, sim desc, published_at desc, id
$function$;

CREATE OR REPLACE FUNCTION public.feed_hydration(p_post_ids uuid[], p_car_ids uuid[], p_listing_ids uuid[], p_viewer uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with
  viewer as (
    select case when p_viewer is not null and p_viewer = auth.uid() then p_viewer end as id
  ),
  page_posts as (
    select p.id, p.title, p.intro, p.car_id, p.author_id, p.published_at, p.body
    from public.activity_posts p
    where p.id in (select unnest(coalesce(p_post_ids, '{}'::uuid[])))
  ),
  page_cars as (
    select c.id, c.slug, c.make, c.model, c.year, c.cover_image_url, c.owner_id, c.created_at
    from public.cars c
    where c.id in (select unnest(coalesce(p_car_ids, '{}'::uuid[])))
  ),
  page_listings as (
    select l.id, l.title, l.price_cents, l.shipping_cents, l.condition, l.grade, l.location,
           l.part_number, l.seller_id, l.source_car_id, l.created_at
    from public.listings l
    where l.id in (select unnest(coalesce(p_listing_ids, '{}'::uuid[])))
  ),
  owner_ids as (
    select owner_id as id from page_cars
    union select author_id from page_posts
    union select seller_id from page_listings
  ),
  liked_ids as (
    select unnest(coalesce(p_listing_ids, '{}') || coalesce(p_car_ids, '{}')) as id
  )
  select jsonb_build_object(
    'posts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'title', p.title, 'intro', p.intro, 'car_id', p.car_id,
        'author_id', p.author_id, 'published_at', p.published_at, 'body', p.body,
        'cover_url', (select i.url from public.activity_images i where i.post_id = p.id order by i.position limit 1),
        'image_count', (select count(*) from public.activity_images i where i.post_id = p.id),
        'reactions', (select count(*) from public.activity_reactions r where r.post_id = p.id and r.emoji = '🔥'),
        'comments', (select count(*) from public.activity_comments c where c.post_id = p.id)
      )) from page_posts p), '[]'::jsonb),

    'cars', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'slug', c.slug, 'make', c.make, 'model', c.model, 'year', c.year,
        'cover_image_url', c.cover_image_url, 'owner_id', c.owner_id, 'created_at', c.created_at,
        'update_count', (select count(*) from public.activity_posts a
                          where a.car_id = c.id and a.published_at is not null),
        'last_activity_at', (select max(a.published_at) from public.activity_posts a
                              where a.car_id = c.id and a.published_at is not null),
        'for_sale_count', (select count(*) from public.listings l
                            where l.source_car_id = c.id and l.status = 'active')
      )) from page_cars c), '[]'::jsonb),

    'listings', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id, 'title', l.title, 'price_cents', l.price_cents, 'shipping_cents', l.shipping_cents,
        'condition', l.condition, 'grade', l.grade, 'location', l.location, 'part_number', l.part_number,
        'seller_id', l.seller_id, 'source_car_id', l.source_car_id, 'created_at', l.created_at,
        'cover_url', (select i.url from public.listing_images i where i.listing_id = l.id order by i.position limit 1),
        'watch_count', (select w.watchers from public.listing_watch_counts(array[l.id]) w),
        'question_count', (select count(*) from public.listing_questions q where q.listing_id = l.id)
      )) from page_listings l), '[]'::jsonb),

    -- The car of each post: says which build, lends its cover, and is the
    -- visibility gate (a post on a car the caller can't see is dropped).
    'post_cars', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'slug', c.slug, 'year', c.year, 'make', c.make, 'model', c.model,
        'is_public', c.is_public, 'cover_image_url', c.cover_image_url
      )) from public.cars c
      where c.id in (select car_id from page_posts where car_id is not null)), '[]'::jsonb),

    -- The source car of each part: the provenance line and fitment source.
    'source_cars', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'year', c.year, 'make', c.make, 'model', c.model, 'slug', c.slug, 'is_public', c.is_public
      )) from public.cars c
      where c.id in (select source_car_id from page_listings where source_car_id is not null)), '[]'::jsonb),

    'owners', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', pr.id, 'display_name', pr.display_name, 'username', pr.username, 'avatar_url', pr.avatar_url
      )) from public.profiles pr where pr.id in (select id from owner_ids)), '[]'::jsonb),

    -- Public like counts over the page's listings and cars (0037).
    'likes', coalesce((
      select jsonb_agg(jsonb_build_object('target_type', k.target_type, 'target_id', k.target_id, 'count', k.n))
      from (select lk.target_type, lk.target_id, count(*) as n
              from public.likes lk
             where lk.target_type in ('listing', 'car') and lk.target_id in (select id from liked_ids)
             group by lk.target_type, lk.target_id) k), '[]'::jsonb),

    -- The viewer's garage, for "Fits your <car>" hints.
    'garage', coalesce((
      select jsonb_agg(jsonb_build_object('make', c.make, 'model', c.model))
      from public.cars c where c.owner_id = (select id from viewer)), '[]'::jsonb),

    -- The viewer's own marks, so every card renders its toggles pre-fired.
    'viewer_saves', coalesce((
      select jsonb_agg(jsonb_build_object('target_type', s.target_type, 'target_id', s.target_id))
      from public.saves s
      where s.user_id = (select id from viewer)
        and s.target_id = any(coalesce(p_listing_ids, '{}') || coalesce(p_car_ids, '{}') || coalesce(p_post_ids, '{}'))), '[]'::jsonb),
    'viewer_reactions', coalesce((
      select jsonb_agg(r.post_id)
      from public.activity_reactions r
      where r.user_id = (select id from viewer) and r.emoji = '🔥' and r.post_id = any(coalesce(p_post_ids, '{}'))), '[]'::jsonb),
    'viewer_likes', coalesce((
      select jsonb_agg(jsonb_build_object('target_type', lk.target_type, 'target_id', lk.target_id))
      from public.likes lk
      where lk.user_id = (select id from viewer) and lk.target_type in ('listing', 'car') and lk.target_id in (select id from liked_ids)), '[]'::jsonb)
  );
$function$;

CREATE OR REPLACE FUNCTION public.listing_commercial_snapshot(p_listing_id uuid, p_price_cents integer, p_shipping_cents integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_listing record;
  v_fitment jsonb;
  v_alt_numbers jsonb;
  v_car jsonb;
  v_seller jsonb;
  v_shop record;
  v_return_policy jsonb;
begin
  select l.id, l.seller_id, l.source_car_id, l.title, l.description,
         l.category, l.subcategory, l.condition, l.grade,
         l.condition_checklist, l.compatibility_notes, l.part_number,
         l.price_cents, l.currency, l.shipping_cents, l.allows_collection,
         l.shipping_mode, l.brand
    into v_listing
    from public.listings l
   where l.id = p_listing_id;

  if not found then
    return null;
  end if;

  select coalesce(jsonb_agg(
           jsonb_build_object(
             'make', f.make, 'model', f.model,
             'year_start', f.year_start, 'year_end', f.year_end
           ) order by f.make, f.model, f.year_start
         ), '[]'::jsonb)
    into v_fitment
    from public.listing_fitments f
   where f.listing_id = p_listing_id;

  select coalesce(jsonb_agg(pn.number order by pn.created_at), '[]'::jsonb)
    into v_alt_numbers
    from public.listing_part_numbers pn
   where pn.listing_id = p_listing_id;

  select jsonb_strip_nulls(jsonb_build_object(
           'id', c.id,
           'year', c.year, 'make', c.make, 'model', c.model
         ))
    into v_car
    from public.cars c
   where c.id = v_listing.source_car_id;

  select jsonb_strip_nulls(jsonb_build_object(
           'id', p.id,
           'username', p.username,
           'display_name', p.display_name,
           'profile_type', p.profile_type
         ))
    into v_seller
    from public.profiles p
   where p.id = v_listing.seller_id;

  -- Shop context (0056): the seller's verification state and — when they
  -- accept preference returns — the policy the buyer purchased under.
  select sp.verification_status, sp.returns_accepted, sp.return_window_days
    into v_shop
    from public.shop_profiles sp
   where sp.profile_id = v_listing.seller_id;

  if found then
    v_seller := v_seller || jsonb_build_object(
      'verified_shop', v_shop.verification_status = 'verified'
    );
    if v_shop.returns_accepted then
      v_return_policy := jsonb_build_object(
        'returns_accepted', true,
        'window_days', v_shop.return_window_days
      );
    end if;
  end if;

  return jsonb_strip_nulls(jsonb_build_object(
    'version', 1,
    'captured_at', now(),
    'listing', jsonb_build_object(
      'id', v_listing.id,
      'title', v_listing.title,
      'description', v_listing.description,
      'category', v_listing.category,
      'subcategory', v_listing.subcategory
    ),
    'part', jsonb_build_object(
      'part_number', v_listing.part_number,
      'brand', v_listing.brand,
      'alt_part_numbers', v_alt_numbers
    ),
    'condition', jsonb_build_object(
      'condition', v_listing.condition,
      'grade', v_listing.grade,
      'checklist', v_listing.condition_checklist,
      'compatibility_notes', v_listing.compatibility_notes
    ),
    'fitment', v_fitment,
    'source_car', v_car,
    'commercial', jsonb_build_object(
      'price_cents', p_price_cents,
      'listing_price_cents', v_listing.price_cents,
      'currency', v_listing.currency,
      'shipping_cents', p_shipping_cents,
      'shipping_mode', case v_listing.shipping_mode
                         when 'drvn' then 'drvn_shipping'
                         when 'pickup_only' then 'pickup_only'
                         else 'seller_arranged'
                       end,
      'allows_collection', v_listing.allows_collection,
      'return_policy', v_return_policy
    ),
    'seller', v_seller
  ));
end;
$function$;
