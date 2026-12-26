// Item F1 (25 Dec 2026): when the Sales / P&L file is past its limit (pnl-data late on the dashboard), single-day and range sales
// come from the daily sales grid in the fast lane, with "data as of", instead of the agent — whose "kal ki sales" on 24 Dec
// left out EBO / Flipkart / Myntra and wrongly said they had not posted. A stale file is never used to say "not posted".
// Golden: pinned page files of 24 Dec 00:33 UTC (9e21a951; pnl-data stamped 00:27 UTC, 23 Dec without Amazon etc.), asked at
// 16:30 IST (10.5 h later) with a grid built at 16:00 IST where every channel has posted 23 Dec. Offline, no BigQuery.
//   node scripts/test-stale-sales.mjs
import { readFileSync } from 'fs';
const { fastAnswer } = await import('../lib/fastLane.js');
const { buildSnapshot } = await import('../lib/snapshot.js');
const { readFiles } = await import('./build-navai-snapshot.mjs');
const { buildGrid } = await import('../lib/salesGrid.js');

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const head = t => (t || '').split('\n').slice(0, 4).join(' | ');

const built = new Date('2026-12-24T01:00:00Z');
const snap = buildSnapshot(readFiles({ rev: '9e21a951' }), { builtAt: built.toISOString() });
const late = new Date('2026-12-24T11:00:00Z');   // 16:30 IST: pnl-data is ~10.5 h old (limit 3 h)

// the grid at 16:00 IST: every channel posted 23 Dec (late channels copied from their latest day; Amazon at its usual level)
const fx = JSON.parse(readFileSync(new URL('./fixtures/sales-grid-nov-dec-2026.json', import.meta.url), 'utf8'));
const last = {};
for (const r of fx.rows) { const k = `${r.Channel}|${r.SubChannel}`; if (r.date < '2026-12-23' && (!last[k] || r.date > last[k].date)) last[k] = r; }
const rows = fx.rows.filter(r => r.date !== '2026-12-23');
for (const r of Object.values(last)) rows.push({ ...r, date: '2026-12-23', ...(r.Channel === 'Amazon' && r.SubChannel === 'Amazon Seller Central' ? { rev: 3500000, exc_rev: 2966000 } : {}) });
const grid = buildGrid(rows, { end: '2026-12-23', builtAt: '2026-12-24T10:30:00Z' });

// 1. without the grid in hand: the lane asks for it (lib/fastPath.js loads it), never the agent straight away
{
  const a = fastAnswer(snap, 'kal ki sales', { now: late });
  ok(!a.ok && a.needsGrid && /^stale: pnl-data is 10\.\d h old \(limit 3 h\) \(needs the sales grid\)/.test(a.reason), `stale pnl-data → needsGrid (${a.reason})`);
}
// 2. golden "kal ki sales" from the grid: every channel, data as of, no false "not posted"
{
  const a = fastAnswer(snap, 'kal ki sales', { now: late, grid, compareGrid: grid });
  ok(a.ok && a.grid && /stale: pnl-data/.test(a.staleFallback || ''), `answered from the grid (${a.reason || a.staleFallback})`);
  ok(/· all channels · 23 Dec 2026/.test(a.text || ''), `yesterday = 23 Dec, all channels (${head(a.text)})`);
  for (const ch of ['EBO', 'Flipkart', 'Myntra', 'Amazon']) ok(new RegExp(`^\\| ${ch} \\| ₹`, 'm').test(a.text || ''), `${ch} row present`);
  ok(/Source: Overview \/ Sales · data to 23 Dec 2026 · data as of 24 Dec[^.]*16:00/.test(a.text || ''), `states data as of the grid time (${(a.text || '').split('\n').filter(l => l.startsWith('Source')).join('')})`);
  const note = (a.text || '').split('\n').find(l => /posted/i.test(l) && !/post the latest 2–3 days late/.test(l)) || '';
  ok(!/Amazon|EBO|Flipkart|Myntra/.test(note), `no not-posted claim for channels that posted (Amazon, EBO, Flipkart, Myntra) (${note})`);
  const g = fastAnswer(snap, 'gross revenue yesterday', { now: late, grid });
  ok(g.ok && g.grid && g.text === a.text.replace(/^(.*)$/m, '$1'), 'English wording: the same answer');
}
// 3. the stale snapshot (23 Dec without Amazon, Offline, Blinkit…) is never read as "not posted": the grid decides
{
  const holey = buildGrid(rows.filter(r => !(r.date === '2026-12-23' && r.Channel === 'Blinkit')), { end: '2026-12-23', builtAt: '2026-12-24T10:30:00Z' });
  const a = fastAnswer(snap, 'kal ki sales', { now: late, grid: holey });
  ok(a.ok && /Not posted yet for 23 Dec 2026: Blinkit/.test(a.text) && !/Amazon \(usually|Offline \(usually/.test(a.text.split('\n').find(l => /posted/.test(l)) || ''), `only the channel missing in the grid is named (${head(a.text)})`);
}
// 4. other single-day and range questions on a stale file
{
  const d = fastAnswer(snap, 'D2C revenue yesterday', { now: late, grid });
  ok(d.ok && d.grid && /· D2C · 23 Dec 2026/.test(d.text) && /data as of/.test(d.text), `D2C yesterday from the grid (${head(d.text || d.reason)})`);
  const m = fastAnswer(snap, 'gross revenue this month', { now: late, grid });
  ok(m.ok && m.grid && /1–23 Dec 2026/.test(m.text), `this month (MTD) from the grid (${head(m.text || m.reason)})`);
  const amz = fastAnswer(snap, 'amazon sales 15th dec', { now: late, grid });
  ok(amz.ok && amz.grid && /Amazon · 15 Dec 2026/.test(amz.text), `a channel on an older day (${head(amz.text || amz.reason)})`);
  const net = fastAnswer(snap, 'net revenue this month', { now: late, grid });
  ok(!net.ok && /stale: pnl-data/.test(net.reason), `net revenue is not in the grid: still declined with the stale reason (${net.reason})`);
  const today = fastAnswer(snap, 'sales today', { now: late, grid });
  ok(!today.ok, `today is not in the grid: declined (${today.reason})`);
}
// 5. a fresh file still answers from the snapshot (no grid, no fallback)
{
  const a = fastAnswer(snap, 'kal ki sales', { now: built, grid });
  ok(a.ok && !a.grid && !a.staleFallback && /Not posted yet for 23 Dec 2026: Amazon/.test(a.text), 'fresh pnl-data: snapshot path, B9 note unchanged');
}

// 6. end to end through the lane (lib/fastPath.js): a stale file loads the grid and answers; no grid ready → declined, not wrong
{
  const { tryFastLane, _setSnapshotForTest } = await import('../lib/fastPath.js');
  const { _setGridForTest } = await import('../lib/salesGrid.js');
  _setSnapshotForTest(snap); process.env.NAVAI_FAST = '1';
  const admin = { access: { isAdmin: true, tabs: [] } };
  _setGridForTest(grid);
  const r = await tryFastLane({ text: 'kal ki sales', user: admin, now: late });
  ok(r?.text && r.meta?.source === 'sales-grid' && /\| Flipkart \| ₹/.test(r.text), `lane answers kal ki sales from the grid (${r?.declined || r?.meta?.source})`);
  _setGridForTest(null);
  const r2 = await tryFastLane({ text: 'kal ki sales', user: admin, now: late });
  ok(r2?.declined && /stale: pnl-data/.test(r2.declined), `no grid → declined with the stale reason (${r2?.declined})`);
}

console.log(`stale sales (item F1): ${n} checks passed${fails.length ? `, ${fails.length} FAILED:\n  FAIL ${fails.join('\n  FAIL ')}` : ''}`);
process.exit(fails.length ? 1 : 0);
