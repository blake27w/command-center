// Command Center — daily task agent.
//
// For each venture it asks Claude for a few good next tasks, drops
// near-duplicates, and inserts the survivors as `suggested` for review in the
// Inbox. Also materialises any recurring tasks that have come due.
//
// Runs from two places:
//   * GitHub Actions, once a day  (.github/workflows/agent.yml)
//   * the worker, on demand       (device/daemon.mjs, job kind `agent.run`)
//
// Usage:
//   node run.js                      every enabled venture, plus recurrences
//   node run.js --project pool       just that venture, no recurrences
//   node run.js --recurrences-only   materialise recurrences and stop
//   node run.js --dry-run            propose and print, write nothing
//
// Uses the SERVICE key (bypasses RLS), so every inserted row sets `owner`
// explicitly to OWNER_USER_ID.
//
// Env:
//   ANTHROPIC_API_KEY    — Claude API key
//   SUPABASE_URL         — project URL
//   SUPABASE_SERVICE_KEY — service_role key (NEVER ship to the client)
//   OWNER_USER_ID        — the auth.users id of the workspace owner
//   AGENT_MODEL          — optional; default claude-sonnet-5-6

import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@supabase/supabase-js';
import { profiles } from './profiles.js';
import { spawnDue } from './recurrence.js';
import { spawnAccountTasks } from './accounts.js';

const {
  ANTHROPIC_API_KEY,
  SUPABASE_URL,
  SUPABASE_SERVICE_KEY,
  OWNER_USER_ID,
  AGENT_MODEL,
} = process.env;

const MODEL = AGENT_MODEL || 'claude-sonnet-5-6';

// ---- args ------------------------------------------------------------------
const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const value = (name) => { const i = argv.indexOf(name); return i === -1 ? null : argv[i + 1] ?? null; };

const ONLY_PROJECT     = value('--project');
const RECURRENCES_ONLY = flag('--recurrences-only');
const DRY_RUN          = flag('--dry-run');
// A scoped run is someone pressing "Run now" on one venture; they don't expect
// it to also spawn every recurring task across the workspace.
const DO_RECURRENCES   = !ONLY_PROJECT && !flag('--no-recurrences');

// ---- guard rails -----------------------------------------------------------
for (const [k, v] of Object.entries({
  ANTHROPIC_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_KEY, OWNER_USER_ID,
})) {
  if (!v) { console.error(`Missing required env var: ${k}`); process.exit(1); }
}

const anthropic = new Anthropic({ apiKey: ANTHROPIC_API_KEY });
const supabase  = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
  auth: { persistSession: false },
});

// ---- helpers ---------------------------------------------------------------

function normalize(s) {
  return (s || '').toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();
}

// Cheap token-overlap similarity: true if `candidate` is close enough to
// something that already exists that proposing it again would be noise.
function isDuplicate(candidate, existingTitles) {
  const c = normalize(candidate);
  if (!c) return true;
  const cWords = new Set(c.split(' ').filter(Boolean));
  for (const t of existingTitles) {
    const e = normalize(t);
    if (!e) continue;
    if (e === c) return true;
    if (e.includes(c) || c.includes(e)) return true;
    const eWords = new Set(e.split(' ').filter(Boolean));
    const inter = [...cWords].filter((w) => eWords.has(w)).length;
    const denom = Math.max(cWords.size, eWords.size) || 1;
    if (inter / denom >= 0.6) return true;
  }
  return false;
}

// Per-venture agent settings, editable from the app without a deploy:
// on/off, the daily cap, and (since migration 007) an optional `focus` brief
// that overrides the one in profiles.js when it is non-empty. profiles.js
// stays the versioned default — blank the focus in the app and the agent is
// back on the git text.
async function loadSettings() {
  const { data, error } = await supabase.from('venture_settings').select('*');

  if (error) {
    console.error(`  ! venture_settings unreadable (${error.message}) — falling back to profiles.js`);
    return {};
  }
  return Object.fromEntries((data || []).map((r) => [r.project_id, r]));
}

// The ventures to work: every row in `projects`, each paired with its brief.
//
// Order of precedence for the brief: venture_settings.focus (typed in the
// app) → profiles.js → none, in which case the venture is skipped with a
// message rather than fed to the model with no context. Walking the table
// instead of profiles.js is what lets a venture created from the app get
// proposals the next morning without a deploy. If the table is unreadable
// the agent falls back to profiles.js alone, as it always did.
async function loadVentures(settings) {
  const byId = Object.fromEntries(profiles.map((p) => [p.id, p]));
  const { data, error } = await supabase.from('projects').select('id, name').order('sort');

  if (error || !data) {
    console.error(`  ! projects unreadable (${error?.message || 'no rows'}) — using profiles.js alone`);
    return profiles.map((p) => ({ ...p, focusSource: 'git' }));
  }

  const out = [];
  for (const row of data) {
    const profile  = byId[row.id];
    const appFocus = (settings[row.id]?.focus || '').trim();
    const focus    = appFocus || profile?.focus || '';
    if (!focus) {
      console.log(`  ${row.name}: no focus in the app or profiles.js — skipped. Add one in Agent → Focus.`);
      continue;
    }
    out.push({
      id:          row.id,
      name:        row.name,
      maxTasks:    profile?.maxTasks ?? 3,
      focus,
      focusSource: appFocus ? 'app' : 'git',
    });
  }
  return out;
}

// What else the model should know about a venture before it proposes:
// the standing note (what a partner needs to know before touching it), the
// scoreboard targets (the number the venture is actually chasing), the people
// attached to it, and what was finished in the last two weeks (momentum, and
// a second guard against re-proposing done work). Each read fails soft: a
// table that is not there yet just contributes nothing.
async function contextFor(projectId) {
  const since = new Date(Date.now() - 14 * 86400000).toISOString();
  const [note, targets, contacts, done] = await Promise.all([
    supabase.from('venture_notes').select('body').eq('project_id', projectId).maybeSingle(),
    supabase.from('targets').select('label, current, goal, unit, due').eq('project_id', projectId).eq('active', true).order('sort'),
    supabase.from('contacts').select('name, role, org').eq('project_id', projectId),
    supabase.from('tasks').select('title, updated_at').eq('project_id', projectId).eq('status', 'done').gte('updated_at', since).order('updated_at', { ascending: false }).limit(12),
  ]);
  return {
    note:     (note.data?.body || '').trim(),
    targets:  targets.data || [],
    contacts: contacts.data || [],
    done:     (done.data || []).map((t) => t.title),
  };
}

// Existing open/suggested titles for one venture.
//
// Deliberately NOT filtered by owner. Visibility is per-venture now, so a
// partner's tasks are part of the same board — filtering by owner would hide
// them from the agent and it would cheerfully re-propose work someone else is
// already doing.
async function existingTitlesFor(projectId) {
  const { data, error } = await supabase
    .from('tasks')
    .select('title')
    .eq('project_id', projectId)
    .in('status', ['todo', 'doing', 'suggested']);

  if (error) { console.error(`  ! failed to read existing tasks: ${error.message}`); return []; }
  return (data || []).map((r) => r.title);
}

// Leave a heartbeat the app can read. The agent has died silently twice (an
// empty credit balance, then GitHub disabling the schedule), and both times the
// app kept saying "Inbox zero". It is a row in `devices`, which signed-in
// members can already read, so this needs no migration. Whole-workspace runs
// only: "Run agent" on one venture says nothing about the daily schedule.
const HEALTH_ID = 'daily-agent';
async function reportHealth({ status, inserted = 0, errored = 0, ventures = 0, reason = '' }) {
  if (DRY_RUN || ONLY_PROJECT || RECURRENCES_ONLY) return;
  try {
    const { data: prev } = await supabase.from('devices').select('meta').eq('id', HEALTH_ID).maybeSingle();
    const now = new Date().toISOString();
    const { error } = await supabase.from('devices').upsert({
      id: HEALTH_ID, label: 'Daily agent', last_seen: now,
      meta: { status, inserted, errored, ventures, reason,
              last_ok: status === 'failed' ? prev?.meta?.last_ok ?? null : now },
    });
    if (error) console.error(`  ! could not record agent health: ${error.message}`);
  } catch (e) {
    console.error(`  ! could not record agent health: ${e.message}`);
  }
}

// `devices` is readable by every member, so store a category, never raw errors.
function failureReason(text) {
  if (/credit balance/i.test(text)) return 'credits';
  if (/api[_ ]?key|authentication|401/i.test(text)) return 'api_key';
  if (/not_found_error|model:/i.test(text)) return 'model';
  return 'error';
}

// Throws on anything that is not a JSON array. `[]` is a real answer ("nothing
// worth adding"); an unreadable reply is a failure and must count as one.
function parseProposals(raw) {
  if (!raw) throw new Error('model returned no text');
  let text = raw.trim();
  text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const start = text.indexOf('['), end = text.lastIndexOf(']');
  if (start !== -1 && end !== -1 && end > start) text = text.slice(start, end + 1);
  let parsed;
  try { parsed = JSON.parse(text); }
  catch (e) { throw new Error(`could not parse model output: ${e.message}`); }
  if (!Array.isArray(parsed)) throw new Error('model output was not a JSON array');
  return parsed;
}

const VALID_PRIORITY = new Set(['high', 'med', 'low']);

async function proposeFor(profile, cap, existingTitles, ventureCount, ctx = { note: '', targets: [], contacts: [], done: [] }) {
  const sys = `You are the daily planning agent for "${profile.name}", one of ${ventureCount}
ventures run by a solo operator. Propose only genuinely useful NEXT tasks.

Return ONLY a JSON array (no preamble, no markdown fences) of at most ${cap}
objects, each: {"title": string, "priority": "high"|"med"|"low", "note"?: string}.
Return [] if nothing is worth adding today — an empty day is a fine answer and is
preferred over filler. Titles must be concrete and actionable (start with a verb).
Do NOT repropose anything already in the existing-tasks list below (including
near-duplicates / rewordings). Some of those tasks may belong to a partner
rather than the operator; treat them as taken either way.`;

  const today = new Date().toISOString().slice(0, 10);
  const targetLines = ctx.targets.map((t) => {
    const left = t.due ? Math.round((new Date(t.due + 'T00:00:00Z') - new Date(today + 'T00:00:00Z')) / 86400000) : null;
    return `- ${t.label}: ${t.current} / ${t.goal}${t.unit ? ' ' + t.unit : ''}` +
           (t.due ? ` by ${t.due}${left !== null ? ` (${left < 0 ? Math.abs(left) + ' days overdue' : left + ' days left'})` : ''}` : '');
  });

  const user = `VENTURE FOCUS:
${profile.focus}
${ctx.note ? `
STANDING NOTE (written by the operator; current state the focus may not reflect):
${ctx.note}
` : ''}${targetLines.length ? `
TARGETS (the numbers this venture is chasing — prefer tasks that move them):
${targetLines.join('\n')}
` : ''}${ctx.contacts.length ? `
PEOPLE ON THIS VENTURE (name them in a task when it depends on them):
${ctx.contacts.map((c) => `- ${c.name}${c.role ? ` — ${c.role}` : ''}${c.org ? ` (${c.org})` : ''}`).join('\n')}
` : ''}${ctx.done.length ? `
FINISHED IN THE LAST 14 DAYS (do not propose these again; build on them):
${ctx.done.map((t) => `- ${t}`).join('\n')}
` : ''}
EXISTING OPEN/SUGGESTED TASKS (do not duplicate these):
${existingTitles.length ? existingTitles.map((t) => `- ${t}`).join('\n') : '(none yet)'}

Today is ${today}. Propose up to ${cap} task(s) now as a JSON array.`;

  const resp = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 16000,   // a ceiling, not a target: the model's thinking counts against it
    system: sys,
    messages: [{ role: 'user', content: user }],
  });

  if (resp.stop_reason === 'max_tokens') throw new Error('model reply was cut off at max_tokens');
  if (resp.stop_reason === 'refusal')    throw new Error('model declined the request');

  return parseProposals(
    (resp.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n')
  );
}

// ---- main ------------------------------------------------------------------
async function main() {
  if (RECURRENCES_ONLY) {
    console.log('Command Center agent — recurrences only');
    const r = await spawnDue(supabase, { log: (m) => console.log(m) });
    const a = await spawnAccountTasks(supabase, { fallbackOwner: OWNER_USER_ID, log: (m) => console.log(m) });
    console.log(`Done. ${r.created + a.created} created, ${r.skipped + a.skipped} already existed, ${r.checked + a.checked} due.`);
    return;
  }

  const settings = await loadSettings();

  let queue = await loadVentures(settings);
  if (ONLY_PROJECT) {
    queue = queue.filter((p) => p.id === ONLY_PROJECT);
    if (!queue.length) { console.error(`No venture "${ONLY_PROJECT}" with a focus (check projects + venture_settings, or profiles.js)`); process.exit(1); }
  }

  // A venture with no settings row is treated as on — a missing row should
  // mean "not configured yet", never a silently disabled venture.
  const enabled = queue.filter((p) => settings[p.id]?.agent_on !== false);
  const paused  = queue.length - enabled.length;

  console.log(
    `Command Center agent — model=${MODEL} — ${enabled.length} venture(s)` +
    (paused ? `, ${paused} paused` : '') + (DRY_RUN ? ' — DRY RUN' : '')
  );

  let totalInserted = 0;
  let errored = 0;
  const failures = [];

  for (const profile of enabled) {
    const cap = settings[profile.id]?.max_tasks ?? profile.maxTasks ?? 3;
    try {
      const [existing, ctx] = await Promise.all([existingTitlesFor(profile.id), contextFor(profile.id)]);
      const proposals = await proposeFor(profile, cap, existing, queue.length, ctx);

      const rows = [];
      for (const p of proposals) {
        const title = (p && p.title ? String(p.title) : '').trim();
        if (!title) continue;
        if (isDuplicate(title, existing)) continue;
        rows.push({
          owner: OWNER_USER_ID,
          project_id: profile.id,
          title,
          note: p.note ? String(p.note) : '',
          priority: VALID_PRIORITY.has(p.priority) ? p.priority : 'med',
          status: 'suggested',
          source: 'agent',
        });
        existing.push(title);              // block intra-batch duplicates too
        if (rows.length >= cap) break;
      }

      if (!rows.length) { console.log(`  ${profile.name}: nothing proposed`); continue; }

      if (DRY_RUN) {
        console.log(`  ${profile.name}: would add ${rows.length} — ${rows.map((r) => r.title).join(' | ')}`);
        continue;
      }

      const { error } = await supabase.from('tasks').insert(rows);
      if (error) throw new Error(`insert failed — ${error.message}`);

      totalInserted += rows.length;
      console.log(`  ${profile.name} (focus: ${profile.focusSource}): +${rows.length} suggested → ${rows.map((r) => r.title).join(' | ')}`);
    } catch (e) {
      errored++;
      failures.push(`${profile.name}: ${e.message}`);
      console.error(`  ${profile.name}: error — ${e.message}`);
    }
  }

  if (DO_RECURRENCES && !DRY_RUN) {
    console.log('Recurring tasks:');
    try {
      const r = await spawnDue(supabase, { log: (m) => console.log(m) });
      if (!r.checked) console.log('  none due');
    } catch (e) {
      console.error(`  ! ${e.message}`);
    }
    console.log('Account renewals / cancellations:');
    try {
      const r = await spawnAccountTasks(supabase, { fallbackOwner: OWNER_USER_ID, log: (m) => console.log(m) });
      if (!r.checked) console.log('  none due within 14 days');
      else if (!r.created) console.log(`  ${r.skipped} already on the board`);
    } catch (e) {
      console.error(`  ! ${e.message}`);
    }
  }

  console.log(`Done. Inserted ${totalInserted} suggested task(s).`);

  // ---- fail loudly when nothing worked ------------------------------------
  //
  // This exists because of a real incident: the Anthropic credit balance ran
  // out in early July, every venture failed every morning for seven weeks, and
  // the run still exited 0 — so GitHub Actions stayed green, the job row said
  // `done`, and nothing anywhere said a word. It was found by accident.
  //
  // A PARTIAL failure is tolerable and only warns: one venture erroring should
  // not throw away the other seven's suggestions. TOTAL failure is different —
  // it means the agent is dead, and it should look dead.
  const failed = enabled.length > 0 && errored === enabled.length;
  await reportHealth({
    status: failed ? 'failed' : errored ? 'partial' : 'ok',
    inserted: totalInserted, errored, ventures: enabled.length,
    reason: errored ? failureReason(failures.join(' ')) : '',
  });

  if (failed) {
    console.error('');
    console.error(`FAILED: all ${errored} venture(s) errored. Nothing was written.`);
    for (const f of failures.slice(0, 3)) console.error(`  - ${f}`);

    const all = failures.join(' ');
    if (/credit balance/i.test(all)) {
      console.error('');
      console.error('  This is an Anthropic billing problem, not a code problem.');
      console.error('  Top up at console.anthropic.com -> Plans & Billing, then run again.');
    } else if (/api[_ ]?key|authentication|401/i.test(all)) {
      console.error('');
      console.error('  Looks like ANTHROPIC_API_KEY is missing or invalid.');
    }
    process.exit(1);
  }

  if (errored > 0) {
    console.error(`Warning: ${errored} of ${enabled.length} venture(s) errored but others succeeded.`);
  }
}

main().catch(async (e) => {
  console.error('Fatal:', e);
  await reportHealth({ status: 'failed', reason: failureReason(String(e?.message || e)) });
  process.exit(1);
});
