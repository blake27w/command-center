-- ===========================================================================
-- Command Center — migration 005: one-call venture creation
--
-- Run in the Supabase SQL editor AFTER 002. Idempotent and non-destructive:
-- safe to re-run, never drops a table or deletes a row.
--
-- Why this exists
-- ---------------
-- Since 002, `projects` is gated by project_members. Inserting a new venture
-- row by hand therefore creates a venture NOBODY can see: no membership row,
-- no venture_settings row, no chip in the app, and the agent reads a cap of
-- "unknown" for it. You had to remember three inserts, in the right order,
-- every time. This migration makes it one call and makes the forgetting
-- impossible.
--
--   select add_venture('fieldbook', 'FieldBook', '#3E6B5A');
--
-- does all of:
--   1. upsert the projects row (name / color / sort)
--   2. grant every CURRENT owner of any venture ownership of the new one
--   3. seed venture_settings (agent on, cap 3 unless you pass one)
--
-- A trigger on projects does steps 2 and 3 for ANY insert path, so the
-- SQL-editor shortcut of `insert into projects …` is no longer a trap.
-- ===========================================================================


-- ---------------------------------------------------------------------------
-- 1. grant_owners_on_new_project — the trigger body
--
-- "Owner of the workspace" = anyone who owns at least one venture. Today that
-- is you alone. Brad is a member of Vantyx, not an owner, so a new venture
-- never leaks to him; you add him to one explicitly if you want to.
--
-- SECURITY DEFINER: the trigger fires in the SQL editor (postgres role) and
-- from the app (authenticated role, writing through RLS). Both must be able
-- to write project_members and venture_settings for the new row.
-- ---------------------------------------------------------------------------
create or replace function grant_owners_on_new_project() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into project_members (project_id, user_id, role)
  select new.id, m.user_id, 'owner'
  from (select distinct user_id from project_members where role = 'owner') m
  on conflict (project_id, user_id) do nothing;

  -- The caller, if any, is an owner of what they just created even when the
  -- workspace has no owners yet (first-ever venture on a fresh database).
  if auth.uid() is not null then
    insert into project_members (project_id, user_id, role)
    values (new.id, auth.uid(), 'owner')
    on conflict (project_id, user_id) do nothing;
  end if;

  insert into venture_settings (project_id, agent_on, max_tasks)
  values (new.id, true, 3)
  on conflict (project_id) do nothing;

  return new;
end;
$$;

drop trigger if exists projects_grant_owners on projects;
create trigger projects_grant_owners
  after insert on projects
  for each row execute function grant_owners_on_new_project();


-- ---------------------------------------------------------------------------
-- 2. add_venture — the one call you actually type
--
--   id         short slug, lowercase, what agent/profiles.js uses as `id`
--   name       display name
--   color      hex, used for the chip and card stripe
--   max_tasks  the agent's daily cap for this venture (1-6), default 3
--   sort       chip order; defaults to "after the last one"
--
-- Re-running with the same id updates name / color / cap and touches nothing
-- else. It never removes a member or a task.
-- ---------------------------------------------------------------------------
create or replace function add_venture(
  p_id        text,
  p_name      text,
  p_color     text default '#8C846F',
  p_max_tasks int  default 3,
  p_sort      int  default null
) returns projects
language plpgsql security definer set search_path = public as $$
declare
  v projects;
begin
  if p_id !~ '^[a-z][a-z0-9_-]{1,23}$' then
    raise exception 'venture id must be a lowercase slug (got %)', p_id;
  end if;

  insert into projects (id, name, color, tag, sort)
  values (
    p_id, p_name, p_color, '',
    coalesce(p_sort, (select coalesce(max(sort), -1) + 1 from projects))
  )
  on conflict (id) do update
    set name = excluded.name, color = excluded.color
  returning * into v;

  -- The insert trigger seeded settings at the default cap; honour the one
  -- asked for, on create and on re-run alike.
  insert into venture_settings (project_id, agent_on, max_tasks)
  values (p_id, true, p_max_tasks)
  on conflict (project_id) do update set max_tasks = excluded.max_tasks;

  return v;
end;
$$;

-- Only signed-in people may call it from the client; the SQL editor runs as
-- postgres and is unaffected.
revoke all on function add_venture(text, text, text, int, int) from public;
grant execute on function add_venture(text, text, text, int, int) to authenticated;


-- ---------------------------------------------------------------------------
-- 3. Backfill — any venture that already slipped through without membership
--    or settings gets them now. No-op on a healthy database.
-- ---------------------------------------------------------------------------
insert into project_members (project_id, user_id, role)
select p.id, m.user_id, 'owner'
from projects p
cross join (select distinct user_id from project_members where role = 'owner') m
on conflict (project_id, user_id) do nothing;

insert into venture_settings (project_id, agent_on, max_tasks)
select p.id, true, 3 from projects p
on conflict (project_id) do nothing;

-- Re-running this file after 007 would leave two versions of add_venture and
-- make every call ambiguous. If the newer six-argument one exists, keep that.
do $$ begin
  if to_regprocedure('add_venture(text, text, text, int, int, text)') is not null then
    drop function if exists add_venture(text, text, text, int, int);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Verify
-- ---------------------------------------------------------------------------
--   select p.id, p.name,
--          (select count(*) from project_members where project_id = p.id) as members,
--          (select max_tasks from venture_settings where project_id = p.id) as cap
--   from projects p order by p.sort;
-- Every row should show members >= 1 and a non-null cap.
