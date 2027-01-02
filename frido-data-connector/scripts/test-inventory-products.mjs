// Offline tests for the product / SKU / warehouse inventory lane (item 15, 20 Dec 2026).
// Every number in a fast-lane answer is compared with the Inventory > Health page logic, recomputed here from the raw
// inv-data-7d file independently of lib/inventoryProducts.js (copies of InventoryHealthPage.jsx regularSkus / tableTotals /
// regularLocations / regStockStatus).
// Data: the pinned inv-data-7d (scripts/fixtures/pinned.mjs: main at 31 Dec 2026 11:34 UTC, before the feed outage), so the
// result does not change with the hourly file. INV_FILE=<path> checks another copy, e.g. C:\temp\inv-data-7d-live.json from
// scripts/fetch-live-expected.mjs.
import { readFileSync, existsSync } from 'fs';
import { buildInventoryIndex, inventoryAnswer, inventoryProductsTool, isInventoryQuestion, resolveInventoryAsk, mayBeInventoryChat, inventoryFinal, hasSkuTable, isModifierOnly, transferAnswer, isTransferQuestion, stockCodeAnswer } from '../lib/inventoryProducts.js';
import { buildSnapshot } from '../lib/snapshot.js';
import { pinnedPath, PIN_NOW } from './fixtures/pinned.mjs';
process.env.PULSE_NOW ||= PIN_NOW;   // the clock that matches the pinned data
import { tryFastLane, _setSnapshotForTest } from '../lib/fastPath.js';

let bad = 0;
const check = (name, ok, info = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${!ok && info ? ` -> ${info}` : ''}`); if (!ok) bad++; };

const FILE = process.env.INV_FILE || pinnedPath('public/inv-data-7d.json');
if (!existsSync(FILE)) { console.log(`skip  no inv-data-7d file (${FILE})`); process.exit(0); }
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

// The footer's product names must be 3 real sub-categories from the same file, none of them the product whose SKU
// table is shown (which product is biggest changes with the hourly stock snapshot, so no name is hard-coded).
function footerOk(text) {
  const line = (text.match(/^SKUs of the other 3 products: ask (.*)$/m) || [])[1];
  if (!line) return false;
  const names = [...line.matchAll(/"([^"]+)"/g)].map(m => m[1]).filter(n => n !== 'SKU wise');
  const subs = new Set(data.skus.map(s => s.subCategory));
  const shown = (text.match(/^\*\*([^:*]+):/m) || [])[1];
  return names.length === 3 && names.every(n => n.trim() && subs.has(n) && n !== shown);
}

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
    } else {
      if (c[1] !== ind(s.totalInvt) || c[3] !== (s.doi == null ? '—' : ind(s.doi)) || c[4] !== s.stockStatus) return `${c[0]}: ${c.join(' / ')} vs page ${ind(s.totalInvt)} / ${s.doi} / ${s.stockStatus}`;
      // website status is one line under the table (phone layout, 21 Dec): Stock Out SKUs listed there, the rest are Live
      const web = (text.match(/^\*\*Website Stock Out:\*\* (.+)$/m) || [])[1] || '';
      const listed = web.split(/[ ,]+/).includes(c[0]);
      if (listed !== (s.websiteStatus === 'Stock Out') && !/\+\d+ more/.test(web)) return `${c[0]}: website ${s.websiteStatus} but ${listed ? '' : 'not '}in the Stock Out line`;
    }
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
    a.ok && /products \(\d+ SKUs\) match "arch support slipper"/.test(headOf(a.text)) && a.text.includes(`**Biggest: Cloud Comfort Arch Support Slippers: ${ind(pg.totalInvt)} units`) && !a.text.includes(ind(data.summary.totalInvt)), a.ok ? headOf(a.text) : a.reason);
  if (a.ok) {
    // Zero-stock collapse (20 Dec): SKUs at 0 units are one line, not table rows; table rows + "N more" + zero line = all SKUs.
    const inStock = pg.rows.filter(r => r.totalInvt > 0), zero = pg.rows.filter(r => !(r.totalInvt > 0));
    const more = Number((a.text.match(/(\d+) more SKUs in stock — ask for the full list\./) || [])[1] || 0);
    const zl = a.text.match(/\*\*Out of stock(?: in \w+)?: (\d+) SKUs?\*\*/);
    check('  … SKU table shows 25 in-stock rows, then "N more SKUs in stock"', (a.text.match(/^\| FR-/gm) || []).length === Math.min(25, inStock.length) && more === Math.max(0, inStock.length - 25), `more ${more}, in stock ${inStock.length}`);
    check(`  … zero-stock line counts ${zero.length} SKUs (page rows at 0 units)`, zero.length ? !!zl && Number(zl[1]) === zero.length : !zl, zl?.[0]);
    check('  … every SKU accounted for: table + more + zero = page SKU count', Math.min(25, inStock.length) + more + zero.length === pg.rows.length);
    check('  … no table row shows 0 units', !/^\| FR-[^|]+\| 0 \|/m.test(a.text));
    const sellingZero = zero.filter(r => r.avgSale > 0);
    if (sellingZero.length) check('  … zero-stock SKUs still selling are listed first, with their avg sale', new RegExp('still selling, restock: ').test(a.text));
    check('  … names the other product for its SKUs (never a blank "<product>" placeholder)', /SKUs of the other product: ask "Cloud Comfort/.test(a.text) && !/<product>/.test(a.text), (a.text.match(/^SKUs of the other.*$/m) || [''])[0]);
    check('  … SKU rows = page rows', !skuRowsMatch(a.text), skuRowsMatch(a.text));
  }
  const b = ask('posture corrector pro inventory');
  check('"posture corrector pro inventory": answered with both levels', b.ok && b.text.includes(`| Orthotics Posture Corrector Pro | ${ind(pageProduct('Orthotics Posture Corrector Pro').totalInvt)} |`) && /products \(7 SKUs\)/.test(headOf(b.text)) && /\| FR-OPPC-S1 \|/.test(b.text), b.ok ? headOf(b.text) : b.reason);
  const p = ask('PCP stock');
  check('"PCP stock" = posture corrector pro', p.ok && /posture corrector pro/i.test(headOf(p.text)), p.ok ? headOf(p.text) : p.reason);
  const c = ask('FR-OPC-M1 stock');
  check('"FR-OPC-M1 stock": SKU answer', c.ok && c.kind === 'sku');
  const d = ask('cloud comfort slippers stock in BLR');
  check('"cloud comfort slippers stock in BLR": one product (exact name), at BLR', d.ok && d.kind === 'product_location');
  const e = ask('insoles inventory');
  check('"insoles inventory": the insole products + biggest SKU table', e.ok && /products \(\d+ SKUs\) match "insole"/.test(headOf(e.text)) && /\| Dual Gel Pro Insoles \|/.test(e.text), e.ok ? headOf(e.text) : e.reason);
  check('"insole stock" (singular) = same products as "insoles"', ask('insole stock').ok && headOf(ask('insole stock').text) === headOf(e.text));
}

// ── g) generic words never match a product ───────────────────────────────────
for (const q of ['total inventory', 'full stock last week', 'top 10 inventory why dropped', 'what is the stock position today', 'need the inventory level']) {
  const a = ask(q);
  check(`generic "${q}" → no product`, !a.ok && a.product === false, a.ok ? headOf(a.text) : a.reason);
}
check('a sales question about a product is not a stock question', !isInventoryQuestion('posture corrector pro sales last month'));

// ── follow-ups in a stock chat (21 Dec 2026 live issue: "Posture corrector inventory" → "Orthotics Posture Corrector Pro") ──
const PRO = 'Orthotics Posture Corrector Pro', proPg = pageProduct(PRO);
const proSkus = proPg.rows.length, proInStock = proPg.rows.filter(r => r.totalInvt > 0).length;
const Q1 = 'Posture corrector inventory', Q2 = 'Orthotics Posture Corrector Pro';
// chat = [user, assistant, user, ...]; the assistant turns are the answers the connector gave
function chatOf(...qs) {
  const msgs = [];
  for (const q of qs) {
    msgs.push({ role: 'user', content: q });
    const r = resolveInventoryAsk(msgs, idx);
    const a = r ? inventoryAnswer(idx, r.text) : null;
    msgs.push({ role: 'assistant', content: a?.ok ? a.text : 'Something else.' });
  }
  msgs.pop();
  const r = resolveInventoryAsk(msgs, idx);
  return { msgs, r, a: r ? inventoryAnswer(idx, r.text) : null };
}
const maxCols = t => Math.max(0, ...t.split('\n').filter(l => l.startsWith('|')).map(l => l.split('|').length - 2));
{
  const one = chatOf(Q1);
  check('Q1 "Posture corrector inventory": product table + SKU table of the biggest', one.a?.ok && one.a.kind === 'products' && hasSkuTable(one.a.text), one.a?.reason);
  check('Q1: footer names the other products (real names, no blank name, no "Ask \'SKU wise\'")', footerOk(one.a.text) && !/<product>|Ask ' SKU wise'|Ask 'SKU wise'/.test(one.a.text), (one.a.text.match(/^SKUs of the other.*$/m) || [''])[0]);
  check('Q1: phone layout: product table = Product · Units · DOI · Status; SKU count in the headline', /^\| Product \| Units \| DOI \| Status \|$/m.test(one.a.text) && /products \(11 SKUs\) match/.test(headOf(one.a.text)));
  check('Q1: SKU table = SKU · Units · Avg/day · DOI · Status; website in one line under it', /^\| SKU \| Units \| Avg\/day \| DOI \| Status \|$/m.test(one.a.text) && !/are Live/.test(one.a.text));
  const two = chatOf(Q1, Q2);
  check('Q2 "Orthotics Posture Corrector Pro" after a stock answer → stock follow-up (no stock word needed)', two.r?.followUp && two.a?.ok && two.a.kind === 'product', JSON.stringify(two.r));
  check(`Q2: same format as Q1: headline = page total (${ind(proPg.totalInvt)} units), warehouse line, SKU table`, two.a.text.startsWith(`**${PRO}: ${ind(proPg.totalInvt)} units`) && /^By warehouse: /m.test(two.a.text) && hasSkuTable(two.a.text), headOf(two.a.text));
  check('Q2: no "Ask \'SKU wise\'" line when the SKU table is shown', !/SKU wise/i.test(two.a.text));
  check('Q2: SKU rows = page rows', !skuRowsMatch(two.a.text), skuRowsMatch(two.a.text));
  const sku = chatOf(Q1, Q2, 'FR-OPPC-M1');
  check('follow-up "FR-OPPC-M1" → that SKU', sku.a?.ok && sku.a.kind === 'sku' && headOf(sku.a.text).startsWith('**FR-OPPC-M1 '), sku.r?.text);
  const blr = chatOf(Q1, Q2, 'in BLR'), wb = pageLocation(proPg.rows, 'BLR');
  check(`follow-up "in BLR" → ${PRO} in BLR = ${ind(wb.units)} units`, blr.a?.ok && blr.a.kind === 'product_location' && headOf(blr.a.text).includes(`${PRO} in BLR (Bangalore): ${ind(wb.units)} units`), blr.r?.text);
  if (blr.a?.ok) check('  … SKU rows at BLR = page per-location rows', !skuRowsMatch(blr.a.text, 'BLR'), skuRowsMatch(blr.a.text, 'BLR'));
  const chain = chatOf(Q1, Q2, 'FR-OPPC-M1', 'in BLR'), ws = pageLocation([pageSku('FR-OPPC-M1')], 'BLR');
  check(`chain Q1 → Q2 → "FR-OPPC-M1" → "in BLR" = FR-OPPC-M1 in BLR (${ind(ws.units)} units)`, chain.a?.ok && chain.a.kind === 'sku_location' && headOf(chain.a.text).includes(`in BLR: ${ind(ws.units)} units`), chain.r?.text);
  const skuW = chatOf(Q1, 'SKU wise');
  const skuWRows = (skuW.a?.text.match(/^\| FR-/gm) || []).length, skuWZero = Number((skuW.a?.text.match(/\*\*Out of stock(?: in \w+)?: (\d+) SKUs?\*\*/) || [])[1] || 0);
  check('follow-up "SKU wise" after Q1 → the SKUs of all 4 products (table + zero line = 11 SKUs)', skuW.a?.ok && /SKUs of all 4 products/.test(skuW.a.text) && skuWRows + skuWZero === 11 && !/SKUs of the other/.test(skuW.a.text), `${skuWRows} + ${skuWZero}`);
  const skuW2 = chatOf(Q1, Q2, 'SKU wise');
  check('follow-up "SKU wise" after Q2 → the product\'s SKU table', skuW2.a?.ok && skuW2.a.kind === 'product' && hasSkuTable(skuW2.a.text), skuW2.r?.text);
  const all = chatOf(Q1, Q2, 'show all SKUs');
  check(`follow-up "show all SKUs" after Q2 → all ${proSkus} SKUs (table + zero line)`, all.a?.ok && (all.a.text.match(/^\| FR-/gm) || []).length === proInStock && !/more SKUs in stock/.test(all.a.text), all.r?.text);
  const skuThen = chatOf(Q2 + ' stock', 'FR-OPPC-M1', 'SKU wise');
  check('"SKU wise" after one SKU → the SKUs of its product', skuThen.a?.ok && skuThen.a.kind === 'product' && headOf(skuThen.a.text).startsWith(`**${PRO}:`), skuThen.r?.text);
  // never a stock answer
  check('"ok" after a stock answer → not re-answered', chatOf(Q1, 'ok').r === null);
  check('"sales last month?" after a stock answer → new topic, not stock', chatOf(Q1, 'sales last month?').r === null);
  check('"Orthotics Posture Corrector Pro sales" after a stock answer → not stock', chatOf(Q1, 'Orthotics Posture Corrector Pro sales').r === null);
  check('"Orthotics Posture Corrector Pro" with no stock chat before → not a stock question', chatOf(Q2).r === null && !mayBeInventoryChat([{ role: 'user', content: Q2 }]));
  check('after a non-stock answer, a bare product name is not stock', chatOf('Orthotics Posture Corrector Pro sales last month', Q2).r === null);
  const viaTool = [{ role: 'user', content: 'how is PCP doing' }, { role: 'assistant', content: 'Pro has 39,591 units.\n\nSource: Inventory > Health (Regular warehouses, 7-day avg sale) · stock as of x.' }, { role: 'user', content: 'in BLR' }];
  check('follow-up after a stock answer the model wrote with the stock tool → stock', resolveInventoryAsk(viaTool, idx)?.text === 'how is PCP doing in BLR');
  check('modifier-only words: "SKU wise", "in BLR", "show all", "show all SKUs", "full list please"', ['SKU wise', 'in BLR', 'show all', 'show all SKUs', 'full list please', 'what about GGN?'].every(isModifierOnly) && !isModifierOnly('Orthotics Posture Corrector Pro') && !isModifierOnly('sales'));
  // phone layout: at most 5 columns in every answer
  const answers = [one, two, sku, blr, chain, skuW, all].map(x => x.a?.text || '');
  check('phone layout: every table has at most 5 columns', answers.every(t => maxCols(t) <= 5), answers.map(maxCols).join(','));
}

// ── agent path: the code answer as it is, at most one insight line (21 Dec 2026) ─
{
  const code = inventoryAnswer(idx, `${PRO} stock`).text;
  const lost = `**${PRO}**: ${ind(proPg.totalInvt)} units in stock.\n\n| Product | Units |\n|---|---|\n| ${PRO} | ${ind(proPg.totalInvt)} |\n\nGGN is the lowest warehouse, worth a transfer soon.\n\nAsk 'SKU wise' for the SKU split.`;
  const fixed = inventoryFinal(lost, code);
  check('guard: model answer without the SKU table → the code answer (headline, warehouse line, SKU table)', fixed.startsWith(headOf(code)) && /^By warehouse: /m.test(fixed) && hasSkuTable(fixed));
  check('guard: keeps one insight line of the model\'s, before the Source line', /GGN is the lowest warehouse, worth a transfer soon\.\n\nSource: /.test(fixed), fixed.slice(-300));
  check('guard: the model\'s "Ask \'SKU wise\'" line is dropped', !/SKU wise/.test(fixed));
  const twoLines = inventoryFinal('Stock looks healthy overall.\nSecond remark here.', code);
  check('guard: at most ONE insight line', twoLines.includes('Stock looks healthy overall.') && !twoLines.includes('Second remark'));
  const foreign = inventoryFinal('Demand rose 37% last week, about 1,234 units.', code);
  check('guard: an insight line with numbers not in the code answer is dropped', foreign === code);
}

// ── transfer quantity in code (21 Dec 2026): need = days × dest avg/day − dest stock ──
{
  const t1 = 'How much FR-OPC-M1 should we send to BLR to cover 40 days?';
  const w = pageLocation([pageSku('FR-OPC-M1')], 'BLR'), needed = 40 * Math.ceil(w.avg), need = needed - w.units;
  const a = transferAnswer(idx, t1);
  check('transfer: the canary question is a transfer question', isTransferQuestion(t1));
  check(need <= 0
    ? `transfer: FR-OPC-M1 → BLR: "No transfer needed: BLR has ${ind(w.units)} units (${w.doi} days) vs ${ind(needed)} needed for 40 days"`
    : `transfer: FR-OPC-M1 → BLR: send ${ind(need)}`,
    a.ok && (need <= 0 ? headOf(a.text).startsWith(`**No transfer needed: BLR has ${ind(w.units)} units (${ind(w.doi)} days) vs ${ind(needed)} needed for 40 days**`) : headOf(a.text).startsWith(`**Send ${ind(need)} units of FR-OPC-M1`)), a.ok ? headOf(a.text) : a.reason);
  // a SKU short at its destination: quantity + the source with the most excess DOI that can spare stock
  const gg = pageLocation([pageSku('FR-OPPC-L1')], 'GGN'), need2 = 40 * Math.ceil(gg.avg) - gg.units;
  const b = transferAnswer(idx, 'How much FR-OPPC-L1 should we send to GGN to cover 40 days?');
  const spare = ['PNQ', 'BLR', 'MUM', 'KOL', 'HYD', 'CHN'].map(l => ({ l, ...pageLocation([pageSku('FR-OPPC-L1')], l) })).map(x => ({ ...x, spare: Math.max(0, x.units - 40 * Math.ceil(x.avg)) })).filter(x => x.spare > 0 && x.units > 0).sort((p, q) => (q.doi ?? Infinity) - (p.doi ?? Infinity));
  if (need2 > 0) {
    check(`transfer: FR-OPPC-L1 → GGN = ${ind(need2)} units, source ${spare[0]?.l}`, b.ok && headOf(b.text).startsWith(`**Send ${ind(need2)} units of FR-OPPC-L1`) && b.text.includes(`Suggested source: **${spare[0].l}**`), b.ok ? b.text.slice(0, 300) : b.reason);
  }
  const c = transferAnswer(idx, 'transfer Orthotics Posture Corrector Pro to MUM for 60 days');
  check('transfer: a product (all its SKUs) works too, with the cover days asked', c.ok && /Orthotics Posture Corrector Pro to MUM|No transfer needed: MUM/.test(headOf(c.text)) && /needed for 60 days/.test(headOf(c.text)), c.ok ? headOf(c.text) : c.reason);
  check('transfer: warehouse table has at most 5 columns', maxCols(b.text) <= 5 && maxCols(a.text) <= 5);
  // the agent-path guard never puts a plain stock answer in place of a transfer answer
  const stockTool = `Copy these figures as they are (Inventory > Health numbers; product total first, then the SKU table).\n\n${inventoryAnswer(idx, 'FR-OPC-M1 stock in BLR').text}`;
  check('guard: transfer question + model transfer answer → kept (not replaced by the stock answer)', stockCodeAnswer({ toolTexts: [stockTool], finalText: '**Send 0 units** — BLR already has 243 days.', question: t1 }) === null);
  check('guard: computed transfer answer → shown as it is', stockCodeAnswer({ computed: { kind: 'transfer', text: a.text }, question: t1 }) === a.text);
  check('guard: plain stock question, model lost the SKU table → stock answer restored', !!stockCodeAnswer({ toolTexts: [stockTool], finalText: 'BLR has 4,909 units.', question: 'FR-OPC-M1 stock in BLR' }));
  for (const q of ['FR-OPC-M1 stock in BLR', 'send me BLR stock', 'Delhivery RTO in BLR', 'sales in BLR last month']) check(`not a transfer question: "${q}"`, !isTransferQuestion(q));
}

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
  // 2-turn chat on the fast lane (21 Dec 2026 live issue)
  const q1 = await tryFastLane({ text: Q1, messages: [{ role: 'user', content: Q1 }], user: admin, now });
  const q2msgs = [{ role: 'user', content: Q1 }, { role: 'assistant', content: q1?.text || '' }, { role: 'user', content: Q2 }];
  const q2 = await tryFastLane({ text: Q2, messages: q2msgs, user: admin, now });
  check('fast lane: Q1 then "Orthotics Posture Corrector Pro" → answered in the lane with the SKU table', q1?.text && q2?.text && q2.meta.followUp && hasSkuTable(q2.text) && headOf(q2.text).startsWith(`**${PRO}:`), JSON.stringify(q2).slice(0, 200));
  for (const f of ['FR-OPPC-M1', 'in BLR', 'SKU wise', 'show all SKUs']) {
    const r = await tryFastLane({ text: f, messages: [...q2msgs, { role: 'assistant', content: q2?.text || '' }, { role: 'user', content: f }], user: admin, now });
    check(`fast lane: follow-up "${f}" after Q2 → answered in the lane`, !!r?.text && r.meta.followUp, JSON.stringify(r).slice(0, 160));
  }
  const tq = await tryFastLane({ text: 'How much FR-OPC-M1 should we send to BLR to cover 40 days?', user: admin, now });
  check('fast lane: transfer question answered in code (no model call)', !!tq?.text && /^inventory_(?:no_)?transfer$/.test(tq.meta.metric), JSON.stringify(tq).slice(0, 160));
  const okMsg = await tryFastLane({ text: 'ok', messages: [...q2msgs, { role: 'assistant', content: q2?.text || '' }, { role: 'user', content: 'ok' }], user: admin, now });
  check('fast lane: "ok" after a stock answer → not re-answered', !okMsg?.text);
  delete process.env.NAVAI_FAST;
  _setSnapshotForTest(null);
}

console.log(bad ? `\n${bad} failed` : '\nAll checks passed');
process.exit(bad ? 1 : 0);
