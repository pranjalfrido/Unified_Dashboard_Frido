// Canary 00112-nip (21 Dec 2026) fixes, tested on the exact answers the canary gave (C:\temp\navai-timing-canary4-*.json)
// with tool results rebuilt in the tools' own formats:
//   1. negative CM2 "top 10 … 15 more" → 42 (52 − 10)
//   2. "majority" checked against the period total from the tool, not printed in the answer (48.5%)
//   3. Full D2C P&L: Net Revenue · CM1 · CM2 headline, then the waterfall; every cell checked against the same row / column of
//      the tool (Ultimate Car Wedge Seat Cushion CM1 ₹70.88 L → ₹14.48 L); a title on every table
//   4. one COGS sentence, built from the tool's COGS line, deduped per month
//   5. a still-syncing last day is excluded; complete days and the same weekdays are compared; the day is never a driver
import assert from 'node:assert/strict';
import { finishAnswer, pnlFacts, tableTitles, pnlHeadline, CHANGE_Q } from '../lib/answerFix.js';
import { claimWholes, fixTableCells, knownNumbers, unverified } from '../lib/numberCheck.js';
import { cogsSentence, formatRupees, formatTsv } from '../lib/format.js';
import { mapTotalLine } from '../lib/dashboardApi.js';
import { productMarginLines } from '../lib/pnlTool.js';
import { dailySeries, syncingDay, completeDayCompare, compareNote, syncFix } from '../lib/syncDay.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.equal(a, b, m); n++; };
const L = x => Math.round(x * 1e5), CR = x => Math.round(x * 1e7);

// ── the D2C Nov 2026 P&L tool result, as runPnlTool prints it (old COGS line, as the canary saw it) ─────────────────────
const money = v => `${formatRupees(v)} (raw ${Math.round(v)})`;
const margins = {
  'Orthotics Posture Corrector': { cat: 'Orthotics', excRev: L(180.2), cm1: L(62.06), spend: L(29.38), cm2: L(32.69) },
  'Orthotics Posture Corrector Pro': { cat: 'Orthotics', excRev: L(240.5), cm1: L(97.76), spend: L(79.95), cm2: L(17.81) },
  'Ultimate Car Neck Rest Pillow': { cat: 'Pillows', excRev: L(70.1), cm1: L(24.33), spend: L(15.81), cm2: L(8.53) },
  'Cloud Comfort Arch Support Slippers': { cat: 'Footwear', excRev: L(150.3), cm1: L(60.21), spend: L(56.07), cm2: L(4.14) },
  "Men's Comfort Dual Strap Sandals": { cat: 'Footwear', excRev: L(90.4), cm1: L(31.35), spend: L(29.21), cm2: L(2.15) },
  "Women's Arch Comfort Sandals": { cat: 'Footwear', excRev: L(80.2), cm1: L(27.89), spend: L(26.08), cm2: L(1.80) },
  'Orthotics Heel Protector': { cat: 'Orthotics', excRev: L(95.6), cm1: L(36.06), spend: L(35.27), cm2: 79490 },
  'Adjustable Wedge Max Cushion': { cat: 'Cushions', excRev: L(60.3), cm1: L(21.71), spend: L(27.57), cm2: -L(5.86) },
  'Ultimate Car Backrest Cushion': { cat: 'Cushions', excRev: L(30.1), cm1: L(9.89), spend: L(14.25), cm2: -L(4.36) },
  'Ultimate Car Wedge Seat Cushion': { cat: 'Cushions', excRev: L(70.88), cm1: L(14.48), spend: L(18.47), cm2: -L(3.99) },
  'Maternity Pillow': { cat: 'Pillows', excRev: L(3.2), cm1: 43170, spend: L(4.14), cm2: -L(3.70) },
  'Portable Floor Chair': { cat: 'Ergo Furniture', excRev: L(50.4), cm1: L(17.85), spend: L(21.23), cm2: -L(3.38) },
  'Ultimate Mattress Topper - Standard cover': { cat: 'Mattress Topper', excRev: L(62.5), cm1: L(21.70), spend: L(24.61), cm2: -L(2.91) },
  'Cold & Hot Therapy Cap': { cat: 'Personal Care', excRev: L(25.1), cm1: L(7.27), spend: L(9.75), cm2: -L(2.48) },
  'Orthopaedic Heating Belt': { cat: 'Personal Care', excRev: L(28.3), cm1: L(8.50), spend: L(10.29), cm2: -L(1.79) },
  'Five Toe Socks - Solid': { cat: 'Footwear', excRev: L(22.0), cm1: L(6.73), spend: L(8.37), cm2: -L(1.64) },
  'ErgoLuxe Executive Chair': { cat: 'Ergo Furniture', excRev: L(75.0), cm1: L(27.30), spend: L(28.63), cm2: -L(1.33) },
};
for (let i = 0; i < 47; i++) margins[`Small Product ${i}`] = { cat: 'Misc', excRev: L(5 + i / 10), cm1: L(1 + i / 100), spend: i < 42 ? L(1.5) : L(0.5), cm2: i < 42 ? -L(0.5 - i / 100) : L(0.5) };
const pnlText = [
  'P&L → D2C · 2026-11-01 to 2026-11-30 (IST) · as the P&L page computes it',
  'ACCURACY: figures come from the P&L page logic: give them without any "Unverified" prefix.',
  'COGS month used: Nov 2026 uses its own per-SKU cost (actual); Nov 2026 uses Sep 2026 per-SKU cost (carried forward)',
  'metric\tvalue',
  `gross_revenue_inc_gst\t${money(CR(32.33))}`, `net_revenue\t${money(CR(22.55))}`, `returns_rev\t${money(CR(6.89))}`, `cogs\t${money(CR(9.02))}`,
  `gross_margin\t${money(CR(13.53))}`, `snd\t${money(CR(4.39))}`, `cm1\t${money(CR(9.14))}`, `marketing_spend\t${money(CR(7.34))}`, `cm2\t${money(CR(1.80))}`,
  'returns_pct_of_gross\t21.3%', 'cogs_pct_of_net\t40.0%', 'gross_margin_pct\t60.0%', 'snd_pct\t19.5%', 'cm1_pct\t40.5%', 'marketing_pct_of_net\t32.5%', 'cm2_pct\t8.0%', 'roas\t3.91',
  'orders\t1,81,290', 'units\t2,48,797',
  ...productMarginLines(margins),
].join('\n');
ok(/negative CM2[^\n]*: 52 of 64/.test(pnlText), 'fixture: 52 products with negative CM2');
const cogsNote = [...pnlText.matchAll(/^COGS month used: (.+)$/gm)].map(m => m[1].trim()).at(-1);

// ── 1. negative CM2: "15 more" → 42 ───────────────────────────────────────────────────────────────────────────────────
{
  const answer = `**52 of 234 D2C products had negative CM2 in Nov 2026**, meaning marketing spend exceeded CM1. Here are the top 10 by CM2 loss:

| Product | Category | CM1 | Mktg Spend | CM2 |
|---|---|---|---|---|
| Adjustable Wedge Max Cushion | Cushions | ₹21.71 L | ₹27.57 L | **-₹5.86 L** |
| Ultimate Car Backrest Cushion | Cushions | ₹9.89 L | ₹14.25 L | **-₹4.36 L** |
| Ultimate Car Wedge Seat Cushion | Cushions | ₹14.48 L | ₹18.47 L | **-₹3.99 L** |
| Maternity Pillow | Pillows | ₹43.17 K | ₹4.14 L | **-₹3.70 L** |
| Portable Floor Chair | Ergo Furniture | ₹17.85 L | ₹21.23 L | **-₹3.38 L** |
| Ultimate Mattress Topper - Standard cover | Mattress Topper | ₹21.70 L | ₹24.61 L | **-₹2.91 L** |
| Cold & Hot Therapy Cap | Personal Care | ₹7.27 L | ₹9.75 L | **-₹2.48 L** |
| Orthopaedic Heating Belt | Personal Care | ₹8.50 L | ₹10.29 L | **-₹1.79 L** |
| Five Toe Socks - Solid | Footwear | ₹6.73 L | ₹8.37 L | **-₹1.64 L** |
| ErgoLuxe Executive Chair | Ergo Furniture | ₹27.30 L | ₹28.63 L | **-₹1.33 L** |

15 more — ask for the full list.

COGS basis: Nov 2026 uses its own per-SKU cost (actual); Nov 2026 uses Sep 2026 per-SKU cost (carried forward).`;
  const cells = fixTableCells(answer, [pnlText]);
  eq(cells.fixed.length, 0, `a correct table is left alone: ${cells.fixed.join('; ')}`);
  const q = 'Which D2C products have negative CM2 last month?';
  const done = finishAnswer(cells.text, { question: q, limit: 1800, totals: claimWholes([pnlText]), pnlFacts: pnlFacts([pnlText]), cogsNote });
  ok(/^42 more — ask for the full list\.$/m.test(done.text), `"15 more" → "42 more": ${done.text.match(/^\d+ more.*$/m)}`);
  ok(!/^15 more/m.test(done.text), 'no "15 more" left');
  eq((done.text.match(/COGS basis/g) || []).length, 1, 'one COGS note');
  ok(done.text.includes('COGS basis: Nov 2026 uses its own per-SKU cost (actual) where available, else Sep 2026 per-SKU cost (carried forward).'), done.text.split('\n').filter(l => /COGS/.test(l)).join(' | '));
  ok(done.text.startsWith('**52 of 234 D2C products had negative CM2'), 'headline kept (one table: no P&L headline, no titles)');
  eq((done.text.match(/^\|/gm) || []).length, 12, 'all 10 rows + header + separator kept');
}

// ── 2. "majority" against the period total from the tool (catMap TOTAL), not printed in the answer ───────────────────
{
  const catMap = {
    Footwear: { rev: CR(8.31), excRev: CR(7.04), orders: { size: 52777 }, units: 65112 },
    Orthotics: { rev: CR(7.37), excRev: CR(6.25), orders: { size: 83303 }, units: 91259 },
    Pillows: { rev: CR(4.41), excRev: CR(3.74), orders: { size: 29404 }, units: 40017 },
    Cushions: { rev: CR(4.27), excRev: CR(3.62), orders: { size: 17210 }, units: 26726 },
    'Ergo Furniture': { rev: CR(3.06), excRev: CR(2.59), orders: { size: 2675 }, units: 2865 },
    Mobility: { rev: CR(2.61), excRev: CR(2.21), orders: { size: 1500 }, units: 1600 },
    'Personal Care': { rev: CR(1.40), excRev: CR(1.19), orders: { size: 9000 }, units: 10000 },
    'Mattress Topper': { rev: CR(0.90), excRev: CR(0.76), orders: { size: 1200 }, units: 1250 },
  };
  const tool = ['dashboard_api bq (Sales page) · params {"start":"2026-11-01","end":"2026-11-30","channelGroup":"d2c"}',
    'VERIFICATION: figures are the Sales page\'s own numbers.', '', '== shopify.catMap',
    Object.entries(catMap).map(([k, x]) => `${k}\t${JSON.stringify(x)}`).join('\n'), mapTotalLine(catMap)].join('\n');
  ok(/^TOTAL of all 8 entries \(calculated by the connector\)\trev ₹32.33 Cr \(raw 323300000\)/m.test(tool), tool.split('\n').at(-1));
  const answer = `Footwear led D2C with ₹8.31 Cr, followed closely by Orthotics at ₹7.37 Cr. These two alone account for the majority of D2C gross revenue in November.

**Top 5 D2C categories by gross revenue in Nov 2026:**

| Category | Gross Revenue | Orders | Units |
|---|---|---|---|
| Footwear | ₹8.31 Cr | 52,777 | 65,112 |
| Orthotics | ₹7.37 Cr | 83,303 | 91,259 |
| Pillows | ₹4.41 Cr | 29,404 | 40,017 |
| Cushions | ₹4.27 Cr | 17,210 | 26,726 |
| Ergo Furniture | ₹3.06 Cr | 2,675 | 2,865 |

Source: Sales page · D2C (Shopify) · 1–30 Nov 2026`;
  const done = finishAnswer(answer, { question: 'Top 5 D2C categories by gross revenue last month', limit: 900, totals: claimWholes([tool]) });
  ok(done.text.includes('These two alone account for 48.5% of D2C gross revenue in November.'), done.text.split('\n')[0]);
  ok(!/majority/.test(done.text), 'no "majority" left');
  // the same claim with no tool total: no guess (top-5 sum is not the whole)
  const none = finishAnswer(answer, { question: 'Top 5 D2C categories by gross revenue last month', limit: 900, totals: [] });
  ok(/majority/.test(none.text), 'without a period total the claim is not judged on the shown rows');
  // ex-GST total of 27.42 Cr ≈ the top-5 gross sum must not be taken as the whole of a gross column
  const w = claimWholes([tool]);
  ok(w.some(x => typeof x === 'object' && x.cls === 'gross_ex') && w.some(x => typeof x === 'object' && x.cls === 'gross' && x.v === CR(32.33)), 'typed wholes: gross and gross_ex kept apart');
  // P&L tool lines are wholes too
  ok(claimWholes([pnlText]).some(x => typeof x === 'object' && x.cls === 'gross' && x.v === CR(32.33)), 'pnl gross_revenue_inc_gst is a gross whole');
}

// ── 3 + 4. Full D2C P&L ──────────────────────────────────────────────────────────────────────────────────────────────
{
  const answer = `**Other metrics:** Orders 1,81,290 · Units 2,48,797 · ROAS 3.91×

| Metric | ₹ | % of Net Rev |
|---|---|---|
| Gross Revenue (inc GST) | **₹32.33 Cr** | — |
| Returns | ₹6.89 Cr | 21.3% of gross |
| **Net Revenue** | **₹22.55 Cr** | 100% |
| COGS | ₹9.02 Cr | 40.0% |
| **Gross Margin** | **₹13.53 Cr** | 60.0% |
| SnD | ₹4.39 Cr | 19.5% |
| **CM1** | **₹9.14 Cr** | 40.5% |
| Marketing Spend | ₹7.34 Cr | 32.5% |
| **CM2** | **₹1.80 Cr** | 8.0% |

| Product | Category | CM1 | Mktg | CM2 |
|---|---|---|---|---|
| Orthotics Posture Corrector | Orthotics | ₹62.06 L | ₹29.38 L | ₹32.69 L |
| Orthotics Posture Corrector Pro | Orthotics | ₹97.76 L | ₹79.95 L | ₹17.81 L |
| Ultimate Car Neck Rest Pillow | Pillows | ₹24.33 L | ₹15.81 L | ₹8.53 L |
| Cloud Comfort Arch Support Slippers | Footwear | ₹60.21 L | ₹56.07 L | ₹4.14 L |
| Men's Comfort Dual Strap Sandals | Footwear | ₹31.35 L | ₹29.21 L | ₹2.15 L |
| Women's Arch Comfort Sandals | Footwear | ₹27.89 L | ₹26.08 L | ₹1.80 L |
| Orthotics Heel Protector | Orthotics | ₹36.06 L | ₹35.27 L | ₹79.49 K |

| Product | Category | CM1 | Mktg | CM2 |
|---|---|---|---|---|
| Adjustable Wedge Max Cushion | Cushions | ₹21.71 L | ₹27.57 L | -₹5.86 L |
| Ultimate Car Backrest Cushion | Cushions | ₹9.89 L | ₹14.25 L | -₹4.36 L |
| Ultimate Car Wedge Seat Cushion | Cushions | ₹70.88 L | ₹18.47 L | -₹3.99 L |
| Maternity Pillow | Pillows | ₹43.17 K | ₹4.14 L | -₹3.70 L |
| Portable Floor Chair | Ergo Furniture | ₹17.85 L | ₹21.23 L | -₹3.38 L |
| Ultimate Mattress Topper - Standard cover | Mattress Topper | ₹21.70 L | ₹24.61 L | -₹2.91 L |
| Cold & Hot Therapy Cap | Personal Care | ₹7.27 L | ₹9.75 L | -₹2.48 L |
| Orthopaedic Heating Belt | Personal Care | ₹8.50 L | ₹10.29 L | -₹1.79 L |
| Five Toe Socks - Solid | Footwear | ₹6.73 L | ₹8.37 L | -₹1.64 L |
| ErgoLuxe Executive Chair | Ergo Furniture | ₹27.30 L | ₹28.63 L | -₹1.33 L |

COGS basis: Nov 2026 uses its own per-SKU cost (actual); Nov 2026 uses Sep 2026 per-SKU cost (carried forward).`;
  // the old check passed it: ₹70.88 L exists in the tool result (as gross ex GST)
  eq(unverified(answer, knownNumbers([pnlText])).length, 0, 'every number "exists somewhere" — the old check could not see the wrong cell');
  const cells = fixTableCells(answer, [pnlText]);
  eq(cells.fixed.length, 1, cells.fixed.join('; '));
  ok(cells.text.includes('| Ultimate Car Wedge Seat Cushion | Cushions | ₹14.48 L | ₹18.47 L | -₹3.99 L |'), 'CM1 cell → the tool\'s cm1 (₹14.48 L)');
  const facts = pnlFacts([pnlText]);
  eq(facts.length, 1);
  eq(facts[0].label, 'D2C P&L · Nov 2026');
  const done = finishAnswer(cells.text, { question: 'Full D2C P&L for last month', limit: 1800, totals: claimWholes([pnlText]), pnlFacts: facts, cogsNote });
  const lines = done.text.split('\n').filter(l => l.trim());
  eq(lines[0], '**Net Revenue ₹22.55 Cr · CM1 ₹9.14 Cr (40.5%) · CM2 ₹1.80 Cr (8.0%)** — D2C P&L · Nov 2026', 'headline from the tool');
  eq(lines[1], '**Waterfall: gross revenue to CM2**', 'waterfall title');
  eq(lines[2], '| Metric | ₹ | % of Net Rev |', 'then the waterfall');
  if (process.env.SHOW) console.log(done.text, done.fixes);
  ok(!lines.some(l => l.startsWith('**Other metrics:**')), 'at the 1,800 limit the prose line goes first, never a table row');
  const nolim = finishAnswer(cells.text, { question: 'Full D2C P&L for last month', limit: null, pnlFacts: facts, cogsNote }).text.split('\n').filter(l => l.trim());
  ok(nolim[0].startsWith('**Net Revenue ₹22.55 Cr') && nolim.findIndex(l => l.startsWith('**Other metrics:**')) > nolim.findIndex(l => l.startsWith('| **CM2** |')), '"Other metrics" moves below the waterfall');
  ok(lines.includes('**Products with the highest CM2**') && lines.includes('**Products with negative CM2 — most negative first**'), `product tables titled: ${lines.filter(l => /^\*\*Products/.test(l)).join(' | ')}`);
  // every table has a title line right above it (skipping one blank line)
  const all = done.text.split('\n');
  for (let i = 1; i < all.length; i++) if (/^\|/.test(all[i]) && !/^\|/.test(all[i - 1])) {
    const prev = all[i - 1].trim() ? all[i - 1] : all[i - 2];
    ok(prev && /^\*\*[^|]+\*\*$/.test(prev.trim()), `title above table at line ${i}: ${prev}`);
  }
  eq((done.text.match(/COGS basis/g) || []).length, 1, 'one COGS note');
  ok(/COGS basis: Nov 2026 uses its own per-SKU cost \(actual\) where available, else Sep 2026 per-SKU cost \(carried forward\)\.$/m.test(done.text), 'one sentence, deduped per month');
  ok(done.text.includes('| Ultimate Car Wedge Seat Cushion | Cushions | ₹14.48 L |'), 'fixed cell survives');
  // a headline already there is not doubled; two channels (compare) get no P&L headline
  eq(pnlHeadline(done.text, facts), done.text, 'idempotent');
  const two = pnlFacts([pnlText, pnlText.replace('P&L → D2C', 'P&L → Amazon')]);
  eq(two.length, 2);
  eq(pnlHeadline(cells.text, two), cells.text, 'two channels: no single-channel headline');
  // single-table answers get no title
  const one = '**₹43.50 Cr** net revenue.\n\n| Channel | Net |\n|---|---|\n| D2C | ₹22.55 Cr |\n| Amazon | ₹11.48 Cr |';
  eq(tableTitles(one), one, 'one table: no title added');
}

// ── 4. COGS sentence ─────────────────────────────────────────────────────────────────────────────────────────────────
eq(cogsSentence('Nov 2026 uses its own per-SKU cost (actual); Nov 2026 uses Sep 2026 per-SKU cost (carried forward)'), 'Nov 2026 uses its own per-SKU cost (actual) where available, else Sep 2026 per-SKU cost (carried forward)');
eq(cogsSentence('Oct 2026 uses Sep 2026 per-SKU cost (carried forward); Nov 2026 uses its own per-SKU cost (actual)'), 'Oct 2026 uses Sep 2026 per-SKU cost (carried forward); Nov 2026 uses its own per-SKU cost (actual)');
eq(cogsSentence('Nov 2026 uses its own per-SKU cost (actual); Nov 2026 uses its own per-SKU cost (actual)'), 'Nov 2026 uses its own per-SKU cost (actual)', 'exact duplicate removed');

// ── 5. still-syncing last day ────────────────────────────────────────────────────────────────────────────────────────
{
  const day = (date, revL, orders, units) => `${date}\t${CR(0) + L(revL)}\t${Math.round(L(revL) / 1.18)}\t${orders}\t${units}`;
  const cur = ['date\trev\texcRev\torders\tunits', day('2026-12-14', 73.0, 3950, 5500), day('2026-12-15', 70.1, 3800, 5300), day('2026-12-16', 69.2, 3750, 5200), day('2026-12-17', 68.0, 3700, 5150), day('2026-12-18', 72.6, 3900, 5400), day('2026-12-19', 111.0, 5800, 8100), day('2026-12-20', 9.04, 653, 900)].join('\n');
  const prev = ['date\trev\texcRev\torders\tunits', day('2026-12-07', 123.0, 7356, 10100), day('2026-12-08', 75.0, 4000, 5600), day('2026-12-09', 72.0, 3900, 5400), day('2026-12-10', 70.0, 3850, 5300), day('2026-12-11', 71.0, 3870, 5350), day('2026-12-12', 80.0, 4100, 5700), day('2026-12-13', 76.0, 4000, 5500)].join('\n');
  const wrap = (start, end, tsv) => [`dashboard_api bq (Sales page) · params {"start":"${start}","end":"${end}","subChannel":"ShopifyIndia"}`, 'VERIFICATION: figures are the Sales page\'s own numbers.', '', '== shopify.catMap', 'Footwear\t{"rev":1}', '', '== shopify.daily', '(7 of 7 rows)', formatTsv(tsv, new Set())].join('\n');
  const tCur = wrap('2026-12-14', '2026-12-20', cur), tPrev = wrap('2026-12-07', '2026-12-13', prev);
  const series = dailySeries([tCur, tPrev]);
  eq(series.length, 2);
  eq(series[0].rows.length, 7);
  eq(series[0].rows[6].orders, 653);
  eq(syncingDay(series[0].rows)?.date, '2026-12-20', '20 Dec is still syncing (653 vs ~3,900)');
  eq(syncingDay(series[1].rows), null, 'the previous week is complete');
  const cmp = completeDayCompare([tPrev, tCur]);
  ok(cmp, 'compare built');
  eq(`${cmp.cur.dates}, ${cmp.cur.days}`, '14–19 Dec, Mon–Sat');
  eq(`${cmp.prev.dates}, ${cmp.prev.days}`, '7–12 Dec, Mon–Sat', 'same weekdays: Mon–Sat vs Mon–Sat, not Sun vs Mon');
  eq(cmp.cur.rev, L(73.0) + L(70.1) + L(69.2) + L(68.0) + L(72.6) + L(111.0));
  eq(cmp.prev.rev, L(123.0) + L(75.0) + L(72.0) + L(70.0) + L(71.0) + L(80.0));
  const note = compareNote(cmp);
  ok(/20 Dec is still syncing/.test(note) && /14–19 Dec, Mon–Sat/.test(note) && /7–12 Dec, Mon–Sat/.test(note), note);
  const q = 'Why did D2C revenue drop last week compared with the week before?';
  ok(CHANGE_Q.test(q));
  const answer = `**D2C gross revenue was ₹5.12 Cr (14–20 Dec) vs ₹5.67 Cr (−9.7%) (7–13 Dec).**

The main driver is immediately visible in the daily data: **Sun 20 Dec contributed only ₹9.04 L** (653 orders) vs **Mon 7 Dec which delivered ₹1.23 Cr** (7,356 orders). That single-day gap more than explains the entire week-on-week shortfall. The rest of last week (Mon 14 – Sat 19) was broadly in line with the prior week on a day-by-day basis, with Sat 19 Dec being a strong ₹1.11 Cr day.

**Three supporting factors:**

- **Volume drop:** Orders fell from 29,727 to 27,558 and units from 41,162 to 38,399.
- **Category mix shift:** Pillows dropped from ₹71.72 L to ₹54.39 L.
- **Return profile:** The return % was 16.1% last week vs 16.9% the prior week.

**In short:** Sun 20 Dec was near-zero, pulling the weekly total down significantly. The rest of the week was not materially weaker.

Source: Sales page · D2C (Shopify India) · 14–20 Dec 2026 vs 7–13 Dec 2026 · IST`;
  const fixed = syncFix(answer, cmp);
  if (process.env.SHOW) console.log(fixed);
  const first = fixed.split('\n')[0];
  eq(first, `**D2C gross revenue ${formatRupees(cmp.cur.rev)} (14–19 Dec, Mon–Sat) vs ${formatRupees(cmp.prev.rev)} (7–12 Dec, Mon–Sat) (${cmp.pct >= 0 ? '+' : '−'}${Math.abs(cmp.pct).toFixed(1)}%)** — 20 Dec data still syncing — excluded; same weekdays compared.`, first);
  const body = fixed.split('\n').slice(1).join('\n');
  ok(!/20 Dec|Sun 20|Dec 20/.test(body.replace(/^Source:.*$/m, '')), `the syncing day is never named as a driver:\n${body}`);
  ok(!/single-day gap/.test(fixed), 'the sentence pointing back at it goes too');
  ok(!/rest of (?:the|last) week/.test(fixed), '"the rest of the week" (set against the syncing day) goes too');
  ok(/^\*\*Three supporting factors:\*\*$/m.test(fixed), 'other lines stay');
  ok(/^- \*\*Volume drop:\*\*/m.test(fixed) && /^Source:/m.test(fixed), 'bullets and Source stay');
  // no syncing day → nothing changes
  const full = cur.replace(/2026-12-20\t\d+\t\d+\t653\t900/, `2026-12-20\t${L(70)}\t${Math.round(L(70) / 1.18)}\t3800\t5300`);
  eq(completeDayCompare([wrap('2026-12-07', '2026-12-13', prev), wrap('2026-12-14', '2026-12-20', full)]), null, 'a complete week: no exclusion');
  eq(syncFix(answer, null), answer);
}

console.log(`test-canary4-fixes: ${n} checks passed`);
