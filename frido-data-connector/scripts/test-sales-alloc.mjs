// Sales Allocation lane (lib/salesAllocLane.js, 27 Dec 2026): allocation questions answered from the Inventory → Sales Allocation
// file with the page's own formulas. Offline: a small columnar fixture in the file's real shape (rawRowsCols / Dict / Data).
//   node scripts/test-sales-alloc.mjs
import { wantsAllocation, compactAllocFile, defaultWindow, computeAllocation, allocationAnswer, entityFromFile } from '../lib/salesAllocLane.js';

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };

// ── which questions are allocation questions ──
for (const q of ['sales allocation', 'allocation for PCP', 'allocation BLR', 'Sales Allocation for BLR', 'how much was allocated to GGN', 'allocations last week'])
  ok(wantsAllocation(q), `allocation question: "${q}"`);
for (const q of ['courier allocation', 'courier allocation for Bluedart', 'allocation of couriers', 'pincode allocation rules', 'D2C sales yesterday', 'stock of PCP'])
  ok(!wantsAllocation(q), `not an allocation question: "${q}"`);

// ── fixture: 7-day default window 18–24 Dec (latest sales date 25 Dec), one row outside it ──
const cols = ['sku', 'category', 'subCategory', 'salesType', 'channel', 'channel2', 'facility', 'location', 'region', 'nearestWH', 'date', 'qty', 'rev'];
const dict = {
  sku: ['FR-PCP-M', 'FR-CPIL-1'], category: ['Orthotics', 'Pillows'], subCategory: ['Orthotics Posture Corrector Pro', 'Cervical Pillow'],
  salesType: ['B2C Order', 'B2B Order', 'Purchase Order'], channel: ['SHOPIFY'], channel2: ['Shopify'], facility: ['f1'],
  location: ['PNQ', 'BLR', 'MUM', 'Unmapped'], region: ['West'], nearestWH: ['PNQ', 'BLR', 'MUM'],
  date: ['2026-12-18', '2026-12-20', '2026-12-24', '2026-12-10'],
};
// sku cat sub type ch ch2 fac loc reg wh date qty rev
const data = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 10, 7000],   // PCP, PNQ → nearest PNQ: correct
  [0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 5, 3500],    // PCP, shipped MUM, nearest PNQ: correct (PNQ ≡ MUM)
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 4, 2800],    // PCP, shipped PNQ, nearest BLR: not correct
  [1, 1, 1, 0, 0, 0, 0, 1, 0, 1, 2, 6, 3000],    // pillow, BLR → BLR: correct
  [1, 1, 1, 1, 0, 0, 0, 3, 0, 2, 1, 5, 2000],    // pillow B2B, Unmapped, nearest MUM: not correct, not a location row
  [1, 1, 1, 2, 0, 0, 0, 1, 0, 1, 3, 100, 50000], // outside the window
];
const raw = { asOf: '2026-12-26T00:20:00Z', dateRange: { start: '2026-12-01', end: '2026-12-26' }, lastSalesDate: '2026-12-25', rawRowsCols: cols, rawRowsDict: dict, rawRowsData: data };
const file = compactAllocFile(raw);
ok(file && file.n === 6, 'compactAllocFile reads every row');
const w = defaultWindow(file);
ok(w.start === '2026-12-18' && w.end === '2026-12-24', `default window = 7 days ending the last complete day: ${JSON.stringify(w)}`);

const r = computeAllocation(file, w);
ok(r.units === 30 && r.revenue === 18300, `totals in the window: ${r.units} units, ₹${r.revenue}`);
ok(r.asp === 610, `ASP = round(revenue ÷ units): ${r.asp}`);
ok(Math.abs(r.fillRate - 0.7) < 1e-9, `fill rate = nearest-warehouse units ÷ all units, PNQ ≡ MUM: ${r.fillRate}`);
ok(Math.round(r.momentumPct) === -33, `phone momentum = last day vs first day: ${r.momentumPct}`);
ok(r.momentum3?.n === 1 && Math.round(r.momentum3.pct) === -33, `desktop momentum, 3 days → 1 day each side: ${JSON.stringify(r.momentum3)}`);
ok(r.mix.b2c === 89 && r.mix.b2b === 11 && r.mix.po === 0 && r.mix.basis === 'rev', `sales type mix by revenue: ${JSON.stringify(r.mix)}`);
const byLoc = Object.fromEntries(r.locations.map(x => [x.location, x]));
ok(r.locations.map(x => x.location).join(',') === 'PNQ,BLR,MUM', `locations sorted by demand, Unmapped left out: ${r.locations.map(x => x.location)}`);
ok(byLoc.PNQ.demand === 15 && byLoc.PNQ.shipped === 14 && byLoc.PNQ.fillRate === 1, `PNQ: demand 15, shipped 14, fill 100%: ${JSON.stringify(byLoc.PNQ)}`);
ok(byLoc.BLR.demand === 10 && byLoc.BLR.shipped === 6 && Math.abs(byLoc.BLR.allocationPct - 0.6) < 1e-9 && Math.abs(byLoc.BLR.fillRate - 0.6) < 1e-9, `BLR: demand 10, shipped 6: ${JSON.stringify(byLoc.BLR)}`);
ok(byLoc.MUM.demand === 5 && byLoc.MUM.shipped === 5 && byLoc.MUM.fillRate === 0, `MUM: demand 5, shipped 5, fill 0: ${JSON.stringify(byLoc.MUM)}`);
const pcp = computeAllocation(file, { ...w, subCategory: ['Orthotics Posture Corrector Pro'] });
ok(pcp.units === 19 && pcp.revenue === 13300, `product filter: ${pcp.units} units`);
const narrow = computeAllocation(file, { start: '2026-12-20', end: '2026-12-24' });
ok(narrow.units === 15, `a narrower range: ${narrow.units} units`);

// ── the product from the file's own product list ("PCP" = posture corrector pro) ──
const e1 = entityFromFile(file, 'allocation for PCP');
ok(e1?.level === 'product' && e1.name === 'Orthotics Posture Corrector Pro', `entityFromFile PCP: ${JSON.stringify(e1)}`);
ok(entityFromFile(file, 'allocation for pillows')?.level === 'category', 'entityFromFile: a category named on its own');
ok(entityFromFile(file, 'sales allocation') === null, 'entityFromFile: no product in "sales allocation"');
ok(entityFromFile(file, 'allocation FR-PCP-M')?.level === 'sku', 'entityFromFile: a SKU code');

// ── answers ──
const deps = { load: async () => file, access: () => ({ ok: true }) };
const a1 = await allocationAnswer(null, 'sales allocation', deps);
ok(/\*\*30 units · ₹18\.30 K\*\*/.test(a1.text) && /all products · 18–24 Dec 2026 \(the page's default 7-day view\)/.test(a1.text), `headline: ${a1.text.split('\n')[0]}`);
ok(/Fill rate 70%/.test(a1.text) && /Avg selling price ₹610/.test(a1.text) && /89% B2C · 11% B2B · 0% PO/.test(a1.text), `tiles: ${a1.text.split('\n')[1]}`);
ok(/\| PNQ \| 15 \| 50% \| 14 \| 47% \| 100% \|/.test(a1.text), `location row PNQ: ${a1.text}`);
ok(/Source: Inventory → Sales Allocation/.test(a1.text) && !/gross revenue/i.test(a1.text), 'source is the Sales Allocation page, never gross revenue');
const a2 = await allocationAnswer(null, 'allocation for PCP', deps);
ok(/\*\*19 units · ₹13\.30 K\*\*/.test(a2.text) && /Orthotics Posture Corrector Pro/.test(a2.text), `PCP: ${a2.text.split('\n')[0]}`);
const a3 = await allocationAnswer({ entity: { level: 'warehouse', name: 'BLR', names: ['BLR'] } }, 'allocation BLR', deps);
ok(/\*\*BLR\*\*: 6 units shipped from BLR \(20% of all units\) against 10 units of demand nearest to BLR \(33%\) · 60% of that demand covered · fill rate 60%/.test(a3.text), `BLR line: ${a3.text}`);
ok(/\| \*\*BLR\*\* \|/.test(a3.text), 'BLR row is marked in the table');
const a3b = await allocationAnswer(null, 'allocation in bangalore', deps);
ok(/\*\*BLR\*\*:/.test(a3b.text), 'warehouse words without an intent entity');
const a4 = await allocationAnswer({ period: { start: '2026-12-20', end: '2026-12-24' } }, 'sales allocation last 5 days', deps);
ok(/\*\*15 units/.test(a4.text) && /20–24 Dec 2026/.test(a4.text) && !/default 7-day/.test(a4.text), `asked period: ${a4.text.split('\n')[0]}`);
const a5 = await allocationAnswer({ period: { start: '2026-11-01', end: '2026-11-30' } }, 'sales allocation last month', deps);
ok(/holds .* so this shows the page's default view instead/.test(a5.text) && /\*\*30 units/.test(a5.text), `period outside the file: ${a5.text}`);
const a6 = await allocationAnswer(null, 'sales allocation', { load: async () => file, access: () => ({ ok: false, text: "You don't have access to Inventory → Sales Allocation on the dashboard." }) });
ok(a6.denied && !/\d/.test(a6.text.replace(/Sales Allocation/, '')), 'no access → refusal, no number');
ok(await allocationAnswer(null, 'courier allocation', deps) === null, 'courier allocation → not this lane');
const a7 = await allocationAnswer({ entity: { level: 'sku', name: 'FR-NONE-1', names: ['FR-NONE-1'] } }, 'allocation FR-NONE-1', deps);
ok(/No sales for SKU FR-NONE-1/.test(a7.text), 'no rows → says so, no table');

if (fails.length) { console.error(`test-sales-alloc: ${fails.length} FAILED\n - ${fails.join('\n - ')}`); process.exit(1); }
console.log(`test-sales-alloc: ${n} checks passed`);
