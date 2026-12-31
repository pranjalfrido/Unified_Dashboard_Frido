// Prefetch after each hourly snapshot (item 22, lib/analyst/prefetch.js, NAVAI_PREFETCH): the plan (hourly files, daily page
// reads from 08:00 IST once a day), the runner (sequential, time cap, heap guard, failures kept), and — the point of it — every
// page read the analyst makes for its default questions is exactly one of the prefetched reads (same endpoint + params).
// Offline; nothing is fetched. Plus the snapshot hook and server wiring.
//   node scripts/test-prefetch.mjs
import fs from 'node:fs';
import { prefetchOn, prefetchPlan, runPrefetch } from '../lib/analyst/prefetch.js';
import { understand } from '../lib/understand/index.js';
import { runAnalyst, _clearAnalystMemo } from '../lib/analyst/engine.js';
import { _clearSeriesCache } from '../lib/analyst/series.js';
import { makeMoreProviders } from '../lib/analyst/moreSeries.js';
import { rowsFor, channelValues } from '../lib/pnlProduct.js';

let n = 0, bad = 0;
const ok = (c, m, x = '') => { n++; if (!c) { bad++; console.log(`FAIL ${m}${x ? ` :: ${String(x).slice(0, 600)}` : ''}`); } };
const today = '2026-12-31', now = new Date('2026-12-31T06:00:00Z');
ok(prefetchOn({}) === false && prefetchOn({ NAVAI_PREFETCH: '1' }) === true, 'NAVAI_PREFETCH off by default');

// plan
const early = prefetchPlan({ today, hourIst: 7 });
ok(!early.daily && early.jobs.map(j => j.id).join() === 'sales_grid,ads_file', 'before 08:00 IST: only the hourly file jobs (no BigQuery-backed reads)', early.jobs.map(j => j.id).join());
const first = prefetchPlan({ today, hourIst: 8 });
ok(first.daily && first.jobs.length === 12 && first.jobs.filter(j => j.kind === 'pnl').map(j => j.start.slice(0, 7)).join() === '2026-06,2026-07,2026-08,2026-09,2026-10,2026-11', 'first build at 08:00: daily set incl. 6 whole P&L months (Jun–Nov)', first.jobs.map(j => j.id).join());
ok(!prefetchPlan({ today, hourIst: 15, lastDailyDay: today }).daily, 'daily set runs once a day');
ok(prefetchPlan({ today: '2027-01-01', hourIst: 9, lastDailyDay: today }).daily, 'and again the next day');
ok(first.jobs.find(j => j.id === 'pnl_d2c_2026-11').end === '2026-11-30' && first.jobs.find(j => j.id === 'pnl_d2c_2026-09').end === '2026-09-30', 'P&L months end on their last day');

// the analyst's default reads ⊆ the prefetched reads
const recorded = [];
const fetch = async (ep, p) => { recorded.push(`${ep}${JSON.stringify(p)}`); if (ep === 'return-analysis') return { kpis: {}, monthlyTable: [], returnReasons: [], categoryTable: [] }; if (ep === 'logistics') return { byCourierDay: [] }; return { tickets: [], dispositions: [] }; };
const getSummary = async (tab, s, e) => { recorded.push(`pnl:${tab}:${s}:${e}`); return { summary: null }; };
const providers = makeMoreProviders({ getSummary, pnlTabs: sc => [{ scope: sc[0] || 'd2c', tab: 'shopify', ok: true }], rowsFor, channelValues, fetch });
process.env.NAVAI_ANALYST_DATA = '1';
for (const q of ['D2C return % trend', 'Bluedart RTO trend week by week', "which courier's RTO % got worse", 'support tickets trend', 'D2C CM2 trend']) {
  _clearAnalystMemo(); _clearSeriesCache();
  await runAnalyst(q, { user: { email: 'a', access: { isAdmin: true } }, reading: understand(q, { now }), today, providers, now: now.getTime() });
}
delete process.env.NAVAI_ANALYST_DATA;
const planned = new Set(first.jobs.map(j => (j.kind === 'endpoint' ? `${j.endpoint}${JSON.stringify(j.params)}` : j.kind === 'pnl' ? `pnl:${j.tab}:${j.start}:${j.end}` : j.id)));
const missing = [...new Set(recorded)].filter(r => !planned.has(r));
ok(recorded.length >= 9 && missing.length === 0, `every default analyst read is prefetched (${new Set(recorded).size} reads)`, missing.join(' | '));

// runner
{
  const calls = [];
  const plan = prefetchPlan({ today, hourIst: 9 });
  const r = await runPrefetch(plan, { grid: async () => calls.push('grid'), fetchEndpoint: async ep => { calls.push(ep); if (ep === 'logistics') throw new Error('boom'); }, pnl: async () => calls.push('pnl') });
  ok(r.done.length === 10 && r.failed.length === 2 && r.failed.every(f => /^logistics_/.test(f)) && calls[0] === 'grid', 'runner: one job at a time, failures kept, the rest still run', JSON.stringify(r));
  let t = 0;
  const r2 = await runPrefetch(plan, { grid: async () => {}, fetchEndpoint: async () => {}, pnl: async () => {}, now: () => (t += 70000), capMs: 200000 });
  ok(r2.skipped.some(s => /time cap/.test(s)) && r2.done.length < 12, 'runner: total time cap', JSON.stringify(r2));
  const r3 = await runPrefetch(plan, { grid: async () => {}, fetchEndpoint: async () => {}, pnl: async () => {}, heapMb: () => 2000 });
  ok(r3.done.length === 0 && r3.skipped.length === 12, 'runner: heap guard skips everything when memory is high');
  const r4 = await runPrefetch(plan, { grid: () => null, fetchEndpoint: async () => {}, pnl: async () => {} });
  ok(r4.skipped.includes('sales_grid: no runner'), 'runner: grid off (NAVAI_GRID=0) is skipped');
  const r5 = await runPrefetch({ jobs: [{ id: 'slow', kind: 'grid' }] }, { grid: () => new Promise(() => {}), jobMs: 20 });
  ok(r5.failed[0] === 'slow: timeout', 'runner: a stuck job times out');
}
// hook + wiring
const snap = fs.readFileSync(new URL('../lib/snapshotLive.js', import.meta.url), 'utf8');
ok(/if \(usable && builtHook && !only\) \{ try \{ Promise\.resolve\(builtHook\(snap\)\)\.catch\(\(\) => \{\}\); \} catch/.test(snap), 'snapshot: hook only after a full usable build, never awaited, never throws');
const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
ok(/if \(prefetchOn\(\)\) \{/.test(src) && /setBuiltHook\(\(\) => \{ setTimeout\(async \(\) => \{/.test(src) && /if \(running\) return; running = true;/.test(src), 'server: behind the flag, after the build, one run at a time');
ok(!/setSeriesCache|_seriesCacheKeys|memo\.set/.test(src.slice(src.indexOf('if (prefetchOn()) {'), src.indexOf('if (prefetchOn()) {') + 1600)), 'server: prefetch never writes the per-person series / answer caches');
console.log(`test-prefetch: ${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
