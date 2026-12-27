// Purchase cost by vendor × month (lib/purchaseCost.js, 25 Dec 2026). Live miss: "Purchase cost of travel neck pillow through
// different vendors in last 3 months" was answered from the P&L COGS rate card (Nov only, no vendors, units sold 0).
// SYNTHETIC fixtures only (made-up vendors / SKUs / Tally names); no Supabase, no BigQuery. The end-to-end case runs the
// vendored page calc (vendor/pc/pc-bundle.mjs) on synthetic ledger rows.
import { findMetrics, parseIntent } from '../lib/intent.js';
import { toWhatsApp } from '../lib/waFormat.js';
import { wantsPurchaseCost, purchaseCostAnswer, volumeSwing, monthsAsked, purchaseLines, parityRows, sameSkuGap, loadPurchaseData, _resetPurchaseCache, PC_PG, PC_TTL_MS, vendorKey, _setVendorAliases } from '../lib/purchaseCost.js';
import { wantsUnitCost } from '../lib/unitCost.js';
import { checkPurchaseCost } from '../lib/pageAccess.js';
import { sourcesFor } from '../lib/metricRegistry.js';

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const TODAY = '2026-12-25', NOW = new Date('2026-12-25T06:00:00Z');
const NAMES = { products: [{ sub: 'Test Neck Pillow', category: 'Test Pillows' }, { sub: 'Test Belt', category: 'Test Orthotics' }, { sub: 'Test Slipper', category: 'Test Footwear' }] };
const CATALOG = { products: [
  { sub: 'Test Neck Pillow', category: 'Test Pillows', skus: [{ code: 'FR-TST-A1' }, { code: 'FR-TST-B1' }, { code: 'FR-TST-C1' }] },
  { sub: 'Test Belt', category: 'Test Orthotics', skus: [{ code: 'FR-TBT-S1' }, { code: 'FR-TBT-L1' }] },
  { sub: 'Test Slipper', category: 'Test Footwear', skus: [{ code: 'FR-TSL-M1' }] },
] };
const Q = 'Purchase cost of test neck pillow through different vendors in last 3 months';
const intentOf = q => parseIntent(q, { names: NAMES, now: NOW });

// 1. routing: purchase / vendor / supplier / landed / PO-GRN rate → purchase cost; COGS / unit cost → the P&L rate card
{
  const ids = q => findMetrics(q).ids;
  for (const q of [Q, 'Purchase cost of travel neck pillow through different vendors in last 3 months', 'vendor wise purchase rate of slipper', 'landed cost of PCP', 'who supplies slippers', 'buying price of insoles', 'supplier wise rate of belts', 'GRN rate of insoles', 'PO rate of test belt from vendors', 'purchase price per unit of slipper', 'bought from which vendor'])
    ok(ids(q).includes('purchase_cost') && !ids(q).includes('unit_cost'), `1 "${q}" → purchase_cost (${ids(q)})`);
  for (const [q, want] of [['cogs of slipper last month', 'cogs'], ['cost of goods sold for belts', 'cogs'], ['unit cost of slipper', 'unit_cost'], ['actual cost of slippers', 'unit_cost'], ['cost per unit in P&L for belts', 'unit_cost'], ['inward last month', 'inward'], ['grn of insoles', 'inward'], ['amazon vendor central sales', 'gross_revenue']])
    ok(ids(q).includes(want) && !ids(q).includes('purchase_cost'), `1 "${q}" → ${want} (${ids(q)})`);
  const i = intentOf(Q);
  ok(wantsPurchaseCost(i) && !wantsUnitCost(i) && i.entity?.name === 'Test Neck Pillow', `1 the live question → purchase cost for the product (${JSON.stringify(i.metrics)} ${i.entity?.name})`);
  ok(!wantsPurchaseCost({ metrics: ['purchase_cost'], subChannel: 'amazon_vc' }) && !wantsPurchaseCost({ metrics: ['purchase_cost'], channel: 'blinkit' }), '1 a QC / Amazon VC "PO rate" is a selling price, not purchase cost');
  ok(sourcesFor('purchase_cost', 'product', 'range').some(r => /Product Cost Analysis/.test(r.page)) && sourcesFor('unit_cost', 'product', 'closed_month').some(r => /COGS rate card/.test(r.page)), '1 metric registry: purchase cost = Product Cost Analysis, unit cost = COGS rate card');
}

// 2. "last 3 months" = the last 3 COMPLETE months (Sep, Oct, Nov on 25 Dec; one rule with lib/dateRange.js), this month to date
//    kept apart; no period = the same; a named month = that month
{
  const w = monthsAsked(intentOf(Q), TODAY);
  ok(w.months.join(',') === '2026-09,2026-10,2026-11' && w.from === '2026-09-01' && w.to === '2026-11-30' && w.label === 'Sep – Nov 2026' && w.mtd?.from === '2026-12-01' && w.mtd.to === TODAY, `2 last 3 months → Sep–Nov + Dec MTD apart: ${JSON.stringify(w)}`);
  const p = intentOf(Q).period;
  ok(p.start === w.from && p.end === w.to, '2 the same months as the shared date resolver');
  ok(monthsAsked({ metrics: ['purchase_cost'] }, TODAY).months.length === 3 && /No period named/.test(monthsAsked({}, TODAY).note), '2 no period → last 3 months, said');
  const o = monthsAsked(intentOf('purchase cost of test belt by vendor in Oct 2026'), TODAY);
  ok(o.months.join() === '2026-10' && o.from === '2026-10-01' && o.to === '2026-10-31', `2 a named month: ${JSON.stringify(o)}`);
}

// synthetic page-calc output (the shapes computeDomestic / computeImport return)
const L = (sku, date, vendor, qty, value) => ({ sku, key: sku, date, month: date.slice(0, 7), vendor, qty, value });
const DOM = {
  lastDataDate: '2026-11-30',
  _detail: { domLines: [
    L('FR-TST-A1', '2026-10-05', 'Alpha Foams', 1000, 245000), L('FR-TST-A1', '2026-10-09', 'Beta Polymers', 800, 220000),
    L('FR-TST-B1', '2026-10-12', 'Beta Polymers', 500, 137500), L('FR-TST-C1', '2026-11-03', 'Alpha Foams', 150, 36750),
    L('FR-TST-C1', '2026-11-20', 'Gamma Traders', 80, 20400), L('FR-TST-A1', '2026-07-01', 'Alpha Foams', 300, 72000),
    // the belt: same price per SKU from both vendors, different SKU mix
    L('FR-TBT-S1', '2026-10-02', 'Delta Fab', 900, 99000), L('FR-TBT-L1', '2026-10-02', 'Delta Fab', 100, 14000),
    L('FR-TBT-S1', '2026-10-15', 'Delta Fab Unit 2', 100, 11000), L('FR-TBT-L1', '2026-10-15', 'Delta Fab Unit 2', 900, 126000),
  ] },
  rows: [
    { k: 'FR-TST-A1', m: '2026-10', qty: 1800, rate: 465000 / 1800 }, { k: 'FR-TST-B1', m: '2026-10', qty: 500, rate: 275 },
    { k: 'FR-TST-C1', m: '2026-11', qty: 230, rate: 57150 / 230 }, { k: 'FR-TST-A1', m: '2026-11', qty: 0, rate: 465000 / 1800 },
  ],
};
const IMP = {
  lastDataDate: '2026-11-01',
  _detail: { goods: [
    { sku: 'FR-TSL-M1', key: 'FR-TSL-M1', date: '2026-10-20', month: '2026-10', vendor: 'Omega Co Ltd', qty: 1000, value: 200000, parts: { customDuty: 20000, sws: 2000, caidc: 0, cess: 0, freight: 8000, cha: 2000 } },
    { sku: 'FR-TSL-M1', key: 'FR-TSL-M1', date: '2026-10-20', month: '2026-10', vendor: 'Omega Co Ltd', qty: 10, value: 2000, parts: { customDuty: 900, sws: 0, caidc: 0, cess: 0, freight: 0, cha: 0 }, sample: true },
  ] },
  rows: [{ k: 'FR-TSL-M1', m: '2026-10', qty: 1000, landed: 232 }],
};
const ADMIN = { email: 'a@frido.test', access: { isAdmin: true, tabs: [] } };
const deps = (user = ADMIN, data = { dom: DOM, imp: IMP }) => ({ access: () => checkPurchaseCost(user), catalog: async () => CATALOG, load: async () => data, today: TODAY });
const ask = (q, user, data) => purchaseCostAnswer(intentOf(q), q, deps(user, data));

// 3. GOLDEN: the live question — vendor × month with qty, rate, value; headline cheapest vs costliest + trend; Dec not uploaded
{
  const r = await ask(Q);
  const t = r?.text || '';
  ok(/^\*\*Test Neck Pillow purchase cost, Sep – Nov 2026: cheapest vendor Alpha Foams at ₹245\/unit vs costliest Beta Polymers at ₹275\/unit on the same 1 SKU \(\+12\.2%\)/.test(t), `3 headline: cheapest vs costliest on the same SKUs\n${t.split('\n')[0]}`);
  ok(/average rate ₹262 in Oct \(2,300 units\) → ₹248 in Nov \(230 units\), −5\.1%/.test(t), `3 headline has the month trend: ${t.split('\n')[0]}`);
  ok(/\| Month \| Vendor \| Source \| Qty \| Rate \/ unit \| Value \|/.test(t) && /\| Oct 2026 \| Alpha Foams \| Domestic \| 1,000 \| ₹245 \| ₹2\.45 L \|/.test(t) && /\| Nov 2026 \| Gamma Traders \| Domestic \| 80 \| ₹255 \|/.test(t), '3 vendor × month rows with qty, rate per unit and value');
  ok(/\| \*\*Total\*\* \| \| \| \*\*2,530\*\* \|/.test(t), '3 a total row (Jul purchase outside the window is not counted)');
  ok(/By vendor: Alpha Foams ₹245 × 1,150 · Gamma Traders ₹255 × 80 · Beta Polymers ₹275 × 1,300/.test(t), `3 per-vendor totals over the range: ${(t.match(/By vendor:.*/) || [])[0]}`);
  ok(/No purchase in Sep 2026\./.test(t) && !/Dec 2026/.test(t) && !/month to date/.test(t), '3 a covered month without purchases is said; Dec MTD (no data) is not shown at all');
  ok(/Last 3 months = Sep, Oct, Nov \(complete months\)/.test(t) && /not the P&L COGS rate card/.test(t) && /Product Cost Analysis/.test(t), '3 says which months and which source (not the COGS rate card)');
  ok(/By SKU/.test(t) && /FR-TST-A1/.test(t) && !/units sold/i.test(t), '3 SKU detail; no "units sold" column from the rate card');
  ok(r.meta.kind === 'purchase_cost' && r.meta.months.length === 3, '3 meta');
}

// 3b. this month to date has purchases → shown separately (not in the table / total); a complete month not uploaded yet is said
{
  const dec = { ...DOM, lastDataDate: '2026-12-10', _detail: { domLines: [...DOM._detail.domLines, L('FR-TST-A1', '2026-12-03', 'Alpha Foams', 200, 50000)] } };
  const t = (await ask(Q, ADMIN, { dom: dec, imp: IMP })).text;
  ok(/\*\*Dec 2026 month to date\*\* \(shown separately\): Alpha Foams ₹250 × 200/.test(t) && /\| \*\*Total\*\* \| \| \| \*\*2,530\*\* \|/.test(t), `3b Dec MTD apart, total unchanged: ${t}`);
  const jan = await purchaseCostAnswer(intentOf(Q), Q, { ...deps(), today: '2027-01-05' });
  ok(/Dec 2026: no purchase data uploaded yet/.test(jan.text) && /Last 3 months = Oct, Nov, Dec/.test(jan.text), `3b on 5 Jan the last 3 months are Oct–Dec and Dec is "not uploaded yet": ${jan.text.split('\n')[0]}`);
}

// 3c. vendor display names: one name per supplier (alias file + automatic rule), raw Tally names kept in the details
{
  _setVendorAliases({ 'Shri Krishna Polyurethane Industries Pvt Ltd': ['Shri Krishna Polyurethane Ind.Pvt.Ltd', 'Shri Krishna Polyure Thane Industries Pvt Ltd'] });
  ok(vendorKey('Shri Krishna Polyurethane Ind.Pvt.Ltd') === vendorKey('Shri Krishna Polyure Thane Industries Pvt Ltd') && vendorKey('M/s S.P. International') === vendorKey('S.P.International- Supplier') && vendorKey('Gajanan Polyfoam') === vendorKey('Gajanan Polyfoam-Supplier'), '3c spacing / punctuation / legal words / "-Supplier" tag ignored in the vendor key');
  ok(vendorKey('M Fab') !== vendorKey('M Fab_Gujarat(Vapi)') && vendorKey('Ayush Enterprises') !== vendorKey('Comfort Footwears'), '3c different names stay different (a location suffix is not merged)');
  const sk = { ...DOM, _detail: { domLines: [L('FR-TST-A1', '2026-10-05', 'Shri Krishna Polyurethane Ind.Pvt.Ltd', 100, 27500), L('FR-TST-B1', '2026-10-06', 'Shri Krishna Polyure Thane Industries Pvt Ltd', 100, 27500), L('FR-TST-A1', '2026-10-07', 'Gajanan Polyfoam-Supplier', 100, 24500), L('FR-TST-B1', '2026-11-07', 'Gajanan Polyfoam', 50, 12250)] } };
  const t = (await ask(Q, ADMIN, { dom: sk, imp: IMP })).text;
  ok(/\| Oct 2026 \| Shri Krishna Polyurethane Industries Pvt Ltd \| Domestic \| 200 \| ₹275 \|/.test(t), `3c the two Shri Krishna spellings are one row: ${t}`);
  ok(/\| Oct 2026 \| Gajanan Polyfoam \| Domestic \| 100 \|/.test(t) && !/\| Gajanan Polyfoam-Supplier \|/.test(t), '3c the plain spelling is shown, not the "-Supplier" tag');
  ok(/Vendor names grouped: .*Shri Krishna Polyurethane Industries Pvt Ltd = "Shri Krishna Polyure Thane Industries Pvt Ltd" \+ "Shri Krishna Polyurethane Ind\.Pvt\.Ltd"/.test(t), '3c raw names listed under "Vendor names grouped"');
  ok(/By SKU[^\n]*Shri Krishna Polyurethane Ind\.Pvt\.Ltd/.test(t) && /By SKU[^\n]*Shri Krishna Polyure Thane Industries Pvt Ltd/.test(t), '3c the SKU details keep the raw Tally names');
  ok(purchaseLines({ dom: sk, imp: IMP }).some(l => l.vendor === 'Gajanan Polyfoam-Supplier'), '3c the data itself keeps raw names (display only)');
  _setVendorAliases(null);
}

// 4. vendors charging the same per SKU: the gap is SKU mix, said so (not "cheapest vs costliest")
{
  const t = (await ask('vendor wise purchase rate of test belt in Oct 2026')).text;
  ok(/charge the same on the 2 SKUs both supplied — their average gap \(₹113 vs ₹137\) is SKU mix/.test(t), `4 same price per SKU → SKU mix: ${t.split('\n')[0]}`);
  const g = sameSkuGap(purchaseLines({ dom: DOM, imp: IMP }), 'Delta Fab|Domestic', 'Delta Fab Unit 2|Domestic');
  ok(g && Math.abs(g.ra - g.rb) < 1e-9 && g.n === 2, '4 sameSkuGap on shared SKUs');
}

// 5. import = landed (goods + duty + freight + CHA), samples left out; partial coverage said
{
  const t = (await ask('landed cost of test slipper by supplier in Oct 2026')).text;
  ok(/\| Oct 2026 \| Omega Co Ltd \| Import \(landed\) \| 1,000 \| ₹232 \| ₹2\.32 L \|/.test(t), `5 import landed rate, sample excluded: ${t}`);
  ok(/one vendor, Omega Co Ltd, at ₹232\/unit/.test(t), '5 one-vendor headline');
}

// 6. access = the tab's per-source rule
{
  const u = tabs => ({ email: 'u@frido.test', access: { isAdmin: false, tabs } });
  const none = await ask(Q, u(['pnl:shopify', 'sales:shopify']));
  ok(none.denied && /Product Cost Analysis/.test(none.text), '6 no Product Cost key → refused');
  const domOnly = await ask('landed cost of test slipper by supplier in Oct 2026', u(['pnl:product-cost:domestic']));
  ok(!domOnly.denied && /Import purchases are not shown/.test(domOnly.text) && !/Omega/.test(domOnly.text), '6 domestic-only: import lines hidden, said');
  const c = checkPurchaseCost(u(['pnl:product-cost:overall']));
  ok(c.ok && c.domestic && c.import, '6 Overall opens both');
  const leg = checkPurchaseCost(u(['pnl:product-cost']));
  ok(leg.ok && leg.domestic && leg.import, '6 the old single key opens both');
  const imp = checkPurchaseCost(u(['pnl:product-cost:import']));
  ok(imp.ok && !imp.domestic && imp.import, '6 import-only');
  ok(!checkPurchaseCost(u(['pnl:product-cost:packaging'])).ok, '6 Packaging alone does not open purchase costs');
}

// 7. honest gaps: PO / GRN not in this data; no purchases in the window → the last purchase; unknown product
{
  const t = (await ask('PO rate of test neck pillow from vendors last 3 months')).text;
  ok(/PO \/ GRN numbers are not in this data/.test(t), '7 PO / GRN asked → said plainly it is not in the data');
  const none = (await ask('purchase cost of test neck pillow by vendor in Aug 2026')).text;
  ok(/no purchases in Aug 2026\. Last purchase: 1 Jul 2026, Alpha Foams \(domestic\), 300 units at ₹240/.test(none), `7 no purchase in the window → last purchase: ${none}`);
  const all = await ask('purchase cost by vendor last month');
  ok(/^\*\*Purchases Nov 2026: .* from 2 vendors/.test(all.text) && /\| Vendor \| Value \| Qty \| SKUs \| Months \|/.test(all.text), `7 no product → vendors across products: ${all.text.split('\n')[0]}`);
}

// 8. parity with the page's own month rows (the live check is scripts/pc-parity.mjs)
{
  const prods = [{ sub: 'Test Neck Pillow', keys: ['FR-TST-A1', 'FR-TST-B1', 'FR-TST-C1'] }, { sub: 'Test Slipper', keys: ['FR-TSL-M1'] }];
  const rows = parityRows({ dom: DOM, imp: IMP }, prods, ['2026-10', '2026-11', '2026-12']);
  ok(rows.length === 3 && rows.every(r => r.ok), `8 parity rows match: ${JSON.stringify(rows.map(r => [r.sub, r.month, r.src, r.ok]))}`);
  const bad = parityRows({ dom: { ...DOM, rows: DOM.rows.map(r => (r.k === 'FR-TST-B1' ? { ...r, qty: 499 } : r)) }, imp: IMP }, prods, ['2026-10']);
  ok(bad.some(r => !r.ok), '8 a mismatch is caught');
}

// 9. end to end through the vendored page calc: Purchase vouchers only, debit notes ignored, Tally name → SKU mapping
{
  _resetPurchaseCache();
  const seen = [];
  const row = (id, date, name, vendor, type, qty, value) => ({ id, inserted_at: '2026-12-10T00:00:00+00:00', date, product_name: name, vendor_name: vendor, voucher_type: type, voucher_no: `V${id}`, quantity: qty, line_item_gross_total_exc_gst: value, unit_of_measure: 'Nos' });
  const pg = async sql => {
    seen.push(sql);
    if (sql === PC_PG.domestic) return [row(1, '2026-10-05', 'TEST PILLOW A', 'Alpha Foams', 'Purchase', 100, 24500), row(2, '2026-10-06', 'TEST PILLOW A', 'Alpha Foams', 'Debit Note', 10, 2450), row(3, '2026-11-02', 'TEST PILLOW A', 'Beta Polymers', 'Purchase', 50, 13750)];
    if (sql === PC_PG.import) return [];
    return [];
  };
  const bq = async sql => (/productid/.test(sql) ? [{ productid: 'TEST PILLOW A', masterskucode: 'FR-TST-A1' }] : [{ sku_key: 'FR-TST-A1', sku: 'FR-TST-A1', name: 'x', category: 'Test Pillows', sub_category: 'Test Neck Pillow' }]);
  const data = await loadPurchaseData({ pg, bq, bundle: () => import('../vendor/pc/pc-bundle.mjs') }, NOW.getTime());
  const lines = purchaseLines(data);
  ok(lines.length === 2 && lines.every(l => l.sku === 'FR-TST-A1') && lines.map(l => l.vendor).join() === 'Alpha Foams,Beta Polymers', `9 the page calc keeps Purchase vouchers, maps the Tally name: ${JSON.stringify(lines)}`);
  ok(data.dom.rows.some(r => r.k === 'FR-TST-A1' && r.m === '2026-10' && r.qty === 100 && Math.abs(r.rate - 245) < 1e-9), '9 the page row for Oct = 100 units at ₹245');
  ok(seen.every(s => /^SELECT /.test(s)) && seen.includes(PC_PG.domestic) && seen.includes(PC_PG.adjustments), '9 read-only SELECTs only (ledgers + reviewer adjustments)');
  const again = await loadPurchaseData({ pg: async () => { throw new Error('should be cached'); }, bq, bundle: () => import('../vendor/pc/pc-bundle.mjs') }, NOW.getTime() + PC_TTL_MS - 1000);
  ok(again === data, '9 cached for 30 min');
  const r = await purchaseCostAnswer(intentOf(Q), Q, { ...deps(), load: async () => data });
  ok(/cheapest vendor Alpha Foams at ₹245\/unit vs costliest Beta Polymers at ₹275\/unit on the same 1 SKU/.test(r.text), `9 answer from the page calc: ${r.text.split('\n')[0]}`);
  _resetPurchaseCache();
}


// 3d. WhatsApp short form (25 Dec 2026: the live answer was 1,107 chars): headline + top vendors + month trend + volume swing;
//     the vendor × month table only in "details"
{
  const r = await ask(Q);
  const w = toWhatsApp(r.waText, { baseUrl: 'https://nav.test', question: Q, detailsHint: true }).text;
  ok(r.waText && w.length <= 960 && /Top vendors: Beta Polymers ₹275 × 1,300 · Alpha Foams ₹245 × 1,150 · Gamma Traders ₹255 × 80/.test(w) && /By month: Oct ₹262 × 2,300 · Nov ₹248 × 230/.test(w), `3d WhatsApp: top vendors + month trend (${w.length} chars)\n${w}`);
  ok(!/\| Month \| Vendor/.test(r.waText) && !/1\. Oct 2026 — /.test(w) && /Reply 'details' for the full answer/.test(w), '3d no table on WhatsApp; "details" for it');
  ok(/Volume swung sharply: 2,300 units in Oct → 230 in Nov \(−90\.0%\)/.test(r.text) && /Volume swung sharply/.test(w), '3d a sharp volume swing gets one line (dashboard + WhatsApp)');
  ok(volumeSwing([{ month: '2026-09', qty: 12087 }, { month: '2026-10', qty: 5219 }, { month: '2026-11', qty: 232 }]) === 'Volume swung sharply: 12,087 units in Sep → 232 in Nov (−98.1%), so the month-to-month rate change rests on a small month.', '3d the live case: Sep 12,087 → Nov 232');
  ok(volumeSwing([{ month: '2026-10', qty: 1000 }, { month: '2026-11', qty: 600 }]) === null && volumeSwing([{ month: '2026-10', qty: 60 }, { month: '2026-11', qty: 5 }]) === null, '3d no line for a normal change or tiny volumes');
}

// 3e. several products for the words typed ("insoles purchase rate last month", 26 Dec 2026: "6 products", no number, two
//     lines and "+3 more"): one family rate first, a row per product bought, the products not bought named
{
  const base = intentOf(Q);
  const fam = { ...base, entity: { level: 'product', several: true, text: 'test items', name: 'Test Neck Pillow', names: ['Test Neck Pillow', 'Test Belt', 'Test Slipper', 'Test Ghost'] } };
  const cat = { products: [...CATALOG.products, { sub: 'Test Ghost', category: 'Test Pillows', skus: [{ code: 'FR-TGH-1' }] }] };
  const r = await purchaseCostAnswer(fam, 'test items purchase rate last 3 months', { ...deps(), catalog: async () => cat });
  const head = r.text.split('\n')[0];
  // bought Sep–Nov: neck pillow 2,530 units ₹6,59,650; belt 2,000 ₹2,50,000; slipper 1,000 landed ₹2,32,000 → 5,530 units ₹11,41,650
  ok(/^\*\*Test Items purchase cost, Sep – Nov 2026: ₹206\/unit on average across 3 products bought \(5,530 units, ₹11\.42 L\); lowest Test Belt ₹125, highest Test Neck Pillow ₹261\.\*\*$/.test(head), `3e family headline is one number: ${head}`);
  ok(!/^\*\*[^*]*: \d+ products\.\*\*/.test(head), '3e the headline is never just "N products"');
  ok(/\| Test Neck Pillow \| 3 \| 2,530 \| ₹261 \|/.test(r.text) && /\| \*\*Total\*\* \| \| \*\*5,530\*\* \| \*\*₹206\*\* \|/.test(r.text), '3e one row per product bought + Total');
  ok(/Not bought in Sep – Nov 2026: Test Ghost\./.test(r.text), '3e products not bought are named');
  const wa = r.waText;
  const bullets = wa.split('\n').filter(l => l.startsWith('• '));
  ok(bullets.length === 3 && /^• Test Neck Pillow: ₹261\/unit × 2,530 \(3 vendors\)/.test(bullets[0]) && /Not bought in Sep – Nov 2026: Test Ghost/.test(wa) && !/more products/.test(wa), `3e WhatsApp: a line per product bought, none hidden: ${bullets.join(' / ')}`);
}
// 3f. WhatsApp ⊂ dashboard (26 Dec 2026: the preview's parity check flagged the WhatsApp "By month" rates, which the full
//     answer did not show): every number in the short form is also in the full answer
{
  const nums = t => new Set((String(t).replace(/https?:\/\/\S+/g, '').match(/\d[\d,]*(?:\.\d+)?/g) || []).map(x => x.replace(/,/g, '')));
  for (const q of [Q, 'purchase cost of test belt by vendor in Oct 2026']) {
    const r = await ask(q);
    const full = nums(r.text);
    const extra = [...nums(r.waText)].filter(x => !full.has(x));
    ok(extra.length === 0, `3f "${q}": WhatsApp numbers all in the full answer (extra: ${extra.join(', ')})`);
  }
  ok(/^By month: Oct ₹\d+ × 2,300 · Nov ₹248 × 230\.$/m.test((await ask(Q)).text), '3f the full answer has the By month line');
}
if (fails.length) { console.error(`test-purchase-cost: ${fails.length} FAILED of ${n + fails.length}\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log(`test-purchase-cost: ${n} checks passed`);
