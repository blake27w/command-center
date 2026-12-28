-- ===========================================================================
-- Command Center — migration 011: The Cue Registry venture
--
-- Run in the Supabase SQL editor AFTER 007 (add_venture with focus). Idempotent
-- and non-destructive: safe to re-run, never drops a table or deletes a row.
--
--   cue   The Cue Registry — Blake's own venture under Vantyx. A single-file
--         HTML pool-cue collector-intelligence and valuation tool on GitHub
--         Pages, plus a Python comp-ingestion pipeline and an automated image
--         pipeline. 106 verified makers, 55 comps as of 2026-12-28.
--
-- add_venture() (from 007) creates the project, grants every current owner
-- membership, seeds the agent cap, and stores the focus brief (which overrides
-- agent/profiles.js only while non-empty). Then the scoreboard targets.
-- Cap and focus match agent/profiles.js.
-- ===========================================================================

select add_venture(
  'cue',
  'The Cue Registry',
  '#B8891F',   -- legend-tier gold from the app's own tier palette
  3,
  10,
  'Pool-cue collector intelligence and valuation tool — single-file HTML on '
  'GitHub Pages, data accuracy IS the product. 106 web-verified makers, 55 '
  'comps, dark Collectr-style theme, four tabs (Registry / Market / Pulse / '
  'Shop) with a condition-scaled value estimator and price-history chart per '
  'maker. Web-verify EVERY maker before adding, never fabricate, grep-check '
  'first, then validate the JS. Ships with a Python comp-ingestion pipeline '
  '(eBay Browse API) and an automated image pipeline (image_ingest.py -> '
  'cue-registry-images GitHub Pages repo). The moat: valuation + authenticity '
  'data beats eBay/FB for a cue marketplace (fakes are the #1 problem; the Shop '
  'tab flags value and fake-risk per listing). Propose shippable work, not '
  'scoping — this is built and in daily use. Priorities in order: (1) REAL '
  'PHOTOS via the image pipeline (needs Blake''s free eBay dev keyset, then run '
  'image_ingest.py --models and host the output) — the biggest visual unlock; '
  '(2) the marketplace backend (Supabase + Stripe/escrow, advisory model) is '
  'scoped but DEFERRED to its own build; (3) a "My Collection" tab (own-cue '
  'tracking + total value / gain-loss) is proposed, not built; (4) keep logging '
  'verified comps/makers. Do NOT propose re-theming — the dark redesign is done.'
);


-- ---------------------------------------------------------------------------
-- Targets. `current` is what the build supports as of 2026-12-28; correct any
-- with:  update targets set current = N where label = '...';
--
--   Three progress gates that matter for this venture:
--     1. Makers verified in the registry — 106 today, every one web-verified.
--     2. Real comps logged — 55 today; depth is what powers the estimator and
--        the price charts, so more comps = a sharper product.
--     3. Model-line photos hosted — 0 of 90 today. This is the real-photo gate:
--        it flips to progress the moment the eBay keyset is in and
--        image_ingest.py runs, and it is the single biggest "looks shipped"
--        lever for the app.
-- ---------------------------------------------------------------------------
insert into targets (project_id, label, current, goal, unit, due, sort)
select * from (values
  ('cue', 'Makers verified in the registry', 106, 150, 'makers', date '2027-03-31', 0),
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
--          (select left(focus, 48) from venture_settings where project_id = p.id) as focus_head,
--          (select count(*) from targets where project_id = p.id) as targets
--   from projects p where p.id = 'cue';
--   -- members >= 1, cap = 3, focus_head non-empty, targets = 3.
