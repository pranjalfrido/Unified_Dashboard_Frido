// lib/budget.js (D9: 60 s soft, 90 s hard, 4 steps) and lib/progress.js (NDJSON status lines), offline.
import assert from 'node:assert/strict';
import { budgetFrom, withDeadline, TIMED_OUT, partialAnswer } from '../lib/budget.js';
import { startReply, streamWanted, toolLabel } from '../lib/progress.js';
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }; const eq = (a, b, m) => { assert.equal(a, b, m); n++; };

const b = budgetFrom({}, Date.now());
eq(b.soft, 60000); eq(b.hard, 90000); eq(b.steps, 4, 'D9 defaults');
const b2 = budgetFrom({ NAVAI_BUDGET_SOFT_S: '30', NAVAI_BUDGET_HARD_S: '20', NAVAI_STEPS: '6' });
eq(b2.hard, 35000, 'hard is at least soft + 5 s'); eq(b2.steps, 6);
const old = budgetFrom({}, Date.now() - 61000);
ok(old.pastSoft() && !old.pastHard() && !old.rewriteOk() && !old.opusRetryOk(), 'past soft: no rewrite, no Opus retry');
ok(budgetFrom({}, Date.now() - 10000).rewriteOk(), 'early: rewrite allowed');
eq(await withDeadline(new Promise(r => setTimeout(() => r(1), 200)), 20), TIMED_OUT);
eq(await withDeadline(Promise.resolve(7), 50), 7);
eq(await withDeadline(Promise.reject(new Error('x')).catch(() => 'caught'), 50), 'caught');
eq(await withDeadline(Promise.resolve(1), 0), TIMED_OUT, 'no time left');
const p1 = partialAnswer({ lastTable: '| a | b |\n|---|---|\n| 1 | 2 |', missing: ['Reading the Sales page data (7–13 Dec)'], seconds: 90 });
ok(p1.startsWith('**Partial answer** — the 90 s time limit') && p1.includes('| 1 | 2 |') && p1.includes('Not finished: Reading the Sales page data (7–13 Dec).'), p1);
ok(partialAnswer({}).includes('No data came back in time.'), 'never empty');

eq(streamWanted({ stream: true }, { NAVAI_STREAM: '1' }), true);
eq(streamWanted({ stream: true }, {}), false, 'flag off');
eq(streamWanted({}, { NAVAI_STREAM: '1' }), false, 'client did not ask');
const fake = () => { const w = []; return { w, head: null, writableEnded: false, writeHead(s, h) { this.head = [s, h]; }, write(x) { w.push(x); }, end(x) { if (x) w.push(x); this.writableEnded = true; }, on() {} }; };
{
  const res = fake(); const out = startReply(res, { stream: true, heartbeatMs: 1e6 });
  eq(res.head[0], 200); ok(/ndjson/.test(res.head[1]['Content-Type']));
  const done = out.status('Reading Inventory Health'); done(); done();
  out.send(502, { error: 'boom' }); out.send(200, { text: 'late' });
  const ev = res.w.join('').trim().split('\n').map(l => JSON.parse(l));
  eq(ev.length, 3, 'start, done once, error; nothing after the end');
  eq(ev[1].state, 'done'); eq(ev[2].type, 'error'); eq(ev[2].status, 502);
}
{
  const res = fake(); const out = startReply(res, { stream: false });
  out.status('x')(); out.send(200, { text: 'hi' });
  eq(res.head[0], 200); eq(res.w.join(''), JSON.stringify({ text: 'hi' }), 'non-stream: the same JSON body as before');
}
eq(toolLabel('dashboard_api', { endpoint: 'bq', params: { start: '2026-12-14', end: '2026-12-20' } }), 'Reading the Sales page data (14–20 Dec)');
eq(toolLabel('pnl', { channel: 'd2c', month: '2026-11' }), 'Computing the P&L for D2C, Nov 2026');
eq(toolLabel('run_command', { target: 'bigquery' }), 'Running a BigQuery query');
console.log(`test-budget: ${n} checks passed`);
