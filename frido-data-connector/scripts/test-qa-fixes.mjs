// QA analyst fixes (31 Dec 2026, NAVAI_QA_FIXES=1; off = every answer as before). Golden cases = the live failures of the
// first QA run (C:\temp\NAVAI_QA_REPORT.md, results-before.json). Offline: a small catalog and synthetic P&L rows.
//   F1 "I couldn't find X. Did you mean…" only for a misspelt product word, never for everyday words
//   F2 headline "the largest of N" only for a share column and a real number (not S&D % / "not available")
//   F3 "all channels" + an additive sales metric = the all-channel total, not the blended per-unit P&L card
//   F4 (list follow-ups keep the list: NAVAI_LISTS, scripts/test-top20-chat.mjs)
//   F5 a metric the channel's P&L tab does not compute per product → said so, never "No Myntra products with CM2"
import { buildCatalog, matchProducts, typoOfProductWord } from '../lib/productMatch.js';
import { headlineFirst } from '../lib/answerFix.js';
import { parseIntent } from '../lib/intent.js';
import { topListText } from '../lib/topList.js';
import { lossListText } from '../lib/lossList.js';
import { understand } from '../lib/understand/index.js';

let n = 0, bad = 0;
const ok = (c, name, x = '') => { n++; if (!c) { bad++; console.log(`FAIL ${name}${x ? ` :: ${String(x).slice(0, 300)}` : ''}`); } };
const withQa = (on, f) => { const was = process.env.NAVAI_QA_FIXES; if (on) process.env.NAVAI_QA_FIXES = '1'; else delete process.env.NAVAI_QA_FIXES; try { return f(); } finally { if (was === undefined) delete process.env.NAVAI_QA_FIXES; else process.env.NAVAI_QA_FIXES = was; } };
const R = (sub, cat, ...codes) => codes.map(c => ({ Product_Code: c, Name: `Frido ${sub} ${c}`, Sub_category: sub, Category_Name: cat }));
const catalog = buildCatalog([...R('Travel Neck Pillow Without Case', 'Pillows', 'FR-TNP-1'), ...R('Walking Cane', 'Mobility', 'FR-WC-1'), ...R('Cramp Relief Belt', 'Personal Care', 'FR-CRB-1'),
  ...R('Car Back Rest Cushion Pro', 'Cushions', 'FR-CBR-1'), ...R('Carpal Tunnel Wrist Brace', 'Orthotics', 'FR-CTW-1'), ...R("Active Walking Shoes - Men's", 'Footwear', 'FR-AWS-M'), ...R("Aqua Barefoot Shoe - Men's", 'Footwear', 'FR-ABS-M'),
  ...R('Ultimate Cozy Pillow', 'Pillows', 'FR-UCP-1'), ...R('Ultimate Cozy Classic Pillow', 'Pillows', 'FR-UCC-1'), ...R('Cloud Comfort Slippers', 'Footwear', 'FR-CCS-7'), ...R('Orthotics Posture Corrector Pro', 'Orthotics', 'FR-OPPC-M1')]);
const now = new Date('2026-12-31T16:30:00+05:30');
const names = { products: catalog.products.map(p => ({ sub: p.sub, category: p.category })), categories: ['Pillows', 'Mobility', 'Personal Care', 'Cushions', 'Orthotics', 'Footwear'] };

// ── F1 ──
const EVERYDAY = ['DOI kaise nikalte ho', 'How much inward came in last week?', 'track awb 12345', 'customer 9812345678 orders', 'status of order 123', 'Require S&d detail not cogs'];
for (const q of EVERYDAY) {
  ok(withQa(true, () => !matchProducts(catalog, q).none.length), `F1a on: no did-you-mean for "${q}"`);
  ok(withQa(true, () => !understand(q, { now, names, catalog }).clarify?.question?.startsWith("I couldn't find")), `F1b on: understand() asks nothing for "${q}"`);
}
ok(withQa(false, () => matchProducts(catalog, 'DOI kaise nikalte ho').none.length === 1 && matchProducts(catalog, 'How much inward came in last week?').none.length === 1), 'F1c off: as before (the live misses)');
for (const [q, want] of [['cozi pilo units', 'Ultimate Cozy Pillow'], ['slipers stock', null], ['posture corector pro cm2', null]]) {
  const r = withQa(true, () => matchProducts(catalog, q));
  ok(want ? r.none[0]?.closest?.includes(want) : (r.mentions.length > 0), `F1d on: real typos still work: "${q}"`, JSON.stringify(r.none));
}
ok(!typoOfProductWord(catalog, 'came') && !typoOfProductWord(catalog, 'track') && !typoOfProductWord(catalog, 'kaise') && typoOfProductWord(catalog, 'cozi') && typoOfProductWord(catalog, 'pilo') && typoOfProductWord(catalog, 'slipers'), 'F1e typo test: everyday words out, misspelt product words in');

// ── F2 ── (live: "**21.9%** — Flipkart, the largest of 8." over "Require S&d detail not cogs"; "**not available** — 1, the largest of 10.")
const SND = 'Here is S&D.\n\n| Channel | S&D ₹ | S&D % of net |\n|---|---|---|\n| D2C | ₹4.63 Cr | 19.7% |\n| Amazon | ₹1.21 Cr | 12.7% |\n| Flipkart | ₹13.87 L | 21.9% |';
const NA = 'x\n\n| # | Product | GM% | CM2 (₹) |\n|---|---|---|---|\n| 1 | Carbon Fiber X Electric Wheelchair | not available | −₹11.07 L |\n| 2 | Comfort Formal Shoes | not available | −₹9.12 L |';
const SHARE = 'Split.\n\n| Channel | Share |\n|---|---|\n| D2C | 60% |\n| Amazon | 40% |';
const RET = 'Returns.\n\n| Channel | Orders | Return % |\n|---|---|---|\n| D2C | 1,000 | 8.0% |\n| Amazon | 900 | 12.5% |';
const h1 = t => headlineFirst(t).split('\n')[0];
ok(withQa(true, () => !/largest of/.test(h1(SND)) && /₹4\.63 Cr/.test(h1(SND))), 'F2a on: a rate column (S&D % of net) is never "the largest of"', withQa(true, () => h1(SND)));
ok(withQa(true, () => !/not available|— 1,/.test(h1(NA)) && /Carbon Fiber X Electric Wheelchair/.test(h1(NA))), 'F2b on: never a "not available" cell or the row number as the headline', withQa(true, () => h1(NA)));
ok(withQa(true, () => h1(SHARE) === '**60%** — D2C, the largest of 2.'), 'F2c on: a share column keeps "the largest of"');
ok(withQa(true, () => !/largest of/.test(h1(RET))), 'F2d on: return % is a rate, not a share');
ok(withQa(false, () => h1(SND) === '**21.9%** — Flipkart, the largest of 3.' && h1(NA) === '**not available** — 1, the largest of 2.'), 'F2e off: as before');

// ── F3 ── (live: "kal ka revenue batao all channels" → "Blended Gross revenue … weighted by units" + a COGS warning)
const P = q => parseIntent(q, { now, history: [] });
ok(withQa(true, () => !P('kal ka revenue batao all channels').blended && !P('units sold across all channels last month').blended && !P('net revenue all channels nov').blended), 'F3a on: additive metrics + "all channels" → not blended');
ok(withQa(true, () => P('blended revenue all channels').blended && P('ASP all channels last month').blended && P('CM2 % all channels last month').blended && P('cogs per unit all channels').blended), 'F3b on: "blended", ratios and per-unit metrics stay blended');
ok(withQa(false, () => P('kal ka revenue batao all channels').blended === true), 'F3c off: as before');

// ── F5 ── (live: "top 10 myntra products by CM2 last week" → "No Myntra products with CM2 in 21–27 Dec 2026.")
const row = (sc, cat, net, gmPct) => ({ sc, cat, net, gross: net * 1.3, excRev: net * 1.1, units: 100, asp: net * 1.3 / 100, gm: net * gmPct / 100, gmPct, cm1: null, cm1Pct: null, cm2: null, cm2Pct: null, anyCosted: true, netUnits: 100, cogs: net * (1 - gmPct / 100), totalReturnRev: 0 });
const myntra = { fvRows: [row('Cloud Comfort Slippers', 'Footwear', 500000, 55), row('Ultimate Cozy Pillow', 'Pillows', 300000, 60), row('Walking Cane', 'Mobility', 200000, 40)] };
const W = { start: '2026-12-21', end: '2026-12-27', asOf: '2026-12-31T14:00:00Z' };
const top = on => withQa(on, () => topListText({ summary: myntra, want: { channel: 'myntra', level: 'product', field: 'cm2', label: 'CM2', dir: 'desc', n: 10 }, ...W }).text);
ok(/^\*\*CM2 is not on the P&L page for Myntra products in 21–27 Dec 2026\*\* — the Myntra tab does not compute it per product\./.test(top(true)) && /3 products have sales there; ask for the top Myntra products by net revenue, gross revenue, units instead\./.test(top(true)), 'F5a on: top list says the tab has no CM2 and what it has', top(true));
ok(/^\*\*No Myntra products with CM2 in/.test(top(false)), 'F5b off: as before');
const loss = on => withQa(on, () => lossListText({ summary: myntra, want: { channel: 'myntra', level: 'product', metric: 'cm2', n: 10 }, ...W }).text);
ok(/^\*\*CM2 is not on the P&L page for Myntra products/.test(loss(true)) && !/No Myntra products with negative/.test(loss(true)), 'F5c on: loss list the same', loss(true));
ok(/No Myntra products with negative CM2/.test(loss(false)), 'F5d off: as before', loss(false));
const d2c = { fvRows: [{ ...row('A', 'Footwear', 500000, 55), cm2: -1000, cm2Pct: -0.2, cm1: 1000 }, row('B', 'Pillows', 300000, 60)] };
ok(withQa(true, () => /Products? with negative CM2|negative CM2/.test(lossListText({ summary: d2c, want: { channel: 'd2c', level: 'product', metric: 'cm2', n: 10 }, ...W }).text)), 'F5e on: a tab WITH CM2 lists as before');

console.log(bad ? `\ntest-qa-fixes: ${bad} of ${n} FAILED` : `\ntest-qa-fixes: all ${n} checks passed`);
process.exit(bad ? 1 : 0);
