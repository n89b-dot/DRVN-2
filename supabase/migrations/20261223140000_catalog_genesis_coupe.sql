-- The garage catalogue gains the Hyundai Genesis Coupe.
--
-- The catalogue a car is chosen from (catalog_makes / catalog_models) was
-- filled from VehiclesDB, whose pinned release has the Genesis saloon but no
-- Genesis Coupe (BK, 2010-2016). So a member with one could add it only as
-- the saloon, which Home and the Marketplace then read as "hyundai / genesis"
-- and so match parts for the wrong car, or by typing it, which leaves the car
-- with a make and no model, and Home shows nothing for a car with no model.
--
-- One row, added the way a curated row is: by name under the Hyundai make,
-- source 'drvn_curated'. Idempotent, and it changes no existing row. On a
-- new database the catalogue is empty until scripts/import-vehiclesdb.mjs
-- runs, so the make is made too if it is missing; the import upserts makes
-- and models by name without case, so it takes these rows over rather than
-- adding a second Hyundai. No generation: Hyundai has none in the catalogue,
-- and neither Home's read nor the add-car form needs one to match a car.
--
-- A car already saved as the saloon keeps the saloon's ids: moving it is the
-- owner's choice, never this migration's.

insert into public.catalog_makes (name, source)
values ('Hyundai', 'drvn_curated')
on conflict (lower(name)) do nothing;

insert into public.catalog_models (make_id, name, source)
select m.id, 'Genesis Coupe', 'drvn_curated'
from public.catalog_makes m
where lower(m.name) = 'hyundai'
on conflict (make_id, lower(name)) do nothing;

do $$
begin
  if (select count(*) from public.catalog_models mo
      join public.catalog_makes m on m.id = mo.make_id
      where lower(m.name) = 'hyundai' and lower(mo.name) = 'genesis coupe') <> 1 then
    raise exception '20261223140000: the catalogue must hold exactly one Hyundai Genesis Coupe';
  end if;
end $$;
