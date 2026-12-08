-- Search finds parts, then sellers, then cars (PRD N-2, December 2026; build
-- plan step 1, findings A4, A7 and C12). Adds three functions. Changes none,
-- drops none, touches no row.
--
--   search_listings_for_sale(p_query, p_limit)
--     The ids search_listing_ids ranks, kept only where the part is for sale,
--     cut to p_limit in the database. search_listing_ids ranks parts that are
--     for sale, reserved and sold together; the suggestions asked it for the
--     best three and then hid the ones that were not for sale, so a search
--     with two sold matches offered one part (A7).
--
--   search_seller_ids(p_query, p_limit)
--     Members whose username or display name matches the words and who have
--     at least one part for sale, best match first, each with how many parts
--     they have for sale. search_profile_ids, which the suggestions used,
--     returns every member whether or not they sell anything and reads every
--     profile on each keystroke; this one starts from the two trigram indexes
--     on profiles (A4).
--
--   suggested_sellers(p_viewer, p_limit)
--     Home's "Sellers to follow" (PRD H-12): members with a part for sale whom
--     the viewer does not follow, owners of a public car of one of the
--     viewer's own models first, then whoever listed most recently. Never the
--     viewer, a suspended member, a member with no username, or a member on
--     either side of a block. Fixed rules only (H-14). Nothing calls it until
--     Home is rebuilt in step 4; suggested_builders, which ranks by cars and
--     posts, stays until then.
--
-- All three run with the caller's rights, have a pinned search_path and are
-- open to the server only. Each applies its own read rule (for sale, seller
-- not suspended), and the app reads the rows again under the row policies
-- before showing anything.
--
-- Safe in either order with the app: the app before this file calls none of
-- them; the app after it, on a database without this file, gets an error from
-- each call and treats it as no suggestions for that group.

-- Loads pg_trgm into this session. search_seller_ids below is created with
-- "set pg_trgm.word_similarity_threshold", and until the library is loaded
-- that name is only a placeholder, which a role that is not a superuser may
-- not set: the hosted database refused this file with "permission denied to
-- set parameter" (nothing was applied; it runs in one transaction). Earlier
-- files that create such a function touched a trigram index first, which
-- loads the library as a side effect. Changes nothing.
do $$ begin perform public.similarity('a', 'a'); end $$;

create function public.search_listings_for_sale(p_query text, p_limit integer default 3)
returns setof uuid
language sql
stable
set search_path = public, extensions, pg_temp
as $function$
  select s.id
  from public.search_listing_ids(p_query) with ordinality as s(id, ord)
  join public.listings l on l.id = s.id
  where l.status = 'active'
    and btrim(coalesce(p_query, '')) <> ''
  order by s.ord
  limit greatest(1, least(coalesce(p_limit, 3), 300));
$function$;

revoke all on function public.search_listings_for_sale(text, integer) from public, anon, authenticated;
grant execute on function public.search_listings_for_sale(text, integer) to service_role;

comment on function public.search_listings_for_sale(text, integer) is
  'Ids of parts for sale matching a search, in search_listing_ids'' order, cut to p_limit in the database. Never a reserved or sold part. Server only.';

create function public.search_seller_ids(p_query text, p_limit integer default 3)
returns table (id uuid, for_sale bigint)
language sql
stable
set search_path = public, extensions, pg_temp
set pg_trgm.word_similarity_threshold = 0.45
as $function$
  with terms as (
    select distinct
      t,
      -- The word as a literal inside a pattern: % and _ match themselves.
      replace(replace(replace(t, '\', '\\'), '%', '\%'), '_', '\_') as pat
    from regexp_split_to_table(
      lower(regexp_replace(coalesce(p_query, ''), '@', ' ', 'g')), '\s+'
    ) as t
    where length(t) >= 1
  ),
  -- One row per (member, word it matched), each arm answered by a trigram index.
  hits as (
    select p.id, t.t from terms t join public.profiles p on p.username ilike '%' || t.pat || '%'
    union
    select p.id, t.t from terms t join public.profiles p on p.display_name ilike '%' || t.pat || '%'
    union
    select p.id, t.t from terms t join public.profiles p on t.t <% p.display_name
  ),
  -- Who may be suggested as a seller: not suspended, has a profile address,
  -- and has a part for sale right now.
  sellers as (
    select p.id, p.username, coalesce(p.display_name, p.username) as name
    from public.profiles p
    where p.id in (select h.id from hits h)
      and p.suspended_at is null
      and p.username is not null
      and exists (
        select 1 from public.listings l
        where l.seller_id = p.id and l.status = 'active'
      )
  ),
  scored as (
    select
      s.id,
      bool_or(s.username = h.t) as exact_username,
      count(*) as hits,
      bool_or(position(h.t in lower(s.name)) > 0) as name_hit,
      similarity(s.name, lower(coalesce(p_query, ''))) as sim
    from hits h join sellers s on s.id = h.id
    group by s.id, s.name
  ),
  top as (
    select * from scored
    order by exact_username desc, hits desc, name_hit desc, sim desc, id
    limit greatest(1, least(coalesce(p_limit, 3), 24))
  )
  select
    t.id,
    (select count(*) from public.listings l where l.seller_id = t.id and l.status = 'active') as for_sale
  from top t
  order by t.exact_username desc, t.hits desc, t.name_hit desc, t.sim desc, t.id;
$function$;

revoke all on function public.search_seller_ids(text, integer) from public, anon, authenticated;
grant execute on function public.search_seller_ids(text, integer) to service_role;

comment on function public.search_seller_ids(text, integer) is
  'Members matching a search by username or display name who have a part for sale, best match first, with how many parts each has for sale. Never a suspended member. Server only.';

create function public.suggested_sellers(p_viewer uuid, p_limit integer default 6)
returns table (
  id uuid,
  username text,
  display_name text,
  avatar_url text,
  headline text,
  for_sale bigint,
  same_model boolean
)
language sql
stable
set search_path = public, pg_temp
as $function$
  with my_models as (
    select distinct c.make_key, c.model_key
    from public.cars c
    where c.owner_id = p_viewer
      and c.make_key is not null and c.model_key is not null
  ),
  -- Owners of a public car of one of the viewer's models. A private car is
  -- never evidence: the flag would say who owns one. Bounded: past 500
  -- owners of one member's models the choice among them is not ordered.
  model_owners as (
    select distinct c.owner_id as id
    from my_models m
    join public.cars c
      on c.make_key = m.make_key and c.model_key = m.model_key and c.is_public
    where c.owner_id <> p_viewer
    limit 500
  ),
  -- Sellers of the newest parts for sale, walked off the newest-first index.
  recent_sellers as (
    select distinct n.seller_id as id
    from (
      select l.seller_id
      from public.listings l
      where l.status = 'active'
      order by l.published_at desc, l.id desc
      limit 300
    ) n
  ),
  candidates as (
    select o.id, true as same_model from model_owners o
    union all
    select r.id, false from recent_sellers r
    where r.id not in (select o.id from model_owners o)
  ),
  eligible as (
    select c.id, c.same_model, newest.listed_at
    from candidates c
    join public.profiles p on p.id = c.id
    -- Also the test for "has a part for sale": no row, no candidate.
    cross join lateral (
      select l.created_at as listed_at
      from public.listings l
      where l.seller_id = c.id and l.status = 'active'
      order by l.created_at desc
      limit 1
    ) newest
    where p_viewer is not null
      and c.id <> p_viewer
      and p.suspended_at is null
      and p.username is not null
      and not exists (
        select 1 from public.follows f
        where f.follower_id = p_viewer and f.target_type = 'profile' and f.target_id = c.id
      )
      and not exists (
        select 1 from public.member_blocks b
        where (b.blocker_id = p_viewer and b.blocked_id = c.id)
           or (b.blocker_id = c.id and b.blocked_id = p_viewer)
      )
  ),
  top as (
    select * from eligible
    order by same_model desc, listed_at desc, id
    limit greatest(1, least(coalesce(p_limit, 6), 24))
  )
  select
    p.id, p.username, p.display_name, p.avatar_url, p.headline,
    (select count(*) from public.listings l where l.seller_id = p.id and l.status = 'active') as for_sale,
    t.same_model
  from top t
  join public.profiles p on p.id = t.id
  order by t.same_model desc, t.listed_at desc, t.id;
$function$;

revoke all on function public.suggested_sellers(uuid, integer) from public, anon, authenticated;
grant execute on function public.suggested_sellers(uuid, integer) to service_role;

comment on function public.suggested_sellers(uuid, integer) is
  'Home''s Sellers to follow (PRD H-12): members with a part for sale whom p_viewer does not follow, owners of a public car of one of p_viewer''s models first, then by newest listing. Never p_viewer, a suspended member or either side of a block. Fixed rules, no learned ranking. Server only.';
