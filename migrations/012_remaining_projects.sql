-- ===========================================================================
-- Command Center — migration 012: the projects that had no venture yet
--
-- Run in the Supabase SQL editor AFTER 007. Safe to re-run. Briefs live in
-- agent/profiles.js; capped at one suggestion a day since these are side
-- projects. Pause or retune any of them in the app under Agent.
--
-- Not here on purpose: FieldBook and the property-services platform are
-- workstreams inside Vantyx.
-- ===========================================================================

select add_venture('crypto', 'Crypto Dashboard',       '#35618E', 1, 11);
select add_venture('lean',   'Lean Athlete Blueprint', '#A3476B', 1, 12);
select add_venture('van',    'Van Build',              '#7A6A2F', 1, 13);
