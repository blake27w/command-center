// Command Center — tasks raised by the accounts registry.
//
// Shared by agent/run.js (GitHub Actions, daily) and device/daemon.mjs (the
// worker, on its recurrence sweep), the same way recurrence.js is. Takes a
// Supabase client with the service key.
//
// Two account states become tasks:
//   renews_on within `horizonDays`   → "Renew <service> — <label>", due that day
//   status = 'to-cancel'             → "Cancel <service> — <label>", high priority
//
// Idempotent: the unique index on (account_id, account_for) from migration 009
// rejects a second task for the same account + date, so re-running is safe and
// a missed week produces one task, not one per day.

const ymd = (d) => d.toISOString().slice(0, 10);

function describe(a) {
  const bits = [];
  if (a.plan) bits.push(a.plan);
  if (Number(a.cost_monthly) > 0) bits.push(`$${Number(a.cost_monthly)}/mo`);
  if (a.billed_via) bits.push(`billed via ${a.billed_via}`);
  if (a.holder) bits.push(`held by ${a.holder}`);
  if (a.login) bits.push(`login ${a.login}`);
  if (a.url) bits.push(a.url);
  return bits.join(' · ');
}

export async function spawnAccountTasks(sb, {
  today = ymd(new Date()),
  horizonDays = 14,
  fallbackOwner = null,
  log = () => {},
} = {}) {
  const { data: accounts, error } = await sb
    .from('accounts')
    .select('*')
    .neq('status', 'cancelled');

  // The table only exists from migration 008; before that, this is a no-op.
  if (error) {
    if (/accounts/.test(error.message) && /relation|schema cache|does not exist/.test(error.message)) {
      log('  accounts: table not present yet (migration 008) — skipped');
      return { checked: 0, created: 0, skipped: 0 };
    }
    throw new Error(`could not read accounts: ${error.message}`);
  }

  const horizon = new Date(today + 'T00:00:00Z');
  horizon.setUTCDate(horizon.getUTCDate() + horizonDays);
  const limit = ymd(horizon);

  const wanted = [];
  for (const a of accounts || []) {
    const owner = a.created_by || fallbackOwner;
    if (!owner) { log(`  ! ${a.service} — ${a.label}: no owner to stamp the task with — skipped`); continue; }
    const head = `${a.service} — ${a.label}`;

    if (a.status === 'to-cancel') {
      wanted.push({
        account: a, owner, account_for: 'cancel', priority: 'high',
        title: `Cancel ${head}`,
        due: a.renews_on && a.renews_on >= today ? a.renews_on : null,
        note: ['Marked to-cancel in Accounts.', describe(a), a.note].filter(Boolean).join('\n'),
      });
    } else if (a.renews_on && a.renews_on <= limit) {
      wanted.push({
        account: a, owner, account_for: a.renews_on, priority: a.renews_on < today ? 'high' : 'med',
        title: `Renew ${head}`,
        due: a.renews_on,
        note: [a.renews_on < today ? 'Renewal date has passed — confirm it renewed, then update the date in Accounts.'
                                   : 'Renews soon. Confirm the card and plan, then update the date in Accounts.',
               describe(a), a.note].filter(Boolean).join('\n'),
      });
    }
  }

  let created = 0, skipped = 0;
  for (const w of wanted) {
    const a = w.account;
    const { error: insErr } = await sb.from('tasks').insert({
      owner: w.owner,
      project_id: a.project_id,                   // null for shared accounts → owners-only task
      title: w.title,
      note: w.note,
      priority: w.priority,
      status: 'todo',
      source: 'agent',
      due: w.due,
      account_id: a.id,
      account_for: w.account_for,
    });

    if (insErr && insErr.code !== '23505') { log(`  ! ${w.title}: ${insErr.message}`); continue; }
    if (insErr) { skipped++; continue; }           // already raised for this account + date

    created++;
    log(`  + ${a.project_id || 'shared'}: ${w.title}${w.due ? ` (due ${w.due})` : ''}`);
  }

  return { checked: wanted.length, created, skipped };
}
