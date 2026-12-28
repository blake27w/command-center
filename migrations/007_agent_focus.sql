-- ===========================================================================
-- Command Center — migration 007: agent focus lives in the database
--
-- Run in the Supabase SQL editor AFTER 005. Idempotent and non-destructive.
--
-- Why this exists
-- ---------------
-- The daily agent's per-venture brief (the `focus` prose) lived only in
-- agent/profiles.js, so changing what the agent should work on meant a
-- commit and a deploy, and a venture added from the app had no brief at all
-- and was silently skipped. Now venture_settings carries an optional
-- `focus`. The agent uses it when it is non-empty and falls back to
-- profiles.js when it is blank, so nothing changes until you type
-- something in the app's Agent sheet.
--
-- Also: the agent now walks the `projects` table rather than profiles.js,
-- so a venture created with add_venture() gets proposals the next morning
-- as soon as it has a focus from either source.
-- ===========================================================================

alter table venture_settings
  add column if not exists focus text not null default '';

-- add_venture() grows an optional brief so a one-liner can seed it:
--   select add_venture('x', 'X', '#123456', 3, null, 'What a good next task looks like…');
create or replace function add_venture(
  p_id        text,
  p_name      text,
  p_color     text default '#8C846F',
  p_max_tasks int  default 3,
  p_sort      int  default null,
  p_focus     text default null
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

  insert into venture_settings (project_id, agent_on, max_tasks, focus)
  values (p_id, true, p_max_tasks, coalesce(p_focus, ''))
  on conflict (project_id) do update
    set max_tasks = excluded.max_tasks,
        focus     = coalesce(p_focus, venture_settings.focus);

  return v;
end;
$$;

-- The 005 signature (5 args) is superseded; drop it so the RPC name is not
-- ambiguous for PostgREST.
drop function if exists add_venture(text, text, text, int, int);

revoke all on function add_venture(text, text, text, int, int, text) from public;
grant execute on function add_venture(text, text, text, int, int, text) to authenticated;
