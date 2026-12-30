# Command Center

A synced, multi-venture task manager for one operator. The installed web app is
just a window onto a **Supabase** database — your iPhone (home-screen web app) and
your Mac read and write the same rows and update **live**. A daily **GitHub
Actions** job proposes tasks per venture into an **Inbox** you approve or dismiss.

One owner. One database. One repo. No partner hardware, no always-on server.

The ventures: **Pool Room Pro**, **Vantyx**, **Rack Pay**, **Alpha Radar**,
**Edge Tracker**, **Scout**, **Landscape & Junk Removal**, **Three Chord Bourbon**,
**M&D Valve Co.** (client work for Marty: Closure Radar + the Industrial 209
catalog site), **Magnolia Shed Co. website** (client work for Bill), **The Cue Registry** (pool cue makers, comps
and valuations), **Crypto Dashboard**, **Lean Athlete Blueprint**, **Van Build**
(personal).

Some ventures carry more than one build. Vantyx covers the consulting pipeline,
the practice dashboard, the FieldBook client build, and the property-services
platform. Pool Room Pro covers both the desktop app and the vendor control
plane. Rack Pay is its own venture (api + web), adjacent to Pool Room Pro but a
separate business. M&D Valve and the Magnolia Shed site are Vantyx client
builds tracked as their own ventures so each client's work has its own chip,
contacts and scoreboard. Keep that mapping in `agent/profiles.js` when it
changes.

```
/index.html                  # the app (GitHub Pages serves this): shared workspace,
                             #   notes, people, targets, recurring, agent settings,
                             #   device bus. Needs migrations 002+.
/index-legacy.html           # the original single-owner app, kept for reference
/agent/run.js                # daily task agent (Node, ESM)
/agent/profiles.js           # the versioned venture briefs (git default per chip)
/agent/recurrence.js         # materialises recurring tasks
/device/                     # the Mac mini / Railway worker (see device/README.md)
/.github/workflows/agent.yml # daily cron (+ manual run button)
/schema.sql                  # base schema — run once in the SQL editor
/migrations/00N_*.sql        # run in order after schema.sql; each is idempotent
/README.md
```

### Migrations, in order
| File | Adds |
|---|---|
| `schema.sql` | `projects`, `tasks`, RLS, realtime, the venture seed |
| `002_workspace_and_devices.sql` | per-venture membership, subtasks, comments, venture notes, contacts, targets, recurrences, `venture_settings`, devices + jobs, activity |
| `003_activity_and_digest.sql` | trigger-driven activity feed, email digest state |
| `004_seed_content.sql` | targets, recurrences and contacts drawn from the project docs |
| `005_add_venture.sql` | `add_venture()` one-call venture creation; owners auto-granted on any new project |
| `006_mdvalve_and_magnolia.sql` | the M&D Valve and Magnolia Shed ventures, with targets and contacts |
| `007_agent_focus.sql` | `venture_settings.focus` — the agent's brief, editable in the app; `add_venture()` takes an optional focus |
| `008_accounts.sql` | the **accounts registry**: every login across GitHub, Supabase, Vercel, Railway, Resend, Stripe, eBay…, with a guard that refuses anything that looks like a secret. Seeds the ones the repos reveal |
| `009_account_tasks.sql` | accounts **raise tasks**: a renewal within 14 days or a to-cancel status becomes a task, once per account per date; workspace owners can see venture-less (shared) tasks |
| `010_target_activity.sql` | target changes (created, moved, retired) show in the activity feed and digest |
| `011_cue_registry.sql` | The Cue Registry venture, with targets |
| `012_remaining_projects.sql` | Crypto Dashboard, Lean Athlete Blueprint and Van Build, one suggestion a day each |

Every migration is safe to re-run. Read the header of 002 before running it:
it bootstraps membership for whoever already has an account.

---

## One-time setup

### 1. Create the Supabase project & schema
1. Create a project at [supabase.com](https://supabase.com).
2. **SQL Editor → New query →** paste all of [`schema.sql`](schema.sql) → **Run**.
   This creates `projects` + `tasks`, the RLS policies, the `updated_at` trigger,
   seeds the ventures, and turns on Realtime for `tasks`.
3. Confirm Realtime: **Database → Replication → `supabase_realtime`** — `tasks`
   should be on (the schema's last line does this; the toggle is the fallback).
4. **Authentication → Providers →** make sure **Email** is enabled (magic link is
   on by default). Under **URL Configuration**, add your GitHub Pages URL (below)
   to **Site URL** / **Redirect URLs** so the magic link returns to the app.

### 2. Put your keys in the app
Open [`index.html`](index.html), find the **CONFIG** block near the bottom, and
replace the two placeholders:

```js
const SUPABASE_URL      = "__SUPABASE_URL__";       // Settings → API → Project URL
const SUPABASE_ANON_KEY = "__SUPABASE_ANON_KEY__";  // Settings → API → anon / publishable key
```

Both are **safe to ship in the client** — Row Level Security gates every task row
to the signed-in owner. The **service_role key never goes here.**

### 3. Deploy on GitHub Pages
1. Push this repo to `blake27w/command-center` (already done if Claude created it).
2. **Settings → Pages →** Source: **Deploy from a branch**, Branch: **`main`** /
   **`/ (root)`** → Save. Wait for the green check; note the URL
   (`https://blake27w.github.io/command-center/`).
3. Open the URL, sign in (below), then **Add to Home Screen** on the iPhone. A
   web manifest + app icon make it install as a real standalone app (custom icon,
   no Safari chrome), and a service worker (`sw.js`) makes it open instantly and
   load its shell even on a flaky/offline connection.
4. **Updates still ship with no reinstall.** The service worker is *network-first*
   for the app itself: when online you always get the freshest deploy, so a
   `git push` lands on the next open. The cache is only an offline fallback — it
   never pins you to a stale build. (Bump `VERSION` in `sw.js` if you ever want to
   force-invalidate all caches.)

### 4. Wire the daily agent secrets
You need the owner's Supabase user id first: sign in to the app once (step below),
then in Supabase go to **Authentication → Users** and copy your user's **UID**.

In GitHub: **Settings → Secrets and variables → Actions → New repository secret**,
add all four:

| Secret | Value | Where it lives |
|---|---|---|
| `ANTHROPIC_API_KEY` | your Claude API key | GitHub secret only |
| `SUPABASE_URL` | same Project URL as the app | GitHub secret only |
| `SUPABASE_SERVICE_KEY` | **service_role** key (Settings → API) | **GitHub secret only — never in the client, never committed** |
| `OWNER_USER_ID` | your auth user UID | GitHub secret only |

> Optional: add a repo secret/variable `AGENT_MODEL = claude-haiku-4-5-20251001`
> to run the agent cheaper. Default is `claude-sonnet-5-6`.

---

## How to use it

### Sign in
Open the Pages URL → enter your email → **Send magic link** → click the link in
your inbox. The session **persists per device**, so you sign in once on the phone
and once on the Mac. Do this on both.

### The four views
- **Today** — what you have committed to (the ★ on any task pulls it here),
  anything overdue, and what got finished this week.
- **Board** — every open task grouped by venture. Pick a venture chip to narrow
  it, and that venture's **standing note** appears at the top for editing.
- **Inbox** — the agent's `suggested` tasks. **Accept** moves one into your real
  list, **Accept + Today** also commits it, **Dismiss** deletes it. Select
  several to triage in one go. Suggested tasks appear **only** here until
  accepted.
- **Pulse** — one row per venture: open count, finished this week, when it was
  last touched (Moving / Steady / Stalling), its scoreboard **targets**, and a
  **Run agent** button that queues a job for the worker. Targets are edited
  right there: **−/+** moves the current number, tapping the label opens the
  editor (label, current, goal, unit, date, retire), and **+ target** adds one.
  Every move lands in the activity feed.

Tap a task to open it: title, venture, priority, status, due, note, the contact
it is about, subtasks and a comment thread. The venture chips filter every view,
and the search icon searches across all of them. The **quick-add bar** is pinned
to the bottom: pick a venture, type, **Add**. Its tool row opens **Recurring**,
**People**, **Agent** (per-venture on/off, cap, focus, add a venture),
**Data** (import / export) and **Accounts**.

**Recurring** and **People** are edited right there: add, change, pause or delete.
A recurring task repeats daily, weekly on a day, or monthly on day 1 to 28, and
lands on the board the morning it is due.

### Accounts
Bottom bar → **Accounts**. One row per login across every service — GitHub,
Supabase, Vercel, Railway, Resend, Stripe, eBay, domains, API keys — grouped by
service, with the venture it belongs to, who holds it, plan and monthly cost,
renewal date, status, and **where the secret lives** (a pointer such as
"1Password › Vantyx" or "Vercel env"). The venture chips filter it; rows with no
venture are **shared** infrastructure and visible to workspace owners only. The
strip at the top totals active accounts, recorded monthly spend, and renewals
due within 30 days.

It never holds the secret itself. Both the app and a database trigger refuse any
field that looks like a key, token, JWT or private key, so a paste into the
wrong box fails loudly instead of landing in a table every venture member can
read.

**It acts, too.** Every agent run (and the worker's recurrence sweep) turns two
states into tasks on the board, once per account per date: a **renewal within
14 days** becomes "Renew *service* — *label*" due that day, and **status
to-cancel** becomes "Cancel *service* — *label*" at high priority. The task
carries the plan, cost, card and console link in its note and links back to
the account from its sheet. Shared accounts raise shared tasks, which show up
in a **Shared / infrastructure** group on the Board for workspace owners. When
you renew, update the date in Accounts and the next one is raised when due.

Migration 008 seeds the accounts the repos already reveal: service, label,
venture, holder and console URL only. Logins, plans, costs, renewals and
where-the-secret-lives are filled in from the app and live only in the
database — this repo is public, and a map to the credentials is itself
sensitive.

### Add from Claude (paste-import)
Bottom bar → **Data** → paste a JSON array:

```json
[{"project_id":"tcb","title":"Call the RNDC rep about Q3 placement","priority":"high","note":""}]
```

Each item needs `project_id` and `title` (`priority`/`note` optional). They import
as active to-dos (`source = claude`). Valid `project_id`s:
`alpha, vantyx, land, tcb, edge, pool, scout, rackpay, mdvalve, magnolia, cue, crypto, lean, van`.

### Export backup
Bottom bar → **Data** → **Download backup** saves a JSON snapshot of every
venture, task, note, contact, target and recurrence you can see. Supabase is the
source of truth; this is just peace of mind.

---

## The daily agent

`.github/workflows/agent.yml` runs `agent/run.js` once a day at **11:00 UTC
(~6:00 AM Central)**. For each venture it reads your existing open/suggested
titles, asks Claude for up to a few good next tasks, drops near-duplicates, and
inserts the survivors as `suggested` — which surface in your **Inbox**.

**Which ventures, and what brief.** The agent walks the `projects` table, so a
venture created from the app is worked the next morning. For each one it reads
the **focus** (the brief that says what a good next task looks like) from
`venture_settings.focus` if you have set one in the app's **Agent → Focus**
sheet, otherwise from `agent/profiles.js`. A venture with neither is skipped
with a message. Blank the app focus to fall back to the git text.

**What else it sees.** Alongside the focus, each proposal gets the venture's
standing **note**, its active **targets** with days left, the **people** on
it, and the titles **finished in the last 14 days**, plus the open and
suggested titles it must not duplicate. So keeping the note current and the
targets honest is how you steer the agent without touching git.

Each venture's daily cap is its `maxTasks` in `agent/profiles.js`, weighted by
what's actually moving: **Pool Room Pro 4**, **Vantyx 4**, **Rack Pay 3**,
**Alpha Radar 3**, **M&D Valve 3**, **The Cue Registry 3**, and 2 each for Edge Tracker, Scout,
Landscape, Three Chord Bourbon, and Magnolia Shed, and 1 each
for Crypto Dashboard, Lean Athlete Blueprint, and Van Build — 33/day at the ceiling, well
under it in practice. The per-venture cap is editable in the app
(`venture_settings`); the number in `profiles.js` is only the fallback. If the Inbox
starts feeling like noise, lower the caps before you lower the standards.

**Run it on demand:** GitHub → **Actions → daily-task-agent → Run workflow**.
Watch suggestions land in the Inbox within ~2s of the job finishing.

**If it stops, the app says so.** Every full run stamps a `daily-agent` row in
`devices`. Today and Inbox show a notice when that stamp is over 30 hours old or
the last run failed. Each run also re-enables its own workflow, because GitHub
disables schedules in public repos after 60 days without activity.

---

## Verifying it works
- [ ] Schema applied; fourteen projects seeded; Realtime on `tasks`.
- [ ] App signs in via magic link; session persists on each device.
- [ ] A change on the phone appears on the Mac within ~2s, no refresh.
- [ ] Focus / By project / All open / Inbox all work; suggested tasks only show
      in Inbox until accepted.
- [ ] **Add from Claude** inserts rows.
- [ ] A manual agent run (`workflow_dispatch`) populates the Inbox.
- [ ] `git grep` for the service key finds nothing — it lives only in GitHub
      secrets: `git grep -i service_role` returns no client/committed hits.

---

## Where each secret lives (at a glance)
| Value | Client (`index.html`) | GitHub Actions secret |
|---|:---:|:---:|
| `SUPABASE_URL` | ✅ | ✅ |
| `SUPABASE_ANON_KEY` (publishable) | ✅ | — |
| `SUPABASE_SERVICE_KEY` (service_role) | ❌ never | ✅ |
| `ANTHROPIC_API_KEY` | ❌ never | ✅ |
| `OWNER_USER_ID` | — | ✅ |

---

## Adding a venture
**From the app** (after migrations 005 and 007): bottom bar →
**Agent** → **Add a venture**. Name, short id, color, daily cap, optional focus.
It appears as a chip immediately and the agent works it on its next run once it
has a focus from either the app or `agent/profiles.js`.

**From SQL**, the same thing is one call. In the Supabase SQL editor:

```sql
select add_venture('fieldbook', 'FieldBook', '#3E6B5A', 3, null, 'What a good next task looks like…');
--                  id          name        color      cap  sort  focus (optional)
```

That upserts the `projects` row, grants every current workspace owner
membership of it (so it shows up in your app immediately and never leaks to a
venture-scoped partner), and seeds `venture_settings`. Re-running it with the
same id just updates name / color / cap. A plain `insert into projects …` is
also safe now: a trigger does the membership and settings for any insert path.

Then, in git, optionally:
1. `agent/profiles.js` — a profile (`id` matching the slug, `name`,
   `signalAware: false`, `maxTasks`, `focus`) gives the venture a versioned
   brief you can see change over time. Not required if you set the focus in
   the app.
2. `schema.sql` seed block and this README (venture list, valid `project_id`s),
   so a fresh database matches.

Optional: a label in the `SHORT` map in `index.html` (it
falls back to the first word of the name), a row in `targets` for the
scoreboard, and any recurrences — see `migrations/004_seed_content.sql` for
the shape of both.

## Phase 2 (not built — out of scope here)
Direct in-chat task writes via an always-on endpoint; Alpha Radar
**signal-aware** mode once a live signal feed writes into Supabase; push
notifications. Every profile keeps `signalAware: false` until then.
