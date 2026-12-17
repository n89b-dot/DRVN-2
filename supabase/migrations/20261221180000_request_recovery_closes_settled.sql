-- 20261221180000: a checkout's recovery case closes only once the checkout
-- is settled.
--
-- A request:<operation key> case stands for a checkout whose payment
-- request is unresolved (no provider reference, not refused); that request
-- holds the checkout's parts. Staff could close it as recovered or written
-- off, which left the parts held with no case open. The case now closes only
-- once the payment is found (the request has its reference) or the checkout
-- was released (recovery.release_uncreated refuses the request in the same
-- transaction before it closes the case). The rule is a trigger, so it holds
-- for every path, the admin command and a direct write alike. Other cases
-- close as before. Adds one function and one trigger; changes no row.

create or replace function private.guard_request_recovery_closure()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  if old.status = 'open' and new.status <> 'open'
     and old.recovery_key like 'request:%'
     and exists (
       select 1 from public.payment_requests p
        where p.operation_key = substr(old.recovery_key, length('request:') + 1)
          and private.payment_request_unresolved(p)
     ) then
    raise exception 'This checkout still holds its parts: record the payment Stripe has for it, or release the checkout, before closing the case'
      using errcode = '55000';
  end if;
  return new;
end $$;

comment on function private.guard_request_recovery_closure() is
  'A request:<key> recovery case closes only once its payment request is resolved: the payment found, or the checkout released (20261221180000).';

revoke all on function private.guard_request_recovery_closure() from public, anon, authenticated;

drop trigger if exists request_recovery_closure_guard on public.payment_recoveries;
create trigger request_recovery_closure_guard
  before update of status on public.payment_recoveries
  for each row execute function private.guard_request_recovery_closure();
