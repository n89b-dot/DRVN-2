-- Guard for 20261229130000_drop_old_vehicle_list.sql. Reads only.
--
-- Holds: the second list of cars is gone, and nothing in the database still
-- names it; the one list is there.
do $$
begin
  if to_regclass('public.vehicle_makes') is not null or to_regclass('public.vehicle_models') is not null then
    raise exception 'FAIL 1: the second list of cars is still here';
  end if;
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and p.prosrc ~ '\mvehicle_(makes|models)\M'
  ) then
    raise exception 'FAIL 2: a function still names the second list';
  end if;
  if to_regclass('public.catalog_makes') is null or to_regclass('public.catalog_models') is null then
    raise exception 'FAIL 3: the list of cars is missing';
  end if;
end $$;
