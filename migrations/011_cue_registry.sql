-- ===========================================================================
-- Command Center — migration 011: the Cue Registry venture
--
-- Run in the Supabase SQL editor AFTER 007. Idempotent and non-destructive.
--
-- A separate venture: a registry of custom cuemakers and the prices their
-- work sells for. add_venture() (005/007) creates the project, grants every
-- current owner membership, and seeds the agent cap (2, matching
-- agent/profiles.js). One starting target so Pulse has a number to chase;
-- change the goal or date in the app if it is wrong.
-- ===========================================================================

select add_venture('cues', 'Cue Registry', '#7A5C3A', 2, 10);

insert into targets (project_id, label, current, goal, unit, due, sort)
select * from (values
  ('cues', 'Makers listed with a priced example', 0, 25, 'makers', date '2027-03-31', 0)
) as v(project_id, label, current, goal, unit, due, sort)
where not exists (
  select 1 from targets t where t.project_id = v.project_id and t.label = v.label
);
