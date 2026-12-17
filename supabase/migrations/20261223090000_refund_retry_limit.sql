-- An automatic refund the card provider refuses stops (fix/refund-retries).
--
-- Every refused automatic attempt is counted against the order and its case
-- (the dispute it was made under, or none). A refusal that can never succeed
-- stops automatic attempts at once; one that may pass later is tried again
-- after 1, 4 and 16 hours, and the fourth refusal stops them. A refund whose
-- outcome is unknown (a timeout) is not refused: it stays in flight and is
-- confirmed and resumed as before. The stop is checked where an automatic
-- refund is reserved, under the order's lock, and the clocks' lists leave a
-- stopped or waiting order out, so it never takes a place in a batch.
--
-- One open recovery per order and case carries every refusal (staff's,
-- buyers' and sellers' too), the count and the latest reason; staff are
-- told once when it opens and once, plainly, when attempts stop. Only staff
-- trying again from the console (recovery.retry_refund) lets the clock run
-- again. Closing the recovery, recovered or written off, means a person has
-- dealt with it: nothing is tried again by itself (attempts waiting out a
-- gap stop too), and the case on the order still has to be resolved. A
-- refund that goes through closes the recovery. A refund staff start from
-- the order page is never held, and a new case on the order starts clean.

alter table public.refund_operations
  add column failure_kind text,
  add column failed_at timestamptz,
  add column failure_cleared_at timestamptz;
alter table public.refund_operations
  add constraint refund_operations_failure_kind_check check (failure_kind is null or failure_kind in ('final', 'temporary'));
comment on column public.refund_operations.failure_kind is 'Why the card provider refused this refund: final (it can never succeed) or temporary (it may pass later).';
comment on column public.refund_operations.failed_at is 'When this refund was refused; an automatic one (actor_role system) counts toward stopping automatic attempts until failure_cleared_at is set.';
comment on column public.refund_operations.failure_cleared_at is 'When staff tried the refund again from the console, or a refund of the same case went through: the refusal no longer holds automatic attempts back.';

create index refund_operations_refusals_idx on public.refund_operations (order_id)
  where status = 'failed' and failed_at is not null and failure_cleared_at is null;

-- 'stopped', 'backoff' or null for an order's case. A refusal whose
-- recovery staff closed stops attempts: closing means a person dealt with
-- it, and only "Try again" starts the refund again.
create function private.refund_attempts_hold(p_order uuid, p_case timestamptz)
returns text
language sql
stable
set search_path = public, pg_temp
as $$
  with refused as (
    select count(*) as n,
           coalesce(bool_or(op.failure_kind = 'final'
                            or exists (select 1 from public.payment_recoveries r
                                        where r.id = op.recovery_id and r.status <> 'open')), false) as final,
           max(op.failed_at) as latest
      from public.refund_operations op
     where op.order_id = p_order
       and op.dispute_opened_at is not distinct from p_case
       and op.actor_role = 'system'
       and op.status = 'failed'
       and op.failed_at is not null
       and op.failure_cleared_at is null
  )
  select case
           when n = 0 then null
           when final or n >= 4 then 'stopped'
           when latest + interval '1 hour' * power(4, n - 1) > now() then 'backoff'
         end
    from refused;
$$;
revoke all on function private.refund_attempts_hold(uuid, timestamptz) from public;

-- The hold for the order's current case.
create function private.order_refund_attempts_hold(p_order uuid)
returns text
language sql
stable
set search_path = public, pg_temp
as $$
  select private.refund_attempts_hold(o.id, case when o.status = 'disputed' then o.disputed_at end)
    from public.orders o where o.id = p_order;
$$;
revoke all on function private.order_refund_attempts_hold(uuid) from public;

-- A refusal is counted, and the order's case has one open recovery.
create function private.refund_refusal_recorded()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_prefix text;
  v_count integer;
  v_was_stopped boolean;
  v_stopped boolean;
  v_rec public.payment_recoveries;
  v_total integer;
  v_reason text;
  v_detail text;
begin
  if new.status = 'provider_succeeded' and old.status in ('requested', 'provider_pending') then
    -- The refund went through: the case's refusals no longer hold anything
    -- back, and its open recovery is settled.
    update public.refund_operations op
       set failure_cleared_at = now()
     where op.order_id = new.order_id
       and op.dispute_opened_at is not distinct from new.dispute_opened_at
       and op.status = 'failed' and op.failed_at is not null and op.failure_cleared_at is null;
    update public.payment_recoveries
       set status = 'recovered', resolved_at = now(),
           resolution_note = 'The refund went through (' || coalesce(new.refund_reference, new.id::text) || ').'
     where order_id = new.order_id and kind = 'refund_failed' and status = 'open'
       and starts_with(recovery_key, 'refund-attempts:' || new.order_id || ':'
                       || coalesce(extract(epoch from new.dispute_opened_at)::text, 'none') || '#');
    return new;
  end if;

  if not (new.status = 'failed' and old.status <> 'failed'
          and new.effects_completed_at is null and not new.external) then
    return new;
  end if;

  new.failed_at := now();
  new.failure_kind := coalesce(new.failure_kind,
    case when new.provider_failure_reason in ('insufficient_funds', 'unknown') then 'temporary' else 'final' end);
  v_reason := left(coalesce(nullif(new.provider_failure_reason, ''), nullif(new.last_error, ''), 'no reason given'), 300);

  -- Only automatic attempts count toward the stop: a refund staff, a buyer
  -- or a seller asked for is theirs, and is never started again by itself.
  select count(*), coalesce(bool_or(op.failure_kind = 'final'), false)
    into v_count, v_was_stopped
    from public.refund_operations op
   where op.order_id = new.order_id
     and op.dispute_opened_at is not distinct from new.dispute_opened_at
     and op.actor_role = 'system'
     and op.status = 'failed' and op.failed_at is not null and op.failure_cleared_at is null
     and op.id <> new.id;
  v_was_stopped := v_was_stopped or v_count >= 4;
  v_count := v_count + 1;
  v_stopped := new.actor_role = 'system' and (new.failure_kind = 'final' or v_count >= 4);

  if new.recovery_id is null then
    v_prefix := 'refund-attempts:' || new.order_id || ':'
                || coalesce(extract(epoch from new.dispute_opened_at)::text, 'none');
    select * into v_rec
      from public.payment_recoveries r
     where r.order_id = new.order_id and r.kind = 'refund_failed' and r.status = 'open'
       and starts_with(r.recovery_key, v_prefix || '#')
     order by r.created_at desc
     limit 1
     for update;
    if not found then
      insert into public.payment_recoveries(order_id, kind, recovery_key, amount_cents, detail)
      values (new.order_id, 'refund_failed',
              v_prefix || '#' || (select count(*) + 1 from public.payment_recoveries r
                                   where r.order_id = new.order_id and starts_with(r.recovery_key, v_prefix || '#')),
              new.amount_cents, '')
      returning * into v_rec;
      if not v_stopped and new.actor_role = 'system' then
        insert into public.admin_alert_outbox(kind, title, detail, order_id, amount_cents, payload, dedup_key, status)
        values ('recovery_case_opened', 'Refund failed — recovery case opened',
                'The card provider refused a refund (' || v_reason || '). It will be tried again automatically.',
                new.order_id, new.amount_cents,
                jsonb_build_object('recovery_id', v_rec.id, 'operation_id', new.id),
                'refund-attempts-opened:' || v_rec.recovery_key, 'pending')
        on conflict (dedup_key) do nothing;
      end if;
    end if;
    new.recovery_id := v_rec.id;
    select count(*) + 1 into v_total from public.refund_operations op
     where op.recovery_id = v_rec.id and op.status = 'failed' and op.id <> new.id;
    v_detail := 'The buyer is still owed this refund. The card provider refused it '
                || v_total || case when v_total = 1 then ' time' else ' times' end
                || '; the latest reason: ' || v_reason || ' (initiated by ' || new.requested_by || ': ' || left(new.reason, 200) || ').'
                || case when v_stopped or v_was_stopped
                        then ' Automatic attempts have stopped: a person must act. Try it again from the console once the cause is fixed, or refund the buyer another way and close this case. Closing it starts nothing again by itself, and the case on the order still has to be resolved.'
                        when new.actor_role = 'system' then ' It will be tried again automatically.'
                        else ' It is not tried again by itself: a person must act.' end;
    update public.payment_recoveries
       set detail = v_detail, amount_cents = new.amount_cents, last_seen_at = now()
     where id = v_rec.id;
  else
    v_detail := 'The buyer is still owed this refund. The card provider refused it; the latest reason: ' || v_reason
                || '. Automatic attempts have stopped: a person must act.';
  end if;

  if v_stopped and not v_was_stopped then
    insert into public.admin_alert_outbox(kind, title, detail, order_id, amount_cents, payload, dedup_key, status)
    values ('refund_attempts_stopped', 'Automatic refund stopped — the buyer is still owed',
            v_detail, new.order_id, new.amount_cents,
            jsonb_build_object('recovery_id', new.recovery_id, 'operation_id', new.id, 'failure_kind', new.failure_kind),
            'refund-attempts-stopped:' || new.id, 'pending')
    on conflict (dedup_key) do nothing;
  end if;
  return new;
end $$;
revoke all on function private.refund_refusal_recorded() from public;

create trigger refund_operations_refusal_recorded
  before update of status on public.refund_operations
  for each row execute function private.refund_refusal_recorded();

-- Received returns due their refund, leaving out an order whose automatic
-- refund is stopped or waiting out its gap.
create function public.returns_due_completion(p_limit integer default 3)
returns table(id uuid)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select r.id
    from public.returns r
   where r.status = 'received'
     and private.order_refund_attempts_hold(r.order_id) is null
   order by r.updated_at, r.id
   limit least(greatest(coalesce(p_limit, 3), 1), 50);
$$;
revoke all on function public.returns_due_completion(integer) from public, anon, authenticated;
grant execute on function public.returns_due_completion(integer) to service_role;
comment on function public.returns_due_completion(integer) is 'Received returns due their refund, without an order whose automatic refund is stopped or waiting (20261223090000).';



CREATE OR REPLACE FUNCTION public.begin_request_refund_operation(p_request_key text, p_order_id uuid, p_amount_cents integer, p_reason text, p_requested_by text, p_actor_role text, p_resolve_dispute boolean, p_dispute_outcome text, p_payment_reference text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_existing record;
  v_result jsonb;
  v_case timestamptz;
  v_hold text;
begin
  if p_request_key is null or length(p_request_key) not between 1 and 200 then
    raise exception 'A refund request key is required' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('refund-request:' || p_request_key, 0));

  select id, status, order_id into v_existing
  from public.refund_operations
  where request_key = p_request_key and status <> 'failed'
  order by created_at desc
  limit 1;
  if found then
    if v_existing.order_id is distinct from p_order_id then
      raise exception 'Refund request key belongs to another order' using errcode = '22023';
    end if;
    return jsonb_build_object('ok', true, 'adopted', true,
      'operation_id', v_existing.id, 'status', v_existing.status);
  end if;

  -- An automatic refund the card provider refused stops, or waits out its
  -- gap, for this order and case: checked here, under the order's lock.
  -- Staff, buyers and sellers are never held.
  if p_actor_role = 'system' then
    select case when o.status = 'disputed' then o.disputed_at end into v_case
      from public.orders o where o.id = p_order_id for update;
    v_hold := private.refund_attempts_hold(p_order_id, v_case);
    if v_hold = 'stopped' then
      return jsonb_build_object('ok', false, 'ineligible', true, 'code', 'refund_stopped',
        'error', 'Automatic attempts at this refund have stopped; staff have been told.');
    elsif v_hold = 'backoff' then
      return jsonb_build_object('ok', false, 'waiting', true, 'code', 'refund_backoff',
        'error', 'The card provider refused this refund a moment ago; it is tried again later.');
    end if;
  end if;

  v_result := public.begin_refund_operation(
    p_order_id, p_amount_cents, p_reason, p_requested_by, p_actor_role,
    p_resolve_dispute, p_dispute_outcome, p_payment_reference, null, false
  );
  if (v_result->>'ok')::boolean and not coalesce((v_result->>'adopted')::boolean, false) then
    update public.refund_operations
    set request_key = p_request_key
    where id = (v_result->>'operation_id')::uuid;
  end if;
  return v_result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.dispute_sla_due(p_cutoff timestamp with time zone, p_limit integer DEFAULT 5)
 RETURNS TABLE(id uuid, dispute_category text, disputed_at timestamp with time zone, refund_offer_cents integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select o.id, o.dispute_category, o.disputed_at, o.refund_offer_cents
    from public.orders o
   where o.status = 'disputed'
     and o.disputed_at < p_cutoff
     and o.refund_offered_at is null
     and not private.order_under_bank_dispute(o.id)
     and private.order_refund_attempts_hold(o.id) is null
   order by o.updated_at, o.id
   limit least(greatest(coalesce(p_limit, 5), 1), 50);
$function$;

CREATE OR REPLACE FUNCTION public.not_received_refunds_due(p_limit integer DEFAULT 10)
 RETURNS TABLE(order_id uuid, disputed_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select o.id, o.disputed_at
    from public.orders o
   where o.status = 'disputed'
     and o.dispute_category = 'item_not_received'
     and o.dispute_escalated_at is not null
     and coalesce(o.dispute_respond_by, o.disputed_at) <= now()
     and private.not_received_refund_due(o.id)
     and private.order_refund_attempts_hold(o.id) is null
   order by o.dispute_respond_by nulls first, o.id
   limit least(greatest(coalesce(p_limit, 10), 1), 50);
$function$;

CREATE OR REPLACE FUNCTION public.claimed_refund_offers_due(p_limit integer DEFAULT 10)
 RETURNS TABLE(order_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select o.id
    from public.orders o
   where o.status = 'disputed'
     and o.refund_offered_at is null
     and o.refund_offer_cents is not null
     and o.updated_at <= now() - interval '2 minutes'
     and not private.order_refund_in_flight(o.id)
     and not private.order_under_bank_dispute(o.id)
     and private.order_refund_attempts_hold(o.id) is null
     and not exists (select 1 from public.refund_operations op
                      where op.order_id = o.id
                        and greatest(op.created_at, op.updated_at) > now() - interval '10 minutes')
   order by o.updated_at, o.id
   limit least(greatest(coalesce(p_limit, 10), 1), 50);
$function$;

CREATE OR REPLACE FUNCTION public.claim_payout_deadline_cancellations(p_limit integer DEFAULT 5)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_restricted integer := 0;
  v_paused integer := 0;
  v_claimed integer := 0;
  v_limit integer := greatest(coalesce(p_limit, 5), 1);
  v_order record;
  v_listing_ids uuid[];
  v_status text;
  v_shipped timestamptz;
  v_payable boolean;
  v_open jsonb;
begin
  if not private.payout_readiness_required() then
    return jsonb_build_object('restricted', 0, 'paused', 0, 'claimed', 0, 'orders', '[]'::jsonb);
  end if;

  -- Sellers with a sale at least 14 days old, still unpaid and payouts off.
  with overdue as (
    select distinct o.seller_id
    from public.transfer_intents ti
    join public.orders o on o.id = ti.order_id
    join public.profiles p on p.id = o.seller_id
    where ti.created_at <= now() - interval '14 days'
      and ti.status in ('holding', 'ready', 'blocked_unpayable', 'failed')
      and o.status not in ('refunded', 'cancelled')
      and not p.payouts_enabled
  ), restricted as (
    update public.profiles p
    set payout_restricted_at = now()
    where p.id in (select seller_id from overdue)
      and p.payout_restricted_at is null
      and not p.payouts_enabled
    returning p.id
  )
  select count(*) into v_restricted from restricted;

  -- 20261108110000: the restricted sellers' profiles first, then their
  -- listings. Payouts enabled (an update of the profile, whose trigger then
  -- restores the listings) either committed before this lock, and the
  -- profile is skipped here as payable, or waits for these pauses and then
  -- restores them.
  perform 1 from public.profiles p
  where p.payout_restricted_at is not null and not p.payouts_enabled
  order by p.id
  for share;

  -- Their live listings come down. Every pass, so a part released from an
  -- expired checkout back to active doesn't stay on sale.
  with live as (
    select l.id, l.seller_id
    from public.listings l
    join public.profiles p on p.id = l.seller_id
    where l.status = 'active'
      and p.payout_restricted_at is not null
      and not p.payouts_enabled
    order by l.id
    for update of l
  ), recorded as (
    insert into private.payout_deadline_paused_listings (listing_id, seller_id)
    select id, seller_id from live
    on conflict (listing_id) do nothing
    returning listing_id
  )
  select count(*) into v_paused from recorded;
  update public.listings l
  set status = 'paused'
  from private.payout_deadline_paused_listings pl
  where pl.listing_id = l.id and l.status = 'active'
    and exists (select 1 from public.profiles p
                where p.id = l.seller_id and p.payout_restricted_at is not null and not p.payouts_enabled);

  -- Claim each overdue order that hasn't been dispatched. Profile, then
  -- listing, then order (docs/decisions/agent-foundations.md §4), and
  -- re-read under the locks, so a dispatch or a payouts update that won the
  -- race keeps its order.
  for v_order in
    select o.id, o.seller_id
    from public.transfer_intents ti
    join public.orders o on o.id = ti.order_id
    join public.profiles p on p.id = o.seller_id
    where ti.created_at <= now() - interval '14 days'
      and ti.status in ('holding', 'ready', 'blocked_unpayable', 'failed')
      and o.status = 'paid'
      and o.shipped_at is null
      and not p.payouts_enabled
      and not exists (select 1 from private.payout_deadline_cancellations c where c.order_id = o.id)
    order by ti.created_at
    limit v_limit
  loop
    select p.payouts_enabled into v_payable from public.profiles p where p.id = v_order.seller_id for share;
    select coalesce(array_agg(oi.listing_id order by oi.listing_id), array[]::uuid[])
      into v_listing_ids
    from public.order_items oi where oi.order_id = v_order.id and oi.listing_id is not null;
    perform 1 from public.listings where id = any(v_listing_ids) order by id for update;
    select o.status, o.shipped_at into v_status, v_shipped
    from public.orders o where o.id = v_order.id for update;
    if v_status = 'paid' and v_shipped is null and not coalesce(v_payable, false) then
      insert into private.payout_deadline_cancellations (order_id, seller_id)
      values (v_order.id, v_order.seller_id)
      on conflict (order_id) do nothing;
      if found then v_claimed := v_claimed + 1; end if;
    end if;
  end loop;

  -- The open claims due now, oldest due first. A claim on an order that
  -- moved elsewhere (a buyer's dispute) waits until it is back, keeping its
  -- place. Each claim handed out is pushed back (5, 10, 20 ... minutes, at
  -- most 6 hours) before the worker tries it, so one that keeps failing
  -- can't hold the batch, and a worker that dies mid-pass loses nothing.
  -- skip locked: two passes never take the same claim.
  with due as (
    select c.order_id
    from private.payout_deadline_cancellations c
    join public.orders o on o.id = c.order_id
    where c.settled_at is null
      and o.status in ('paid', 'refunded')
      and c.next_attempt_at <= now()
      -- A stopped or waiting refund isn't handed out, unless the seller can
      -- be paid now and the claim may be let go.
      and (private.order_refund_attempts_hold(c.order_id) is null
           or exists (select 1 from public.profiles p where p.id = o.seller_id and p.payouts_enabled))
    order by c.next_attempt_at, c.claimed_at, c.order_id
    limit v_limit
    for update of c skip locked
  ), handed as (
    update private.payout_deadline_cancellations c
    set attempts = c.attempts + 1,
        last_attempt_at = now(),
        next_attempt_at = now() + least(interval '5 minutes' * power(2, least(c.attempts, 7))::integer,
                                        interval '6 hours')
    from due
    where c.order_id = due.order_id
    returning c.order_id, c.claimed_at, c.attempts
  )
  select coalesce(jsonb_agg(jsonb_build_object('order_id', h.order_id, 'status', o.status, 'attempt', h.attempts)
                            order by h.claimed_at, h.order_id), '[]'::jsonb)
    into v_open
  from handed h
  join public.orders o on o.id = h.order_id;

  return jsonb_build_object('restricted', v_restricted, 'paused', v_paused, 'claimed', v_claimed, 'orders', v_open);
end;
$function$;

CREATE OR REPLACE FUNCTION public.execute_admin_command(p_action text, p_subject uuid, p_reason text, p_data jsonb DEFAULT '{}'::jsonb)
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
 when 'recovery.retry_refund' then
  -- 20261223090000: staff fixed what stopped an automatic refund. Its
  -- refusals no longer hold the order's case back; the case stays open
  -- until the refund goes through or staff close it.
  subject_type:='payment';
  select * into rec from public.payment_recoveries where id=p_subject;
  if not found or rec.status<>'open' or rec.kind<>'refund_failed' then raise exception 'This is not an open refund case'; end if;
  select array_agg(distinct op.order_id) into ids from public.refund_operations op where op.recovery_id=p_subject;
  if ids is null then raise exception 'This case has no refund to try again'; end if;
  perform 1 from public.orders where id=any(ids) order by id for update;
  update public.refund_operations op set failure_cleared_at=now()
   where op.status='failed' and op.failed_at is not null and op.failure_cleared_at is null
     and exists(select 1 from public.refund_operations linked where linked.recovery_id=p_subject
                and linked.order_id=op.order_id and linked.dispute_opened_at is not distinct from op.dispute_opened_at);
  get diagnostics n=row_count;
  if n=0 then raise exception 'Nothing is held back on this refund: it is already tried again automatically'; end if;
  update public.payment_recoveries set last_seen_at=now() where id=p_subject;
  result:=jsonb_build_object('cleared',n,'orderId',ids[1]);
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
