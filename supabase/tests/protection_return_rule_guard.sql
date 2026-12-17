-- The order page and create_protection_return share one rule for whether a
-- seller can ask for the part back (20261222040000): for each case below,
-- protection_return_state (what the page shows) says 'form' exactly when
-- create_protection_return opens the return, and otherwise names the
-- action's own refusal.
begin;

create function pg_temp.case_order(p_buyer uuid, p_seller uuid, p_pre text, p_category text) returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.orders(buyer_id, seller_id, status, pre_dispute_status, subtotal_cents, platform_fee_cents, total_cents, currency,
                            disputed_at, disputed_by, dispute_category, dispute_reason)
  values (p_buyer, p_seller, 'disputed', p_pre, 10000, 1000, 10000, 'USD', now() - interval '1 day', p_buyer, p_category, 'Case')
  returning id into v;
  insert into public.order_items(order_id, title, price_cents, shipping_cents) values (v, 'Part', 10000, 0);
  insert into public.payments(order_id, provider, provider_reference, status, amount_cents, currency)
  values (v, 'stripe', 'pi_' || replace(v::text, '-', ''), 'succeeded', 10000, 'USD');
  return v;
end $$;

grant execute on all routines in schema pg_temp to public;

do $$
declare
  seller uuid := gen_random_uuid();
  buyer uuid := gen_random_uuid();
  o uuid;
  k text;
  page text;
  r jsonb;
  want text;
  checked int := 0;
begin
  insert into auth.users(id, email) values (seller, 'rule-seller@example.test'), (buyer, 'rule-buyer@example.test');
  for k, want in select * from (values
      ('delivered', 'form'),
      ('not_received', 'not_sent'),
      ('never_sent', 'not_sent'),
      ('claimed_offer', 'refunding'),
      ('refund_in_flight', 'refunding')) t(k, want)
  loop
    o := pg_temp.case_order(buyer, seller,
      case when k = 'never_sent' then 'paid' else 'delivered' end,
      case when k = 'not_received' then 'item_not_received' else 'item_not_as_described' end);
    if k = 'claimed_offer' then
      perform set_config('session_replication_role', 'replica', true);
      update public.orders set refund_offer_cents = 2000, refund_offered_at = null where id = o;
      perform set_config('session_replication_role', 'origin', true);
    elsif k = 'refund_in_flight' then
      perform public.begin_refund_operation(o, 1000, 'Partial', 'system', 'system', false, null, 'pi_' || replace(o::text, '-', ''));
    end if;

    page := public.protection_return_state(o);
    r := public.create_protection_return(o, seller, null, 7);
    if page is distinct from want then
      raise exception 'FAIL %a: the page says % (expected %)', k, page, want;
    end if;
    if (page = 'form') <> coalesce((r->>'ok')::boolean, false) then
      raise exception 'FAIL %b: the page says % but the action answered %', k, page, r;
    end if;
    if page <> 'form' and r->>'code' is distinct from page then
      raise exception 'FAIL %c: the page and the action name different refusals: % / %', k, page, r;
    end if;
    checked := checked + 1;
  end loop;

  if has_function_privilege('authenticated', 'public.protection_return_state(uuid)', 'execute') then
    raise exception 'FAIL: members can call protection_return_state';
  end if;
  raise notice 'all protection return rule checks passed (% cases)', checked;
end $$;

rollback;
