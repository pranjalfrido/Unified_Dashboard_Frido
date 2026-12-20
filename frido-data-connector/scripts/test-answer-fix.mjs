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
  ok(c.text.includes('together account for 48% of D2C gross revenue'), c.text.split('\n').at(-1));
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
