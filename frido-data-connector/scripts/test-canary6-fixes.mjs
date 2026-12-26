// Phase 2 canary 00116-xaw (21 Dec 2026) fixes, on the answers the canary gave (C:\temp\navai-canary5-6q.json) and the committed
// data files (public/pnl-data*.json, public/inv-data-7d.json):
//   1. "% of change" only when every contributor fits inside the net change; otherwise % of the previous period
//      ("Orthopaedic Heating Belt +₹11.23 L (+2.2% of change)" with a net change of ₹8.26 L)
//   2. ASP / AOV in whole rupees after an arrow ("₹1,392 → ₹1.34 K")
//   3. the transfer answer is the same on the fast lane and the slow path for the same file, and shows its 7-day window
//   4. table-less SQL probes ("SELECT 1") are not run
//   5. category totals served from memory (catMap for a file's own range, else the daily SKU copy)
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { captureSalesDaily, periodCompare, compareShareFix, perUnitWholeFix, categoryTotals, planCategory, _resetSalesDaily } from '../lib/periodCompare.js';
import { sanitizeAnswer } from '../lib/answerGuard.js';
import { buildInventoryIndex, transferAnswer, windowText } from '../lib/inventoryProducts.js';
import { addFileEntries, INV_INDEX } from '../lib/snapshot.js';
import { isProbeSql } from '../lib/dates.js';
import { resolveDateRange } from '../lib/dateRange.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.equal(a, b, m); n++; };
const pub = f => join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'public', `${f}.json`);

// ── 1. share of the change ───────────────────────────────────────────────────────────────────────────────────────────
const tool = 'period_compare → D2C gross revenue\n== headline\nmetric\tcurrent\tprevious\tchange\tchange_pct\ngross_revenue\t₹5.03 Cr (raw 50300000)\t₹4.95 Cr (raw 49474000)\t₹8.26 L (raw 826000)\t+1.7%';
const bullets = `**Top 3 contributors to the ₹8.26 L change:**
- **Orthopaedic Heating Belt** +₹11.23 L (+2.2% of change): 520 units vs just 2 the prior week.
- **Orthotics Heel Protector** +₹8.48 L (+1.7% of change): strong unit growth (1,797 → 2,799).
- **Pillows** −₹10.36 L (−2.1% of change): units fell 4,956 → 4,232.`;
const fixed = compareShareFix(bullets, [tool]);
ok(!/% of change/.test(fixed), 'no "% of change" left when contributors exceed the net change');
ok(/\+₹11\.23 L \(\+2\.3% of the previous period\)/.test(fixed), fixed);
ok(/−₹10\.36 L \(−2\.1% of the previous period\)/.test(fixed), fixed);
eq(compareShareFix('- **X** +₹4.13 L (50.0% of the change)', [tool]), '- **X** +₹4.13 L (50.0% of the change)', 'a right share that fits stays');
eq(compareShareFix('- **Y** +₹4.13 L (20.0% of the total change)', [tool]), '- **Y** +₹4.13 L (50.0% of the total change)', 'a wrong share that fits is recomputed');
eq(compareShareFix(bullets, []), bullets, 'no period_compare result: unchanged');

if (existsSync(pub('pnl-data')) && existsSync(pub('pnl-data-lastmonth'))) {
  _resetSalesDaily();
  for (const f of ['pnl-data-lastmonth', 'pnl-data']) captureSalesDaily(f, JSON.parse(readFileSync(pub(f), 'utf8')));
  for (const [cur, prev] of [[['2026-12-07', '2026-12-13'], ['2026-11-30', '2026-12-06']], [['2026-12-08', '2026-12-14'], ['2026-12-01', '2026-12-07']], [['2026-12-01', '2026-12-18'], ['2026-11-01', '2026-11-18']]]) {
    const r = periodCompare({ scope: 'd2c', current: { start: cur[0], end: cur[1] }, previous: { start: prev[0], end: prev[1] } });
    ok(r.ok, r.text);
    ok(!/\u0000/.test(r.text), 'no placeholder left');
    const net = Math.abs(r.meta.dGross);
    const changes = [...r.text.matchAll(/^[^\n]*\t[^\t\n]*\(raw -?\d+\)\t[^\t\n]*\(raw -?\d+\)\t[^\t\n]*\(raw (-?\d+)\)/gm)].slice(1).map(m => Math.abs(Number(m[1])));
    const effects = [...r.text.matchAll(/^(?:volume \(units\)|price \/ mix \(ASP\)|orders|order value \(AOV\))\t[^\t]*\(raw (-?\d+)\)/gm)].map(m => Math.abs(Number(m[1])));
    const fits = [...changes, ...effects].every(x => x <= net * 1.0005 + 1);
    eq(r.meta.ofChange, fits, `${cur} ofChange=${r.meta.ofChange} but parts ${fits ? 'fit' : 'exceed'} the net ${net}`);
    ok(fits ? /share_of_(?:total_)?change/.test(r.text) && !/pct_of_previous_total/.test(r.text) : /pct_of_previous_total/.test(r.text) && !/share_of_(?:total_)?change/.test(r.text), 'column name follows the rule');
    ok(fits ? /share of the change/.test(r.text) : /never "% of the change"/.test(r.text), 'WRITE line follows the rule');
  }
}

// ── 2. whole rupees for ASP / AOV ────────────────────────────────────────────────────────────────────────────────────
const wow = 'The growth was entirely volume-driven: +5.4% more units added ₹26.84 L, while a lower ASP (₹1,392 → ₹1,340) offset ₹18.58 L of that gain.';
const g = sanitizeAnswer(wow, { pageData: true, evidence: '' });
ok(/ASP \(₹1,392 → ₹1,340\)/.test(g), g);
ok(/₹26\.84 L/.test(g) && /₹18\.58 L/.test(g), 'totals keep L');
ok(/AOV ₹1,694 -> ₹1,702/.test(sanitizeAnswer('AOV ₹1,694 -> ₹1,702 while gross ₹5,03,00,000 rose', { pageData: true, evidence: '' })), 'ASCII arrow too');
ok(/₹5\.03 Cr/.test(sanitizeAnswer('gross ₹4.95 Cr → ₹50,300,000', { pageData: true, evidence: '' })), 'a total after an arrow is still a total');
const pcTool = 'price / mix (ASP)\t₹-18.58 L (raw -1858000)\t-225.0%\tASP ₹1,392 → ₹1,339 (gross ÷ units)';
eq(perUnitWholeFix('while a lower ASP (₹1,392 → ₹1.34 K) offset ₹18.58 L of that gain.', [pcTool]), 'while a lower ASP (₹1,392 → ₹1,339) offset ₹18.58 L of that gain.', 'K value after an arrow → whole rupees from the tool');
eq(perUnitWholeFix('gross ₹1.34 K', [pcTool]), 'gross ₹1.34 K', 'not an ASP / AOV: unchanged');
eq(perUnitWholeFix('ASP ₹2.10 K', [pcTool]), 'ASP ₹2.10 K', 'no tool value that rounds to it: unchanged');

// ── 3. transfer: same file, same numbers on both paths ────────────────────────────────────────────────────────────────
if (existsSync(pub('inv-data-7d'))) {
  const inv = JSON.parse(readFileSync(pub('inv-data-7d'), 'utf8'));
  const slow = buildInventoryIndex(inv);
  const entries = {};
  addFileEntries(entries, 'inv-data-7d', inv);
  const fast = entries[INV_INDEX];
  ok(fast && slow, 'both indexes built');
  for (const q of ['How much FR-OPC-M1 should we send to BLR to cover 40 days?', 'transfer FR-OPPC-M1 to KOL for 30 days', 'how many FR-OPC-L1 to send to GGN']) {
    const a = transferAnswer(fast, q), b = transferAnswer(slow, q);
    eq(a.ok, b.ok, q);
    eq(a.text, b.text, `same answer on both paths: ${q}`);
    if (a.ok) ok(a.text.includes(`7-day avg sale ${windowText(inv.avgSaleWindow)}`), `window in the source line: ${a.text.slice(-160)}`);
  }
}
eq(windowText({ start: '2026-12-14', end: '2026-12-20' }), '14–20 Dec');
eq(windowText({ start: '2026-11-28', end: '2026-12-04' }), '28 Nov – 4 Dec');
eq(windowText(null), null);

// ── 4. SQL probes ────────────────────────────────────────────────────────────────────────────────────────────────────
for (const q of ['SELECT 1', 'select 1 as ok', "SELECT CURRENT_DATE('Asia/Kolkata')", '-- from x\nSELECT 1', "SELECT 'from' AS f"]) ok(isProbeSql(q), `probe: ${q}`);
for (const q of ['SELECT x FROM `frido-429506.production.t` LIMIT 5', 'WITH a AS (SELECT 1 AS v) SELECT * FROM a', 'select count(*) from t where d = current_date()', 'SHOW TABLES']) ok(!isProbeSql(q), `real: ${q}`);

// ── 5. category totals ───────────────────────────────────────────────────────────────────────────────────────────────
if (existsSync(pub('pnl-data-lastmonth'))) {
  const now = new Date('2026-12-19T10:00:00+05:30');
  const plan = planCategory('Top 5 D2C categories by gross revenue last month', q => resolveDateRange(q, now));
  eq(JSON.stringify(plan), JSON.stringify({ scope: 'd2c', start: '2026-11-01', end: '2026-11-30', level: 'category' }));
  const t0 = Date.now();
  const r = categoryTotals(plan);
  ok(Date.now() - t0 < 200, 'from memory');
  ok(r.ok && r.meta.exact, 'last month = the file range: the page\'s own category table');
  ok(/^1\tFootwear\t₹8\.31 Cr \(raw \d+\)\t25\.7%\t52,777\t65,112$/m.test(r.text), r.text.split('\n').slice(4, 6).join(' / '));
  ok(/^2\tOrthotics\t₹7\.37 Cr[^\n]*\t83,303\t91,259$/m.test(r.text), 'orders and units as the bq answer');
  ok(/^TOTAL\tall 12 categories\t₹32\.33 Cr/m.test(r.text), 'total = D2C gross (P&L gross ₹32.33 Cr)');
  const d = categoryTotals({ ...plan, daily: true });
  const raw = t => Number(/^TOTAL\t[^\t]*\t[^\t]*\(raw (\d+)\)/m.exec(t)[1]);
  ok(Math.abs(raw(d.text) - raw(r.text)) / raw(r.text) < 0.001, `daily sum matches the category table: ${raw(d.text)} vs ${raw(r.text)}`);
  ok(!/\torders\t/.test(d.text) && /NOTE: orders by category/.test(d.text), 'daily sum: no orders column');
  const sub = categoryTotals({ scope: 'myfrido', start: '2026-11-01', end: '2026-11-30', level: 'sub_category' });
  ok(sub.ok && /sub_category/.test(sub.text), 'MyFrido sub-categories from the daily copy');
  for (const q of ['Why did category sales drop last week?', 'category return rate last month', 'Top categories on Amazon last month', 'Footwear vs Orthotics sales last month', 'top products last month']) eq(planCategory(q, x => resolveDateRange(x, now)), null, `not routed: ${q}`);
  ok(!categoryTotals({ scope: 'amazon', start: '2026-11-01', end: '2026-11-30' }).ok, 'marketplace: not covered');
  ok(!categoryTotals({ scope: 'd2c', start: '2026-10-01', end: '2026-10-31' }).ok, 'outside the files: not covered');
}

console.log(`test-canary6-fixes: ${n} checks passed`);
