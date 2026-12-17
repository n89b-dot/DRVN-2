-- 20261220130000: a payment request the card provider definitively refused
-- no longer holds back an account deletion.
--
-- record_payment_request_rejection sets provider_rejected_at and leaves the
-- reference null, and releases the orders. The deletion checks
-- (account_deletion_blockers on admission, assert_deletion_ready before the
-- deletion) treated any request without a reference as unresolved, so a
-- buyer whose payment was refused stayed on a "temporary" hold for good,
-- while the reconciliation worker rightly skipped it. One predicate,
-- private.payment_request_unresolved (no reference and not refused), now
-- decides it in all three places. Adds one helper and restates three
-- functions. Changes no row and drops nothing.

create or replace function private.payment_request_unresolved(p public.payment_requests)
returns boolean
language sql
immutable
set search_path to 'public', 'pg_temp'
as $$
  select p.provider_reference is null and p.provider_rejected_at is null;
$$;

comment on function private.payment_request_unresolved(public.payment_requests) is
  'A payment request still unresolved: no provider reference yet and not definitively refused. Deletion admission, the deletion itself and reconciliation all use it (20261220130000).';

revoke all on function private.payment_request_unresolved(public.payment_requests) from public;

-- Restated from 20261111130000 with the shared predicate.
CREATE OR REPLACE FUNCTION public.account_deletion_blockers(p_user uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object(
    'financial_hold',
      exists(select 1 from public.orders where (buyer_id=p_user or seller_id=p_user) and status not in ('completed','cancelled','payment_failed','refunded'))
      or exists(select 1 from public.transfer_intents where seller_id=p_user and status not in ('transferred','cancelled'))
      or exists(select 1 from public.refund_operations r join public.orders o on o.id=r.order_id where (o.buyer_id=p_user or o.seller_id=p_user) and r.status<>'completed')
      or exists(select 1 from public.payment_requests p where p.request->>'buyerId'=p_user::text and private.payment_request_unresolved(p))
      or exists(select 1 from public.payment_recoveries r join public.orders o on o.id=r.order_id where r.status='open' and (o.buyer_id=p_user or o.seller_id=p_user))
      or exists(select 1 from public.returns r join public.orders o on o.id=r.order_id where (o.buyer_id=p_user or o.seller_id=p_user) and r.status not in ('completed','rejected','expired','cancelled'))
      -- Same "unresolved" as private.order_has_unresolved_chargeback (20261107130000).
      or exists(select 1 from public.stripe_dispute_journal j join public.orders o on o.id=any(j.order_ids) where j.state not in ('won','warning_closed','lost') and (o.buyer_id=p_user or o.seller_id=p_user)),
    'retained_identity',
      exists(select 1 from public.orders where buyer_id=p_user or seller_id=p_user)
      or exists(select 1 from public.admin_audit_log where actor_id=p_user)
      or exists(select 1 from public.reports where reporter_id=p_user or resolved_by=p_user)
      or exists(select 1 from public.refund_operations where requested_by=p_user::text)
  );
$function$;

CREATE OR REPLACE FUNCTION public.assert_deletion_ready(p_user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare uid uuid:=p_user;
begin
 if exists(select 1 from public.orders where (buyer_id=uid or seller_id=uid) and status not in ('completed','cancelled','payment_failed','refunded'))
 or exists(select 1 from public.transfer_intents where seller_id=uid and status not in ('transferred','cancelled'))
 or exists(select 1 from public.refund_operations r join public.orders o on o.id=r.order_id where (o.buyer_id=uid or o.seller_id=uid) and r.status<>'completed')
 or exists(select 1 from public.payment_requests p where p.request->>'buyerId'=uid::text and private.payment_request_unresolved(p))
 or exists(select 1 from public.payment_recoveries r join public.orders o on o.id=r.order_id where r.status='open' and (o.buyer_id=uid or o.seller_id=uid))
 or exists(select 1 from public.payment_recoveries r join public.payments p on r.recovery_key='capture:'||p.provider_reference join public.orders o on o.id=p.order_id where r.status='open' and (o.buyer_id=uid or o.seller_id=uid))
 or exists(select 1 from public.returns r join public.orders o on o.id=r.order_id where (o.buyer_id=uid or o.seller_id=uid) and r.status not in ('completed','rejected','expired','cancelled')) then
 raise exception 'Finish outstanding orders, returns and payment obligations before requesting deletion'; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.claim_unmapped_payment_requests()
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
 with due as (select operation_key from public.payment_requests where private.payment_request_unresolved(payment_requests) and created_at<now()-interval '2 minutes' and next_reconcile_at<=now() order by next_reconcile_at,operation_key for update skip locked limit 10),
 claimed as(update public.payment_requests p set next_reconcile_at=now()+interval '15 minutes' from due where p.operation_key=due.operation_key returning p.*)
 select coalesce(jsonb_agg(claimed),'[]') from claimed;
$function$;
