// Sales totals parity per channel (24 Dec 2026, item B6). "15th dec sales" said ₹1.85 Cr in the fast lane (snapshot, no Nykaa /
// Scapia) and ₹1.86 Cr elsewhere. Now: one channel list (lib/channels.js), every channel in the data counts, and the daily grid
// = the Sales page for every channel for 3 days + 1 month; the same question gives the same number and source on either path.
// Offline: grid rows = scripts/fixtures/sales-grid-nov-dec-2026.json (built once, read-only, scripts/build-grid-fixture.mjs);
// page files = the committed public/*.json at PAGE_REV (24 Dec 00:33 UTC).
//   node scripts/test-grid-parity.mjs
import { readFileSync } from 'fs';
import { execFileSync } from 'child_process';
const { buildGrid, byScope, sumRange } = await import('../lib/salesGrid.js');
const { scopeOfDataKey, dailyChannelKeys, CHANNEL_IDS, channelLabel } = await import('../lib/channels.js');
const { gridAnswer } = await import('../lib/salesTotals.js');
const { fastAnswer } = await import('../lib/fastLane.js');
const { buildSnapshot } = await import('../lib/snapshot.js');
const { readFiles } = await import('./build-navai-snapshot.mjs');

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const PAGE_REV = '9e21a951';
const fx = JSON.parse(readFileSync(new URL('./fixtures/sales-grid-nov-dec-2026.json', import.meta.url), 'utf8'));
const grid = buildGrid(fx.rows, { end: fx.end, builtAt: fx.builtAt });
const git = f => JSON.parse(execFileSync('git', ['show', `${PAGE_REV}:public/${f}`], { maxBuffer: 1e9 }).toString());
const nov = git('sales-data-lastmonth.json'), dec = git('sales-data.json');
const near = (a, b) => Math.abs(a - b) < 1.5;   // rupee rounding of the page's own sums

// 1. grid = Sales page, per channel: Nov 2026 (month) + 1, 10, 15 Dec (days)
{
  const g = new Map(byScope(grid, '2026-11-01', '2026-11-30').map(([s, a]) => [s, a[0]]));
  for (const [k, c] of Object.entries(nov.chMap)) ok(near(c.rev, g.get(scopeOfDataKey(k)) || 0), `Nov ${k}: page ${c.rev} vs grid ${g.get(scopeOfDataKey(k))}`);
  ok(near(Object.values(nov.chMap).reduce((a, c) => a + c.rev, 0), sumRange(grid, 'all', '2026-11-01', '2026-11-30').rev), 'Nov all channels');
  for (const day of ['2026-12-01', '2026-12-10', '2026-12-15']) {
    const row = dec.dailyArr.find(d => d.date === day);
    for (const k of dailyChannelKeys(row)) ok(near(Number(row[k]) || 0, sumRange(grid, scopeOfDataKey(k), day, day).rev), `${day} ${k}`);
    ok(near(dailyChannelKeys(row).reduce((a, k) => a + (Number(row[k]) || 0), 0), sumRange(grid, 'all', day, day).rev), `${day} all channels`);
  }
  ok(['nykaa', 'scapia'].every(c => CHANNEL_IDS.includes(c)), 'Nykaa + Scapia are named channels');
  ok(Object.keys(nov.chMap).every(k => CHANNEL_IDS.includes(scopeOfDataKey(k))), 'every channel the page has is in the channel list');
}
// 2. the phone chat "15th dec sales": same number, same source, same channel table on the snapshot path and the grid path
{
  const snap = buildSnapshot(readFiles({ rev: PAGE_REV }), { builtAt: '2026-12-24T01:00:00Z' });
  const now = new Date('2026-12-24T01:00:00Z');
  const a = fastAnswer(snap, '15th dec sales', { now });
  const b = gridAnswer({ metric: 'gross_revenue', scope: 'all', range: { start: '2026-12-15', end: '2026-12-15' }, grid });
  const head = t => (t || '').split('\n')[0];
  ok(a.ok && /^\*\*₹1\.86 Cr\*\*/.test(head(a.text)), `snapshot path: ₹1.86 Cr (${head(a.text)})`);
  ok(b.ok && /^\*\*₹1\.86 Cr\*\*/.test(head(b.text)), `grid path: ₹1.86 Cr (${head(b.text)})`);
  ok(near(a.value ?? snap.entries?.['gross_revenue|all|2026-12-15..2026-12-15']?.v ?? 0, b.value), 'same rupee value on both paths');
  const tbl = t => (t || '').split('\n').filter(l => /^\| (?!Channel|---)/.test(l)).join('\n');
  ok(/\| Nykaa \|/.test(a.text) && tbl(a.text) === tbl(b.text), `same channel table on both paths, Nykaa included\n${tbl(a.text)}\n---\n${tbl(b.text)}`);
  ok(/4 more/.test(a.text) && /4 more/.test(b.text), 'both: top 10 + "4 more" (Scapia, Firstcry, CRED, International)');
  const src = t => (/Source: ([^·]+)·/.exec(t) || [])[1]?.trim();
  ok(src(a.text) === 'Overview / Sales' && src(b.text) === 'Overview / Sales', `same source label (${src(a.text)} | ${src(b.text)})`);
  for (const [q, scope] of [['nykaa sales on 15 dec', 'nykaa'], ['scapia sales on 10 dec', 'scapia']]) {
    const r = fastAnswer(snap, q, { now });
    const day = q.includes('15') ? '2026-12-15' : '2026-12-10';
    ok(r.ok && near(r.value ?? 0, sumRange(grid, scope, day, day).rev) || (r.ok && r.text.includes(channelLabel(scope))), `"${q}" answered for ${channelLabel(scope)} (${head(r.text || r.reason)})`);
  }
}
// 3. a channel the list does not know yet still counts in "all channels" (never silently dropped again)
{
  const files = readFiles({ rev: PAGE_REV });
  const d = files['pnl-data']?.dailyArr?.find(x => x.date === '2026-12-15');
  if (d) {
    d.Pharmeasy = 100000; d.Pharmeasy_o = 10; d.Pharmeasy_u = 12;
    const snap = buildSnapshot(files, { builtAt: '2026-12-24T01:00:00Z' });
    const r = fastAnswer(snap, '15th dec sales', { now: new Date('2026-12-24T01:00:00Z') });
    ok(/\| Pharmeasy \| ₹1\.00 L \|/.test(r.text || ''), 'an unknown new channel gets its own row and counts in the total');
  } else ok(false, 'sales-data file not found in readFiles');
}

console.log(fails.length ? `test-grid-parity: ${fails.length} FAILED, ${n} passed\n - ${fails.join('\n - ')}` : `test-grid-parity: ${n} checks passed`);
process.exit(fails.length ? 1 : 0);
