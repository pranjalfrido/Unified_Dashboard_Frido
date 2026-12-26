// Item C14 for sales (24 Dec 2026): a multi-day sales total gets ONE line vs the previous period from the daily grid —
// "vs 1–23 Nov 2026: ₹x → ₹y (▲ z%, better) · biggest drop: Amazon ▼ ₹a (▼ b%)" — only when the grid is already in memory.
// Grid = scripts/fixtures/sales-grid-nov-dec-2026.json (aggregated, read-only), page files pinned 9e21a951. Offline.
//   node scripts/test-sales-compare.mjs
import { readFileSync } from 'fs';
const { buildGrid, sumRange, byScope } = await import('../lib/salesGrid.js');
const { salesCompareLine } = await import('../lib/salesTotals.js');
const { fastAnswer } = await import('../lib/fastLane.js');
const { buildSnapshot } = await import('../lib/snapshot.js');
const { readFiles } = await import('./build-navai-snapshot.mjs');
const { formatRupees } = await import('../lib/format.js');

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const fx = JSON.parse(readFileSync(new URL('./fixtures/sales-grid-nov-dec-2026.json', import.meta.url), 'utf8'));
const grid = buildGrid(fx.rows, { end: fx.end, builtAt: fx.builtAt });
const snap = buildSnapshot(readFiles({ rev: '9e21a951' }), { builtAt: '2026-12-24T01:00:00Z' });

{
  const l = salesCompareLine({ grid, scope: 'all', start: '2026-12-01', end: '2026-12-15' });
  const cur = sumRange(grid, 'all', '2026-12-01', '2026-12-15').rev, prev = sumRange(grid, 'all', '2026-11-01', '2026-11-15').rev;
  ok(l?.startsWith(`vs 1–15 Nov 2026: ${formatRupees(prev)} → ${formatRupees(cur)} (`), `MTD vs the same days last month, grid sums (${l})`);
  ok(/\((▲|▼) [\d.]+%, (better|worse)\)/.test(l) && (cur > prev ? /▲.*better/ : /▼.*worse/).test(l), 'direction and word match the numbers');
  const a = new Map(byScope(grid, '2026-12-01', '2026-12-15').map(([s, x]) => [s, x[0]])), b = new Map(byScope(grid, '2026-11-01', '2026-11-15').map(([s, x]) => [s, x[0]]));
  const top = [...b.keys()].map(s => [s, (a.get(s) || 0) - b.get(s)]).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]))[0];
  ok(new RegExp(`biggest (drop|rise): \\S`).test(l) && l.includes(formatRupees(Math.abs(top[1]))), `names the channel that moved most in ₹ (${top})`);
  const d = salesCompareLine({ grid, scope: 'd2c', start: '2026-12-01', end: '2026-12-15' });
  ok(d && !/biggest/.test(d), 'one channel: no mover part');
  ok(salesCompareLine({ grid, scope: 'all', start: '2026-12-15', end: '2026-12-15' }) === null, 'a single day: no line');
  ok(salesCompareLine({ grid, scope: 'all', start: '2026-11-01', end: '2026-11-15' }) === null, 'previous period not in the grid → no line');
  ok(salesCompareLine({ grid, scope: 'all', start: '2026-12-01', end: '2026-12-31' }) === null, 'range past the grid → no line');
  const u = salesCompareLine({ grid, metric: 'units', scope: 'amazon', start: '2026-12-01', end: '2026-12-15' });
  ok(u && !/₹/.test(u), `units in counts (${u})`);
}
{
  const now = new Date('2026-12-24T01:00:00Z');
  const a = fastAnswer(snap, 'sales 1 to 15 dec', { now, grid });
  ok(a.ok && /^vs 1–15 Nov 2026: /.test(a.text.split('\n')[1]), `lane answer carries the line under the headline (${a.text?.split('\n')[1]})`);
  const b = fastAnswer(snap, 'D2C sales last month', { now });
  ok(b.ok && !/^vs /m.test(b.text), 'no grid in memory → the snapshot answer without the line (never waits)');
  const c = fastAnswer(snap, 'sales this month', { now, compareGrid: grid });
  ok(c.ok && !/^vs /m.test(c.text), 'this month ends on 23 Dec with channels not posted → no misleading comparison');
  const k = fastAnswer(snap, 'kal ki sales', { now, compareGrid: grid });
  ok(k.ok && !/^vs /m.test(k.text) && /Not posted yet/.test(k.text), 'kal ki sales keeps the not-posted note, no compare');
}

console.log(`test-sales-compare: ${n} passed, ${fails.length} failed`);
for (const f of fails) console.log('  FAIL', f);
process.exit(fails.length ? 1 : 0);
