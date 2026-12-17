-- An order's ops case opens from the app (20261221160000): the seller's
-- "problem with the return" and a return delivery sent to staff review both
-- upsert the order's case on order_id, as PostgREST writes it (ON CONFLICT
-- ("order_id") with no predicate). A partial unique index can't answer that,
-- so the write failed and no case opened. Each part runs the statement as
-- the server role against the real table.
begin;

do $$
declare
  buyer uuid := gen_random_uuid();
  seller uuid := gen_random_uuid();
  o uuid;
  n int;
  st text;
begin
  insert into auth.users(id, email) values
    (buyer, 'ops-upsert-buyer@example.test'), (seller, 'ops-upsert-seller@example.test');
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'delivered', 10000, 1000, 10000, 'USD') returning id into o;

  perform set_config('role', 'service_role', true);

  -- 1. No case yet: the upsert opens one.
  begin
    insert into public.ops_cases(kind, order_id, status, priority, summary, resolved_at)
    values ('dispute', o, 'open', 'high', 'Return delivery to check', null)
    on conflict (order_id) do update set
      kind = excluded.kind, status = excluded.status, priority = excluded.priority,
      summary = excluded.summary, resolved_at = excluded.resolved_at;
  exception when others then
    raise exception 'FAIL 1: the app''s ops case upsert can''t run: %', sqlerrm;
  end;

  -- 2. A resolved case: the same upsert reopens it, and there is still one.
  update public.ops_cases set status = 'resolved', resolved_at = now() where order_id = o;
  insert into public.ops_cases(kind, order_id, status, priority, summary, resolved_at)
  values ('dispute', o, 'open', 'high', 'Return-condition dispute', null)
  on conflict (order_id) do update set
    kind = excluded.kind, status = excluded.status, priority = excluded.priority,
    summary = excluded.summary, resolved_at = excluded.resolved_at;
  select count(*), max(status) into n, st from public.ops_cases where order_id = o;
  if n <> 1 or st <> 'open' then
    raise exception 'FAIL 2: the upsert should leave one open case, found % (%)', n, st;
  end if;

  perform set_config('role', 'supabase_admin', true);

  -- 3. The dispute trigger's own upsert (with its predicate) still finds the
  --    index, and report cases (no order) are not held to one.
  update public.orders set disputed_at = now(), dispute_category = 'item_not_as_described' where id = o;
  select count(*) into n from public.ops_cases where order_id = o;
  if n <> 1 then
    raise exception 'FAIL 3: the dispute trigger made % cases for one order', n;
  end if;
  raise notice 'all ops case upsert checks passed';
end $$;

rollback;
