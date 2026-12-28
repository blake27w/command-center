-- ===========================================================================
-- Command Center — migration 010: target changes show in the feed
--
-- Run in the Supabase SQL editor AFTER 003. Idempotent and non-destructive.
--
-- Targets are now edited from the app (Pulse: −/+, tap to edit, + target),
-- and a partner moving "Doors under contract" from 12 to 14 is exactly the
-- kind of thing the activity feed and the email digest exist to carry.
-- Same pattern as 003: the trigger writes the row, so every path that
-- changes a target (app, SQL editor, a future collector) is logged alike.
-- ===========================================================================

create or replace function activity_from_target() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into activity (project_id, actor, kind, task_id, summary)
    values (new.project_id, actor_of(null, null), 'target', null,
            left(new.label || ': ' || new.current || ' / ' || new.goal || coalesce(' ' || nullif(new.unit, ''), ''), 180));
    return new;
  end if;

  if old.current is distinct from new.current then
    insert into activity (project_id, actor, kind, task_id, summary)
    values (new.project_id, actor_of(null, null), 'target', null,
            left(new.label || ': ' || old.current || ' → ' || new.current || ' / ' || new.goal || coalesce(' ' || nullif(new.unit, ''), ''), 180));
  elsif old.active and not new.active then
    insert into activity (project_id, actor, kind, task_id, summary)
    values (new.project_id, actor_of(null, null), 'target', null, left(new.label || ': retired', 180));
  end if;
  return new;
end;
$$;

drop trigger if exists target_activity on targets;
create trigger target_activity after insert or update on targets
  for each row execute function activity_from_target();
