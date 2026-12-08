-- The account export no longer has post sections (build plan step 6, first
-- pull request; findings B11 and B15). The app in the same pull request stops
-- reading the five post tables: the export loses its five post sections and
-- account deletion no longer deletes the member's posts or lists their
-- post-photo folder. Every post was deleted by 20261208160000.
--
-- The export resumes by position in its list of sections, so a list with
-- five sections taken out of the middle must not finish a package an older
-- list began. The export's version says which list a request was started
-- with. This file moves the database's half of it:
--
--   1. account_export_requests_contract_version_check accepts 2026-12-08.v13.
--   2. request_account_export stamps a new request with it. Same rights as
--      before: runs as its owner, pinned search_path, signed-in members and
--      the server only.
--   3. A finished package of an earlier version is expired now. It may hold
--      the member's posts, which no longer exist; the hourly export job
--      removes an expired package's files. The member can ask for a new one.
--
-- It is applied when no export is under way, and checks that itself: an
-- export that an earlier version's job is still writing could finish after
-- (3) has run and leave a package this file meant to expire, and a member
-- with such a request would be handed it back instead of a new one. The
-- export job is left to finish or end what is open first.
--
-- Drops nothing. Touches rows only in (3).

do $$
declare
  n bigint;
begin
  -- Held to the end of the transaction, so no request can arrive at the old
  -- version between this count and the new function below. The strongest
  -- hold, taken here rather than by the alter below: a request already being
  -- written finishes first and is then counted. Five seconds to get it, or
  -- the file stops, changing nothing, and is applied again.
  perform set_config('lock_timeout', '5s', true);
  lock table public.account_export_requests in access exclusive mode;
  select count(*) into n from public.account_export_requests
   where status in ('pending', 'processing') and expires_at > now();
  if n > 0 then
    raise exception '% account export(s) are still under way: let the export job finish them before applying this file', n;
  end if;
end $$;

alter table public.account_export_requests
  drop constraint account_export_requests_contract_version_check;
alter table public.account_export_requests
  add constraint account_export_requests_contract_version_check check (contract_version = any (array[
    '2026-09-05.v1', '2026-09-05.v2', '2026-09-19.v4', '2026-10-08.v5', '2026-10-17.v6', '2026-10-17.v7',
    '2026-10-18.v8', '2026-10-19.v9', '2026-10-21.v10', '2026-10-25.v11', '2026-10-25.v12', '2026-12-08.v13']));

create or replace function public.request_account_export()
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare uid uuid := auth.uid(); request_id uuid;
begin
  if uid is null then raise exception 'Sign in first' using errcode='42501'; end if;
  -- Shared with deletion and export publication so eligibility changes are
  -- serialized in one order for this account.
  perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
  -- N39: a suspension doesn't take away the right to a copy of your data;
  -- only a deletion that has begun does (its packages are being destroyed).
  perform 1 from public.profiles where id=uid for share;
  if not found then raise exception 'Sign in first' using errcode='42501'; end if;
  if private.account_deletion_started(uid) then raise exception 'Account access is suspended' using errcode='42501'; end if;
  select id into request_id from public.account_export_requests
   where user_id=uid and status in ('pending','processing') and expires_at>now()
   order by requested_at desc limit 1;
  if found then return request_id; end if;
  insert into public.account_export_requests(user_id,contract_version)
    values(uid,'2026-12-08.v13') returning id into request_id;
  insert into public.remediation_jobs(kind,dedup_key,payload)
    values('account_export','export:'||request_id,jsonb_build_object('request_id',request_id,'user_id',uid))
    on conflict(dedup_key) do nothing;
  return request_id;
end $function$;

revoke all on function public.request_account_export() from public, anon, authenticated;
grant execute on function public.request_account_export() to authenticated, service_role;

update public.account_export_requests
   set expires_at = now()
 where status = 'completed'
   and contract_version <> '2026-12-08.v13'
   and expires_at > now();
