// Canary 00114-vus (21 Dec 2026) fixes, tested on the exact answers the canary gave (C:\temp\navai-canary5-6q.json), with
// tool results rebuilt in the tools' own formats:
//   1. derived numbers in sentences (ASP, AOV, % change, share) are recomputed from the numbers they come from: MyFrido
//      "blended ASP moved from ₹1,385 to ₹1,363 (across all D2C)" → gross ÷ units = ₹1,274 → ₹1,158
//   2. weekly drop with a still-syncing day: driver sentences use the same complete-day ranges as the headline ("Without
//      7 Dec the Mon–Sat base is ₹4.95 Cr" goes; full-week numbers go); outlier / highest days are checked against the daily
//      rows, with their right date and weekday
import assert from 'node:assert/strict';
import { derivedFix, amount, metricTable } from '../lib/derivedCheck.js';
import { finishAnswer } from '../lib/answerFix.js';
import { formatRupees, formatTsv } from '../lib/format.js';
import { completeDayCompare, syncFix } from '../lib/syncDay.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.equal(a, b, m); n++; };
const L = x => Math.round(x * 1e5);

// ── 1. derived numbers ───────────────────────────────────────────────────────────────────────────────────────────────
const myfrido = `**MyFrido gross revenue is ₹17.65 Cr (1–20 Dec 2026), down from ₹18.30 Cr in 1–20 Nov 2026 — a decline of −3.6%.**

| Metric | 1–20 Dec 2026 | 1–20 Nov 2026 | Change |
|---|---|---|---|
| Gross Revenue | ₹17.65 Cr | ₹18.30 Cr | −3.6% |
| Orders | 1,09,251 | 1,05,894 | +3.2% |
| Units | 1,52,470 | 1,43,648 | +6.1% |

Orders and units are actually up vs the same 20-day window last month, so the revenue dip is driven by a lower ASP this period — the blended ASP moved from ₹1,385 to ₹1,363 (across all D2C), suggesting a mix shift toward lower-priced SKUs or more discounting.

Source: Sales page · MyFrido (D2C) · 1–20 Dec 2026 vs 1–20 Nov 2026 · gross revenue inc GST`;
{
  const a = amount('₹17.65 Cr');
  ok(Math.abs(a.lo - 176450000) < 1 && Math.abs(a.hi - 176550000) < 1, 'a shown amount stands for what rounds to it');
  const tbl = metricTable(myfrido);
  ok(tbl && tbl.head[tbl.cols[0]] === '1–20 Dec 2026' && tbl.head[tbl.cols[1]] === '1–20 Nov 2026', 'current = Dec, previous = Nov');
  const r = derivedFix(myfrido);
  eq(r.fixed.join(), 'asp');
  ok(r.text.includes('the blended ASP moved from ₹1,274 to ₹1,158, suggesting'), r.text);
  ok(!/1,385|1,363|across all D2C/.test(r.text), 'wrong ASP and its other-scope note gone');
  eq(r.text.split('\n').filter(l => l.startsWith('|')).join('\n'), myfrido.split('\n').filter(l => l.startsWith('|')).join('\n'), 'right table cells untouched');
  ok(r.text.startsWith('**MyFrido gross revenue is ₹17.65 Cr (1–20 Dec 2026), down from ₹18.30 Cr in 1–20 Nov 2026 — a decline of −3.6%.**'), 'right headline % untouched');
  const fa = finishAnswer(myfrido, { question: 'How did MyFrido revenue change vs previous period this month?' });
  ok(fa.fixes.includes('derived') && fa.text.includes('₹1,274 to ₹1,158'), 'runs inside finishAnswer');
  eq(derivedFix(r.text).fixed.length, 0, 'idempotent');
}
{
  // wrong % change in the table and in the headline; AOV; one-value ASP; share of the headline total
  const t = `**MyFrido gross revenue ₹17.65 Cr, down from ₹18.30 Cr (−5.1%).**

| Metric | 1–20 Dec 2026 | 1–20 Nov 2026 | Change |
|---|---|---|---|
| Gross Revenue | ₹17.65 Cr | ₹18.30 Cr | −3.6% |
| Orders | 1,09,251 | 1,05,894 | +4.0% |
| Units | 1,52,470 | 1,43,648 | +6.1% |

AOV fell from ₹1,800 to ₹1,700. The ASP is now ₹1,400.

Footwear at ₹8.31 Cr was 60.0% of the total.`;
  const r = derivedFix(t);
  ok(r.text.includes('| Orders | 1,09,251 | 1,05,894 | +3.2% |'), 'table change recomputed');
  ok(r.text.startsWith('**MyFrido gross revenue ₹17.65 Cr, down from ₹18.30 Cr (−3.6%).**'), 'headline change recomputed: ' + r.text.split('\n')[0]);
  ok(r.text.includes('AOV fell from ₹1,728 to ₹1,616'), 'AOV = gross ÷ orders');
  ok(r.text.includes('The ASP is now ₹1,158'), 'one-value ASP → current period');
  ok(r.text.includes('was 47.1% of the total'), 'share of the headline total: ' + r.text.split('\n').at(-1));
  for (const x of ['table_change', 'change_pct', 'aov', 'asp', 'share']) ok(r.fixed.includes(x), x);
  eq(derivedFix(r.text).fixed.length, 0, 'idempotent');
  // right numbers, rounding allowed
  const good = `**Gross ₹17.65 Cr, down from ₹18.30 Cr (−3.5%).**\n\n| Metric | Dec | Nov | Change |\n|---|---|---|---|\n| Gross Revenue | ₹17.65 Cr | ₹18.30 Cr | −3.6% |\n| Units | 1,52,470 | 1,43,648 | +6.1% |\n\nASP from ₹1,274 to ₹1,157.`;
  eq(derivedFix(good).fixed.length, 0, 'within rounding: nothing changes');
  const noTable = 'D2C ASP was ₹1,385 in Nov.';
  eq(derivedFix(noTable).text, noTable, 'no table to derive from: left alone');
}

// ── 2. weekly drop: driver sentences on complete days ───────────────────────────────────────────────────────────────
// daily rows shaped like the canary's week: 7–12 Dec Mon–Sat = ₹4.95 Cr (7 Dec Mon ₹1.23 Cr), Sun 13 Dec ₹72 L (full week
// ₹5.67 Cr); 14–19 Dec = ₹5.03 Cr (19 Dec ₹1.11 Cr), 20 Dec still syncing
const day = (date, revL, orders) => `${date}\t${L(revL)}\t${Math.round(L(revL) / 1.18)}\t${orders}\t${Math.round(orders * 1.4)}`;
const prev = ['date\trev\texcRev\torders\tunits', day('2026-12-07', 123, 7356), day('2026-12-08', 74, 4000), day('2026-12-09', 74.5, 3990), day('2026-12-10', 74, 3950), day('2026-12-11', 75, 4010), day('2026-12-12', 74.5, 3980), day('2026-12-13', 72, 3900)].join('\n');
const cur = ['date\trev\texcRev\torders\tunits', day('2026-12-14', 78, 4100), day('2026-12-15', 79, 4150), day('2026-12-16', 78.5, 4120), day('2026-12-17', 77.5, 4080), day('2026-12-18', 79, 4160), day('2026-12-19', 111, 5800), day('2026-12-20', 9.04, 653)].join('\n');
const cat = (fw, or) => `Footwear\t{"rev":${fw},"excRev":${Math.round(fw / 1.18)},"units":9000}\nOrthotics\t{"rev":${or},"excRev":${Math.round(or / 1.18)},"units":12000}`;
const wrap = (start, end, tsv, cats) => [`dashboard_api bq (Sales page) · params {"start":"${start}","end":"${end}"}`, '', '== shopify.catMap', cats, '', '== shopify.daily', '(7 of 7 rows)', formatTsv(tsv, new Set())].join('\n');
const tPrev = wrap('2026-12-07', '2026-12-13', prev, cat(15200000, 12300000)), tCur = wrap('2026-12-14', '2026-12-20', cur, cat(14400000, 11600000));
const cmp = completeDayCompare([tCur, tPrev]);
ok(cmp && cmp.cur.dates === '14–19 Dec' && cmp.prev.dates === '7–12 Dec', 'compare built');
eq(formatRupees(cmp.prev.rev), '₹4.95 Cr');
eq(formatRupees(cmp.cur.rev), '₹5.03 Cr');
const wow = `**D2C gross revenue ₹5.03 Cr (14–19 Dec, Mon–Sat) vs ₹4.95 Cr (7–12 Dec, Mon–Sat) (+1.7%)** — 20 Dec data still syncing — excluded; same weekdays compared.

On comparable days, D2C revenue was actually slightly up, not down.

Three things to note from the data:

- **7 Dec was a strong outlier** in the prior week — ₹1.23 Cr on that Monday alone, well above every other day in either week. That single day inflated the prior week's total to ₹5.67 Cr. Without it, the Mon–Sat comparable base is ₹4.95 Cr, which last week (14–19 Dec) beat by +1.7%.
- **19 Dec was last week's high point** — ₹1.11 Cr, the strongest single day across either week's comparable days.
- **Category mix was broadly stable**: Footwear (₹1.44 Cr last week vs ₹1.52 Cr prior week) and Orthotics (₹1.16 Cr vs ₹1.23 Cr) were each slightly softer, but within normal weekly variation.

**In short:** there was no real D2C revenue drop last week.

Source: Sales page · D2C (Shopify) · 14–19 Dec 2026 vs 7–12 Dec 2026 (Mon–Sat, IST) · 20 Dec excluded (syncing)`;
{
  const out = syncFix(wow, cmp, [tCur, tPrev]);
  if (process.env.SHOW) console.log(out);
  ok(/^\*\*D2C gross revenue ₹5\.03 Cr \(14–19 Dec, Mon–Sat\) vs ₹4\.95 Cr \(7–12 Dec, Mon–Sat\) \(\+1\.\d%\)\*\* — 20 Dec data still syncing — excluded/.test(out), 'headline');
  ok(out.includes('- **7 Dec was a strong outlier** in the prior week — ₹1.23 Cr on that Monday alone, well above every other day in either week.'), '7 Dec Mon ₹1.23 Cr is a real outlier: kept');
  ok(!/5\.67 Cr/.test(out), 'the full 7–13 Dec total (with Sun 13 Dec) goes');
  ok(!/Without it/.test(out), '"without <a compared day>" goes');
  ok(!/19 Dec was last week's high point/.test(out), '19 Dec is not the strongest day across both weeks (7 Dec is): goes');
  ok(!/Footwear \(₹1\.44 Cr/.test(out), 'category numbers over the full weeks (with 20 / 13 Dec) go');
  ok(/^One thing to note from the data:$/m.test(out), '"Three things" follows the bullets left: ' + out);
  ok(/On comparable days, D2C revenue was actually slightly up/.test(out) && /^\*\*In short:\*\*/m.test(out) && /^Source:/m.test(out), 'other lines stay');
}
{
  // wrong date / weekday / value from the data, and a day outside the compared ranges
  const t = `**x**

- **9 Dec was a strong outlier** — ₹1.30 Cr on that Wednesday alone.
- **15 Dec was last week's high point** — ₹79 L.
- Sun 13 Dec was soft at ₹72 L.
- Orders were 26,410 vs 27,286.`;
  const out = syncFix(t, cmp, [tCur, tPrev]);
  if (process.env.SHOW) console.log(out);
  ok(out.includes('- **7 Dec was a strong outlier** — ₹1.23 Cr on that Monday alone.'), 'outlier day, weekday and value from the data: ' + out);
  ok(out.includes("- **19 Dec was last week's high point** — ₹1.11 Cr."), 'high point of last week = 19 Dec');
  ok(!/13 Dec/.test(out), 'a day outside Mon–Sat goes');
  ok(out.includes('Orders were 26,410 vs 27,286.'), 'complete-day orders stay');
  eq(cmp.cur.orders, 26410);
  const noOutlier = completeDayCompare([wrap('2026-12-14', '2026-12-20', cur, ''), wrap('2026-12-07', '2026-12-13', prev.replace(`\t${L(123)}\t`, `\t${L(76)}\t`), '')]);
  const o2 = syncFix('**x**\n\n- 7 Dec was an outlier at ₹76 L.\n- Steady week.', noOutlier, []);
  ok(!/outlier/.test(o2) && /Steady week/.test(o2), 'no day ≥ 25% off the median: the outlier sentence goes');
}

console.log(`test-canary5-fixes: ${n} checks passed`);
