// Offline tests for lib/answerFix.js and the derived-number check in lib/numberCheck.js (items 7–10, 18, 21, 22).
import assert from 'node:assert/strict';
import { fixFormats, capTables, headlineFirst, claimCheck, trimToLimit, finishAnswer } from '../lib/answerFix.js';
import { knownNumbers, unverified, underivable, connectorTotals } from '../lib/numberCheck.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.equal(a, b, m); n++; };

// item 7: format fixes in code
eq(fixFormats('210091 shipments, 1,234,567 units'), '2,10,091 shipments, 12,34,567 units');
eq(fixFormats('Order #MF0223532776 and FR-OPC-123456 in 2026'), 'Order #MF0223532776 and FR-OPC-123456 in 2026');
eq(fixFormats('₹1.5 L and 45,000 units'), '₹1.5 L and 45,000 units');

// item 7: derived numbers accepted, not rewritten
{
  const tool = 'category\tgross\nFootwear\t₹10.00 Cr (raw 100000000)\nOrthotics\t₹5.68 Cr (raw 56800000)\nTOTAL of the 2 rows shown\t₹32.33 Cr (raw 323300000)';
  const known = knownNumbers([tool]);
  const ans = 'Footwear ₹10.00 Cr and Orthotics ₹5.68 Cr together are ₹15.68 Cr, 48.5% of D2C gross ₹32.33 Cr. Footwear is 1.76 times Orthotics, ₹4.32 Cr more.';
  const odd = unverified(ans, known);
  ok(odd.includes('₹15.68 Cr') && odd.includes('48.5%'), `derived numbers are not direct tool values: ${odd}`);
  eq(underivable(ans, known, odd, connectorTotals([tool])).join(','), '', 'sum, share, ratio and difference are accepted');
  const bad = 'Footwear ₹10.00 Cr is 61.2% of the total and ₹7.77 Cr above target.';
  eq(underivable(bad, known, unverified(bad, known), connectorTotals([tool])).sort().join(','), '61.2%,₹7.77 Cr', 'made-up numbers still fail');
}
{ // share of a table column total
  const tool = 'bucket\tshipments\n0-2\t20\n2-4\t43\n4+\t37';
  const known = knownNumbers([tool, '20 43 37']);
  const ans = '| Bucket | Shipments |\n|---|---|\n| 0–2 d | 20 |\n| 2–4 d | 43 |\n| 4+ d | 37 |\n\n2–4 days is 43.0% of shipments; the first two buckets are 63.0%.';
  eq(underivable(ans, known, unverified(ans, known)).join(','), '');
}

// item 8: lists capped at 10 (not when the full list is asked)
{
  const rows = Array.from({ length: 50 }, (_, i) => `| FR-SKU-${i} | ${100 - i} |`).join('\n');
  const t = `**50 critical SKUs**\n\n| SKU | Units |\n|---|---|\n${rows}`;
  const c = capTables(t);
  eq((c.match(/FR-SKU-/g) || []).length, 10);
  ok(c.includes('40 more — ask for the full list.'));
  eq(capTables(t, { full: true }), t);
  eq(finishAnswer(t, { question: 'full list of critical SKUs' }).text.includes('FR-SKU-49'), true, 'full list kept when asked');
}

// item 9: headline first
{
  const tat = '| In-transit age | Share |\n|---|---|\n| 0–2 days | 30.10% |\n| 2–4 days | 43.55% |\n| 4+ days | 26.35% |';
  const h = headlineFirst(tat);
  ok(h.startsWith('**43.55%** — 2–4 days'), h.split('\n')[0]);
  const moved = headlineFirst('### Delivery by courier\n\n| Courier | Delivered |\n|---|---|\n| A | 80% |\n\nOverall delivered is **85.62%** last month.');
  ok(moved.startsWith('Overall delivered is **85.62%** last month.'), moved.split('\n')[0]);
  eq(headlineFirst('**₹32.33 Cr** D2C gross.\n\n| a | b |\n|---|---|\n| x | 1 |'), '**₹32.33 Cr** D2C gross.\n\n| a | b |\n|---|---|\n| x | 1 |');
}

// item 10: claims must match numbers
{
  const t = '**₹32.33 Cr** D2C gross, Nov.\n\n| Category | Gross |\n|---|---|\n| Footwear | ₹10.00 Cr |\n| Orthotics | ₹5.68 Cr |\n| Pillows | ₹4.00 Cr |\n\nFootwear and Orthotics together account for the majority of D2C gross revenue.';
  const c = claimCheck(t);
  ok(c.text.includes('together account for 48.5% of D2C gross revenue'), c.text.split('\n').at(-1));
  const fine = '**₹10 Cr** total.\n\n| Category | Gross |\n|---|---|\n| Footwear | ₹6.00 Cr |\n| Orthotics | ₹1.00 Cr |\n\nFootwear makes up the majority of gross.';
  eq(claimCheck(fine).fixes.length, 0, '60% is a majority');
  eq(claimCheck('Most of the orders (38%) were COD.').text, 'A large part of the orders (38%) were COD.');
  const d = claimCheck('Spend doubled from ₹4.00 L to ₹6.00 L.');
  ok(d.text.includes('grew 50%'), d.text);
  eq(claimCheck('Spend doubled from ₹4.00 L to ₹8.10 L.').fixes.length, 0);
}

// length trim keeps the headline and the table
{
  const prose = Array.from({ length: 12 }, (_, i) => `Paragraph ${i} explains something at length with words and more words.`).join('\n\n');
  const t = `**₹1.00 Cr** gross.\n\n| a | b |\n|---|---|\n| x | 1 |\n\n${prose}`;
  const r = trimToLimit(t, 400);
  ok(r.length <= 400 && r.startsWith('**₹1.00 Cr**') && r.includes('| x | 1 |'), r);
}


// item 18: counts add up
{
  const { fixCounts } = await import('../lib/answerFix.js');
  eq(fixCounts('**52 products** have Critical stock. Top 10 below; the remaining 25 products are smaller.'), '**52 products** have Critical stock. Top 10 below; the remaining 42 products are smaller.');
  eq(fixCounts('Showing top 10 of 52. 25 more — ask for the full list.'), 'Showing top 10 of 52. 42 more — ask for the full list.');
  eq(fixCounts('52 products; top 10 shown. Restock takes 3 more days.'), '52 products; top 10 shown. Restock takes 3 more days.');
}
// item 11: one inventory data time, IST
{
  const { inventoryDataTime, istTime } = await import('../lib/dates.js');
  eq(inventoryDataTime({ asOf: '2026-12-19T14:18:22.790Z', lastSnapshotUpdated: '2026-12-19T03:44:53.830Z' }), '19 Dec 09:14 IST', 'snapshot time, in IST');
  eq(istTime('nope'), 'n/a');
}
// items 16 + 21: weekday pairs and openers
{
  const { fixWeekdays, wrongWeekdays, sanitizeAnswer, auditAnswer } = await import('../lib/answerGuard.js');
  const now = new Date('2026-12-20T06:00:00Z');
  eq(fixWeekdays("previous week's Sunday (7 Dec)", now), "previous week's Monday (7 Dec)");
  eq(wrongWeekdays("previous week's Sunday (7 Dec)", now).length, 1, 'wrong pair is rejected by the audit');
  eq(sanitizeAnswer('The full definitions are loaded.\n\nSure, **₹1.00 Cr** net revenue.', { now }), '**₹1.00 Cr** net revenue.');
  eq(sanitizeAnswer("Here's the D2C P&L for Nov: net revenue **₹1.00 Cr**.", { now }), 'D2C P&L for Nov: net revenue **₹1.00 Cr**.');
  eq(sanitizeAnswer('Let me pull the numbers.\n**₹1.00 Cr** gross.', { now }), '**₹1.00 Cr** gross.');
  ok(auditAnswer('net revenue', 'Here is the data I found for you: ₹1 Cr')[6], 'opener flagged');
}
console.log(`test-answer-fix: ${n} checks passed (with items 11, 16, 18, 21)`);
// item 23: a quantity question never ends without a quantity or what is missing
{
  const { quantityBackstop } = await import('../lib/answerFix.js');
  const q = 'how much FR-OPC-M1 should we send to BLR';
  ok(quantityBackstop(q, 'BLR has low stock and sells well.').startsWith('**Quantity not computed yet** — missing:'), 'no quantity → missing line first');
  eq(quantityBackstop(q, '**Send 240 units** of FR-OPC-M1 to BLR.'), '**Send 240 units** of FR-OPC-M1 to BLR.');
  eq(quantityBackstop('BLR stock of FR-OPC-M1', 'BLR has 40 units.'), 'BLR has 40 units.');
  console.log(`test-answer-fix: ${n} checks passed (with item 23)`);
}

// item 22: % change in the headline of a change question
{
  const { changeHeadline } = await import('../lib/answerFix.js');
  const q = 'How did MyFrido revenue change vs previous period this month?';
  eq(changeHeadline(q, '**MyFrido revenue: ₹1.20 Cr vs ₹1.41 Cr** in the same days last month.\n\nMore text.'),
    '**MyFrido revenue: ₹1.20 Cr vs ₹1.41 Cr** (−14.9%) in the same days last month.\n\nMore text.');
  eq(changeHeadline(q, 'MyFrido revenue went from ₹1.41 Cr to ₹1.20 Cr.'), 'MyFrido revenue went from ₹1.41 Cr to ₹1.20 Cr (−14.9%).');
  eq(changeHeadline('RTO % this month compared to last month', '**RTO 7.4%, down from 6.9%** last month.'), '**RTO 7.4%, down from 6.9%** (+0.5 pp) last month.');
  eq(changeHeadline('D2C orders last week vs the week before', 'D2C orders: 12,400 vs 10,000.'), 'D2C orders: 12,400 vs 10,000 (+24.0%).');
  // canary8 row 210 (23 Dec): a long bracket with period + counts after the current value still gets the pp change
  eq(changeHeadline('Bluedart RTO % this month vs last month',
    '**Not comparable yet** — Bluedart RTO % is **6.7%** (1–22 Dec 2026, 6,844 RTOs of 1,01,469 shipments), vs **12.3%** (1–22 Nov 2026, 10,053 of 81,976 shipments).'),
    '**Not comparable yet** — Bluedart RTO % is **6.7%** (1–22 Dec 2026, 6,844 RTOs of 1,01,469 shipments), vs **12.3%** (−5.6 pp) (1–22 Nov 2026, 10,053 of 81,976 shipments).');
  const has = '**MyFrido revenue ₹1.20 Cr, down 14.9%** vs ₹1.41 Cr.';
  eq(changeHeadline(q, has), has, 'a headline that already gives the change is left alone');
  eq(changeHeadline(q, '**MyFrido revenue ₹1.20 Cr (−14.9%)** vs ₹1.41 Cr.'), '**MyFrido revenue ₹1.20 Cr (−14.9%)** vs ₹1.41 Cr.');
  eq(changeHeadline('What was MyFrido revenue this month?', 'MyFrido ₹1.20 Cr vs ₹1.41 Cr.'), 'MyFrido ₹1.20 Cr vs ₹1.41 Cr.', 'not a change question');
  eq(changeHeadline(q, 'Revenue ₹1.20 Cr vs 38% last month.'), 'Revenue ₹1.20 Cr vs 38% last month.', 'different kinds: no %');
  eq(changeHeadline(q, 'Revenue fell in 7 Dec vs 30 Nov week.'), 'Revenue fell in 7 Dec vs 30 Nov week.', 'dates are not values');
}

// item 19: one COGS note, from the pnl tool line only
{
  const { cogsNoteFix } = await import('../lib/answerFix.js');
  const note = 'Nov 2026 uses its own per-SKU cost (actual)';
  const ans = '**D2C CM2 ₹2.10 Cr** on net revenue ₹18.4 Cr.\n\n| Metric | Value |\n|---|---|\n| COGS | ₹5.2 Cr |\n\nCOGS for November is carried forward from October. Note: COGS uses estimated costs for new SKUs.\n\nSource: P&L · D2C · Nov 2026';
  const out = cogsNoteFix(ans, note);
  eq((out.match(/COGS basis:/g) || []).length, 1, 'exactly one note');
  ok(out.includes('COGS basis: Nov 2026 uses its own per-SKU cost (actual).\n\nSource: P&L'), 'note copied as given, before the Source line');
  ok(!/carried forward from October|estimated costs/.test(out), 'reworded notes removed');
  ok(out.includes('| COGS | ₹5.2 Cr |') && out.startsWith('**D2C CM2 ₹2.10 Cr**'), 'figures and table kept');
  eq(cogsNoteFix('COGS was ₹5.2 Cr, 28% of net.', note), 'COGS was ₹5.2 Cr, 28% of net.\n\nCOGS basis: Nov 2026 uses its own per-SKU cost (actual).', 'a figure sentence stays; note appended');
  eq(cogsNoteFix('CM2 ₹2.1 Cr.', note), 'CM2 ₹2.1 Cr.', 'no COGS in the answer → no note');
  eq(cogsNoteFix(ans, null), ans, 'no P&L result → unchanged');
  eq(cogsNoteFix(ans, 'not available'), ans, 'tool had no COGS month → unchanged');
  const twice = cogsNoteFix(cogsNoteFix(ans, note), note);
  eq((twice.match(/COGS basis:/g) || []).length, 1, 'idempotent');
  const f = finishAnswer(ans, { question: 'Full D2C P&L for last month', cogsNote: note });
  ok(f.fixes.includes('cogs_note') && (f.text.match(/COGS basis:/g) || []).length === 1, 'finishAnswer applies it');
  console.log(`test-answer-fix: ${n} checks passed (with items 19 and 22)`);
}

// item 20: "Not comparable yet" line when the period is unsettled and the model left it out
{
  const { unsettledFix } = await import('../lib/answerFix.js');
  const u = { label: '1–16 Dec 2026', ago: 1 };
  ok(unsettledFix('**RTO % 7.4% vs 6.9%** (+0.5 pp).', u).startsWith('**Not comparable yet** — 1–16 Dec 2026 ended 1 day ago;'), 'line added first');
  eq(unsettledFix('Not comparable yet: Dec is still settling. RTO 7.4% vs 6.9%.', u), 'Not comparable yet: Dec is still settling. RTO 7.4% vs 6.9%.', 'model already said it');
  eq(unsettledFix('RTO 7.4%.', null), 'RTO 7.4%.', 'settled → unchanged');
  const f = finishAnswer('**RTO 7.4% vs 6.9%**', { question: 'RTO % this month vs last month', unsettled: u });
  ok(f.fixes.includes('unsettled') && f.fixes.includes('change_pct') && /\(\+0\.5 pp\)/.test(f.text), 'finishAnswer: pp change and the unsettled line');
  console.log(`test-answer-fix: ${n} checks passed (with item 20)`);
}

// 21 Dec 2026 canary 00110-bac fixes: table caps, bucket %, hedges, headline, % change
{
  const { isRankedList, bucketShares, dropHedges, changeHeadline } = await import('../lib/answerFix.js');
  const { lengthLimit, sanitizeAnswer, wrongWeekdays } = await import('../lib/answerGuard.js');
  const rowsOf = t => t.split('\n').filter(l => /^\|/.test(l) && !/^\|[\s:|-]+\|$/.test(l)).length - 1;   // data rows of one table
  const tbl = (head, rows) => [`| ${head.join(' | ')} |`, `|${' --- |'.repeat(head.length)}`, ...rows.map(r => `| ${r.join(' | ')} |`)].join('\n');
  // 1a. Full D2C P&L: 14-line waterfall, a 10-row product table and a long note → nothing cut, prose goes first
  const pnlLines = ['Gross Revenue (inc GST)', 'Returns & Cancellations', 'Net Revenue', 'COGS', 'Gross Margin', 'Packaging', 'Logistics', 'Payment gateway fees', 'CM1', 'Marketing (ads)', 'Other S&D', 'CM2', 'Fixed costs', 'EBITDA'];
  const pnl = tbl(['Metric', '₹', '% of Net Rev'], pnlLines.map((l, i) => [l, `₹${(20 - i).toFixed(2)} Cr`, `${(40 - i).toFixed(1)}%`]));
  const prods = tbl(['Product', 'Category', 'CM1', 'CM2'], Array.from({ length: 10 }, (_, i) => [`Product ${i + 1}`, 'Orthotics', `₹${90 - i * 5}.00 L`, `₹${30 - i}.00 L`]));
  const longPnl = `**D2C Net Revenue: ₹22.55 Cr · CM1: ₹9.14 Cr (40.5%) · CM2: ₹1.80 Cr (8.0%)**\n\n${pnl}\n\n${'Commentary on the month. '.repeat(30)}\n\n### Top 10 Products by CM1\n\n${prods}\n\n${'More commentary here. '.repeat(30)}\n\nSource: P&L page · D2C · Nov 2026`;
  const fp = finishAnswer(longPnl, { question: 'Full D2C P&L for last month', limit: lengthLimit('Full D2C P&L for last month') });
  ok(pnlLines.every(l => fp.text.includes(`| ${l} |`)), 'P&L waterfall: every line kept (CM1, CM2, EBITDA)');
  ok(prods.split('\n').every(l => fp.text.includes(l)), 'product table of 10 rows kept whole');
  ok(!/more — ask for the full list/.test(fp.text) && !/Commentary on the month/.test(fp.text), 'no "N more"; prose dropped first');
  ok(!isRankedList(['Metric', '₹'], pnlLines.map(l => [l, '₹1 Cr'])), 'P&L table is not a ranked list');
  // 1b. ≤ 12 rows never cut (8 couriers; 12 channels)
  const cour = tbl(['Courier', 'Shipments', 'Delivery %', 'RTO %', 'EDD Breach %'], Array.from({ length: 8 }, (_, i) => [`Courier ${i + 1}`, `${20 - i},000`, `${90 - i}.0%`, `${5 + i}.0%`, `${8 + i}.0%`]));
  const fc = finishAnswer(`**Delivery rate 85.62% · RTO 10.64%** in Nov 2026.\n\n${cour}\n\n${'Notes. '.repeat(200)}\n\nSource: Logistics`, { question: 'Delivery rate and RTO % by courier, last month', limit: 900 });
  eq(rowsOf(fc.text.split('\n\n').find(p => p.startsWith('| Courier'))), 8, 'all 8 couriers kept, even over the length limit');
  // 1c. a ranked list over 12 rows: top 10 (or the N asked), the text's count fixed, the model's "more" line replaced
  const neg = tbl(['Product', 'Category', 'CM1', 'Mktg Spend', 'CM2'], Array.from({ length: 25 }, (_, i) => [`Product ${i + 1}`, 'Cushions', '₹1.00 L', '₹2.00 L', `-₹${(25 - i) / 5} L`]));
  const fn = finishAnswer(`**52 of 234 D2C products had negative CM2 in Nov 2026.** The top 25 by most negative CM2 are below; 27 more have smaller negative values.\n\n${neg}\n\n15 more — ask for the full list.\n\nSource: P&L`, { question: 'Which D2C products have negative CM2 last month?', limit: 1800 });
  ok(/The top 10 by most negative CM2 are below; 42 more have smaller negative values\./.test(fn.text) && rowsOf(fn.text) === 10 && /^42 more — ask for the full list\./m.test(fn.text) && (fn.text.match(/more — ask for the full list/g) || []).length === 1, 'ranked 25 → top 10: "top 25" → "top 10", "27 more" → "42 more", one "42 more" line');
  const f25 = finishAnswer(`**Top 25 SKUs by revenue**\n\n${neg}`, { question: 'top 25 SKUs by revenue last month' });
  eq(rowsOf(f25.text), 25, '"top 25" asked → 25 rows kept');
  // 1d. TAT buckets: 8 couriers kept, bucket % computed in code, the hedge line removed
  const tat = tbl(['Courier', 'Delivered', '0–2 d', '2–4 d', '4–5 d', '5+ d'], [['Bluedart', '1,10,310', '14,516', '55,285', '17,985', '22,524'], ['ElasticRun', '19,555', '16,300', '2,851', '210', '194'], ...Array.from({ length: 6 }, (_, i) => [`C${i}`, '100', '40', '30', '20', '10'])]);
  const ft = finishAnswer(`Avg in-transit: **3.46 days** across 1,79,884 delivered shipments.\n\n${tat}\n\nPer-courier shares are not pre-computed — the raw counts are shown above.\n\nSource: Logistics`, { question: 'in-transit TAT buckets last month', limit: 900 });
  ok(/\| Bluedart \| 1,10,310 \| 14,516 \(13%\) \| 55,285 \(50%\) \| 17,985 \(16%\) \| 22,524 \(20%\) \|/.test(ft.text), 'bucket % added per courier');
  ok(rowsOf(ft.text) === 8 && !/not pre-computed/.test(ft.text), 'all 8 couriers, hedge removed');
  eq(bucketShares(tbl(['Courier', 'Delivered', '0–2 d', '2–4 d'], [['X', '100', '10', '20']])).includes('%'), false, 'buckets that do not add up to the total: no % (never guessed)');
  // 4. % change in the headline when a period sits between value and "up from"
  ok(/₹17\.56 Cr \(1–19 Dec 2026\), up from ₹17\.48 Cr \(\+0\.5%\)/.test(changeHeadline('How did MyFrido revenue change vs previous period this month?', '**MyFrido gross revenue is ₹17.56 Cr (1–19 Dec 2026), up from ₹17.48 Cr (1–19 Nov 2026) — a modest increase.**')), 'MyFrido: +0.5% in the headline');
  // 4. AOV whole rupees on the agent path (table row label, and "from ₹1,726 to ₹1,624")
  const aov = sanitizeAnswer('| Metric | 1–19 Dec 2026 | 1–19 Nov 2026 |\n|---|---|---|\n| Gross Revenue | ₹17,56,00,000 | ₹17,48,00,000 |\n| AOV | ₹1,624 | ₹1,726 |\n\nAOV dropped from ₹1,726 to ₹1,624.', { now: new Date('2026-12-20T15:00:00Z') });
  ok(/\| AOV \| ₹1,624 \| ₹1,726 \|/.test(aov) && /from ₹1,726 to ₹1,624/.test(aov) && /₹17\.56 Cr/.test(aov) && !/K\b/.test(aov), 'AOV stays whole rupees; totals still Cr');
  // 3. weekday labels on ranges
  const wk = sanitizeAnswer('**D2C gross revenue was ₹5.67 Cr (7–13 Dec, Sun–Sun), down from ₹10.17 Cr (30 Nov – 6 Dec, Sun–Sun).**\n\nSource: Sales · 30 Nov – 6 Dec 2026 vs 7–13 Dec 2026 (Sun–Sun, IST)', { now: new Date('2026-12-20T15:00:00Z') });
  ok(!/Sun–Sun/.test(wk) && (wk.match(/Mon–Sun/g) || []).length === 3, 'range weekday pairs fixed to Mon–Sun');
  ok(wrongWeekdays('7–13 Dec, Sun–Sun', new Date('2026-12-20T15:00:00Z')).length === 1, 'audit flags a wrong range label');
  // 5. headline first: a title line is not a headline
  const fh = finishAnswer(`Full D2C P&L for November 2026:\n\n**D2C Net Revenue: ₹22.55 Cr · CM1: ₹9.14 Cr (40.5%) · CM2: ₹1.80 Cr (8.0%)**\n\n${pnl}`, { question: 'Full D2C P&L for last month' });
  ok(fh.text.startsWith('**D2C Net Revenue: ₹22.55 Cr') && !/Full D2C P&L for November 2026:/.test(fh.text), 'P&L: value line first, the title lead-in dropped');
  const cats = tbl(['Category', 'Gross Revenue', 'Orders'], [['Footwear', '₹8.31 Cr', '52,777'], ['Orthotics', '₹7.37 Cr', '83,303']]);
  const fk = finishAnswer(`**Top 5 D2C categories by gross revenue — Nov 2026 (1–30 Nov)**\n\n${cats}\n\nFootwear leads.`, { question: 'Top 5 D2C categories by gross revenue last month' });
  ok(fk.text.startsWith('**₹8.31 Cr** — Footwear'), 'top-5 title: headline built from the table first');
  const fl = finishAnswer('**1. Channel scope**\n\nAvg Sale counts every channel; DRR counts Shopify only.', { question: 'Why is Avg Sale different from DRR?' });
  ok(fl.text.startsWith('**1. Channel scope**'), 'a numbered section title is not moved as a headline');
  // 6. hedges: computed in code when both values are there, else removed
  const h1 = dropHedges('- **Volume:** Dec has 1,39,065 shipments vs 1,17,971 in Nov (+18% is not available from the page). Bluedart is largest.');
  ok(/1,17,971 in Nov \(\+17\.9%\)\. Bluedart is largest\./.test(h1), 'bracketed hedge → change computed in code');
  const h2 = dropHedges('Nearly 14% of Dec shipments are still in transit (the precise share is not available from the page).');
  eq(h2, 'Nearly 14% of Dec shipments are still in transit.', 'bracketed hedge without two values → removed');
  eq(dropHedges('No CN data has been uploaded for Nov 2026.'), 'No CN data has been uploaded for Nov 2026.', 'a real "no data" statement stays');
  console.log(`test-answer-fix: ${n} checks passed (with the 21 Dec canary fixes)`);
}
