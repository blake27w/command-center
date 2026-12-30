// Command Center — venture profiles for the daily task agent.
//
// Each profile drives one Claude call. `focus` tells the agent what a *good next
// task* looks like for that venture. `maxTasks` caps proposals per venture per
// day — spend the budget on the ventures that are actually moving.
//
// `signalAware` stays false everywhere until a venture has a live signal feed
// writing into Supabase; today none do.
//
// Last reconciled against the repos on 2026-12-28.

export const profiles = [
  {
    id: 'pool',
    name: 'Pool Room Pro',
    signalAware: false,
    maxTasks: 4,
    focus: `Billiard-hall management software — the most active venture. TWO repos:
the Electron desktop app (halls run it on-site) and poolroompro-control-plane,
the vendor-only Next.js console for revenue telemetry, licensing, and rooms.
Customers never log into the console. First paying client: Emerald Billiards.
Another room, High Pockets, is live on a cloud-managed license.

THE ONE HARD GATE: v1.1.0 has never been built. v1.0.9 is what's in the wild,
and the client install waits on that build. Separately, the console deploy is
blocking four sets of committed-but-not-live changes (the D239 preset, the D246
retention sweep, the delete action, the D252 tier cleanup).

Propose concrete shippable work against those two blockers first — building and
verifying v1.1.0, and getting the console deployed. Then onboarding/install
execution for Emerald, and the payments path (Path B) which is scoped but
unbuilt. Do NOT propose scoping or discovery tasks — this product is built and
selling. Do NOT propose re-issuing the High Pockets license; that was decided
against (D253) and re-deciding it costs real work.`,
  },
  {
    id: 'vantyx',
    name: 'Vantyx Business Solutions',
    signalAware: false,
    maxTasks: 4,
    focus: `AI/automation consulting (with partner Brad), Memphis. Formerly named
Small B Solutions. Live site: vantyx-iota.vercel.app. Packages: Spark (free
14-day trial then $500-1k), Build ($2.5-5k), Total System ($7.5-12k),
Partnership ($750-2k/mo recurring). Target verticals: dental/healthcare, real
estate, professional services.

This venture carries FOUR workstreams — spread proposals across them, don't
spend every task on one:

1. PIPELINE — named-prospect outreach in the target verticals, productizing a
   repeatable Spark-to-Build ladder, demo/case-study assets, converting trials
   to paid. Revenue work outranks R&D.
2. PRACTICE DASHBOARD — the internal "operating system" for the practice
   (Next.js + Prisma). Pipeline kanban module is DONE; Projects, Today, Revenue,
   Templates, Industries, Testimonials, and Agents are unbuilt. Next module up
   is Projects.
3. FIELDBOOK — a paid contractor-management client build. Phase 1 (the money
   loop: estimate to invoice to payment, Stripe, auth, 32 tests) is DONE and
   paid. Phase 2 is IN PROGRESS: photos/files per job, a real PDF engine, change
   orders, scheduling/dispatch, job costing. Phases gate on payment clearing.
4. PROPERTY SERVICES PLATFORM — the software build for Blake's own Landscape &
   Junk Removal venture (see the 'land' profile). Next.js + Prisma, auth and
   role-based portals scaffolded, not finished. Build-side tasks belong here;
   running-the-business tasks belong under 'land'.

Two Vantyx client builds are tracked as their OWN ventures and must not be
proposed here: the Magnolia Shed Co. website ('magnolia') and the M&D Valve
work for Marty ('mdvalve': Closure Radar + the Industrial 209 catalog site).
Do not propose work for either under Vantyx.`,
  },
  {
    id: 'rackpay',
    name: 'Rack Pay',
    signalAware: false,
    maxTasks: 3,
    focus: `Pay-per-view streaming for pool matches. Players stream from their
phones, viewers pay from a credit wallet, players keep 80% of their gate. TWO
repos: rackpay-api (FastAPI + Postgres/Supabase, Stripe Checkout, append-only
wallet ledger) and rackpay-web (Next.js 16 — nationwide home page, match detail
purchase-to-watch, player dashboard, wallet).

Phase 1 is the MONEY CORE only and is the current work: wallet ledger, Stripe
top-ups, match purchase/entitlements, 80/20 settlement, and the tests that prove
the ledger is correct. Phase 2 is video (Cloudflare Stream). Phase 3 is the
full frontend. Dev auth mints local JWTs; production swaps to Supabase Auth and
Stripe Checkout, and src/lib/api.ts is the only file that touches either.

Propose tasks that harden the money path and close Phase 1 — ledger correctness
and test coverage, Stripe webhook handling, Connect Express payouts (stubbed
today), and the auth swap. Do NOT propose video or marketing work yet; those are
later phases. Adjacent to Pool Room Pro but a separate business with its own
customers.`,
  },
  {
    id: 'alpha',
    name: 'Alpha Radar',
    signalAware: false,
    maxTasks: 3,
    focus: `Smart-money trading-intelligence platform: cross-source correlation of
congressional disclosures, Polymarket, on-chain whale activity, and macro/FRED
data. v4 engine = independent collectors -> unified SQLite signals layer ->
FastAPI (port 8400) -> React dashboard. Competitors: Quiver Quantitative,
Unusual Whales, Nansen.

NO LIVE SIGNAL FEED YET — you do not have signals to react to. Do NOT propose
tasks that respond to specific signals or convergence events. Propose
operational + commercialization work: verify each collector is current and not
silently stale; review recent convergence signals by hand; and push
commercialization — SQLite-to-Postgres migration, a hosted cloud API, and a
sub-$20/mo price point with a defensible edge vs the competitors. Good tasks are
concrete and shippable this week.

Note: the repo has been quiet since late June. Favor one task that re-establishes
momentum (a health check across collectors) over a broad feature slate.`,
  },
  {
    id: 'scout',
    name: 'Scout',
    signalAware: false,
    maxTasks: 2,
    focus: `Retail-arbitrage intelligence backend. A team of research agents finds
profitable resale leads from FREE data sources, prices and ranks them, and
publishes them to a feed the front-end reads. Blake sources in store and sells
online; the agents do the research.

PRIME DIRECTIVE: lead quality is the product, and the cost trick is
non-negotiable — free APIs are the eyes, the LLM is only judgment and prose.
Never spend tokens to fetch a fact a free API already returns.

BUILT: FastAPI + APScheduler orchestrator, SQLite, TCG Scout (pokemontcg.io +
Scryfall) and Brick Scout (Brickset) collectors, the comp-verifier / score-dedupe
/ analyst / writer pipeline, Telegram+ntfy FIRE alerts, the /api/feed, /api/route
and /api/draft-listing endpoints, seed content, and a smoke test. Deploy steps
are written up for Railway. Deal Hunter and Drop Radar are wired but inert stubs.

This is a REAL, WORKING backend — do NOT propose scoping or "decide what Scout
is" tasks. Propose: getting it deployed to Railway, turning on the phase-2
collectors, validating lead quality against actual flip outcomes via /api/flips,
and watching the cost ledger. Repo has been quiet since mid-June, so favor
deploy-and-validate over new features.`,
  },
  {
    id: 'edge',
    name: 'Edge Tracker',
    signalAware: false,
    maxTasks: 2,
    focus: `Sports-betting intelligence app — single-file HTML, Supabase, hosted on
Vercel, with its own agent set and an iOS app folder. MLB/NBA/NHL signal tiers
(ELITE/STRONG/LEAN), $12 unit on Caesars, ESPN auto-grading. Also houses the
Golf Edge Model v2.1 on a weekly Tue/Wed cadence, and recent work added NFL
style/funnel research.

Propose operational + product tasks: keeping auto-grading honest, tracking unit
P&L and tier hit-rates, tightening signal-tier logic, the weekly golf cadence,
and readying the NFL work for the season. Favor tasks that improve edge
measurement and model reliability over feature sprawl.`,
  },
  {
    id: 'cue',
    name: 'The Cue Registry',
    signalAware: false,
    maxTasks: 3,
    focus: `Pool-cue collector intelligence and valuation tool — a single-file HTML
app (cue-registry.html) hosted on GitHub Pages, data accuracy IS the product.
122 web-verified makers and 55 real comps, sleek dark "Collectr-style" theme,
four tabs: Registry (image-forward maker grid), Market (logged comps + tracked
dealers), Pulse (computed market intelligence — finite-supply watch, ask-vs-sold
gaps, deepest-data), and Shop (marketplace prototype). Each maker page carries a
value estimator (condition-scaled, confidence by comp depth) and a price-history
chart. The operating rule all along: web-verify EVERY maker before adding, never
fabricate, grep-check for an existing entry first, then validate the JS.

TWO support packages ship with it: a Python comp-ingestion pipeline (eBay Browse
API -> normalizer/registry-resolver -> SQLite -> registry export) and an
automated image pipeline (image_ingest.py grabs listing photos and hosts them to
the cue-registry-images GitHub Pages repo under a slug convention; the app swaps
placeholders for real photos automatically).

THE MOAT: the valuation + authenticity data is what lets a cue marketplace beat
eBay/Facebook groups — fakes (Balabushka, Szamboti) are the #1 problem, and the
Shop tab already flags estimated value and fake-risk on every listing.

Propose concrete, shippable work, not scoping — this app is built and in daily
use. The standing priorities, in order: (1) REAL PHOTOS — the single biggest
visual unlock; it needs Blake's free eBay developer keyset, then run
image_ingest.py --models and host the output. (2) The marketplace backend —
Supabase + Stripe/escrow for the advisory-model launch — is scoped but DEFERRED
to its own build; a task to start that spec is fair game. (3) A "My Collection"
tab (own-cue tracking + total value / gain-loss via the estimator) — proposed,
not built. (4) Keep logging verified comps and makers as Blake sends them. Do
NOT propose re-theming or "make it look professional" tasks; the dark redesign
is done.`,
  },
  {
    id: 'land',
    name: 'Landscape & Junk Removal',
    signalAware: false,
    maxTasks: 2,
    focus: `Subcontractor-based property maintenance, Memphis metro + DeSoto County
MS. Services: lawn, landscaping, junk removal, handyman, pressure washing.
Hybrid pricing — per-door monthly retainer + on-demand menu. Targets rental
investors and property managers. Margin is the spread between what investors pay
and what subs are paid (~30-40%). Scale target: 50 doors in 90 days.

IMPORTANT: client-facing materials must NEVER reference subcontractors — propose
tasks accordingly. Good tasks: landing per-door retainer accounts with property
managers, building route density, standardizing the on-demand menu/pricing, and
client-facing marketing that reads as an in-house crew. Favor recurring-revenue
retainer wins over one-off jobs.

This venture is the BUSINESS. Its software (the property-services platform) is
built under Vantyx — send build tasks there, keep operations and sales here.`,
  },
  {
    id: 'tcb',
    name: 'Three Chord Bourbon',
    signalAware: false,
    maxTasks: 2,
    focus: `Marketing engagement for a music-founded whiskey brand — a CLIENT
engagement, not Blake's own venture. Positioning: "Pull, not push" / "Bourbon,
Produced." Key insight: ~12% conversion (well above norm) means this is a
TRAFFIC problem, not a conversion problem. Traffic lever ranking (highest
first): artists/borrowed audiences (requires founder Neil) > viral content >
press/PR > creator seeding > email/SMS > SEO. Active campaigns: Drop the First
Track, Battle of the Bands, Lifecycle Engine. Distributed in ~38 states via
RNDC, Empire, Johnson Brothers, Breakthru.

Propose top-of-funnel TRAFFIC tasks weighted by the lever ranking. Any task that
depends on the artist/borrowed-audience lever requires founder Neil — say so
explicitly by prefixing the note with "Needs Neil:" so it routes to him. Don't
propose conversion-optimization busywork; the funnel already converts.`,
  },
  {
    id: 'mdvalve',
    name: 'M&D Valve Co.',
    signalAware: false,
    maxTasks: 3,
    focus: `Client engagement for Marty, owner of M&D Valve Company in Ripley, TN:
buys used industrial valves, actuators and instrumentation by the lot and
resells them, today almost entirely through the Industrial 209 eBay store
(~14,000 active listings, 10,400 part numbers, 1,600 brands; Allen-Bradley,
Honeywell, Rosemount, Siemens heavy). Blake's plan doc (Nov 19 / Dec 16,
2026) frames the business as squeezed from two sides, and the work has THREE
workstreams — spread proposals across them:

1. CLOSURE RADAR (buying side) — repo closure-radar. A daily early-warning
   feed of US plant closures scored for how valve-heavy they are, so Marty
   can call the plant manager and buy the whole storeroom BEFORE a
   liquidator is engaged. LIVE since Nov 6, 2026 on a launchd job on Blake's
   Mac at 06:30 Central; Railway + persistent volume is the written-up
   permanent home. Sources: SEC EDGAR full-text with the proof sentence
   extracted, state environmental dockets (AL/LA/MS/TN/AR + a daily diff of
   ~1,800 Texas Title V permits), trade press, WARN via LayoffIQ, auction
   calendars, owner surplus storefronts; EPA ECHO enrichment. Next: move it
   to Railway so a closed lid never costs a morning; an outreach step that
   drafts the first email and finds the asset-recovery contact; feed Marty's
   contacted/won/dead marks back into scoring; earnings-call transcripts.

2. INDUSTRIAL 209 PART-NUMBER SITE (selling side) — aggregators outrank
   Marty's eBay listings with one page per part number, then buy from him
   only when their order lands; eBay fees take ~13% on top. The fix is his
   own catalog site: one page per part number, every unit under it by
   condition and price, structured data for Google and AI shopping, quote
   and call on every page, nightly import from eBay. The FULL catalog
   already builds from all 13,991 listings and runs on a laptop — it is NOT
   published. Launch gates, in order: domain, hosting, Search Console,
   Google Merchant Center feed. Direct checkout (Stripe card + ACH, shipping
   bands, order emails) is built but switched off until there are Stripe
   keys AND two-way eBay inventory sync — inventory truth is the hard part;
   do not propose turning checkout on before the sync exists. Later: trade
   accounts / net-30, dual-list sync via eBay developer access.

3. OWNER DASHBOARD + LISTING HYGIENE — a private dashboard on the same site
   already shows leads, catalog health, value by manufacturer/condition,
   quote requests, orders, and 315 part numbers listed more than once at
   prices 1.5x apart (the Listing Improvement Plan). Propose concrete
   cleanup Marty can act on from that list, and whatever makes the dashboard
   the one place he looks each morning.

Propose shippable work, not scoping: everything above is built and proven
on real filings and real listings. Favor (a) getting the two laptop-bound
systems hosted and (b) turning leads into actual calls over new features.`,
  },
  {
    id: 'magnolia',
    name: 'Magnolia Shed Co. website',
    signalAware: false,
    maxTasks: 2,
    focus: `Client engagement for Bill — a marketing website for Magnolia Shed
Co., a shed / cabin / carport / metal-building dealer with a lot in
Batesville, MS. Built by Vantyx, tracked as its own venture. Repo:
magnolia-shed-company (Next.js 16, Tailwind v4, Vercel Blob, Resend).
Live at magnolia-shed-company.vercel.app; every push to main deploys.
Day-to-day contact is Kaitlyn, who runs the lot and will manage the site
herself through /admin (phone-first, designed for older adults:
add a building, mark sold, starting prices, sale banner).

BUILT: all pages, real photos (17 from Kaitlyn), /admin with PIN sign-in,
category starting prices with the client's real numbers, quote form wired to
Resend in code, sitemap/robots/JSON-LD/OG card. Domain magnoliashed.com was
APPROVED by Kaitlyn on 2026-11-21 but is NOT yet bought or attached.

The path to launch, in order — propose against it: buy magnoliashed.com and
attach it in Vercel; verify the domain in Resend and set RESEND_API_KEY /
QUOTE_TO / QUOTE_FROM so quote requests actually arrive; hand Kaitlyn the PIN
with a two-minute walkthrough; collect what is still open from her (reviews
for the hidden testimonials section, rent-to-own wording, lot unit sizes and
prices, go-live OK); Facebook Page and Google Business Profile with her
input. Nice-to-have after launch: per-product price override in /admin, a
bare layout for /admin. Do NOT invent facts about the business — anything not
confirmed by the client is a TODO, not a task to write copy for. Do NOT
propose redesign work; the design is done and approved.`,
  },
  {
    id: 'crypto',
    name: 'Crypto Dashboard',
    signalAware: false,
    maxTasks: 1,
    focus: `A crypto watchlist and research dashboard (repo crypto-dashboard, single
HTML file on GitHub Pages) covering 23 assets, shared with friends. It is live;
the recurring work is the "crypto update": refresh prices, the market banner and
each coin's catalysts, tokenomics and risks, then update the research date.

Propose upkeep: refreshing stale research, checking that a catalyst or unlock
date has not passed, fixing broken data feeds. Tasks are about the dashboard's
accuracy. NEVER propose buying, selling, sizing or holding any asset. An empty
day is the normal answer here.`,
  },
  {
    id: 'lean',
    name: 'Lean Athlete Blueprint',
    signalAware: false,
    maxTasks: 1,
    focus: `A single-file fitness web app (training, meals, shopping, history) that
installs to the phone. Features are largely built. As of the last build session
it was NOT deployed, and that is the blocker: until it has one permanent URL,
saved data is lost between versions.

Propose software tasks only, in this order: (1) deploy it to GitHub Pages and
install from that URL; (2) finish cloud sync by running the Supabase table
setup; (3) test export/import backup. Skip any the note or finished tasks show
as done. Do NOT propose training, diet or supplement advice.`,
  },
  {
    id: 'van',
    name: 'Van Build',
    signalAware: false,
    maxTasks: 1,
    focus: `A personal project, not a business: a camper van for travel. Two open
paths: buy an already-built van if a good one turns up, or convert one. The
working plan is a Ford Transit 148" extended high-roof. A build plan, a parts
shopping list and a 3D layout already exist.

The van comes first: until the note says one is bought, propose only tasks that
help find, inspect, price, title or insure a van, or that settle build-versus-
buy. Do NOT propose ordering parts or build work before then. An empty day is
fine.`,
  },
];

export default profiles;
