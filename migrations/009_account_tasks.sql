-- ===========================================================================
-- Command Center — migration 009: accounts raise tasks
--
-- Run in the Supabase SQL editor AFTER 008. Idempotent and non-destructive.
--
-- Why this exists
-- ---------------
-- A registry that only records is a list you forget to read. With this, the
-- daily agent (and the worker, on its recurrence sweep) turns two account
-- states into tasks on the board:
--
--   renews_on within 14 days   →  "Renew <service> — <label>", due that day
--   status = 'to-cancel'       →  "Cancel <service> — <label>", high priority
--
-- Each is created once per account per date, enforced by a unique index
-- rather than by the caller remembering, exactly like recurring tasks.
--
-- Shared accounts (no venture) raise tasks with no venture. Those were
-- invisible under the 002 policy, which gates tasks by venture membership;
-- this migration lets workspace owners see venture-less tasks, and their
-- subtasks and comments, so a Supabase renewal is not hidden from the one
-- person who can act on it.
-- ===========================================================================

alter table tasks add column if not exists account_id  uuid references accounts(id) on delete set null;
alter table tasks add column if not exists account_for text;   -- the renews_on date, or 'cancel'

create unique index if not exists tasks_one_per_account_event
  on tasks(account_id, account_for) where account_id is not null;


-- ---------------------------------------------------------------------------
-- Visibility: venture members, or workspace owners for venture-less tasks
-- ---------------------------------------------------------------------------
create or replace function can_see_task(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when p is null then is_workspace_owner() else is_member(p) end;
$$;

drop policy if exists "member tasks" on tasks;
create policy "member tasks" on tasks for all
  using (can_see_task(project_id)) with check (can_see_task(project_id));

drop policy if exists "member subtasks" on subtasks;
create policy "member subtasks" on subtasks for all
  using      (exists (select 1 from tasks t where t.id = task_id and can_see_task(t.project_id)))
  with check (exists (select 1 from tasks t where t.id = task_id and can_see_task(t.project_id)));

drop policy if exists "member reads comments" on task_comments;
create policy "member reads comments" on task_comments for select
  using (exists (select 1 from tasks t where t.id = task_id and can_see_task(t.project_id)));

drop policy if exists "member writes comments" on task_comments;
create policy "member writes comments" on task_comments for insert
  with check (author = auth.uid()
    and exists (select 1 from tasks t where t.id = task_id and can_see_task(t.project_id)));


-- ---------------------------------------------------------------------------
-- Verify
-- ---------------------------------------------------------------------------
--   select title, due, account_for from tasks where account_id is not null order by due;
