import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, catchUp, spawnDue } from './recurrence.js';

test('due today spawns today and moves to the next one', () => {
  assert.deepEqual(catchUp('weekly:2', '2026-12-29', '2026-12-29'), { current: '2026-12-29', next: '2027-01-05' });
  assert.deepEqual(catchUp('daily', '2026-12-29', '2026-12-29'), { current: '2026-12-29', next: '2026-12-30' });
});

test('a long outage lands on the latest occurrence, not the oldest', () => {
  assert.deepEqual(catchUp('weekly:2', '2026-09-01', '2026-12-30'), { current: '2026-12-29', next: '2027-01-05' });
  assert.deepEqual(catchUp('monthly:1', '2026-09-01', '2026-12-30'), { current: '2026-12-01', next: '2027-01-01' });
  assert.deepEqual(catchUp('daily', '2024-01-01', '2026-12-30'), { current: '2026-12-30', next: '2026-12-31' });
});

test('an unknown rule throws', () => assert.throws(() => advance('yearly', '2026-01-01')));

test('spawnDue creates one task with the current date; a bad rule does not block the rest', async () => {
  const writes = [];
  const rows = [{ id: 'bad', title: 'Bad', rule: 'yearly', next_due: '2026-09-01' },
                { id: 'r1', title: 'Slate', rule: 'weekly:2', next_due: '2026-09-01', owner: 'u', project_id: 'edge' }];
  const sb = { from: (t) => ({
    select() { return this; }, eq() { return this; }, lte: async () => ({ data: rows }),
    insert: async (v) => { writes.push([t, v]); return {}; },
    update: (v) => ({ eq: async (_c, id) => { writes.push([t, { ...v, id }]); return {}; } }),
  }) };
  const r = await spawnDue(sb, { today: '2026-12-30' });
  assert.deepEqual(r, { checked: 2, created: 1, skipped: 0 });
  const tasks = writes.filter(([t]) => t === 'tasks').map(([, v]) => v);
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].due, '2026-12-29');
  assert.equal(tasks[0].recurrence_for, '2026-12-29');
  assert.deepEqual(writes.at(-1), ['recurrences', { next_due: '2027-01-05', last_spawn: '2026-12-29', id: 'r1' }]);
});
