-- A returned part comes back to its seller as a draft (20261228110000).
--   1. a return not yet received, or whose refund has not settled, changes nothing
--      on sale or off it; a received one whose refund has settled completes
--   2. the part is then a draft, the same listing, with its price, photos,
--      fitment and saves, and the order still names it with its frozen record
--   3. the seller is told once; completing again changes nothing, even after
--      the seller has put the part back on sale
--   4. part of an order coming back changes nothing; the rest coming back in a
--      second return brings every part back
--   5. a return that owed nothing after its label brings the part back
--   6. a part no longer Sold, or sold again since, is left alone
--   7. the buyer can't read the draft; the seller can publish it; no member
--      can complete a return
-- Disposable database only; one transaction, rolled back.
begin;

create function pg_temp.sale(p_buyer uuid, p_seller uuid, p_parts uuid[]) returns uuid language plpgsql as $$
declare v uuid; p uuid;
begin
  foreach p in array p_parts loop
    insert into public.listings(id, seller_id, title, category, price_cents, shipping_cents, currency, status)
    values (p, p_seller, 'Returned ' || left(p::text, 4), 'engine', 10000, 0, 'USD', 'active');
    insert into public.listing_images(listing_id, url, position) values (p, 'https://example.test/' || p || '.jpg', 0);
  end loop;
  v := (public.purchase_begin(p_buyer, p_parts, 'returned:' || p_parts[1])->'orders'->0->>'order_id')::uuid;
  perform public.purchase_finalize(v, true, 'stripe', 'pi_' || replace(v::text, '-', ''));
  update public.orders set status = 'delivered', shipped_at = now() - interval '5 days', delivered_at = now() - interval '2 days' where id = v;
  return v;
end $$;

-- A return of these parts, as far as received, owing p_cents.
create function pg_temp.ret(p_order uuid, p_parts uuid[], p_status text, p_cents int, p_label int default 0) returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.returns(order_id, return_type, responsibility, status, refund_amount_cents, label_deduction_cents, received_at)
  values (p_order, 'shop_policy', 'buyer', p_status, p_cents, p_label, case when p_status = 'received' then now() end) returning id into v;
  insert into public.return_items(return_id, order_item_id)
  select v, oi.id from public.order_items oi where oi.order_id = p_order and oi.listing_id = any (p_parts);
  return v;
end $$;

-- The return's refund, settled by the real function unless told otherwise.
create function pg_temp.refund(p_return uuid, p_settle boolean) returns void language plpgsql as $$
declare v uuid; r public.returns;
begin
  select * into r from public.returns where id = p_return;
  insert into public.refund_operations(order_id, amount_cents, currency, remaining_before_cents, requested_by, actor_role, idempotency_key, refund_reference, status)
  values (r.order_id, r.refund_amount_cents - r.label_deduction_cents, 'USD', 10000, 'return:' || p_return, 'system', 'refund:' || p_return,
          're_' || replace(p_return::text, '-', ''), 'provider_succeeded') returning id into v;
  if p_settle then perform public.settle_refund_operation(v); end if;
end $$;

create function pg_temp.states(p_parts uuid[]) returns text language sql as $$
  select string_agg(status, ',' order by id) from public.listings where id = any (p_parts);
$$;

grant execute on all routines in schema pg_temp to public;

do $$
declare
  seller uuid := gen_random_uuid(); buyer uuid := gen_random_uuid(); other uuid := gen_random_uuid(); car uuid := gen_random_uuid();
  a uuid := '10000000-0000-4000-8000-000000000001'; b uuid := '20000000-0000-4000-8000-000000000001'; c uuid := '20000000-0000-4000-8000-000000000002';
  d uuid := '30000000-0000-4000-8000-000000000001'; e uuid := '40000000-0000-4000-8000-000000000001'; f uuid := '50000000-0000-4000-8000-000000000001';
  o uuid; o2 uuid; ret uuid; ret2 uuid; r jsonb; n int; before jsonb; fails text[] := '{}';
begin
  insert into auth.users(id, email, raw_user_meta_data) values
    (seller, 'returned-seller@drvn.test', '{}'), (buyer, 'returned-buyer@drvn.test', '{}'), (other, 'returned-other@drvn.test', '{}');
  update public.profiles set payouts_enabled = true where id = seller;

  -- 1.
  o := pg_temp.sale(buyer, seller, array[a]);
  insert into public.listing_fitments(listing_id, make, model) values (a, 'Mazda', 'RX-7');
  insert into public.saves(user_id, target_type, target_id) values (other, 'listing', a);
  ret := pg_temp.ret(o, array[a], 'in_transit', 9000);
  r := public.complete_return(ret);
  if (r->>'ok')::boolean or pg_temp.states(array[a]) <> 'sold' then fails := fails || format('FAIL 1: a return still on its way brought the part back: %s', r); end if;
  update public.returns set status = 'delivered', delivered_at = now() where id = ret;
  update public.returns set status = 'received', received_at = now() where id = ret;
  perform pg_temp.refund(ret, false);
  begin
    perform public.complete_return(ret);
    if pg_temp.states(array[a]) <> 'sold' then fails := fails || 'FAIL 1: a return not yet refunded brought the part back'::text; end if;
    raise exception 'undo';
  exception when raise_exception then if sqlerrm <> 'undo' then raise; end if; end;
  perform public.settle_refund_operation((select id from public.refund_operations where requested_by = 'return:' || ret));
  if (select status from public.orders where id = o) <> 'delivered' then raise exception 'SETUP: the refund was not a part of the order''s money'; end if;

  -- 2 and 3.
  select to_jsonb(l) - array['status', 'sold_at', 'reserved_until', 'updated_at'] into before from public.listings l where id = a;
  r := public.complete_return(ret);
  if not (r->>'ok')::boolean or r->'listing_ids' <> jsonb_build_array(a) or pg_temp.states(array[a]) <> 'draft' then
    fails := fails || format('FAIL 2: a refunded return left the part %s: %s', pg_temp.states(array[a]), r);
  end if;
  if (select to_jsonb(l) - array['status', 'sold_at', 'reserved_until', 'updated_at'] from public.listings l where id = a) is distinct from before
     or (select sold_at from public.listings where id = a) is not null
     or not exists (select 1 from public.listing_images where listing_id = a)
     or not exists (select 1 from public.listing_fitments where listing_id = a)
     or not exists (select 1 from public.saves where target_id = a) then
    fails := fails || 'FAIL 2: the draft is not the listing that was sold'::text;
  end if;
  if not exists (select 1 from public.order_items where order_id = o and listing_id = a and commercial_snapshot is not null)
     or not exists (select 1 from public.returns where id = ret and status = 'completed' and completed_at is not null and refund_operation_id is not null) then
    fails := fails || 'FAIL 2: the order or the return lost its record'::text;
  end if;
  select count(*) into n from public.notifications where user_id = seller and kind = 'returned_part_draft' and href = '/listings/' || a || '/edit';
  if n <> 1 then fails := fails || format('FAIL 3: the seller was told %s times', n); end if;

  -- 7, on the same part.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', buyer, 'role', 'authenticated')::text, true);
  select count(*) into n from public.listings where id = a;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', seller, 'role', 'authenticated')::text, true);
  if n <> 0 then fails := fails || 'FAIL 7: the buyer reads the seller''s draft'::text; end if;
  update public.listings set status = 'active' where id = a;
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  if pg_temp.states(array[a]) <> 'active' then fails := fails || 'FAIL 7: the seller could not publish it'::text; end if;
  if has_function_privilege('authenticated', 'public.complete_return(uuid)', 'EXECUTE') or has_function_privilege('anon', 'public.complete_return(uuid)', 'EXECUTE') then
    fails := fails || 'FAIL 7: a member can complete a return'::text;
  end if;
  r := public.complete_return(ret);
  if not (r->>'replayed')::boolean or pg_temp.states(array[a]) <> 'active'
     or (select count(*) from public.notifications where user_id = seller and kind = 'returned_part_draft') <> 1 then
    fails := fails || format('FAIL 3: completing again took the part off sale or told the seller again: %s', r);
  end if;

  -- 4.
  o := pg_temp.sale(buyer, seller, array[b, c]);
  ret := pg_temp.ret(o, array[b], 'received', 10000);
  perform pg_temp.refund(ret, true);
  r := public.complete_return(ret);
  if not (r->>'ok')::boolean or pg_temp.states(array[b, c]) <> 'sold,sold' then fails := fails || format('FAIL 4: half an order back gave %s', pg_temp.states(array[b, c])); end if;
  ret2 := pg_temp.ret(o, array[c], 'received', 10000);
  perform pg_temp.refund(ret2, true);
  r := public.complete_return(ret2);
  if pg_temp.states(array[b, c]) <> 'draft,draft' then fails := fails || format('FAIL 4: the whole order back gave %s', pg_temp.states(array[b, c])); end if;
  select count(*) into n from public.notifications where user_id = seller and href = '/listings?register=draft' and title = 'Your returned parts are drafts again';
  if n <> 1 then fails := fails || format('FAIL 4: told %s times about two parts', n); end if;

  -- 5.
  o := pg_temp.sale(buyer, seller, array[d]);
  r := public.complete_return(pg_temp.ret(o, array[d], 'received', 900, 900));
  if pg_temp.states(array[d]) <> 'draft' then fails := fails || format('FAIL 5: a return that owed nothing left the part %s', pg_temp.states(array[d])); end if;

  -- 6.
  o := pg_temp.sale(buyer, seller, array[e]);
  ret := pg_temp.ret(o, array[e], 'received', 10000);
  perform pg_temp.refund(ret, true);
  update public.listings set status = 'removed' where id = e;
  perform public.complete_return(ret);
  if pg_temp.states(array[e]) <> 'removed' then fails := fails || 'FAIL 6: a part taken down came back as a draft'::text; end if;
  o := pg_temp.sale(buyer, seller, array[f]);
  ret := pg_temp.ret(o, array[f], 'received', 10000);
  perform pg_temp.refund(ret, true);
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency)
  values (other, seller, 'paid', 10000, 1000, 10000, 'USD') returning id into o2;
  insert into public.order_items(order_id, listing_id, title, price_cents) values (o2, f, 'Sold again', 10000);
  perform public.complete_return(ret);
  if pg_temp.states(array[f]) <> 'sold' then fails := fails || 'FAIL 6: a part another buyer has since bought came back as a draft'::text; end if;

  if cardinality(fails) > 0 then raise exception '%', array_to_string(fails, E'\n'); end if;
  raise notice 'all returned part draft checks passed';
end $$;
rollback;
