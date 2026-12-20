// Answer quality guard (lib/answerGuard.js, lib/answerRules.js, product CM2 in lib/pnlTool.js). Offline: no BigQuery, no Supabase, no model.
//   node scripts/test-answer-guard.mjs
import { sanitizeAnswer, auditAnswer, lengthLimit, weekdayOf, fixWeekdays } from '../lib/answerGuard.js';
import { productMarginLines } from '../lib/pnlTool.js';
import { formatRupees, formatTsv, formatValueByName } from '../lib/format.js';
import { datesBlock } from '../lib/dates.js';
import { ANSWER_RULES } from '../lib/answerRules.js';
import { buildCatalog, matchProducts } from '../lib/productMatch.js';

let bad = 0;
const check = (n, c, x = '') => { console.log(`${c ? 'OK  ' : 'FAIL'} ${n}${!c && x ? ' -> ' + x : ''}`); if (!c) bad++; };
const NOW = new Date('2026-12-20T05:00:00Z');
const S = (t, o = {}) => sanitizeAnswer(t, { now: NOW, ...o });

// 2. raw rupees
check('"(raw N)" removed', S('Gross ₹2.14 Cr (raw 21365735) and CM1 **−₹37,553 (raw −37553)**').indexOf('raw') < 0);
check('plain rupees become K', S('CM1 -₹37,553 on ₹1.62 L').includes('-₹37.55 K') && !S('x ₹37,553').includes('37,553'));
check('small rupees stay', S('ASP ₹499').includes('₹499'));
check('one formatter: K tier', formatRupees(37553) === '₹37.55 K' && formatRupees(999) === '₹999' && formatRupees(1.5e5) === '₹1.50 L');
check('table cells cleaned', S('| A | ₹1.78 Cr (raw 17804406) |\n|---|---|').startsWith('| A | ₹1.78 Cr |'));

// 3. internal names
const i1 = S('Net is ₹14.27 Cr. The previous net of ₹14.27 Cr is from `shopify.prevNetCalc.netRev`.\n| 30 Nov | ₹1.29 Cr (Shopify daily, from dailyArr) |');
check('field paths / dailyArr removed', !/prevNetCalc|dailyArr|shopify\./.test(i1) && i1.includes('₹14.27 Cr'), i1);
check('"tool" / "connector result" / PAGE METRICS / SQL sentences dropped', !/tool|connector|PAGE METRICS|SQL/i.test(S('Revenue is ₹1.00 Cr. It is not returned by the tool. PAGE METRICS shows it. The SQL used a join.')));
const src = S('Source: Inventory Health `inv-data-7d` (avg sale) · Sales tab `bq` endpoint (DRR) · `aggregated_uniware_sales_report`');
check('source line keeps pages, loses names', /Inventory Health/.test(src) && !/inv-data|bq|aggregated_uniware/.test(src), src);
check('real words are not internal (iPhone, MyFrido, SKU codes)', S('MyFrido iPhone FR-OPC-M1 Sales page').includes('MyFrido iPhone FR-OPC-M1 Sales page'));

// 5. weekdays from code
check('30 Nov 2026 is a Monday (code)', weekdayOf('2026-11-30') === 'Mon' && weekdayOf('2026-12-07') === 'Mon');
const w = S('| **30 Nov (Sun)** | x |\n| **7 Dec (Sun)** | y |\n| 8 Dec (Mon) | z |\nSun, 6 Dec was high');
check('wrong weekdays corrected', w.includes('30 Nov (Mon)') && w.includes('7 Dec (Mon)') && w.includes('8 Dec (Tue)') && w.includes('Sun, 6 Dec'), w);
check('audit flags the wrong weekday', !!auditAnswer('q', '30 Nov (Sun)', { now: NOW })[5]);
check('Dates block carries code weekdays', /2026-11-30 \(Mon\)/.test(datesBlock(NOW)) && /never work out or guess a weekday/.test(datesBlock(NOW)));
check('invented cause dropped, data cause kept', !/Cyber Monday/i.test(S('Revenue fell. The prior week had a sale (Cyber Monday). Orders fell 44%.', { evidence: 'daily rows' })) && /Cyber Monday/.test(S('It was Cyber Monday.', { evidence: 'campaign: cyber monday' })));
check('post-sale / sale event claims dropped', !/post-sale|sale event/i.test(S('### Why\n**2. The prior week included a large sale event**\nLast week was a normal post-sale week.\nOrders fell 53%.')));

// 6. format
const f = S('Great question. Here is the answer.\n\n---\n\n## A\n### B\nBody\n---\nMore');
check('filler opener, separators, heading levels', !/Great question/.test(f) && !/^---$/m.test(f) && !/^## /m.test(f) && /^### A/m.test(f) && /^### B/m.test(f), f);
check('lead-in line before a table dropped, number kept', S("Here's the full head-to-head:\n\n| a | b |").startsWith('| a | b |') && S("Here's the head-to-head for **Nov**: ₹1.00 Cr").includes('₹1.00 Cr'));
check('table separator rows survive', S('| a | b |\n|---|---|\n| 1 | 2 |').includes('|---|---|'));
check('limits: simple 900, why/P&L/planning 1800, detail = none', lengthLimit('Compare Delhivery vs Bluedart') === 900 && lengthLimit('Why did RTO change?') === 1800 && lengthLimit('Full D2C P&L for last month') === 1800 && lengthLimit('How much FR-OPC-M1 should we send to BLR to cover 40 days?') === 1800 && lengthLimit('Compare in detail') === null);
check('audit: over-length flagged', !!auditAnswer('Compare A vs B', 'x'.repeat(1000))[6] && !auditAnswer('Compare A vs B', 'x'.repeat(800))[6]);

// 7. Unverified prefix
check('Unverified prefix dropped on page data, kept otherwise', !/Unverified/.test(S('Unverified, please cross-check Logistics → Performance:\n\n**RTO 6%**')) && /Unverified/.test(S('Unverified, please cross-check Ads tab:\n\n**x**', { pageData: false })));

// 8. one figure
check('two-figures explanation dropped', !/both figures|sub-channel map/.test(S('**Net ₹12.49 Cr.** The MyFrido sub-channel net is ₹13.22 Cr per the sub-channel map, both figures differ.')));
check('blended AOV sentence dropped', !/blended/.test(S('AOV is ₹1,500.\nThe all-channel blended AOV is ₹1,200.')));

// 1. product noise
const R = (sub, cat, ...codes) => codes.map(c => ({ Product_Code: c, Name: `${sub} ${c}`, Sub_category: sub, Category_Name: cat }));
const cat = buildCatalog([...R('Full Finger With Touch Screen Finger Sport Gloves', 'Accessories', 'G1', 'G2', 'G3', 'G4'), ...R('Orthotics Posture Corrector', 'Orthotics', 'FR-OPC-M1'), ...R('Top Cover Seat', 'Mobility', 'TC1'), ...R('Last Mile Walker', 'Mobility', 'LM1'), ...R('Total Comfort Pillow', 'Pillows', 'TP1')]);
for (const q of ['Full D2C P&L for last month', 'Total revenue last week', 'Top 10 products by CM1', 'Why did revenue drop', 'Compare D2C vs Amazon CM1 %', 'last month sales', 'full break up of returns']) {
  check(`no product match for "${q}"`, matchProducts(cat, q).mentions.length === 0, JSON.stringify(matchProducts(cat, q).mentions.map(m => m.text)));
}
check('a named product still matches', matchProducts(cat, 'orthotics posture corrector sales').mentions.length === 1 && matchProducts(cat, 'full finger gloves sales').mentions.length === 1);
const op = S('**Full Finger With Touch Screen Finger Sport Gloves, 4 SKUs** — here is the full D2C P&L\n**₹32.33 Cr**', { productNamed: false });
check('product-match opener stripped when no product was named', !/SKUs/.test(op) && op.includes('here is the full D2C P&L'), op);
check('opener kept when a product was named', /4 SKUs/.test(S('**Gloves, 4 SKUs** — sales', { productNamed: true })));

// 4. product CM2 = the page's CM2 (financialRows.js), reported by the tool
const { buildFinancialRows } = await import('../../src/pnl/financialRows.js');
const { allRows } = buildFinancialRows({
  subCatData: { Orthotics: { 'Posture Corrector': { rev: 1180000, excRev: 1000000, units: 1000 } }, Mobility: { 'Walker Prime': { rev: 118000, excRev: 100000, units: 10 } }, Footwear: { 'Slipper': { rev: 236000, excRev: 200000, units: 100 } } },
  skuData: { Orthotics: { 'Posture Corrector': { 'FR-A': { rev: 1180000, excRev: 1000000, units: 1000 } } }, Mobility: { 'Walker Prime': { 'FR-W': { rev: 118000, excRev: 100000, units: 10 } } }, Footwear: { Slipper: { 'FR-S': { rev: 236000, excRev: 200000, units: 100 } } } },
  adSpendMap: { 'Posture Corrector': 50000, 'Walker Prime': 20000, Slipper: 90000 }, sndBySku: { 'FR-A': 100000, 'FR-W': 10000, 'FR-S': 30000 },
  cogsMonthlyMap: {}, startDate: '2026-11-01', endDate: '2026-11-30',
});
// exactly what the P&L page / bundle reports for each product
const margins = Object.fromEntries(allRows.filter(r => r.cm1 != null).map(r => [r.sc, { cat: r.cat, excRev: r.excRev, cm1: r.cm1, spend: r.spend, cm2: r.cm2 }]));
const lines = productMarginLines(margins);
const rowOf = sc => lines.find(l => l.startsWith(sc + '\t'))?.split('\t');
const raw = c => Number(/raw (-?[\d.]+)/.exec(c)?.[1]);
let same = true;
for (const r of allRows) { const x = rowOf(r.sc); if (!x || Math.abs(raw(x[6]) - Math.round(r.cm2)) > 1 || Math.abs(raw(x[3]) - Math.round(r.cm1)) > 1) same = false; }
check('tool product CM2 equals the page logic (CM1 - allocated marketing) on a fixture', same && allRows.every(r => Math.abs(r.cm2 - (r.cm1 - r.spend)) < 1e-6), JSON.stringify(allRows.map(r => [r.sc, r.cm1, r.spend, r.cm2])));
const negPage = allRows.filter(r => r.cm2 < 0).map(r => r.sc).sort().join();
const negIdx = lines.findIndex(l => l.startsWith('products with negative CM2'));
const negTool = lines.slice(negIdx + 2).filter(l => l.includes('\t')).map(l => l.split('\t')[0]).sort().join();
check('negative-CM2 list is the page\'s CM2 < 0 (not CM1 < 0)', negIdx > 0 && negTool === negPage && allRows.some(r => r.cm1 > 0 && r.cm2 < 0), `${negTool} vs ${negPage}`);
const noCm2 = productMarginLines({ A: { cat: 'x', excRev: 1000, cm1: -5 } });
check('without CM2 the tool says so plainly and never offers CM1 as CM2', noCm2.some(l => /NOT AVAILABLE/.test(l) && /never show CM1/.test(l)) && !noCm2.some(l => /negative CM2/.test(l)));
check('answer saying "CM2 is browser-computed" is flagged', !!auditAnswer('negative CM2', 'CM2 is browser-computed, not returned by the tool', { now: NOW })[4]);

// Rule 2 exemption (Suraj, 20 Dec 2026): per-order / per-unit / per-customer values stay whole rupees below ₹1 L; totals Cr / L / K.
check('formatter: AOV whole rupees', formatRupees(1694.45, { perUnit: true }) === '₹1,694');
check('formatter: CAC whole rupees', formatRupees(640.87, { perUnit: true }) === '₹641');
check('formatter: per-unit above ₹1 L still L', formatRupees(250000, { perUnit: true }) === '₹2.50 L');
check('formatter: totals stay Cr / L / K', formatRupees(609300000) === '₹60.93 Cr' && formatRupees(1753000) === '₹17.53 L' && formatRupees(37553) === '₹37.55 K');
const tsv = formatTsv('channel\tgross_rev\taov\tcac\tasp\tnet_revenue\nD2C\t323266353\t1783.2\t640.87\t1290.4\t225494214\nAmazon\t165570330\t1397.4\t0\t1250\t114807894', new Set());
check('tool table: aov / cac / asp columns whole rupees', /₹1,783 \(raw/.test(tsv) && /₹641 \(raw/.test(tsv) && /₹1,290 \(raw/.test(tsv), tsv);
check('tool table: gross / net columns Cr', /₹32\.33 Cr/.test(tsv) && /₹22\.55 Cr/.test(tsv), tsv);
check('scalar by name: cac_rs whole rupees, total_spend Cr', /^₹641 /.test(formatValueByName('cac_rs', 640.87)) && /^₹9\.01 Cr/.test(formatValueByName('total_spend', 90100000)));
const mixed = '**AOV ₹1,694** for Nov; CAC ₹641; ASP ₹1,290; cost per shipment ₹84; ₹1,250 per order; ₹3,400/day.\nGross ₹37,553 and ad spend ₹1,20,000.\n\n| Channel | Gross | AOV |\n|---|---|---|\n| D2C | ₹45,000 | ₹1,783 |';
const mixedOut = S(mixed);
check('sanitizer keeps per-order values whole', ['**AOV ₹1,694**', 'CAC ₹641', 'ASP ₹1,290', '₹1,250 per order', '₹3,400/day', '| ₹1,783 |'].every(x => mixedOut.includes(x)), mixedOut);
check('sanitizer converts totals', mixedOut.includes('Gross ₹37.55 K') && mixedOut.includes('ad spend ₹1.20 L') && mixedOut.includes('| ₹45.00 K |'), mixedOut);
check('"AOV was flat while gross ₹37,553": the gross is a total', S('AOV was flat while gross ₹37,553').includes('₹37.55 K'));
check('audit: whole-rupee AOV / CAC is not a rule-2 break', !auditAnswer("last month's AOV", '**₹1,694** · AOV · D2C + Amazon SC · Nov 2026\nCAC ₹641', { now: NOW })[2]);
check('audit: AOV written in K is a rule-2 break', !!auditAnswer("last month's AOV", 'AOV ₹1.69 K', { now: NOW })[2]);
check('audit: plain total is still a rule-2 break', !!auditAnswer('gross', 'Gross was ₹37,553', { now: NOW })[2]);

// rules reach the model
check('system rules cover all 8 points', [1, 2, 3, 4, 5, 6, 7, 8].every(n => new RegExp(`^${n}\\. `, 'm').test(ANSWER_RULES)) && /900/.test(ANSWER_RULES) && /1,800/.test(ANSWER_RULES));
process.exit(bad ? 1 : 0);
