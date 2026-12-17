-- 20261222050000: support can decide an escalated return.
--
-- A return the seller contests is escalated, and until now nothing could
-- finish it for its own amount: the seller cannot confirm an escalated
-- return, the timer worker does not pick one up, and a staff refund beside
-- an active return must be the whole order. Two audited admin commands
-- (execute_admin_command, audited in the same transaction):
--   * return.settle moves an escalated return to received with the amount
--     support decided, never above what is left to refund on the order and
--     never nothing; the app then completes it the normal way, which refunds
--     that amount (completeReturn).
--   * return.reject decides it for the seller, and tells both parties.
-- The audit log takes 'return' as a subject.
-- Restates one function and one check; changes no row.

alter table public.admin_audit_log drop constraint admin_audit_log_subject_type_check;
alter table public.admin_audit_log add constraint admin_audit_log_subject_type_check CHECK (subject_type = ANY (ARRAY['agent'::text, 'copyright_notice'::text, 'dispute'::text, 'export'::text, 'listing'::text, 'order'::text, 'payment'::text, 'product_review'::text, 'report'::text, 'return'::text, 'user'::text]));

create or replace function public.execute_admin_command(p_action text, p_subject uuid, p_reason text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare actor uuid:=auth.uid(); subject_type text; result jsonb:='{}'; l public.listings; ord public.orders; c public.ops_cases; ids uuid[]; n int; prior public.order_dispute_history; rec public.payment_recoveries; pr public.payment_requests; req_key text; ret public.returns; amt int;
begin
 if not public.is_admin() or public.admin_role()<>'admin' or not exists(
 select 1 from jsonb_array_elements(coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->'amr','[]'::jsonb)) m
 where m->>'method' in ('totp','mfa/totp') and (m->>'timestamp')::numeric between extract(epoch from now())-900 and extract(epoch from now())+60
 ) then raise exception 'Admin step-up required' using errcode='42501'; end if;
 if length(trim(p_reason))<1 or length(p_reason)>4000 then raise exception 'A reason of 1–4000 characters is required'; end if;
 case p_action
 when 'listing.remove' then
  subject_type:='listing'; select * into strict l from public.listings where id=p_subject for update;
  if l.status in ('reserved','sold','removed') then raise exception 'Listing is not available for removal'; end if;
  update public.listings set status='removed',removed_at=now(),removed_reason=p_reason where id=p_subject;
  insert into public.notifications(user_id,kind,section,title,body,href) values(l.seller_id,'listing_removed','marketplace','A listing was removed',l.title||' — '||p_reason,'/selling');
  result:=jsonb_build_object('previousStatus',l.status);
 when 'listing.restore' then
  subject_type:='listing'; update public.listings set status='paused',removed_at=null,removed_reason=null where id=p_subject and status='removed';
  if not found then raise exception 'Listing is not removed'; end if;
 when 'user.suspend' then
  subject_type:='user';
  if actor=p_subject or exists(select 1 from public.admin_users where user_id=p_subject) then raise exception 'Admin membership is managed separately'; end if;
  update public.profiles set suspended_at=now(),suspended_reason=p_reason where id=p_subject and suspended_at is null;
  if not found then raise exception 'User is already suspended or missing'; end if;
  with paused as(update public.listings set status='paused' where seller_id=p_subject and status='active' returning id) select array_agg(id) into ids from paused;
  result:=jsonb_build_object('pausedListingIds',coalesce(ids,'{}'::uuid[]));
 when 'user.unsuspend' then
  subject_type:='user';
  perform 1 from public.profiles where id=p_subject for update;
  if exists(select 1 from public.remediation_jobs where dedup_key='delete:'||p_subject::text and status in ('pending','processing','failed')) then raise exception 'Account deletion is in progress; this account cannot be reactivated'; end if;
  if exists(select 1 from public.account_deletion_requests where user_id=p_subject) then raise exception 'This member asked for their account to be deleted; it cannot be reactivated'; end if;
  update public.profiles set suspended_at=null,suspended_reason=null where id=p_subject and suspended_at is not null;
  if not found then raise exception 'User is not suspended'; end if;
  select array(select jsonb_array_elements_text(a.metadata->'result'->'pausedListingIds')::uuid) into ids from public.admin_audit_log a where action='user.suspend' and subject_id=p_subject and metadata->'result' is not null order by created_at desc limit 1;
  with restored as(update public.listings set status='active' where id=any(coalesce(ids,'{}'::uuid[])) and seller_id=p_subject and status='paused' returning id) select array_agg(id) into ids from restored;
  result:=jsonb_build_object('reactivatedListingIds',coalesce(ids,'{}'::uuid[]));
 when 'report.actioned','report.dismissed' then
  subject_type:='report'; update public.reports set status=split_part(p_action,'.',2),resolved_by=actor,resolved_at=now(),resolution_note=p_reason where id=p_subject and status='open';
  if not found then raise exception 'Report is already resolved or missing'; end if;
 when 'recovery.recovered','recovery.written_off' then
  subject_type:='payment'; update public.payment_recoveries set status=split_part(p_action,'.',2),resolved_by=actor,resolved_at=now(),resolution_note=p_reason where id=p_subject and status='open';
  if not found then raise exception 'Recovery is already closed or missing'; end if;
 when 'recovery.release_uncreated' then
  -- 20261221190000: staff confirmed with Stripe that a checkout's payment was
  -- never created. Reconciliation never takes an empty search as that proof,
  -- so this is the one way such a checkout's parts go back on sale: the
  -- request is refused and its orders released (record_payment_request_
  -- rejection, under its own listing → orders → request locks, which refuses
  -- a request with a reference), the case closes, and this row audits it.
  subject_type:='payment';
  select * into rec from public.payment_recoveries where id=p_subject;
  if not found or rec.status<>'open' or rec.recovery_key is null or rec.recovery_key not like 'request:%' then
   raise exception 'This case is not an open, unmapped payment request';
  end if;
  req_key:=substr(rec.recovery_key,length('request:')+1);
  select * into pr from public.payment_requests where operation_key=req_key;
  if not found then raise exception 'The payment request for this case is not on record'; end if;
  if pr.provider_reference is not null then raise exception 'This payment request has a Stripe reference; reconcile it instead'; end if;
  if pr.provider_rejected_at is not null then raise exception 'This payment request was already refused'; end if;
  -- Until then the payment could still be created: checkout retries it for
  -- 23 hours and Stripe keeps its idempotency key for 24.
  if pr.created_at>now()-interval '24 hours' then
   raise exception 'Wait until 24 hours after the checkout began (%): until then its payment could still be created', pr.created_at;
  end if;
  result:=public.record_payment_request_rejection(req_key,'DRVN staff confirmed with Stripe that no payment was created');
  update public.payment_recoveries set status='recovered',resolved_by=actor,resolved_at=now(),resolution_note=p_reason where id=p_subject and status='open';
  if not found then raise exception 'Recovery is already closed or missing'; end if;
  result:=result||jsonb_build_object('operationKey',req_key,'correlationId',pr.correlation_id);
 when 'note.internal' then
  subject_type:=p_data->>'subjectType';
  if subject_type not in ('user','listing','order','report','payment','dispute') then raise exception 'Invalid note subject'; end if;
 when 'dispute.resolve_for_seller' then
  subject_type:='dispute'; select * into strict ord from public.orders where id=p_subject for update;
  if ord.status<>'disputed' then raise exception 'Order is not disputed'; end if;
  update public.orders set status=coalesce(pre_dispute_status,'delivered'),dispute_resolved_at=now(),dispute_outcome='admin_resolved',refund_offer_cents=null,refund_offered_at=null where id=p_subject;
  insert into public.notifications(user_id,kind,section,title,body,href)
  select uid,'admin_action','marketplace','DRVN support resolved this dispute','The dispute was closed in the seller''s favour after review.','/orders/'||p_subject from unnest(array[ord.buyer_id,ord.seller_id]) uid where uid is not null;
  result:=jsonb_build_object('restored',ord.pre_dispute_status);
 when 'dispute.reopen' then
  -- 20261107210300 (N91): a resolved in-app case is final for the members;
  -- support may open a follow-up case. The previous case and its resolution
  -- stay in order_dispute_history; the follow-up starts with support, on a
  -- fresh clock, with the previous category and reason.
  subject_type:='dispute'; select * into strict ord from public.orders where id=p_subject for update;
  if ord.status='disputed' then raise exception 'The dispute is already open'; end if;
  if ord.status not in ('paid','shipped','delivered','completed') then raise exception 'Only a paid, unrefunded order can have a dispute reopened'; end if;
  if private.order_has_unresolved_chargeback(p_subject) then raise exception 'A bank chargeback is open on this order'; end if;
  select * into prior from public.order_dispute_history h
   where h.order_id=p_subject and h.event='resolved' and h.kind='in_app'
   order by h.created_at desc, h.id desc limit 1;
  if not found then raise exception 'This order has no resolved dispute to reopen'; end if;
  perform set_config('drvn.dispute_reopen','admin',true);
  update public.orders set status='disputed',pre_dispute_status=ord.status,
   dispute_category=prior.category,dispute_reason=prior.reason,disputed_at=now(),disputed_by=(select p.id from public.profiles p where p.id=prior.opened_by),
   dispute_respond_by=private.add_business_days(now(),3),dispute_escalate_until=private.add_business_days(now(),21),
   dispute_escalated_at=now(),dispute_escalated_by=(select p.id from public.profiles p where p.id=actor),dispute_sla_alerted_at=null,
   dispute_resolved_at=null,dispute_outcome=null,refund_offer_cents=null,refund_offered_at=null
  where id=p_subject;
  perform set_config('drvn.dispute_reopen','',true);
  insert into public.order_dispute_history(order_id,event,kind,category,reason,opened_at,opened_by,pre_dispute_status,actor_id,note,reopened_from)
  values(p_subject,'reopened','in_app',prior.category,prior.reason,now(),prior.opened_by,ord.status,actor,p_reason,prior.id);
  insert into public.notifications(user_id,kind,section,title,body,href)
  select uid,'admin_action','marketplace','DRVN support reopened this dispute','Support reopened the case to review it again. The earlier decision stays on record.','/orders/'||p_subject from unnest(array[ord.buyer_id,ord.seller_id]) uid where uid is not null;
  result:=jsonb_build_object('reopenedFrom',prior.id,'previousOutcome',prior.outcome,'restoredFrom',ord.status);
 when 'order.message_parties' then
  subject_type:='order'; select * into strict ord from public.orders where id=p_subject for update;
  insert into public.notifications(user_id,kind,section,title,body,href)
  select uid,'admin_action','marketplace','A message from DRVN support',p_reason,'/orders/'||p_subject from unnest(array[ord.buyer_id,ord.seller_id]) uid where uid is not null;
  get diagnostics n=row_count; result:=jsonb_build_object('recipients',n);
 when 'case.claim','case.release','case.update' then
  select * into strict c from public.ops_cases where order_id=p_subject or report_id=p_subject for update;
  subject_type:=case when c.kind='dispute' then 'order' else 'report' end;
  if c.status='resolved' then raise exception 'Case is closed'; end if;
  if p_action='case.claim' then
   if c.assigned_to is not null and c.assigned_to<>actor then raise exception 'Case is already assigned'; end if;
   update public.ops_cases set assigned_to=actor,status='claimed',updated_at=now() where id=c.id;
   result:=jsonb_build_object('released',false);
  elsif p_action='case.release' then
   if c.assigned_to is distinct from actor then raise exception 'Only the assignee may release a case'; end if;
   update public.ops_cases set assigned_to=null,status='open',updated_at=now() where id=c.id;
   result:=jsonb_build_object('released',true);
  else
   if p_data->>'priority' not in ('normal','high') or jsonb_typeof(p_data->'labels')<>'array' or jsonb_array_length(p_data->'labels')>6 then raise exception 'Invalid case update'; end if;
   if exists(select 1 from jsonb_array_elements_text(p_data->'labels') label where length(label)>30) then raise exception 'Case label too long'; end if;
   update public.ops_cases set priority=p_data->>'priority',labels=array(select jsonb_array_elements_text(p_data->'labels')),updated_at=now() where id=c.id;
   result:=jsonb_build_object('priority',p_data->>'priority','labels',p_data->'labels');
  end if;

 when 'return.settle','return.reject' then
  -- 20261222050000: support decides an escalated return. Settling moves it
  -- to received with the amount support decided (never above what is left
  -- to refund on the order), and its normal completion refunds that amount.
  -- Rejecting decides it for the seller. The order is locked first, then
  -- the return, as everywhere else.
  subject_type:='return';
  select * into strict ret from public.returns where id=p_subject;
  select * into strict ord from public.orders where id=ret.order_id for update;
  select * into strict ret from public.returns where id=p_subject for update;
  if ret.status<>'escalated' then raise exception 'Only an escalated return can be decided by support'; end if;
  if p_action='return.settle' then
   amt:=(p_data->>'amountCents')::int;
   if amt is null or amt<1 then raise exception 'Enter the amount the buyer is owed'; end if;
   if amt>private.order_refundable_cents(ord.id) then raise exception 'That is more than is left to refund on this order'; end if;
   update public.returns set status='received',received_at=coalesce(received_at,now()),refund_amount_cents=amt,label_deduction_cents=0 where id=p_subject;
   result:=jsonb_build_object('amountCents',amt,'orderId',ord.id);
  else
   update public.returns set status='rejected' where id=p_subject;
   insert into public.notifications(user_id,kind,section,title,body,href)
   select uid,'admin_action','marketplace','DRVN support decided this return','Support reviewed the returned part and decided the return in the seller''s favour.','/orders/'||ord.id from unnest(array[ord.buyer_id,ord.seller_id]) uid where uid is not null;
   result:=jsonb_build_object('orderId',ord.id);
  end if;

 else raise exception 'Unsupported admin command';
 end case;
 insert into public.admin_audit_log(actor_id,action,subject_type,subject_id,order_id,reason,metadata)
 values(actor,p_action,subject_type,p_subject,(p_data->>'orderId')::uuid,p_reason,jsonb_build_object('phase','completed','result',result));
 return result;
end $function$;

grant execute on function public.execute_admin_command(text, uuid, text, jsonb) to authenticated;
grant execute on function public.execute_admin_command(text, uuid, text, jsonb) to service_role;
