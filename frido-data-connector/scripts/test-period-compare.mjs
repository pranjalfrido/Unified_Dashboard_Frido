// lib/periodCompare.js (Phase 2 step 3) on the committed Sales data files (public/pnl-data*.json, 19 Dec 2026 copy), offline.
// Checks: totals = the page's daily numbers; effects and contributors add back to the change exactly; weekdays from the
// calendar; a still-syncing day is excluded with the same days compared; routing; coverage.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { captureSalesDaily, periodCompare, planCompare, scopeOf, salesDailyCoverage, _resetSalesDaily } from '../lib/periodCompare.js';
import { resolveDateRange, previousPeriod } from '../lib/dateRange.js';
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }; const eq = (a, b, m) => { assert.equal(a, b, m); n++; };
const here = path.dirname(fileURLToPath(import.meta.url));
const pub = f => path.join(here, '..', '..', 'public', `${f}.json`);
const raws = (text, section) => {
  const lines = text.split('\n'); const i = lines.findIndex(l => l === `== ${section}` || l.startsWith(`== ${section} `) || l.startsWith(`== ${section}(`));
  const out = []; for (let k = i + 2; k < lines.length && lines[k].includes('\t'); k++) out.push(lines[k].split('\t'));
  return out;
};
const raw = c => Number((/\(raw (-?\d+)\)/.exec(c) || [])[1]);

if (!existsSync(pub('pnl-data')) || !existsSync(pub('pnl-data-lastmonth'))) { console.log('test-period-compare: committed data files not found, skipped'); process.exit(0); }
const files = {};
for (const f of ['pnl-data-lastmonth', 'pnl-data']) { files[f] = JSON.parse(readFileSync(pub(f), 'utf8')); captureSalesDaily(f, files[f]); }
const cov = salesDailyCoverage();
ok(cov.start <= '2026-11-01' && cov.end >= '2026-12-07', JSON.stringify(cov));
const pageDaily = new Map([...files['pnl-data-lastmonth'].shopify.daily, ...files['pnl-data'].shopify.daily].map(r => [r.date, r]));
const sumPage = (a, b, k) => [...pageDaily.values()].filter(r => r.date >= a && r.date <= b).reduce((t, r) => t + r[k], 0);

// the plan's 80 s question: 7–13 Dec vs 30 Nov – 6 Dec (spans both files)
{
  const r = periodCompare({ scope: 'd2c', current: { start: '2026-12-07', end: '2026-12-13' }, previous: { start: '2026-11-30', end: '2026-12-06' } }, { today: '2026-12-21' });
  ok(r.ok, r.text);
  const h = raws(r.text, 'headline');
  eq(raw(h[0][1]), Math.round(sumPage('2026-12-07', '2026-12-13', 'rev')), 'current gross = the page\'s daily sum');
  eq(raw(h[0][2]), Math.round(sumPage('2026-11-30', '2026-12-06', 'rev')), 'previous gross across the two files');
  eq(h[1][1], '29,727'); eq(h[2][2], '88,818');
  const d = raw(h[0][3]);
  const eff = raws(r.text, 'why: volume vs price');
  ok(Math.abs(raw(eff[0][1]) + raw(eff[1][1]) - d) <= 1, 'volume + price = change');
  const ao = raws(r.text, 'why: orders vs order value');
  ok(Math.abs(raw(ao[0][1]) + raw(ao[1][1]) - d) <= 1, 'orders + AOV = change');
  const cat = raws(r.text, 'by category');
  ok(Math.abs(cat.reduce((t, c) => t + raw(c[3]), 0) - d) <= cat.length, 'categories add up to the change');
  const sc = raws(r.text, 'by sub-channel');
  ok(Math.abs(sc.reduce((t, c) => t + raw(c[1]), 0) - raw(h[0][1])) <= 2, 'sub-channels add up to D2C');
  const daily = raws(r.text, 'daily');
  eq(daily[0][1], 'Mon 7 Dec'); eq(daily[0][4], 'Mon 30 Nov'); eq(daily[6][1], 'Sun 13 Dec', 'weekdays from the calendar');
  ok(/^\d+\tMon 7 Dec\t₹1\.23 Cr \(raw \d+\)\tabove 1\.5× median day/m.test(r.text), '7 Dec flagged against the median day');
  ok(/FR-OPC-M1\tOrthotics Posture Corrector\t/.test(r.text), 'SKU rows carry the sub-category name');
  ok(/NOTE: returns for the latest 15 days are still arriving/.test(r.text), 'returns provisional');
  // 9,000 before the per-category products and weekend blocks (21 Dec 2026, live 00119 fixes); they add about 1,500
  ok(r.text.length < 11000, `compact: ${r.text.length} chars`);
}
// MyFrido MTD vs same days last month
{
  const r = periodCompare({ scope: 'myfrido', current: { start: '2026-12-01', end: '2026-12-18' }, previous: { start: '2026-11-01', end: '2026-11-18' } }, { today: '2026-12-19' });
  ok(r.ok && /MyFrido \(D2C\) gross revenue/.test(r.text));
  const mf = (a, b) => [...files['pnl-data-lastmonth'].shopify.resolvedDailySKU, ...files['pnl-data'].shopify.resolvedDailySKU].filter(x => x.subChannel === 'myfrido' && x.date >= a && x.date <= b).reduce((t, x) => t + x.gross, 0);
  const h = raws(r.text, 'headline');
  eq(raw(h[0][1]), Math.round(mf('2026-12-01', '2026-12-18'))); eq(raw(h[0][2]), Math.round(mf('2026-11-01', '2026-11-18')));
  ok(!/^orders\t/m.test(r.text), 'no orders for a sub-channel (not in the daily data): units only');
}
// all channels: the channel table adds up
{
  const r = periodCompare({ scope: 'all', current: { start: '2026-12-07', end: '2026-12-13' }, previous: { start: '2026-11-30', end: '2026-12-06' } });
  const h = raws(r.text, 'headline'); const ch = raws(r.text, 'by channel');
  ok(Math.abs(ch.reduce((t, c) => t + raw(c[1]), 0) - raw(h[0][1])) <= ch.length, 'channels add up');
  ok(ch.some(c => c[0] === 'D2C') && ch.some(c => c[0] === 'Amazon'));
}
// not covered / bad input
eq(periodCompare({ scope: 'd2c', current: { start: '2026-10-01', end: '2026-10-07' }, previous: { start: '2026-09-24', end: '2026-09-30' } }).ok, false);
eq(periodCompare({ scope: 'nykaa', current: { start: '2026-12-07', end: '2026-12-13' }, previous: { start: '2026-11-30', end: '2026-12-06' } }).ok, false);
eq(periodCompare({ scope: 'd2c', current: { start: '2027-01-01', end: '2027-01-07' }, previous: { start: '2026-12-25', end: '2026-12-31' } }).ok, false, 'a period after the data');
// current period past the data: cut to the latest day, previous cut to the same days
{
  const r = periodCompare({ scope: 'd2c', current: { start: '2026-12-14', end: '2026-12-20' }, previous: { start: '2026-12-07', end: '2026-12-13' } });
  ok(r.ok && /data runs to 18 Dec/.test(r.text), r.text.split('\n')[2]);
  ok(/14–18 Dec 2026 \(Mon–Fri\) vs 7–11 Dec 2026 \(Mon–Fri\)/.test(r.text.split('\n')[0]), r.text.split('\n')[0]);
}

// still-syncing last day (synthetic files)
{
  _resetSalesDaily();
  const days = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'];
  const prevDays = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'];
  const mk = (ds, last) => ds.map((d, i) => ({ date: d, rev: i === 6 && last ? 900000 : 8000000, excRev: 1, orders: i === 6 && last ? 653 : 4000, units: 5000 }));
  const rows = [...mk(prevDays, false), ...mk(days, true)];
  captureSalesDaily('pnl-data', { mtdStart: '2026-12-01', mtdEnd: '2026-12-20', shopify: { daily: rows, resolvedDailySKU: rows.map(r => ({ date: r.date, sku: 'FR-X', subChannel: 'myfrido', category: 'Footwear', subCategory: 'Slides', gross: r.rev, units: r.units, totalReturnRev: 0 })) }, dailyArr: [], ads: { daily: [] } });
  const r = periodCompare({ scope: 'd2c', current: { start: '2026-12-14', end: '2026-12-20' }, previous: { start: '2026-12-07', end: '2026-12-13' } });
  ok(/20 Dec data still syncing \(653 orders vs a median of 4,000\) — excluded/.test(r.text), r.text.split('\n')[2]);
  ok(/14–19 Dec 2026 \(Mon–Sat\) vs 7–12 Dec 2026 \(Mon–Sat\)/.test(r.text.split('\n')[0]), 'same weekdays compared');
  eq(raw(raws(r.text, 'headline')[0][1]), 6 * 8000000);
  ok(!/Sun 20 Dec/.test(r.text), 'the syncing day is not in the daily table');
}

// routing
const plan = q => planCompare(q, x => resolveDateRange(x, new Date('2026-12-21T04:00:00Z')), previousPeriod);
const p1 = plan('Why did D2C revenue drop last week compared with the week before?');
eq(JSON.stringify(p1), JSON.stringify({ scope: 'd2c', current: { start: '2026-12-14', end: '2026-12-20' }, previous: { start: '2026-12-07', end: '2026-12-13' } }));
const p2 = plan('How did MyFrido revenue change vs previous period this month?');
ok(p2 && p2.scope === 'myfrido' && p2.current.start === '2026-12-01' && p2.previous.start === '2026-11-01', JSON.stringify(p2));
eq(plan('Why did revenue fall last week?')?.scope, 'all', 'no channel named: all channels');
for (const q of ['Why did RTO % change this month vs last?', 'Full D2C P&L for last month', 'Top 5 D2C categories by gross revenue last month', 'Why did ad spend go up last week?', 'D2C revenue this month', 'Why did D2C CM2 drop last month?'])
  eq(plan(q), null, q);
eq(scopeOf('Amazon sales vs last week'), 'amazon');
console.log(`test-period-compare: ${n} checks passed`);
