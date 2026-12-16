-- Marketplace totals from a small table (migration 20261011120000).
-- Transactional; disposable local database only.
--
-- marketplace_facet_counts is held to the category and brand counts it
-- replaced, computed the old way as a signed-out visitor. The table is
-- readable and nothing a client can call writes it. (The Explore ranking
-- tables, the feed cards and the Explore wall, which this file also held to
-- their old answers, were dropped by 20261208160000.)
begin;

-- The old answers, as the old functions computed them, run as the caller.
create function pg_temp.old_category_counts() returns table(category text, subcategory text, total bigint) language sql as $$
  select l.category, l.subcategory, count(*) from public.marketplace_browse_rows() l group by l.category, l.subcategory $$;
create function pg_temp.old_brand_counts() returns table(brand text, total bigint) language sql as $$
  select l.brand, count(*)::bigint from public.listings l where l.status = 'active' and l.brand is not null
  group by l.brand order by count(*) desc, l.brand $$;

-- This guard's own helpers are called while acting as other roles. A new
-- function is closed by default (architecture plan 2, item A3), so they are opened here.
grant execute on all routines in schema pg_temp to public;

do $$
declare
  u uuid[] := array(select gen_random_uuid() from generate_series(1, 2));
  parts uuid[];
begin
  insert into auth.users(id, email) select x, 'agg-' || o || '@drvn.test' from unnest(u) with ordinality t(x, o);
  -- u[1] a seller, u[2] a suspended seller.
  insert into public.profiles(id, username, display_name)
  select x, 'agg_user_' || o, 'Agg ' || o from unnest(u) with ordinality t(x, o)
  on conflict (id) do update set username = excluded.username, display_name = excluded.display_name;
  parts := array(select gen_random_uuid() from generate_series(1, 12));
  insert into public.listings(id, seller_id, source_car_id, title, category, subcategory, condition, price_cents, currency, status, brand)
  select parts[o], case when o = 12 then u[2] else u[1] end, null, 'Agg part ' || o,
         (array['engine','performance'])[1 + o % 2], case when o % 3 = 0 then null when o % 2 = 0 then 'internals' else 'exhaust' end,
         (array['new','used',null])[1 + o % 3], 1000 + o, 'USD', case when o = 11 then 'draft' else 'active' end,
         (array['Zzaggbrand','Zzaggother',null])[1 + o % 3]
  from generate_series(1, 12) o;
  update public.profiles set suspended_at = now(), suspended_reason = 'guard' where id = u[2];

  perform public.refresh_marketplace_facet_counts();

  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '', true);

  -- 1. Marketplace totals.
  if exists (select * from public.marketplace_category_counts() except select * from pg_temp.old_category_counts())
     or exists (select * from pg_temp.old_category_counts() except select * from public.marketplace_category_counts()) then
    raise exception 'marketplace_category_counts differs from counting the parts for sale';
  end if;
  if array(select row(brand, total)::text from public.marketplace_brand_counts())
     <> array(select row(brand, total)::text from pg_temp.old_brand_counts()) then
    raise exception 'marketplace_brand_counts differs from counting the parts for sale, or its order does';
  end if;
  if not exists (select 1 from public.marketplace_brand_counts() where brand = 'Zzaggbrand') then
    raise exception 'The guard parts should appear in the brand counts';
  end if;

  -- 2. Readable by anyone; written by nothing a client can call.
  begin
    insert into public.marketplace_facet_counts(facet, key, total) values ('brand', 'x', 1);
    raise exception 'A visitor could write marketplace_facet_counts';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.refresh_marketplace_facet_counts();
    raise exception 'A visitor could refresh the Marketplace totals';
  exception when insufficient_privilege then null;
  end;
  perform set_config('role', 'supabase_admin', true);

  -- 3. Kept filled.
  if not exists (select 1 from cron.job where jobname = 'drvn-marketplace-counts') then
    raise exception 'The refresh job is not scheduled';
  end if;

  raise notice 'all precomputed aggregates checks passed';
end $$;

rollback;
