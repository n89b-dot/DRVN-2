-- The admin log no longer holds a removed post or reply (Neil's ruling of
-- 8 December 2026: "scrub the admin records"; build plan step 7).
--
-- When an admin removed a reported post or reply, the admin log's record of
-- that removal kept the row that was removed under metadata.result.removed:
-- its words, its author, its car and when it was posted. Posts are deleted
-- (20261208160000) and their tables dropped (20261208180000); this was the
-- last copy of a post's words in the database.
--
-- What it does: on every record of the two kinds, report.remove_post and
-- report.remove_comment, the key metadata.result.removed is taken out and a
-- line saying so is put beside it. Everything else on the record stays: who
-- acted, when, the reason they gave, the report it came from and the counts.
-- Nothing writes either kind any more (the app that did was removed in step
-- 3), so there is nothing to scrub after this.
--
-- The admin log is append-only: a trigger refuses every update and delete.
-- This file switches that one trigger off, changes those records and
-- switches it back on, all in the one transaction the runner gives it, and
-- then checks that the trigger is on and that an update is refused again.
-- If anything here fails, nothing is changed and the trigger is as it was.
--
-- Changes rows; drops nothing and changes no right. Cannot be undone: the
-- removed text is in no other place.

do $$
declare
  scrubbed integer;
  refused boolean := false;
begin
  -- Nothing else writes or reads the log while its rule is off.
  perform set_config('lock_timeout', '5s', true);
  lock table public.admin_audit_log in access exclusive mode;

  alter table public.admin_audit_log disable trigger admin_audit_log_append_only;

  update public.admin_audit_log
     set metadata = jsonb_set(metadata #- '{result,removed}', '{scrubbed}',
                              '"The removed post or reply was taken out of this record on 8 December 2026 (20261208210000)."'::jsonb)
   where action in ('report.remove_post', 'report.remove_comment')
     and metadata #> '{result,removed}' is not null;
  get diagnostics scrubbed = row_count;

  alter table public.admin_audit_log enable trigger admin_audit_log_append_only;

  -- The rule is back, and it bites.
  if not exists (select 1 from pg_trigger
                  where tgrelid = 'public.admin_audit_log'::regclass
                    and tgname = 'admin_audit_log_append_only'
                    and tgenabled = 'O') then
    raise exception 'The admin log''s append-only trigger is not switched back on';
  end if;
  if exists (select 1 from public.admin_audit_log) then
    begin
      update public.admin_audit_log set reason = reason
       where id = (select min(id) from public.admin_audit_log);
    exception when insufficient_privilege then refused := true;
    end;
    if not refused then
      raise exception 'The admin log took an update after its append-only trigger was switched back on';
    end if;
  end if;

  -- Nothing of a removed post or reply is left on a record of either kind.
  if exists (select 1 from public.admin_audit_log
              where action in ('report.remove_post', 'report.remove_comment')
                and metadata #> '{result,removed}' is not null) then
    raise exception 'A record of a removed post or reply still holds what was removed';
  end if;

  raise notice 'removed post or reply taken out of % admin record(s)', scrubbed;
end $$;
