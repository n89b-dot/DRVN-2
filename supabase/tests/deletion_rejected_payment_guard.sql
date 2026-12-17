-- A payment request the card provider definitively refused (no reference,
-- provider_rejected_at set) is resolved: it holds back neither a deletion
-- request nor the deletion itself (20261221130000). One still waiting for
-- its reference holds both, as before.
begin;

do $$
declare
  buyer uuid := gen_random_uuid();
  b jsonb;
  rejected boolean;
begin
  insert into auth.users(id, email) values (buyer, 'deletion-rejected-buyer@example.test');
  insert into public.payment_requests(operation_key, request, provider_rejected_at, provider_rejection)
  values ('pay:deletion-guard-rejected', jsonb_build_object('buyerId', buyer, 'orderIds', jsonb_build_array()), now(), 'card_declined');

  b := public.account_deletion_blockers(buyer);
  if (b->>'financial_hold')::boolean then
    raise exception 'FAIL 1: a refused payment request holds back a deletion request: %', b;
  end if;
  begin
    perform public.assert_deletion_ready(buyer);
  exception when others then
    raise exception 'FAIL 2: a refused payment request holds back the deletion: %', sqlerrm;
  end;

  insert into public.payment_requests(operation_key, request)
  values ('pay:deletion-guard-open', jsonb_build_object('buyerId', buyer, 'orderIds', jsonb_build_array()));
  b := public.account_deletion_blockers(buyer);
  if not (b->>'financial_hold')::boolean then
    raise exception 'FAIL 3: a payment request still waiting for its reference does not hold: %', b;
  end if;
  rejected := false;
  begin
    perform public.assert_deletion_ready(buyer);
  exception when others then rejected := true;
  end;
  if not rejected then raise exception 'FAIL 4: the deletion went ahead with a payment request unresolved'; end if;
  raise notice 'all deletion and refused payment checks passed';
end $$;

rollback;
