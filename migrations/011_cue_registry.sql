-- ===========================================================================
-- Command Center — migration 011: The Cue Registry venture
--
-- Run in the Supabase SQL editor AFTER 007 (add_venture with focus). Idempotent
-- and non-destructive: safe to re-run, never drops a table or deletes a row.
--
--   cue   The Cue Registry — Blake's own venture under Vantyx. A single-file
--         HTML pool-cue collector-intelligence and valuation tool on GitHub
--         Pages, plus a Python comp-ingestion pipeline and an automated image
--         pipeline. 122 verified makers, 55 comps as of 2026-12-28.
--
-- add_venture() (from 007) creates the project, grants every current owner
-- membership and seeds the agent cap. No focus is passed on purpose: a focus in
-- the database overrides agent/profiles.js, so a copy here would go stale while
-- the git one is kept current. Then the scoreboard targets.
-- ===========================================================================

select add_venture(
  'cue',
  'The Cue Registry',
  '#B8891F',   -- legend-tier gold from the app's own tier palette
  3,
  10
);


-- ---------------------------------------------------------------------------
-- Targets. `current` is what the build supports as of 2026-12-28; correct any
-- with:  update targets set current = N where label = '...';
--
--   Three progress gates that matter for this venture:
--     1. Makers verified in the registry — 122 today, every one web-verified.
--     2. Real comps logged — 55 today; depth is what powers the estimator and
--        the price charts, so more comps = a sharper product.
--     3. Model-line photos hosted — 0 of 90 today. This is the real-photo gate:
--        it flips to progress the moment the eBay keyset is in and
--        image_ingest.py runs, and it is the single biggest "looks shipped"
--        lever for the app.
-- ---------------------------------------------------------------------------
insert into targets (project_id, label, current, goal, unit, due, sort)
select * from (values
  ('cue', 'Makers verified in the registry', 122, 150, 'makers', date '2027-03-31', 0),
  ('cue', 'Real comps logged',                55, 150, 'comps',  date '2027-03-31', 1),
  ('cue', 'Model-line photos hosted',          0,  90, 'photos', date '2027-02-28', 2)
) as v(project_id, label, current, goal, unit, due, sort)
where not exists (
  select 1 from targets t where t.project_id = v.project_id and t.label = v.label
);


-- ---------------------------------------------------------------------------
-- Verify
-- ---------------------------------------------------------------------------
--   select p.id, p.name, p.color, p.sort,
--          (select count(*) from project_members where project_id = p.id) as members,
--          (select max_tasks from venture_settings where project_id = p.id) as cap,
--          (select count(*) from targets where project_id = p.id) as targets
--   from projects p where p.id = 'cue';
--   -- members >= 1, cap = 3, targets = 3.
