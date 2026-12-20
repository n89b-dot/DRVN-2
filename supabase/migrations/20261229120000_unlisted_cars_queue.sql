-- Cars members typed because DRVN's list doesn't have them, for staff to
-- decide (docs/decisions/one-car-picker.md).
--
-- The queue is read, not stored: a garage car or a fitment row with no
-- catalog_model_id, gathered by its words. Staff name the car as the list
-- should have it, which ties every row that says it, or leave it as typed,
-- which is remembered here so it isn't asked again. A car with no model at
-- all names nothing to add and is not in the queue.

create table public.unlisted_cars_left (
  make_key text not null,
  model_key text not null,
  reason text not null check (char_length(btrim(reason)) between 1 and 4000),
  left_by uuid references public.profiles(id) on delete set null,
  left_at timestamptz not null default now(),
  primary key (make_key, model_key)
);
comment on table public.unlisted_cars_left is 'Cars not in DRVN''s list that staff chose to leave as typed, by their words in small letters. Written by resolve_unlisted_car(). Internal.';
create index unlisted_cars_left_by_idx on public.unlisted_cars_left (left_by) where left_by is not null;
alter table public.unlisted_cars_left enable row level security;
revoke all on table public.unlisted_cars_left from public, anon, authenticated;
grant all on table public.unlisted_cars_left to service_role;

create index cars_unlisted_idx on public.cars (make_key, model_key) where catalog_model_id is null;
create index listing_fitments_unlisted_idx on public.listing_fitments (lower(make), lower(model)) where catalog_model_id is null;

-- The queue, most used first. Service role only: the console reads it.
create function public.unlisted_cars(p_left boolean default false, p_limit integer default 25, p_offset integer default 0)
returns table (make text, model text, cars bigint, listings bigint, year_from integer, year_to integer, first_at timestamptz, reason text, left_at timestamptz, total bigint)
language sql
stable
set search_path to 'public', 'pg_temp'
as $$
  with typed as (
    select c.make_key, c.model_key, c.make, c.model, c.year as y1, c.year as y2, c.created_at, c.id as car_id, null::uuid as listing_id
    from public.cars c
    where c.catalog_model_id is null and btrim(c.make) <> '' and btrim(coalesce(c.model, '')) <> ''
    union all
    select lower(f.make), lower(f.model), f.make, f.model, f.year_start, f.year_end, f.created_at, null, f.listing_id
    from public.listing_fitments f
    join public.listings l on l.id = f.listing_id and l.status <> 'removed'
    where f.catalog_model_id is null and btrim(f.make) <> '' and btrim(f.model) <> ''
  ), asked as (
    select t.make_key, t.model_key,
      (array_agg(t.make order by t.created_at, t.make))[1] as make,
      (array_agg(t.model order by t.created_at, t.model))[1] as model,
      count(t.car_id) as cars, count(distinct t.listing_id) as listings,
      min(coalesce(t.y1, t.y2)) as year_from, max(coalesce(t.y2, t.y1)) as year_to, min(t.created_at) as first_at
    from typed t
    group by t.make_key, t.model_key
  )
  select a.make, a.model, a.cars, a.listings, a.year_from, a.year_to, a.first_at, k.reason, k.left_at, count(*) over () as total
  from asked a
  left join public.unlisted_cars_left k on k.make_key = a.make_key and k.model_key = a.model_key
  where (k.make_key is not null) = p_left
  order by case when p_left then k.left_at end desc, a.cars + a.listings desc, a.first_at, a.make_key, a.model_key
  limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)
$$;
revoke all on function public.unlisted_cars(boolean, integer, integer) from public, anon, authenticated;
grant execute on function public.unlisted_cars(boolean, integer, integer) to service_role;

alter table public.admin_audit_log drop constraint admin_audit_log_subject_type_check;
alter table public.admin_audit_log add constraint admin_audit_log_subject_type_check check (subject_type = any (array[
  'agent', 'car_list', 'copyright_notice', 'dispute', 'export', 'listing', 'order', 'payment', 'product_review', 'report', 'return', 'user']));

-- One decision. 'list': the car is p_list_make p_list_model; whichever of the
-- two the list doesn't have yet is added, and every car and fitment row that
-- says the typed words says the list's and is tied to it. 'leave': nothing
-- changes but the queue. Checks the admin and the step-up itself.
create function public.resolve_unlisted_car(p_make text, p_model text, p_decision text, p_reason text, p_list_make text default null, p_list_model text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_actor uuid := (select auth.uid());
  v_make_key text := lower(p_make);
  v_model_key text := lower(p_model);
  -- The same words always file under the same subject in the audit log.
  v_subject uuid := md5(lower(p_make) || '|' || lower(p_model))::uuid;
  v_make public.catalog_makes;
  v_model public.catalog_models;
  v_make_added boolean := false;
  v_model_added boolean := false;
  v_cars integer := 0;
  v_fitments integer := 0;
  v_result jsonb;
begin
  if not public.is_admin() or public.admin_role() <> 'admin' or not exists (
    select 1 from jsonb_array_elements(coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb -> 'amr', '[]'::jsonb)) m
    where m ->> 'method' in ('totp', 'mfa/totp')
      and (m ->> 'timestamp')::numeric between extract(epoch from now()) - 900 and extract(epoch from now()) + 60
  ) then
    raise exception 'Admin step-up required' using errcode = '42501';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 1 or length(p_reason) > 4000 then
    raise exception 'A reason of 1–4000 characters is required';
  end if;
  if p_decision is null or p_decision not in ('list', 'leave') then
    raise exception 'Decision must be list or leave';
  end if;
  -- One decision about the list at a time, so two can't add the same car.
  perform pg_advisory_xact_lock(hashtextextended('drvn-car-list', 0));
  if not exists (select 1 from public.cars c where c.catalog_model_id is null and c.make_key = v_make_key and c.model_key = v_model_key)
     and not exists (select 1 from public.listing_fitments f where f.catalog_model_id is null and lower(f.make) = v_make_key and lower(f.model) = v_model_key) then
    raise exception 'No car or listing says this any more';
  end if;

  if p_decision = 'leave' then
    insert into public.unlisted_cars_left(make_key, model_key, reason, left_by) values (v_make_key, v_model_key, p_reason, v_actor)
    on conflict (make_key, model_key) do update set reason = excluded.reason, left_by = excluded.left_by, left_at = now();
    v_result := jsonb_build_object('decision', 'leave');
  else
    p_list_make := regexp_replace(btrim(coalesce(p_list_make, '')), '\s+', ' ', 'g');
    p_list_model := regexp_replace(btrim(coalesce(p_list_model, '')), '\s+', ' ', 'g');
    if char_length(p_list_make) not between 1 and 60 or char_length(p_list_model) not between 1 and 80 then
      raise exception 'Give a make of up to 60 characters and a model of up to 80';
    end if;
    select * into v_make from public.catalog_makes where lower(name) = lower(p_list_make);
    if not found then
      insert into public.catalog_makes(name, source) values (p_list_make, 'drvn_staff') returning * into v_make;
      v_make_added := true;
    end if;
    select * into v_model from public.catalog_models where make_id = v_make.id and lower(name) = lower(p_list_model);
    if not found then
      insert into public.catalog_models(make_id, name, source) values (v_make.id, p_list_model, 'drvn_staff') returning * into v_model;
      v_model_added := true;
    elsif v_model.hidden then
      raise exception '% % is kept out of the list. Use the name the list shows for this car', v_make.name, v_model.name;
    end if;

    update public.cars set make = v_make.name, model = v_model.name, catalog_make_id = v_make.id, catalog_model_id = v_model.id
     where catalog_model_id is null and make_key = v_make_key and model_key = v_model_key;
    get diagnostics v_cars = row_count;
    -- A part that already says this car for the same years needs it said once.
    delete from public.listing_fitments f using public.listing_fitments same
     where f.catalog_model_id is null and lower(f.make) = v_make_key and lower(f.model) = v_model_key
       and same.id <> f.id and same.listing_id = f.listing_id
       and lower(same.make) = lower(v_make.name) and lower(same.model) = lower(v_model.name)
       and same.year_start is not distinct from f.year_start and same.year_end is not distinct from f.year_end;
    -- The words only: listing_fitments_tie_to_list sets the ids from them.
    update public.listing_fitments set make = v_make.name, model = v_model.name
     where catalog_model_id is null and lower(make) = v_make_key and lower(model) = v_model_key;
    get diagnostics v_fitments = row_count;
    delete from public.unlisted_cars_left where make_key = v_make_key and model_key = v_model_key;
    v_result := jsonb_build_object('decision', 'list', 'make', v_make.name, 'model', v_model.name, 'makeId', v_make.id, 'modelId', v_model.id,
      'makeAdded', v_make_added, 'modelAdded', v_model_added, 'cars', v_cars, 'fitments', v_fitments);
  end if;

  insert into public.admin_audit_log (actor_id, action, subject_type, subject_id, reason, metadata)
  values (v_actor, 'car_list.' || case when p_decision = 'leave' then 'left' when v_model_added then 'added' else 'tied' end,
          'car_list', v_subject, p_reason,
          jsonb_build_object('phase', 'completed', 'typedMake', p_make, 'typedModel', p_model) || v_result);
  return v_result;
end;
$$;
revoke all on function public.resolve_unlisted_car(text, text, text, text, text, text) from public, anon;
grant execute on function public.resolve_unlisted_car(text, text, text, text, text, text) to authenticated, service_role;
