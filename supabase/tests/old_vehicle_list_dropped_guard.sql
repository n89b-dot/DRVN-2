-- Guard for 20261229130000_drop_old_vehicle_list.sql. Reads only.
--
-- Holds: the second list of cars is gone with its sequence and policies, and
-- nothing in the database names it any more: no function body, view, policy,
-- check, trigger, scheduled job or published table. The one list is there.
-- (A foreign key, a view or a default that used a table would have stopped
-- the drop itself: it has no cascade. Function bodies and jobs are text,
-- which Postgres doesn't track, so they are read here.)
do $$
declare
  v_named text;
  v_old constant text := '\mvehicle_(makes|models)\M';
begin
  if exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname not in ('pg_catalog', 'information_schema') and c.relname ~ '^vehicle_(makes|models)'
  ) then
    raise exception 'FAIL 1: a table, index or sequence of the second list is still here';
  end if;

  select string_agg(named, ', ') into v_named from (
    select 'function ' || p.oid::regprocedure as named
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname not in ('pg_catalog', 'information_schema') and p.prosrc ~ v_old
    union all select 'view ' || v.schemaname || '.' || v.viewname from pg_views v
      where v.schemaname not in ('pg_catalog', 'information_schema') and v.definition ~ v_old
    union all select 'materialized view ' || v.schemaname || '.' || v.matviewname from pg_matviews v where v.definition ~ v_old
    union all select 'policy ' || p.policyname || ' on ' || p.tablename from pg_policies p
      where concat_ws(' ', p.tablename, p.qual, p.with_check) ~ v_old
    union all select 'constraint ' || c.conname from pg_constraint c where pg_get_constraintdef(c.oid) ~ v_old
    union all select 'trigger ' || t.tgname from pg_trigger t where not t.tgisinternal and pg_get_triggerdef(t.oid) ~ v_old
    union all select 'published table ' || p.tablename from pg_publication_tables p where p.tablename ~ v_old
  ) every;
  if v_named is not null then raise exception 'FAIL 2: still names the second list: %', v_named; end if;

  if to_regclass('cron.job') is not null then
    execute 'select string_agg(jobname, '', '') from cron.job where command ~ $1' into v_named using v_old;
    if v_named is not null then raise exception 'FAIL 3: a scheduled job names the second list: %', v_named; end if;
  end if;

  if to_regclass('public.catalog_makes') is null or to_regclass('public.catalog_models') is null then
    raise exception 'FAIL 4: the list of cars is missing';
  end if;

  raise notice 'all dropped vehicle list checks passed';
end $$;
