-- The admin log holds no removed post or reply (Neil's ruling of 8 December
-- 2026; build plan step 7; migration 20261208210000). That migration switched
-- the log's append-only trigger off to change two kinds of record and back
-- on. This proves what it leaves: the rule on and biting, and nothing of a
-- removed post or reply on a record of either kind.
begin;

do $$
declare
  admin_user uuid := gen_random_uuid();
  subject uuid := gen_random_uuid();
  refused boolean := false;
begin
  -- 1. The trigger is there and switched on for every caller.
  if not exists (select 1 from pg_trigger
                  where tgrelid = 'public.admin_audit_log'::regclass
                    and tgname = 'admin_audit_log_append_only'
                    and tgenabled = 'O') then
    raise exception 'FAIL 1: the admin log''s append-only trigger is missing or switched off';
  end if;

  -- 2. It bites: a record can be written, and then neither edited nor deleted.
  insert into auth.users(id, email) values (admin_user, 'scrub-guard-admin@example.test');
  insert into public.admin_users(user_id, role, note) values (admin_user, 'admin', 'scrub guard');
  insert into public.admin_audit_log(actor_id, action, subject_type, subject_id, reason, metadata)
  values (admin_user, 'note.internal', 'user', subject, 'the scrub guard writing a record', '{"phase":"completed"}');

  begin
    update public.admin_audit_log set metadata = '{}'::jsonb where subject_id = subject;
  exception when insufficient_privilege then refused := true; end;
  if not refused then raise exception 'FAIL 2a: an admin record was edited'; end if;
  refused := false;
  begin
    delete from public.admin_audit_log where subject_id = subject;
  exception when insufficient_privilege then refused := true; end;
  if not refused then raise exception 'FAIL 2b: an admin record was deleted'; end if;
  refused := false;
  perform set_config('role', 'service_role', true);
  begin
    update public.admin_audit_log set reason = 'edited by the server' where subject_id = subject;
  exception when insufficient_privilege then refused := true; end;
  reset role;
  if not refused then raise exception 'FAIL 2c: the server edited an admin record'; end if;

  -- 3. No record of a removed post or reply holds what was removed.
  if exists (select 1 from public.admin_audit_log
              where action in ('report.remove_post', 'report.remove_comment')
                and metadata #> '{result,removed}' is not null) then
    raise exception 'FAIL 3: a record of a removed post or reply still holds what was removed';
  end if;

  -- 4. Nothing in the database can still write either kind: no function
  --    names them.
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname in ('public', 'private') and p.prokind = 'f'
                and p.prosrc ~ 'report\.remove_(post|comment)') then
    raise exception 'FAIL 4: a function still names a record of a removed post or reply';
  end if;

  raise notice 'all removed-post-text-scrubbed checks passed';
end $$;

rollback;
