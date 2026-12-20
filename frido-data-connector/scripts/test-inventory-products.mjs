// Offline tests for the product / SKU / warehouse inventory lane (item 15, 20 Dec 2026).
// Every number in a fast-lane answer is compared with the Inventory > Health page logic, recomputed here from the raw
// inv-data-7d file independently of lib/inventoryProducts.js (copies of InventoryHealthPage.jsx regularSkus / tableTotals /
// regularLocations / regStockStatus).
// Data: C:\temp\inv-data-7d-live.json (scripts/fetch-live-expected.mjs) if present, else ../public/inv-data-7d.json.
import { readFileSync, existsSync } from 'fs';
import { buildInventoryIndex, inventoryAnswer, inventoryProductsTool, isInventoryQuestion } from '../lib/inventoryProducts.js';
import { buildSnapshot } from '../lib/snapshot.js';
import { tryFastLane, _setSnapshotForTest } from '../lib/fastPath.js';

let bad = 0;
const check = (name, ok, info = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${!ok && info ? ` -> ${info}` : ''}`); if (!ok) bad++; };

const FILE = ['C:/temp/inv-data-7d-live.json', '../public/inv-data-7d.json', 'public/inv-data-7d.json'].find(f => existsSync(f));
if (!FILE) { console.log('skip  no inv-data-7d file (running from the image)'); process.exit(0); }
const data = JSON.parse(readFileSync(FILE, 'utf8'));
console.log(`data: ${FILE} · stock snapshot ${data.lastSnapshotUpdated}`);

// ── the page, recomputed (InventoryHealthPage.jsx) ──────────────────────────
function regStockStatus(doi, avgSale, totalInvt) {
  if (totalInvt === 0) return 'Out of Stock';
  if (avgSale === 0 || avgSale == null) return 'No Demand';
  if (doi <= 2) return 'Critical'; if (doi <= 15) return 'Low'; if (doi <= 45) return 'Sufficient'; return 'Excess';
}
const regularSkus = data.skus.map(s => ({ ...s, totalInvt: (s.facilities || []).filter(f => f.facilityType === 'Regular').reduce((t, f) => t + (f.totalInvt || 0), 0) }));
const pageSku = code => regularSkus.find(s => s.sku === code);
function pageProduct(sub) {                       // Sub-category slicer on → tableTotals
  const rows = regularSkus.filter(s => s.subCategory === sub);
  const t = { totalInvt: 0, avgSale: 0, orderAllocation: 0 };
  for (const s of rows) { t.totalInvt += s.totalInvt; t.avgSale += s.avgSale; t.orderAllocation += s.orderAllocation; }
  const den = Math.ceil(Math.max(t.avgSale, t.orderAllocation));
  t.doi = den > 0 ? Math.floor(t.totalInvt / den) : null;
  return { ...t, rows };
}
function pageLocation(rows, loc) {                // regularLocations, summed over the SKUs
  let units = 0, avg = 0;
  for (const s of rows) {
    units += (s.facilities || []).filter(f => f.facilityType === 'Regular' && f.location === loc).reduce((t, f) => t + (f.totalInvt || 0), 0);
    avg += Number((s.locations || []).find(l => l.location === loc)?.avgSale) || 0;
  }
  const den = Math.ceil(avg);
  const doi = units > 0 && den === 0 ? null : den > 0 ? Math.floor(units / den) : 0;
  return { units, avg, doi, status: doi == null ? regStockStatus(0, avg, units) : regStockStatus(doi, avg, units) };
}
const ind = n => Math.round(n).toLocaleString('en-IN');
const ist = iso => { const d = new Date(new Date(iso).getTime() + 5.5 * 3600e3); return `${d.getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} IST`; };
const TIME = ist(data.lastSnapshotUpdated);

// Every SKU row of an answer's SKU table must equal the page's row.
function skuRowsMatch(text, loc = null) {
  const rows = text.split('\n').filter(l => /^\| FR-|^\| [A-Z0-9]+-/.test(l));
  for (const l of rows) {
    const c = l.split('|').slice(1, -1).map(x => x.trim());
    const s = pageSku(c[0]);
    if (!s) return `unknown SKU ${c[0]}`;
    if (loc) {
      const w = pageLocation([s], loc);
      if (c[1] !== ind(w.units) || (c[3] !== (w.doi == null ? '—' : ind(w.doi))) || c[4] !== w.status) return `${c[0]} @${loc}: ${c.join(' / ')} vs ${ind(w.units)} / ${w.doi} / ${w.status}`;
    } else if (c[1] !== ind(s.totalInvt) || c[3] !== (s.doi == null ? '—' : ind(s.doi)) || c[4] !== s.stockStatus || c[5] !== (s.websiteStatus || '—')) return `${c[0]}: ${c.join(' / ')} vs page ${ind(s.totalInvt)} / ${s.doi} / ${s.stockStatus} / ${s.websiteStatus}`;
  }
  return rows.length ? null : 'no SKU rows';
}
const headOf = t => t.split('\n')[0];

const idx = buildInventoryIndex(data);
const ask = q => inventoryAnswer(idx, q);
check('data time = stock snapshot in IST (never the raw UTC time)', idx.time === TIME, idx.time);

// ── f) 5 products ─────────────────────────────────────────────────────────────
const bySubUnits = new Map();
for (const s of regularSkus) bySubUnits.set(s.subCategory, (bySubUnits.get(s.subCategory) || 0) + s.totalInvt);
const PRODUCTS = ['Orthotics Posture Corrector Pro', 'Cloud Comfort Arch Support Slippers', 'Dual Gel Pro Insoles', 'Arch Comfort Slides', "Men's Cloud Comfort Sandal"].filter(p => bySubUnits.has(p));
for (const p of PRODUCTS) {
  const a = ask(`${p} inventory`);
  const pg = pageProduct(p);
  // a full product name can still be contained in longer names (combos): then the biggest is shown first, so check that block
  const ok = a.ok && (a.text.includes(`**${p}: ${ind(pg.totalInvt)} units · DOI ${pg.doi == null ? 'n/a' : `${ind(pg.doi)} days`}`) || a.text.includes(`| ${p} | ${pg.rows.length} | ${ind(pg.totalInvt)} | ${pg.doi == null ? '—' : ind(pg.doi)} |`));
  check(`product "${p}": units + DOI = page total row (${ind(pg.totalInvt)} units, DOI ${pg.doi})`, ok, a.ok ? headOf(a.text) : a.reason);
  if (a.ok) check(`product "${p}": every SKU row = page row; data time ${TIME}`, !skuRowsMatch(a.text) && a.text.includes(TIME), skuRowsMatch(a.text) || 'no time');
}

// ── f) 5 SKU codes ───────────────────────────────────────────────────────────
const SKUS = ['FR-OPC-M1', 'FR-OPPC-S1', 'FR-CCASS-07-CB1', 'FR-ASI-S', 'FR-OPC-L1'].filter(c => pageSku(c));
for (const c of SKUS) {
  const a = ask(`${c} stock`), s = pageSku(c);
  check(`SKU ${c}: ${ind(s.totalInvt)} units · DOI ${s.doi} · ${s.stockStatus} · website ${s.websiteStatus}`, a.ok && a.kind === 'sku' && headOf(a.text).includes(`: ${ind(s.totalInvt)} units · DOI ${ind(s.doi)} days · ${s.stockStatus}** · website ${s.websiteStatus}`), a.ok ? headOf(a.text) : a.reason);
  if (a.ok) {
    const wrong = a.text.split('\n').filter(l => /^\| [A-Z]{3} \|/.test(l)).map(l => l.split('|').slice(1, -1).map(x => x.trim())).find(([loc, u, , d, st]) => { const w = pageLocation([s], loc); return u !== ind(w.units) || d !== (w.doi == null ? '—' : ind(w.doi)) || st !== w.status; });
    check(`SKU ${c}: warehouse rows = page per-location rows`, !wrong, wrong?.join(' / '));
  }
}

// ── f) 2 size / colour asks ──────────────────────────────────────────────────
{
  const a = ask('Posture Corrector Pro M size stock');
  check('size: "Posture Corrector Pro M size" → the one SKU FR-OPPC-M1', a.ok && headOf(a.text).startsWith('**FR-OPPC-M1 '), a.ok ? headOf(a.text) : a.reason);
  const b = ask('Posture Corrector Pro L stock');
  check('size: "Posture Corrector Pro L" → FR-OPPC-L1', b.ok && headOf(b.text).startsWith('**FR-OPPC-L1 '), b.ok ? headOf(b.text) : b.reason);
  const c = ask('arch support slippers size 7 stock');
  check('size that fits several SKUs (colours) → not guessed, back to the agent', !c.ok && c.product === true, c.ok ? headOf(c.text) : c.reason);
  const names = new Map([['FR-OPPC-L1', 'Orthotics Posture Corrector Pro - Black - L'], ['FR-OPPC-M1', 'Orthotics Posture Corrector Pro - Black - M']]);
  const d = inventoryAnswer(idx, 'Posture Corrector Pro black L inventory', { names });
  check('colour + size with SKU master names → FR-OPPC-L1', d.ok && headOf(d.text).startsWith('**FR-OPPC-L1 '), d.ok ? headOf(d.text) : d.reason);
}

// ── f) 2 warehouse asks ──────────────────────────────────────────────────────
{
  const a = ask('cloud comfort slippers stock in BLR');
  const pg = pageProduct('Cloud Comfort Slippers'), w = pageLocation(pg.rows, 'BLR');
  check(`warehouse: Cloud Comfort Slippers in BLR = ${ind(w.units)} units · DOI ${w.doi}`, a.ok && headOf(a.text).includes(`in BLR (Bangalore): ${ind(w.units)} units · DOI ${w.doi == null ? 'n/a' : `${ind(w.doi)} days`} · ${w.status}`), a.ok ? headOf(a.text) : a.reason);
  check('warehouse: company-wide line = page total row', a.ok && a.text.includes(`Company-wide: ${ind(pg.totalInvt)} units · DOI ${ind(pg.doi)} days`));
  if (a.ok) check('warehouse: SKU rows at BLR = page per-location rows', !skuRowsMatch(a.text, 'BLR'), skuRowsMatch(a.text, 'BLR'));
  const b = ask('FR-OPC-M1 in GGN'), wb = pageLocation([pageSku('FR-OPC-M1')], 'GGN');
  check(`warehouse: FR-OPC-M1 in GGN = ${ind(wb.units)} units · DOI ${wb.doi}`, b.ok && headOf(b.text).includes(`in GGN: ${ind(wb.units)} units · DOI ${ind(wb.doi)} days · ${wb.status}`), b.ok ? headOf(b.text) : b.reason);
}

// ── f) 2 ambiguous names: never guessed, back to the agent ───────────────────
for (const q of ['cloud stock', 'comfort inventory']) {
  const a = ask(q);
  check(`ambiguous "${q}" → not answered by the fast lane, the agent asks which one`, !a.ok && a.product === true, a.ok ? headOf(a.text) : a.reason);
}

// ── g) Suraj's questions ─────────────────────────────────────────────────────
{
  const a = ask('Need arch support sleepers inventory');
  const pg = pageProduct('Cloud Comfort Arch Support Slippers');
  check('"Need arch support sleepers inventory": sleepers → slippers, product table + SKU table, not the company total',
    a.ok && /products match "arch support slipper"/.test(headOf(a.text)) && a.text.includes(`**Biggest: Cloud Comfort Arch Support Slippers: ${ind(pg.totalInvt)} units`) && !a.text.includes(ind(data.summary.totalInvt)), a.ok ? headOf(a.text) : a.reason);
  if (a.ok) {
    // Zero-stock collapse (20 Dec): SKUs at 0 units are one line, not table rows; table rows + "N more" + zero line = all SKUs.
    const inStock = pg.rows.filter(r => r.totalInvt > 0), zero = pg.rows.filter(r => !(r.totalInvt > 0));
    const more = Number((a.text.match(/(\d+) more SKUs in stock — ask for the full list\./) || [])[1] || 0);
    const zl = a.text.match(/\*\*(\d+) SKUs? at 0 units\*\*/);
    check('  … SKU table shows 25 in-stock rows, then "N more SKUs in stock"', (a.text.match(/^\| FR-/gm) || []).length === Math.min(25, inStock.length) && more === Math.max(0, inStock.length - 25), `more ${more}, in stock ${inStock.length}`);
    check(`  … zero-stock line counts ${zero.length} SKUs (page rows at 0 units)`, zero.length ? !!zl && Number(zl[1]) === zero.length : !zl, zl?.[0]);
    check('  … every SKU accounted for: table + more + zero = page SKU count', Math.min(25, inStock.length) + more + zero.length === pg.rows.length);
    check('  … no table row shows 0 units', !/^\| FR-[^|]+\| 0 \|/m.test(a.text));
    const sellingZero = zero.filter(r => r.avgSale > 0);
    if (sellingZero.length) check('  … zero-stock SKUs still selling are listed first, with their avg sale', new RegExp(`${sellingZero.length} still selling: `).test(a.text));
    check('  … ends with "Ask \'<product> SKU wise\' for any other."', a.text.includes("Ask '<product> SKU wise' for any other."));
    check('  … SKU rows = page rows', !skuRowsMatch(a.text), skuRowsMatch(a.text));
  }
  const b = ask('posture corrector pro inventory');
  check('"posture corrector pro inventory": answered with both levels', b.ok && /\| Orthotics Posture Corrector Pro \| 6 \|/.test(b.text) && /\| FR-OPPC-S1 \|/.test(b.text), b.ok ? headOf(b.text) : b.reason);
  const p = ask('PCP stock');
  check('"PCP stock" = posture corrector pro', p.ok && /posture corrector pro/i.test(headOf(p.text)), p.ok ? headOf(p.text) : p.reason);
  const c = ask('FR-OPC-M1 stock');
  check('"FR-OPC-M1 stock": SKU answer', c.ok && c.kind === 'sku');
  const d = ask('cloud comfort slippers stock in BLR');
  check('"cloud comfort slippers stock in BLR": one product (exact name), at BLR', d.ok && d.kind === 'product_location');
  const e = ask('insoles inventory');
  check('"insoles inventory": the insole products + biggest SKU table', e.ok && /products match "insole"/.test(headOf(e.text)) && /\| Dual Gel Pro Insoles \|/.test(e.text), e.ok ? headOf(e.text) : e.reason);
  check('"insole stock" (singular) = same products as "insoles"', ask('insole stock').ok && headOf(ask('insole stock').text) === headOf(e.text));
}

// ── g) generic words never match a product ───────────────────────────────────
for (const q of ['total inventory', 'full stock last week', 'top 10 inventory why dropped', 'what is the stock position today', 'need the inventory level']) {
  const a = ask(q);
  check(`generic "${q}" → no product`, !a.ok && a.product === false, a.ok ? headOf(a.text) : a.reason);
}
check('a sales question about a product is not a stock question', !isInventoryQuestion('posture corrector pro sales last month'));

// ── the agent tool returns the same text ─────────────────────────────────────
{
  const t = inventoryProductsTool(idx, { products: ['arch support sleepers'] });
  check('inventory_products tool: same answer as the fast lane', t.includes(ask('arch support sleepers stock').text));
  const u = inventoryProductsTool(idx, { skus: ['FR-OPC-M1'], location: 'BLR' });
  check('inventory_products tool: SKU at a warehouse', /FR-OPC-M1 \(Orthotics Posture Corrector, M\) in BLR: /.test(u), u.slice(0, 200));
}

// ── snapshot + server glue ───────────────────────────────────────────────────
{
  const snap = buildSnapshot({ 'inv-data-7d': data });
  const kb = Math.round(JSON.stringify(snap.inventory).length / 1024);
  console.log(`info  snapshot per-SKU index: ${snap.inventory.rows.length} SKUs, ${kb} KB as JSON`);
  check('snapshot keeps the per-SKU index outside the metric entries', snap.inventory?.rows?.length === data.skus.length && !Object.keys(snap.entries).some(k => k.startsWith('_')));
  check('snapshot index size is reasonable (< 1.5 MB as JSON)', kb < 1536, `${kb} KB`);
  _setSnapshotForTest(snap);
  process.env.NAVAI_FAST = '1';
  const now = new Date(new Date(data.lastSnapshotUpdated).getTime() + 30 * 60e3);
  const admin = { access: { isAdmin: true, tabs: [] } };
  const t0 = Date.now();
  const a = await tryFastLane({ text: 'Need arch support sleepers inventory', user: admin, now });
  const ms = Date.now() - t0;
  check(`fast lane answers "Need arch support sleepers inventory" (${ms} ms, no model call)`, a?.text && /arch support slipper/.test(a.text) && ms < 2000, JSON.stringify(a).slice(0, 200));
  const amb = await tryFastLane({ text: 'cloud stock', user: admin, now });
  check('fast lane: ambiguous product → declined to the agent, never the company DOI', amb?.declined?.startsWith('inventory:') && !amb.text, JSON.stringify(amb).slice(0, 200));
  const dc = await tryFastLane({ text: 'Posture Corrector Pro DOI', user: admin, now });
  check('fast lane: "Posture Corrector Pro DOI" is the product, not the company DOI', dc?.text && /posture corrector pro/i.test(dc.text) && !dc.text.startsWith(`**${data.summary.doi}`), JSON.stringify(dc).slice(0, 200));
  const noInv = await tryFastLane({ text: 'FR-OPC-M1 stock', user: { access: { isAdmin: false, tabs: ['logistics'] } }, now });
  check('fast lane: no Inventory page access → not answered', !noInv?.text);
  const stale = await tryFastLane({ text: 'FR-OPC-M1 stock', user: admin, now: new Date(now.getTime() + 5 * 3600e3) });
  check('fast lane: stale stock file → not answered', !stale?.text && /stale/.test(stale?.declined || ''));
  delete process.env.NAVAI_FAST;
  _setSnapshotForTest(null);
}

console.log(bad ? `\n${bad} failed` : '\nAll checks passed');
process.exit(bad ? 1 : 0);
