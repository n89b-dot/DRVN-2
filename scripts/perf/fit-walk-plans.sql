-- The plans behind "fits my garage" and one vehicle (migration
-- 20261224090000), as the member's own role, for the members
-- scripts/perf/fit-walk.sh makes (fitwalk-6 and fitwalk-138).
-- DISPOSABLE DATABASES ONLY. Read-only; rolls back.
--
--   psql -v cars=6 -v via=stated -f scripts/perf/fit-walk-plans.sql
\set ON_ERROR_STOP 1
\pset pager off
\if :{?cars}
\else
  \set cars 6
\endif
\if :{?via}
\else
  \set via stated
\endif
begin;
select md5('fitwalk:' || :'cars')::uuid as member \gset
select set_config('request.jwt.claims', json_build_object('sub', :'member', 'role', 'authenticated')::text, true);
set local role authenticated;
set local statement_timeout = '300s';
\echo == fits my garage, :cars cars, via :via, 13 rows
select 'explain (analyze, buffers, costs off) ' || public.marketplace_query_sql('page', '', '', '', '', '', '', null, null, '', 0, 0, 9999, true,
  'newest', null, null, null, false, 0, 13, null, null, :'via', :'member') \gexec
\echo == one vehicle, the member's first car, via :via, 13 rows
select 'explain (analyze, buffers, costs off) ' || public.marketplace_query_sql('page', '', '', '', '', '', '', null, null,
  (select m.id || '-' || mo.id from public.cars c join public.catalog_makes m on m.name = c.make
   join public.catalog_models mo on mo.make_id = m.id and mo.name = c.model where c.owner_id = :'member' order by c.slug limit 1),
  (select coalesce(year, 0) from public.cars where owner_id = :'member' order by slug limit 1), 0, 9999, false,
  'newest', null, null, null, false, 0, 13, null, null, :'via', :'member') \gexec
rollback;
