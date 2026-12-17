-- 20261222030000: a return sent to staff review opens the order's case in
-- the same step as the return's own change, and a repeat never resets a
-- case staff have taken.
--
-- Two places opened the order's ops case for a return with an upsert from
-- the app that set the case back to open (over a case staff had claimed),
-- and a failed write was only logged: the tracking pass, when a carrier's
-- "delivered" can't be tied to the return, and the seller's report of a
-- problem with what came back, which escalated the return in separate
-- writes before it.
--
-- open_return_review_case(return, summary, escalate) locks the order, then
-- the return. With escalate, a return at inspection (in transit or
-- delivered) moves to escalated; one already escalated stays; any other is
-- refused and nothing is written. Without escalate (tracking's review of a
-- return it read in transit), a return no longer in transit is a finished
-- no-op ('skipped'): a late scan reopens nothing. Then the order's case is
-- opened: a new one
-- open and high priority, a resolved one opened again, an open or claimed
-- one kept as it is (its claim, assignee and summary), raised to high.
-- Adds one function. Changes no row.

create or replace function public.open_return_review_case(p_return uuid, p_summary text, p_escalate boolean default false)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  r public.returns;
  v_case uuid;
  v_status text;
begin
  if p_return is null or nullif(trim(coalesce(p_summary, '')), '') is null then
    raise exception 'A return and a summary are required' using errcode = '22023';
  end if;
  select * into r from public.returns where id = p_return;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found', 'error', 'Return not found.');
  end if;
  perform 1 from public.orders where id = r.order_id for update;
  select * into r from public.returns where id = p_return for update;

  if p_escalate then
    if r.status not in ('in_transit', 'delivered', 'escalated') then
      return jsonb_build_object('ok', false, 'code', 'not_inspecting',
        'error', 'This return isn''t at the inspection stage.');
    end if;
    if r.status = 'in_transit' then
      update public.returns set status = 'delivered', delivered_at = coalesce(delivered_at, now()) where id = r.id;
    end if;
    if r.status <> 'escalated' then
      update public.returns set status = 'escalated' where id = r.id;
    end if;
  elsif r.status <> 'in_transit' then
    -- Tracking asks for a review of a return it read in transit. One that
    -- has since moved on or finished (confirmed, cancelled by a full
    -- refund, decided) is done: nothing is opened again.
    return jsonb_build_object('ok', true, 'skipped', true, 'return_status', r.status);
  end if;

  insert into public.ops_cases(kind, order_id, status, priority, summary)
  values ('dispute', r.order_id, 'open', 'high', left(trim(p_summary), 500))
  on conflict (order_id) do update
    set status = case when public.ops_cases.status = 'resolved' then 'open' else public.ops_cases.status end,
        resolved_at = case when public.ops_cases.status = 'resolved' then null else public.ops_cases.resolved_at end,
        summary = case when public.ops_cases.status = 'claimed' then public.ops_cases.summary else excluded.summary end,
        priority = 'high',
        updated_at = now()
  returning id, status into v_case, v_status;
  return jsonb_build_object('ok', true, 'case_id', v_case, 'case_status', v_status);
end $$;
revoke all on function public.open_return_review_case(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.open_return_review_case(uuid, text, boolean) to service_role;
comment on function public.open_return_review_case(uuid, text, boolean) is
  'Opens the order''s case for a return staff must look at, escalating the return in the same step when asked; never resets a case staff have taken (20261222030000).';
