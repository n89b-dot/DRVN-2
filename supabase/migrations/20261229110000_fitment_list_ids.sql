-- What a part fits, tied to DRVN's list of cars (docs/decisions/one-car-picker.md).
--
-- A fitment row keeps its words, which every read matches on today, and gains
-- the ids of the row of the list those words name. The ids come from the
-- words, here and nowhere else: a make's name is unique, and so is a model's
-- name within its make, so the words say exactly one row or none. Whatever
-- ids a caller sends are replaced, so the two can never disagree. None means
-- the car isn't listed, and staff can find it.

alter table public.listing_fitments
  add column catalog_make_id bigint references public.catalog_makes(id) on delete set null,
  add column catalog_model_id bigint references public.catalog_models(id) on delete set null;

comment on column public.listing_fitments.catalog_model_id is 'The row of the list this claim''s words name exactly, set by listing_fitments_tie_to_list. Null: the car isn''t listed.';

create function public.tie_fitment_to_list()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $$
begin
  new.catalog_make_id := null;
  new.catalog_model_id := null;
  select mo.make_id, mo.id into new.catalog_make_id, new.catalog_model_id
  from public.catalog_makes m
  join public.catalog_models mo on mo.make_id = m.id and lower(mo.name) = lower(new.model)
  where lower(m.name) = lower(new.make);
  return new;
end;
$$;
revoke all on function public.tie_fitment_to_list() from public, anon, authenticated, service_role;

create trigger listing_fitments_tie_to_list
  before insert or update of make, model, catalog_make_id, catalog_model_id on public.listing_fitments
  for each row execute function public.tie_fitment_to_list();

-- The rows there already, by the same rule. No word changes, so no read
-- answers differently: the triggers that redo a listing's fit and its search
-- copy have nothing to do, and are off for this one statement.
alter table public.listing_fitments disable trigger user;
update public.listing_fitments f
set catalog_make_id = m.id, catalog_model_id = mo.id
from public.catalog_makes m
join public.catalog_models mo on mo.make_id = m.id
where lower(m.name) = lower(f.make) and lower(mo.name) = lower(f.model);
alter table public.listing_fitments enable trigger user;

-- For the model's foreign key, and for reads that go by the ids later. The
-- make's has none: the list is never deleted from, and no read goes by a make
-- alone (foreign_key_index_guard.sql).
create index listing_fitments_catalog_model_idx on public.listing_fitments (catalog_model_id);
