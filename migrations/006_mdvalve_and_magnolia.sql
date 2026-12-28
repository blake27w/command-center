-- ===========================================================================
-- Command Center — migration 006: two new ventures
--
-- Run in the Supabase SQL editor AFTER 005. Idempotent and non-destructive.
--
--   mdvalve   M&D Valve Co.            — client engagement for Marty (used
--                                        industrial valve buyer, Ripley TN):
--                                        Closure Radar + the Industrial 209
--                                        catalog site
--   magnolia  Magnolia Shed Co. website — client engagement for Bill (shed and
--                                        metal-building dealer, Batesville MS)
--
-- add_venture() (from 005) creates the project, grants every current owner
-- membership, and seeds the agent cap. Then the scoreboard target and the
-- people for each. Caps match agent/profiles.js.
-- ===========================================================================

select add_venture('mdvalve',  'M&D Valve Co.',             '#5A4A3A', 3, 8);
select add_venture('magnolia', 'Magnolia Shed Co. website', '#2E5E3E', 2, 9);


-- ---------------------------------------------------------------------------
-- Targets. `current` is what the docs support as of 2026-12-28; correct it
-- with:  update targets set current = N where label = '...';
--
--   mdvalve   Two targets. Closure Radar has run daily since 2026-11-06;
--             what matters is lots actually bought off it (seeded 0 — the
--             plan lists leads, not closed deals). The Industrial 209 site
--             has launch gates: 1 domain · 2 hosting · 3 Search Console ·
--             4 Merchant Center feed · 5 two-way eBay sync (gate for
--             checkout). 0 of 5 per the plan doc as of 2026-12-16.
--   magnolia  Launch checklist: 1 domain bought+attached · 2 Resend verified
--             and quote env vars set · 3 PIN handed to Kaitlyn · 4 open
--             client answers collected · 5 go-live OK. 0 of 5 done per
--             HANDOFF.md (domain approved 2026-11-21, not yet bought).
-- ---------------------------------------------------------------------------
insert into targets (project_id, label, current, goal, unit, due, sort)
select * from (values
  ('mdvalve',  'Whole lots bought off the feed', 0, 3, 'lots',  date '2027-03-31', 0),
  ('mdvalve',  'Industrial 209 site launch gates', 0, 5, 'gates', date '2027-02-28', 1),
  ('magnolia', 'Launch checklist',               0, 5, 'steps', date '2027-01-31', 0)
) as v(project_id, label, current, goal, unit, due, sort)
where not exists (
  select 1 from targets t where t.project_id = v.project_id and t.label = v.label
);


-- ---------------------------------------------------------------------------
-- Contacts.
-- ---------------------------------------------------------------------------
insert into contacts (project_id, name, role, org, note)
select * from (values
  ('mdvalve',  'Marty',   'Client',            'M&D Valve Co.', 'Owner. Buys and resells used industrial valves, actuators and instrumentation from Ripley, TN; sells through the Industrial 209 eBay store. Gets the daily Closure Radar digest.'),
  ('magnolia', 'Bill',    'Client',            'Magnolia Shed Co.', 'Owner. Lot in Batesville, MS.'),
  ('magnolia', 'Kaitlyn', 'Client — day to day','Magnolia Shed Co.', 'Runs the lot and the site; will manage /admin. Point of contact for photos, prices, reviews, go-live.')
) as v(project_id, name, role, org, note)
where not exists (
  select 1 from contacts c where c.project_id = v.project_id and c.name = v.name
);


-- ---------------------------------------------------------------------------
-- Verify
-- ---------------------------------------------------------------------------
--   select p.id, p.name,
--          (select count(*) from project_members where project_id = p.id) as members,
--          (select max_tasks from venture_settings where project_id = p.id) as cap,
--          (select count(*) from contacts where project_id = p.id) as contacts
--   from projects p where p.id in ('mdvalve','magnolia');
