-- Candidate reads for "which kinds and part types have a part" on Home's
-- wall, so the bar can dim the empty ones. DISPOSABLE DATABASES ONLY, through
-- scripts/perf/home-kinds.sh, which checks which database this is and drops all of this
-- again (DROP=1). Nothing here is a migration: the one that measures well
-- becomes one.
--
-- Each takes the kinds and part types the app knows as 'kind/type' and
-- returns those with a part (kind/ with nothing after it: the kind has a
-- part, whatever its type). `complete` false: the read stopped early, so a
-- pair not returned is not known to be empty and stays lit.
--   perf_kinds_all       All parts, or sellers followed: a probe per pair
--   perf_kinds_sellers   sellers followed: their parts, grouped
--   perf_kinds_car_walk  one car, no new column: its fit rows newest first,
--                        each part looked up, stopping once every pair is
--                        seen or after p_cap parts
--   perf_kinds_car_probe one car: a probe per pair on a copy of the fit rows
--                        that carries each part's kind and type
-- The rules are marketplace_query_sql's own (20261224090000): for sale, the
-- seller not suspended (or the viewer), the viewer's own left out, and a
-- car's stated or source rows. All run as the member, under row security.
\set ON_ERROR_STOP 1
\if :{?build}
\else
  \set build on
\endif
drop function if exists public.perf_kinds_all(text[], uuid[]), public.perf_kinds_sellers(uuid[]),
  public.perf_kinds_car_walk(text[], text, text, integer, integer), public.perf_kinds_car_probe(text[], text, text, integer);

create function public.perf_kinds_all(p_pairs text[], p_sellers uuid[] default null)
returns table (pair text, complete boolean) language plpgsql stable set search_path to 'public', 'pg_temp' as $$
declare
  viewer uuid := auth.uid();
  cat text; sub text; p text; hit boolean;
  rule text := ' and l.status = ''active'' and l.seller_id <> $3 and l.seller_id not in (select rls_internal.suspended_profile_ids())'
    || case when p_sellers is null then '' else ' and l.seller_id = any($4)' end;
begin
  foreach p in array p_pairs loop
    cat := split_part(p, '/', 1); sub := split_part(p, '/', 2);
    execute 'select exists (select 1 from public.listings l where l.category = $1'
      || case when sub = '' then '' else ' and l.subcategory = $2' end || rule || ')'
      into hit using cat, sub, viewer, p_sellers;
    if hit then pair := p; complete := true; return next; end if;
  end loop;
end $$;

create function public.perf_kinds_sellers(p_sellers uuid[])
returns table (pair text, complete boolean) language sql stable set search_path to 'public', 'pg_temp' as $$
  with found as (
    select distinct l.category, coalesce(l.subcategory, '') as sub from public.listings l
    where l.seller_id = any(p_sellers) and l.status = 'active' and l.seller_id <> auth.uid()
      and l.seller_id not in (select rls_internal.suspended_profile_ids())
  )
  select distinct f.category || '/' || s.sub, true from found f cross join lateral (values (''), (f.sub)) s(sub)
$$;

create function public.perf_kinds_car_walk(p_pairs text[], p_make text, p_model text, p_year integer, p_cap integer)
returns table (pair text, complete boolean) language plpgsql stable set search_path to 'public', 'pg_temp' as $$
declare
  viewer uuid := auth.uid();
  r record;
  looked integer := 0;
  seen text[] := '{}';
  wanted integer := cardinality(p_pairs);
  ended boolean := true;
begin
  for r in execute format(
    'select l.category, l.subcategory from (select v.listing_id from (select * from public.listing_vehicle_fit v'
    ' where v.make_key = %1$L and v.model_key = %2$L order by v.published_at desc, v.listing_id desc offset 0) v'
    ' where v.seller_id <> %3$L and v.seller_id not in (select rls_internal.suspended_profile_ids())'
    ' and case when v.via = ''stated'' then %4$s else not v.stated_also and (v.car_public or v.car_owner_id = %3$L)'
    ' and (v.car_owner_id = v.seller_id or v.car_owner_id = %3$L or v.car_owner_id not in (select rls_internal.suspended_profile_ids())) end'
    ' limit %5$s) v cross join lateral (select l.category, l.subcategory from public.listings l'
    ' where l.id = v.listing_id and l.status = ''active'' offset 0) l',
    lower(p_make), lower(p_model), viewer,
    case when coalesce(p_year, 0) = 0 then 'true' else format('v.years @> %s', p_year) end, p_cap + 1)
  loop
    looked := looked + 1;
    if looked > p_cap then ended := false; exit; end if;
    if r.category || '/' = any(p_pairs) and not r.category || '/' = any(seen) then seen := seen || (r.category || '/'); end if;
    if r.category || '/' || r.subcategory = any(p_pairs) and not r.category || '/' || r.subcategory = any(seen) then
      seen := seen || (r.category || '/' || r.subcategory);
    end if;
    exit when cardinality(seen) = wanted;
  end loop;
  return query select s, ended from unnest(seen) s;
  -- Stopped with nothing seen is still worth saying.
  if cardinality(seen) = 0 then return query select null::text, ended; end if;
end $$;

-- The fit rows with each part's kind and type, as two new columns on
-- listing_vehicle_fit would have them. A copy, so the database is as it was
-- once this is dropped.
\if :build
drop table if exists public.perf_fit_kinds;
\timing on
create table public.perf_fit_kinds as
  select v.*, l.category, coalesce(l.subcategory, '') as subcategory
  from public.listing_vehicle_fit v join public.listings l on l.id = v.listing_id;
create index perf_fit_kinds_idx on public.perf_fit_kinds (make_key, model_key, category, subcategory)
  include (via, years, stated_also, car_public, car_owner_id, seller_id);
\timing off
vacuum analyze public.perf_fit_kinds;
alter table public.perf_fit_kinds enable row level security;
-- The table's own policy, whatever it says in this database today, word for
-- word: the copy must cost what the real columns would.
do $$
declare
  rule text;
  ours text;
begin
  select pg_get_expr(polqual, polrelid) into strict rule from pg_policy
   where polrelid = 'public.listing_vehicle_fit'::regclass and polcmd = 'r';
  execute format('create policy "perf fit kinds" on public.perf_fit_kinds for select to authenticated, anon using (%s)', rule);
  select pg_get_expr(polqual, polrelid) into strict ours from pg_policy where polrelid = 'public.perf_fit_kinds'::regclass;
  if ours <> rule then raise exception 'the copy''s policy is not the fit table''s: % / %', ours, rule; end if;
end $$;
grant select on public.perf_fit_kinds to authenticated, anon;
\endif
select pg_size_pretty(pg_relation_size('public.perf_fit_kinds_idx')) as new_index,
       pg_size_pretty(pg_relation_size('public.listing_vehicle_fit_newest_idx')) as newest_index,
       (select count(*) from public.perf_fit_kinds) as fit_rows;

create function public.perf_kinds_car_probe(p_pairs text[], p_make text, p_model text, p_year integer)
returns table (pair text, complete boolean) language plpgsql stable set search_path to 'public', 'pg_temp' as $$
declare
  viewer uuid := auth.uid();
  p text; cat text; sub text; hit boolean;
begin
  foreach p in array p_pairs loop
    cat := split_part(p, '/', 1); sub := split_part(p, '/', 2);
    -- Every value is written in, as marketplace_query_sql does, so each
    -- probe is planned for this model and kind.
    execute format('select exists (select 1 from public.perf_fit_kinds v where v.make_key = %1$L and v.model_key = %2$L'
      ' and v.category = %5$L%6$s and v.seller_id <> %3$L and v.seller_id not in (select rls_internal.suspended_profile_ids())'
      ' and case when v.via = ''stated'' then %4$s else not v.stated_also and (v.car_public or v.car_owner_id = %3$L)'
      ' and (v.car_owner_id = v.seller_id or v.car_owner_id = %3$L or v.car_owner_id not in (select rls_internal.suspended_profile_ids())) end)',
      lower(p_make), lower(p_model), viewer,
      case when coalesce(p_year, 0) = 0 then 'true' else format('v.years @> %s', p_year) end,
      cat, case when sub = '' then '' else format(' and v.subcategory = %L', sub) end) into hit;
    if hit then pair := p; complete := true; return next; end if;
  end loop;
end $$;

grant execute on function public.perf_kinds_all(text[], uuid[]), public.perf_kinds_sellers(uuid[]),
  public.perf_kinds_car_walk(text[], text, text, integer, integer), public.perf_kinds_car_probe(text[], text, text, integer)
  to authenticated;
notify pgrst, 'reload schema';
