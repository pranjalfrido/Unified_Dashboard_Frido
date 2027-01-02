// Product / SKU / warehouse inventory answers from the Inventory Health file (inv-data-7d), no model call (Suraj, 20 Dec 2026,
// item 15 + priority note). Used by the fast lane (from the hourly snapshot) and by the agent's inventory_products tool.
// Pure functions, unit-tested in scripts/test-inventory-products.mjs against public/inv-data-7d.json.
//
// Same numbers as Inventory > Health (src/inventory/InventoryHealthPage.jsx):
//   SKU units      = Σ Regular-facility totalInvt (regularSkus)                  SKU avg sale, DOI, status, website = the file's own
//   product total  = Σ SKU units; avg sale = Σ SKU avgSale (7-day B2C); DOI = floor(units ÷ ceil(max(Σ avgSale, Σ orderAllocation)))
//                    (tableTotals, the page's total row with the Sub-category slicer on); status = the page's bands on that DOI
//   warehouse      = Σ Regular facilities at that location; avg sale = location avgSale; DOI = floor(units ÷ ceil(avg sale))
//                    (regularLocations, the page's per-location rows)
//   data time      = the stock snapshot time (lastSnapshotUpdated), in IST.
//
// Matching uses lib/productMatch.js on a catalog built from the file's own SKU rows (product = sub-category). Several matches
// are answered (product table + SKU table of the biggest); only more than MAX_MATCHES products, or matches across 3+ categories,
// go back to the agent to ask which one. A product question never falls back to the company total.
import { buildCatalog, matchProducts, tokens } from './productMatch.js';
import { indianInt } from './format.js';
import { inventoryDataTime, istTime, nowInstant } from './dates.js';
import { staleOf, indexFreshness, staleStockText } from './stockFresh.js';

export const MAX_MATCHES = 15, SKU_ROWS = 25;
const BANDS = { critical: 2, low: 15, sufficient: 45 };
export function stockStatus(doi, avgSale, units) {
  if (units === 0) return 'Out of Stock';
  if (avgSale === 0 || avgSale == null) return 'No Demand';
  if (doi <= BANDS.critical) return 'Critical';
  if (doi <= BANDS.low) return 'Low';
  if (doi <= BANDS.sufficient) return 'Sufficient';
  return 'Excess';
}
export const LOCS = ['PNQ', 'GGN', 'BLR', 'MUM', 'KOL', 'HYD', 'CHN'];
const LOC_NAMES = { PNQ: 'Pune', GGN: 'Gurgaon', BLR: 'Bangalore', MUM: 'Mumbai', KOL: 'Kolkata', HYD: 'Hyderabad', CHN: 'Chennai' };
const LOC_WORDS = [
  ['PNQ', /\b(?:pnq|pune)\b/i], ['GGN', /\b(?:ggn|gurgaon|gurugram)\b/i], ['BLR', /\b(?:blr|bangalore|bengaluru)\b/i],
  ['MUM', /\b(?:mum|mumbai|bombay)\b/i], ['KOL', /\b(?:kol|kolkata|calcutta)\b/i], ['HYD', /\b(?:hyd|hyderabad)\b/i], ['CHN', /\b(?:chn|chennai|madras)\b/i],
];

// ── index (kept in the snapshot) ─────────────────────────────────────────────
// rows: { s: sku, p: product, c: category, u: units, a: avg sale, o: order allocation, d: doi, st: status, w: website, L: { loc: [units, avg] } }
const MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function windowText(w) {
  const a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(w?.start || ''), b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(w?.end || '');
  if (!a || !b) return null;
  return a[2] === b[2] ? `${+a[3]}–${+b[3]} ${MON3[+b[2] - 1]}` : `${+a[3]} ${MON3[+a[2] - 1]} – ${+b[3]} ${MON3[+b[2] - 1]}`;
}
export function buildInventoryIndex(data) {
  if (!Array.isArray(data?.skus)) return null;
  const rows = [];
  for (const s of data.skus) {
    const L = {};
    const hasFac = Array.isArray(s.facilities) && s.facilities.length > 0;
    if (hasFac) for (const f of s.facilities) {
      if (f.facilityType !== 'Regular' || !f.location) continue;
      (L[f.location] ||= [0, 0])[0] += f.totalInvt || 0;
    } else for (const l of s.locations || []) (L[l.location] ||= [0, 0])[0] += l.totalInvt || 0;
    for (const l of s.locations || []) if (L[l.location]) L[l.location][1] = Number(l.avgSale) || 0;
    const u = Object.values(L).reduce((t, x) => t + x[0], 0);
    rows.push({ s: s.sku, p: s.subCategory || '', c: s.category || '', u, a: Number(s.avgSale) || 0, o: Number(s.orderAllocation) || 0,
      d: s.doi ?? null, st: s.stockStatus || '', w: s.websiteStatus || '', L });
  }
  // the 7-day sales window behind every avg sale (it moves one day each morning; 21 Dec 2026: FR-OPC-M1 went 173 → 315/day when
  // 13–19 Dec became 14–20 Dec, and two answers an hour apart looked inconsistent)
  return { asOf: data.lastSnapshotUpdated || data.asOf || null, time: inventoryDataTime(data), win: windowText(data.avgSaleWindow), rows,
    ...(data.stockFreshness ? { stockFreshness: data.stockFreshness } : {}) };
}

// ── aggregation (page rules) ─────────────────────────────────────────────────
export function productTotal(rows) {
  const units = rows.reduce((t, r) => t + r.u, 0), avg = rows.reduce((t, r) => t + r.a, 0), alloc = rows.reduce((t, r) => t + r.o, 0);
  const denom = Math.ceil(Math.max(avg, alloc));
  const doi = denom > 0 ? Math.floor(units / denom) : null;
  return { units, avg, alloc, doi, status: doi == null ? stockStatus(0, avg, units) : stockStatus(doi, Math.max(avg, alloc), units), skus: rows.length };
}
export function atLocation(rows, loc) {
  let units = 0, avg = 0;
  for (const r of rows) { const x = r.L[loc]; if (x) { units += x[0]; avg += x[1]; } }
  const denom = Math.ceil(avg);
  const doi = units > 0 && denom === 0 ? null : denom > 0 ? Math.floor(units / denom) : 0;
  return { units, avg, doi, status: doi == null ? stockStatus(0, avg, units) : stockStatus(doi, avg, units) };
}
const warehouses = rows => LOCS.map(l => ({ loc: l, ...atLocation(rows, l) })).filter(w => w.units > 0 || w.avg > 0);

// ── matching ─────────────────────────────────────────────────────────────────
const INVENTORY_Q = /\b(?:stocks?|inventor(?:y|ies)|in[\s-]?hand|on[\s-]?hand|doi|days?\s+of\s+(?:inventory|cover|stock)|units?\s+(?:left|available)|how\s+many\b[^?]*\b(?:left|available|have))\b/i;
// questions the fast lane leaves to the agent: value / cost, movement over time, plans and comparisons
const NOT_FAST = /\b(?:why|compare|comparison|vs\.?|versus|trend|last\s+(?:week|month|year)|yesterday|history|historical|transfer|send|move|ship|plan|forecast|reorder|replenish|should|value|worth|cost|cogs|₹|rs\.?|inward|grn|ageing|aging|dead|slow[\s-]?moving|liquidat|oos\s+loss)\b/i;
const SIZE_WORDS = { s: 'S', small: 'S', m: 'M', medium: 'M', l: 'L', large: 'L', xl: 'XL', xxl: 'XXL', '2xl': 'XXL', '3xl': '3XL', xs: 'XS' };
const COLOURS = ['black', 'blue', 'navy', 'grey', 'gray', 'beige', 'brown', 'white', 'red', 'green', 'pink', 'olive', 'tan', 'maroon', 'purple', 'cream'];
// "FR-OPC-M1 in GGN": a SKU / product with a warehouse and no other metric word is a stock ask too
const OTHER_METRIC = /\b(?:sales?|sold|sell|revenue|orders?|returns?|rto|ads?|spend|gross|net|aov|asp|price|deliver(?:y|ed)|shipments?|cancel\w*|inward|grn|pnl|p&l|margin|cm[12]?)\b/i;
const SC_WORDS = new RegExp(`\\b(?:${COLOURS.join('|')}|gray|sizes?|uk\\s*\\d{1,2}|small|medium|large|xs|xxl|2xl|3xl)\\b`, 'gi');
export const isInventoryQuestion = q => INVENTORY_Q.test(String(q || '')) || (!!locationOf(String(q || '')) && !OTHER_METRIC.test(String(q || '')));
export function locationOf(q) { for (const [code, re] of LOC_WORDS) if (re.test(q)) return code; return null; }
const stripLocations = q => LOC_WORDS.reduce((t, [, re]) => t.replace(new RegExp(re.source, 'gi'), ' '), String(q));
// SKU-level / list words ("SKU wise", "show all SKUs", "full list") are not product words.
const LEVEL_WORDS = /\b(?:sku[\s_-]*(?:wise|level|split|list|table|details?|break[\s-]?up)|(?:show|give|share|list)(?:\s+me)?|full\s+list|complete\s+list|full|complete|all|skus?|please|pls)\b/gi;
export const wantsSkuWise = q => /\bsku[\s_-]*(?:wise|level|split|list|table|details?|break[\s-]?up)\b|\ball\s+(?:the\s+)?skus?\b|\bskus?\s+of\b/i.test(String(q || ''));
const wantsFull = q => /\b(?:full|complete|all)\b[^?]*\b(?:list|skus?)\b|\ball\s+skus?\b|^\s*(?:show|give|list)?\s*(?:me\s+)?(?:the\s+)?(?:all|full\s+list|everything)\s*[?.!]*\s*$/i.test(String(q || ''));

let catCache = { idx: null, names: null, cat: null };
export function catalogOf(idx, names = null) {
  if (catCache.idx === idx && catCache.names === names) return catCache.cat;
  const cat = buildCatalog(idx.rows.map(r => ({ Product_Code: r.s, Sub_category: r.p, Category_Name: r.c, Name: names?.get?.(r.s) || '' })));
  catCache = { idx, names, cat };
  return cat;
}

// Size / colour words in the question ("M size", "black L") → the one SKU of a single product that fits, or null.
// Size from the SKU code (FR-OPPC-M1 = M) or the SKU master name; colour only from the name.
function sizeColourWords(q) {
  const t = String(q).toLowerCase();
  const sizes = new Set(), colours = new Set();
  for (const m of t.matchAll(/\b(?:size\s+)?(xs|s|m|l|xl|xxl|2xl|3xl|small|medium|large)(?:\s+size)?\b/g)) {
    const before = t.slice(0, m.index);
    if (/\b(?:size|in)\s*$/.test(before) || /size/.test(m[0]) || m[1].length > 1) sizes.add(SIZE_WORDS[m[1]]);
  }
  for (const m of String(q).matchAll(/(?<![&\w-])(XS|S|M|L|XL|XXL|2XL|3XL)(?![\w&-])/g)) sizes.add(SIZE_WORDS[m[1].toLowerCase()]);   // "black L"
  for (const m of t.matchAll(/\b(?:uk|size)\s*(\d{1,2})\b/g)) sizes.add(String(Number(m[1])));
  for (const c of COLOURS) if (new RegExp(`\\b${c}\\b`).test(t)) colours.add(c === 'gray' ? 'grey' : c);
  return { sizes: [...sizes], colours: [...colours] };
}
function skuFits(row, name, { sizes, colours }) {
  const segs = row.s.toUpperCase().split('-').slice(2).map(x => x.replace(/1$/, '').replace(/^0+(\d)/, '$1'));
  const nameToks = new Set(tokens(name || ''));
  const sizeOk = sizes.every(sz => segs.includes(sz) || nameToks.has(sz.toLowerCase()) || (/^\d+$/.test(sz) && segs.includes(sz.padStart(2, '0'))));
  const colourOk = colours.every(c => nameToks.has(c));
  return sizeOk && colourOk;
}

// question → { ok, text, kind } or { ok: false, product: true|false, reason }. product: true = a product / SKU inventory ask the
// fast lane did not answer: the caller must not answer it with a company total.
export function inventoryAnswer(idx, question, opts = {}) {
  const q = String(question || '');
  if (!idx?.rows?.length) return { ok: false, product: false, reason: 'no inventory index' };
  if (!isInventoryQuestion(q)) return { ok: false, product: false, reason: 'not an inventory question' };
  // NAVAI_STOCK_FRESH: stock data older than 3 h (its own latest load) -> the stale line, no stock number (lib/stockFresh.js)
  const st = staleOf(indexFreshness(idx, opts.now ?? nowInstant()));
  if (st) return { ok: true, kind: 'stale', text: staleStockText(st), stale: true };
  const loc = locationOf(q);
  const cat = catalogOf(idx, opts.names);
  // size / colour words are SKU words, never product words ("black L" must not widen the product match)
  const m = matchProducts(cat, stripLocations(q).replace(SC_WORDS, ' ').replace(LEVEL_WORDS, ' '));
  const skuMentions = m.mentions.filter(x => x.kind === 'sku');
  const prodMentions = m.mentions.filter(x => x.kind !== 'sku');
  // a SKU code that is not in the stock file (27 Dec 2026): say so with the nearest codes, never another product's stock
  if (!skuMentions.length && !prodMentions.length && m.unknownCodes?.length === 1) {
    const c = m.none.find(x => x.code);
    return { ok: true, kind: 'sku_unknown', text: [`**${c.text} is not a SKU code in the stock file**, so there is no stock to show for it.`, ...(c.closest.length ? [`Closest SKU codes: ${c.closest.join('; ')}. Ask for one of them.`] : []), '', source(idx)].join('\n') };
  }
  if (!skuMentions.length && !prodMentions.length) return { ok: false, product: m.none.length > 0, reason: m.none.length ? `no product matches "${m.none[0].text}"` : 'no product named' };
  if (m.none.length) return { ok: false, product: true, reason: `unmatched words "${m.none[0].text}"` };
  if (!opts.agent && NOT_FAST.test(q)) return { ok: false, product: true, reason: 'not a plain stock question' };
  const byProduct = new Map();
  for (const r of idx.rows) { if (!byProduct.has(r.p)) byProduct.set(r.p, []); byProduct.get(r.p).push(r); }
  const full = wantsFull(q), skuWise = wantsSkuWise(q) || full;

  if (skuMentions.length) {
    if (skuMentions.length > 1 || prodMentions.length) return { ok: false, product: true, reason: 'several SKUs / products named' };
    const row = idx.rows.find(r => r.s.toUpperCase() === skuMentions[0].text.toUpperCase());
    if (!row) return { ok: false, product: true, reason: `SKU ${skuMentions[0].text} is not in the stock file` };
    return { ok: true, kind: loc ? 'sku_location' : 'sku', text: skuText(idx, row, loc, opts) };
  }
  const subs = [...new Set(prodMentions.flatMap(x => x.matches.map(y => y.sub)))].filter(s => byProduct.has(s));
  if (!subs.length) return { ok: false, product: true, reason: 'matched products have no rows in the stock file' };
  const cats = new Set(subs.map(s => byProduct.get(s)[0].c));
  if (subs.length > MAX_MATCHES || cats.size >= 3) return { ok: false, product: true, reason: `${subs.length} products across ${cats.size} categories: ask which one` };

  const sc = sizeColourWords(stripLocations(q));
  if (sc.sizes.length || sc.colours.length) {
    const fits = subs.flatMap(s => byProduct.get(s)).filter(r => skuFits(r, opts.names?.get?.(r.s), sc));
    if (fits.length !== 1) return { ok: false, product: true, reason: `${fits.length} SKUs fit the size / colour` };
    return { ok: true, kind: loc ? 'sku_location' : 'sku', text: skuText(idx, fits[0], loc, opts) };
  }
  const label = prodMentions.map(x => x.text).join(', ');
  if (subs.length === 1) return { ok: true, kind: loc ? 'product_location' : 'product', text: productText(idx, subs[0], byProduct.get(subs[0]), loc, { full }) };
  return { ok: true, kind: loc ? 'products_location' : 'products', text: productsText(idx, label, subs.map(s => [s, byProduct.get(s)]), loc, { full, skuWise }) };
}

// ── text (NAVAI_ANSWER_FORMAT: number first, Indian format, page terms only) ─
const n0 = v => indianInt(v);
const perDay = v => (v > 0 && v < 10 && v % 1 ? v.toFixed(1) : indianInt(v));
const doiTxt = d => (d == null ? 'DOI n/a (no sales)' : `DOI ${n0(d)} days`);
const source = idx => `Source: Inventory > Health (Regular warehouses, 7-day avg sale${idx.win ? ` ${idx.win}` : ''}) · stock as of ${idx.time}.`;
const allocNote = t => (t.alloc > t.avg ? ` (DOI uses the higher planned rate, ${perDay(t.alloc)}/day)` : '');   // plain words (item C15)
const whLine = rows => {
  const w = warehouses(rows).filter(x => x.units > 0).sort((a, b) => b.units - a.units);
  return w.length ? `By warehouse: ${w.map(x => `${x.loc} ${n0(x.units)} (${x.doi == null ? 'no sales' : `${n0(x.doi)} d`})`).join(' · ')}` : 'By warehouse: no stock in any warehouse';
};
// Zero-stock SKUs (0 units in the scope: company, or the asked warehouse) are not table rows: one line lists them, the ones
// still selling (avg sale > 0, i.e. out of stock with demand) first. The table and its "N more" count cover in-stock SKUs.
export const ZERO_LIST = 10;
function zeroLine(zero, { full, loc }) {
  if (!zero.length) return null;
  const avgOf = r => (loc ? r.L[loc]?.[1] || 0 : r.a);
  const selling = zero.filter(r => avgOf(r) > 0).sort((a, b) => avgOf(b) - avgOf(a) || a.s.localeCompare(b.s));
  const idle = zero.filter(r => !(avgOf(r) > 0)).sort((a, b) => a.s.localeCompare(b.s));
  const list = (rs, withAvg) => {
    const shown = full ? rs : rs.slice(0, ZERO_LIST);
    const txt = shown.map(r => (withAvg ? `${r.s} (${perDay(avgOf(r))}/day)` : r.s)).join(', ');
    return rs.length > shown.length ? `${txt} +${rs.length - shown.length} more` : txt;
  };
  // plain words (item C15, 24 Dec 2026): "Out of stock: X (no recent sales)", the ones still selling first with "restock"
  const parts = [];
  if (selling.length) parts.push(`still selling, restock: ${list(selling, true)}`);
  if (idle.length) parts.push(`${list(idle, false)} (no recent sales)`);
  return `**Out of stock${loc ? ` in ${loc}` : ''}: ${zero.length} SKU${zero.length === 1 ? '' : 's'}** — ${parts.join(' · ')}.`;
}
// The most actionable finding, right under the headline (item C14, 24 Dec 2026), in this order: SKUs out of stock that still
// sell (restock), warehouses running low while another holds months of stock (transfer), SKUs running low. null = nothing to do.
export const LOW_DOI = 20, HIGH_DOI = 60;
export function actionLine(rows) {
  const parts = [];
  const oos = rows.filter(r => !(r.u > 0) && r.a > 0).sort((a, b) => b.a - a.a);
  if (oos.length) parts.push(`Out of stock but still selling: ${oos.slice(0, 3).map(r => `${r.s} (${perDay(r.a)}/day)`).join(', ')}${oos.length > 3 ? ` +${oos.length - 3} more` : ''} — restock first`);
  const ws = warehouses(rows).filter(w => w.avg > 0 || w.units > 0);
  const low = ws.filter(w => w.avg > 0 && w.doi != null && w.doi < LOW_DOI).sort((a, b) => a.doi - b.doi);
  const high = ws.filter(w => w.units > 0 && (w.doi == null || w.doi >= HIGH_DOI)).sort((a, b) => b.units - a.units)[0];
  if (low.length && high) {
    const names = low.slice(0, 3).map(w => `${w.loc} (${n0(w.doi)} d)`);
    const joined = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
    parts.push(`${joined} ${low.length > 1 ? 'are' : 'is'} low; ${high.loc} has ${high.doi == null ? `${n0(high.units)} units and no sales` : `${n0(high.doi)} days`} — consider a transfer`);
  } else if (low.length) parts.push(`${low.slice(0, 3).map(w => `${w.loc} (${n0(w.doi)} d)`).join(', ')} running low — reorder`);
  if (!parts.length) {
    const lowSku = rows.filter(r => r.u > 0 && r.a > 0 && ['Critical', 'Low'].includes(r.st)).sort((a, b) => (a.d ?? 1e9) - (b.d ?? 1e9));
    if (lowSku.length) parts.push(`Running low: ${lowSku.slice(0, 3).map(r => `${r.s} (${r.d == null ? 'n/a' : `${n0(r.d)} d`})`).join(', ')}${lowSku.length > 3 ? ` +${lowSku.length - 3} more` : ''}`);
  }
  return parts.length ? `${parts.join('. ')}.` : null;
}
// The website status of the SKUs in the table (phone layout: not a column). Zero-stock SKUs are in the zero line.
function websiteLine(shown, full) {
  const out = shown.filter(r => r.w === 'Stock Out').map(r => r.s);
  if (!out.length) return null;   // all Live: nothing to read (item C15)
  const list = full ? out : out.slice(0, ZERO_LIST);
  return `**Website Stock Out:** ${list.join(', ')}${out.length > list.length ? ` +${out.length - list.length} more` : ''} (${out.length} of ${shown.length} SKUs above).`;
}
function skuTable(rows, { full = false, loc = null } = {}) {
  const unitsOf = r => (loc ? r.L[loc]?.[0] || 0 : r.u);
  const inStock = rows.filter(r => unitsOf(r) > 0);
  const zero = rows.filter(r => !(unitsOf(r) > 0));
  const sorted = inStock.sort((a, b) => unitsOf(b) - unitsOf(a) || a.s.localeCompare(b.s));
  const shown = full ? sorted : sorted.slice(0, SKU_ROWS);
  const out = [];
  if (shown.length) {
    out.push(...(loc
      ? ['| SKU | Units | Avg/day | DOI | Status |', '|---|---|---|---|---|', ...shown.map(r => { const w = atLocation([r], loc); return `| ${r.s} | ${n0(w.units)} | ${perDay(w.avg)} | ${w.doi == null ? '—' : n0(w.doi)} | ${w.status} |`; })]
      : ['| SKU | Units | Avg/day | DOI | Status |', '|---|---|---|---|---|', ...shown.map(r => `| ${r.s} | ${n0(r.u)} | ${perDay(r.a)} | ${r.d == null ? '—' : n0(r.d)} | ${r.st} |`)]));
    const wl = loc ? null : websiteLine(shown, full);
    if (wl) out.push('', wl); // blank line first: a text line right under a table becomes a table row
    if (sorted.length > shown.length) out.push('', `${sorted.length - shown.length} more SKUs in stock — ask for the full list.`);
  }
  const z = zeroLine(zero, { full, loc });
  if (z) out.push(...(out.length ? [''] : []), z);
  return out.join('\n');
}
function productText(idx, name, rows, loc, opts) {
  const t = productTotal(rows);
  if (loc) {
    const w = atLocation(rows, loc);
    return [
      `**${name} in ${loc} (${LOC_NAMES[loc]}): ${n0(w.units)} units · ${doiTxt(w.doi)} · ${w.status}** · avg sale ${perDay(w.avg)}/day · stock as of ${idx.time}`,
      '',
      `Company-wide: ${n0(t.units)} units · ${doiTxt(t.doi)} · ${t.status} · avg sale ${perDay(t.avg)}/day.`,
      '',
      skuTable(rows, { ...opts, loc }),
      '',
      source(idx),
    ].join('\n');
  }
  return [
    `**${name}: ${n0(t.units)} units · ${doiTxt(t.doi)} · ${t.status}** · ${t.skus} SKUs · stock as of ${idx.time}`,
    ...(actionLine(rows) ? [actionLine(rows)] : []),
    '',
    `7-day avg sale: ${perDay(t.avg)} units/day${allocNote(t)}.`,
    whLine(rows),
    '',
    skuTable(rows, opts),
    '',
    source(idx),
  ].join('\n');
}
function productsText(idx, label, groups, loc, opts) {
  const list = groups.map(([name, rows]) => ({ name, rows, t: loc ? { ...atLocation(rows, loc), skus: rows.length } : productTotal(rows) }))
    .sort((a, b) => b.t.units - a.t.units || a.name.localeCompare(b.name));
  const all = list.flatMap(x => x.rows);
  const tot = loc ? atLocation(all, loc) : productTotal(all);
  const big = list[0];
  const where = loc ? ` in ${loc}` : '';
  const head = [
    `**${list.length} products (${all.length} SKUs) match "${label}"${where}: ${n0(tot.units)} units in total · ${doiTxt(tot.doi)}** · stock as of ${idx.time}`,
    ...(!loc && actionLine(big.rows) ? [`${big.name}: ${actionLine(big.rows)}`] : []),
    '',
    '| Product | Units | DOI | Status |',
    '|---|---|---|---|',
    ...list.map(x => `| ${x.name} | ${n0(x.t.units)} | ${x.t.doi == null ? '—' : n0(x.t.doi)} | ${x.t.status} |`),
    `| **Total** | ${n0(tot.units)} | ${tot.doi == null ? '—' : n0(tot.doi)} | ${tot.status} |`,
    '',
  ];
  // "SKU wise" / "all SKUs": one SKU table over every matched product (no "ask for another" line: they are all shown)
  if (opts.skuWise) return [...head, `**SKUs of ${list.length === 2 ? 'both' : `all ${list.length}`} products${where}:**`, '', skuTable(all, { ...opts, loc }), '', source(idx)].join('\n').replace(/\n{3,}/g, '\n\n');
  const others = list.slice(1).map(x => x.name);
  return [
    ...head,
    loc
      ? `**Biggest${where}: ${big.name}: ${n0(big.t.units)} units · ${doiTxt(big.t.doi)} · ${big.t.status}**`
      : `**Biggest: ${big.name}: ${n0(big.t.units)} units · ${doiTxt(big.t.doi)} · ${big.t.status}** · 7-day avg sale ${perDay(big.t.avg)}/day${allocNote(big.t)}`,
    loc ? '' : whLine(big.rows),
    '',
    skuTable(big.rows, { ...opts, loc }),
    '',
    `SKUs of the other ${others.length === 1 ? 'product' : `${others.length} products`}: ask ${others.slice(0, 3).map(n => `"${n}"`).join(', ')}${others.length > 3 ? ` (+${others.length - 3} more)` : ''}, or "SKU wise" for all ${all.length} SKUs.`,
    '',
    source(idx),
  ].join('\n').replace(/\n{3,}/g, '\n\n');
}
function skuText(idx, r, loc) {
  const size = r.s.toUpperCase().split('-').slice(2).map(x => x.replace(/1$/, '')).join(' ');
  const head = `${r.s} (${r.p}${size ? `, ${size}` : ''})`;
  const wrows = LOCS.map(l => ({ loc: l, ...atLocation([r], l) })).filter(w => w.units > 0 || w.avg > 0).sort((a, b) => b.units - a.units);
  const table = ['| Warehouse | Units | Avg/day | DOI | Status |', '|---|---|---|---|---|', ...wrows.map(w => `| ${w.loc} | ${n0(w.units)} | ${perDay(w.avg)} | ${w.doi == null ? '—' : n0(w.doi)} | ${w.status} |`)].join('\n');
  if (loc) {
    const w = atLocation([r], loc);
    return [
      `**${head} in ${loc}: ${n0(w.units)} units · ${doiTxt(w.doi)} · ${w.status}** · avg sale ${perDay(w.avg)}/day · stock as of ${idx.time}`,
      '',
      `Company-wide: ${n0(r.u)} units · ${doiTxt(r.d)} · ${r.st} · avg sale ${perDay(r.a)}/day · website ${r.w || 'n/a'}.`,
      '',
      source(idx),
    ].join('\n');
  }
  return [
    `**${head}: ${n0(r.u)} units · ${doiTxt(r.d)} · ${r.st}** · website ${r.w || 'n/a'} · stock as of ${idx.time}`,
    '',
    `7-day avg sale: ${perDay(r.a)} units/day.`,
    '',
    wrows.length ? table : 'No stock in any warehouse.',
    '',
    source(idx),
  ].join('\n');
}

// The agent tool: product names and / or SKU codes → the same answer text (all of them, product totals + SKU rows).
export function inventoryProductsTool(idx, input = {}, opts = {}) {
  if (!idx?.rows?.length) return `${INSTRUCTION} the stock file could not be read right now; say the product stock is not available and try again shortly.`;
  const st = staleOf(indexFreshness(idx, opts.now ?? nowInstant()));
  if (st) return `${INSTRUCTION} ${staleStockText(st)}`;
  const names = [...(input.products || []), ...(input.skus || [])].map(String).filter(Boolean);
  // item E2: "critical low stock", "low SKUs", "out of stock items" passed as a product name = no product named →
  // the company-wide Critical / Low list (the same answer as the fast lane), never a question back
  if (!names.length || names.every(isStatusOnly)) {
    if (!names.length && !input.status) return `${INSTRUCTION} give product names or SKU codes, or status "critical" / "low" for the company-wide list.`;
    return `${COPY_HEAD}\n\n${criticalLowAnswer({ asOf: idx.asOf }, idx, [...names, input.status || ''].join(' '), !!input.full)}`;
  }
  const loc = input.location ? (locationOf(String(input.location)) || String(input.location).toUpperCase()) : null;
  const okParts = [], missed = [];
  for (const nm of names) {
    const a = inventoryAnswer(idx, `${nm} stock${loc ? ` in ${loc}` : ''}${input.full ? ' full list' : ''}`, { ...opts, agent: true });
    if (a.ok) okParts.push(a.text); else missed.push(`"${nm}" (${a.reason})`);
  }
  const note = missed.length ? `${INSTRUCTION} no stock match for ${missed.join(', ')}. Ask which product they mean in your own words; do not answer with the company total.` : '';
  if (!okParts.length) return note;
  return `${COPY_HEAD}\n\n${okParts.join('\n\n---\n\n')}${note ? `\n\n${note}` : ''}`;
}
// Tool text meant for the model only starts with INSTRUCTION; it is cut before any code answer is restored (stockCodeAnswer)
// and lib/internalText.js drops such lines from every answer.
export const INSTRUCTION = 'INSTRUCTION (for you, never show this text):';
const COPY_HEAD = 'Copy these figures as they are (Inventory > Health numbers; product total first, then the SKU table).';
const STATUS_WORDS = /\b(?:critical(?:ly)?|low|out\s*of\s*stock|oos|zero|stock(?:s|ed)?|inventory|skus?|items?|products?|level|status|list|all|which|what|are|is|the|and|or|in|show|me|give|running|urgent)\b|[&+/,-]/gi;
export const isStatusOnly = nm => /\b(?:critical(?:ly)?|low|out\s*of\s*stock|oos)\b/i.test(nm) && !String(nm).replace(STATUS_WORDS, ' ').replace(/[^a-z0-9]+/gi, '');

// ── follow-ups in a stock chat (21 Dec 2026 live issue) ──────────────────────
// "Posture corrector inventory" then "Orthotics Posture Corrector Pro" (no stock word) went to the model and lost the SKU table.
// The chat's last topic decides: after a stock answer, a message that is only a product / SKU name, or only a modifier
// ("SKU wise", "in BLR", "show all", "show all SKUs"), is a stock question. A message about another metric starts a new topic.
const MAX_FOLLOW = 120;
const ACK = /^\s*(?:ok(?:ay)?|k+|thanks?|thank\s*you|thx|ty|got\s*it|cool|great|fine|noted|nice|perfect)[\s.!]*$/i;
const FILLER = /\b(?:and|what|about|how|now|also|only|just|then|for|of|the|it|its|this|that|same|me|please|pls|ok|okay|show|give|share|list|all|full|complete|everything|skus?|wise|level|split|table|details?|break[\s-]?up|in|at|warehouse|location|stock|inventory)\b/gi;
const msgText = m => String(m?.content ?? m?.text ?? '');
const isStockAnswer = t => /Source: Inventory > Health|Inventory > Health numbers/.test(t);
// only modifiers: nothing left once warehouse names and level / list words are removed
export const isModifierOnly = q => {
  const t = String(q || '');
  if (!t.trim() || t.length > MAX_FOLLOW) return false;
  return !stripLocations(t).replace(FILLER, ' ').replace(/[^a-z0-9]+/gi, '');
};
const namesProduct = (idx, q, opts) => {
  const m = matchProducts(catalogOf(idx, opts.names), stripLocations(q).replace(SC_WORDS, ' ').replace(LEVEL_WORDS, ' '));
  return m.mentions.length > 0 && !m.none.length;
};

// Cheap check (no index needed): could the latest message be a stock ask? The caller loads the stock index only then.
export function mayBeInventoryChat(messages = []) {
  const users = messages.filter(m => m.role === 'user');
  const latest = msgText(users.at(-1));
  if (!latest || ACK.test(latest)) return false;
  if (isInventoryQuestion(latest)) return true;
  if (latest.length > MAX_FOLLOW || OTHER_METRIC.test(latest) || NOT_FAST.test(latest)) return false;
  const lastBot = messages.slice(0, -1).filter(m => m.role === 'assistant').at(-1);
  return (lastBot && isStockAnswer(msgText(lastBot))) || users.slice(-4, -1).some(m => isInventoryQuestion(msgText(m)));
}

// messages → { text, followUp } (the stock question to answer) or null (not a stock ask). "ok" / "thanks" is never re-answered.
export function resolveInventoryAsk(messages = [], idx, opts = {}) {
  const users = [];
  for (let i = 0; i < messages.length; i++) if (messages[i].role === 'user') users.push(i);
  if (!users.length || ACK.test(msgText(messages[users.at(-1)]))) return null;
  // walk the last few user turns forward, carrying the topic (the resolved stock question of the turn before)
  let topic = null;
  const win = users.slice(-5);
  for (const [k, i] of win.entries()) {
    const q = msgText(messages[i]).trim();
    if (ACK.test(q)) continue;                                   // an "ok" in between keeps the topic
    if (!topic && k > 0) {                                       // the model answered the earlier turn with the stock tool
      const bot = messages.slice(win[k - 1], i).filter(m => m.role === 'assistant').at(-1);
      if (bot && isStockAnswer(msgText(bot))) topic = { text: msgText(messages[win[k - 1]]).trim(), followUp: false };
    }
    topic = resolveOne(q, topic?.text || null, idx, opts);
  }
  return topic;
}
function resolveOne(q, prev, idx, opts) {
  const own = isInventoryQuestion(q) ? { text: q, followUp: false } : null;
  if (!prev || q.length > MAX_FOLLOW || OTHER_METRIC.test(q) || NOT_FAST.test(q)) return own;
  if (isModifierOnly(q)) {
    // a new warehouse replaces the earlier one; "show all" / "SKU wise" keep it
    let base = locationOf(q) ? stripLocations(prev) : prev;
    // "SKU wise" / "all SKUs" after one SKU = the SKUs of its product
    if (idx && (wantsSkuWise(q) || wantsFull(q))) base = base.replace(/\b[A-Z0-9]+(?:-[A-Z0-9]+)+\b/gi, c => idx.rows.find(r => r.s.toUpperCase() === c.toUpperCase())?.p || c);
    return { text: `${base} ${q}`.replace(/\s+/g, ' ').trim(), followUp: true };
  }
  if (own) return own;
  if (idx && namesProduct(idx, q, opts)) return { text: `${q} stock`, followUp: true };
  return null;
}

// Agent path: a product stock answer computed in code is returned as it is; the model may add one insight line, and only
// with numbers that are already in the code answer. codeText = the computed answer (or the inventory_products tool parts).
export function inventoryFinal(modelText, codeText) {
  const code = String(codeText || '').replace(/^Copy these figures as they are[^\n]*\n+/, '').trim();
  if (!code) return modelText;
  const nums = new Set((code.match(/\d[\d,.]*/g) || []).map(x => x.replace(/[.,]$/, '')));
  const codeLines = new Set(code.split('\n').map(l => l.trim()));
  const insight = String(modelText || '').split('\n').map(l => l.trim()).find(l => l && l.length <= 220
    && !/^[|#>-]|^\*\*|^Source:|^By warehouse|^Company-wide|^7-day avg|^Website|^SKUs of|^Ask\b|SKU wise|stock as of/i.test(l)
    && !codeLines.has(l) && /[a-z]{3}/i.test(l)
    && (l.match(/\d[\d,.]*/g) || []).every(x => nums.has(x.replace(/[.,]$/, ''))));
  if (!insight) return code;
  const i = code.lastIndexOf('\nSource: ');
  return i < 0 ? `${code}\n\n${insight}` : `${code.slice(0, i).trimEnd()}\n\n${insight}\n${code.slice(i)}`;
}
export const hasSkuTable = t => /^\|\s*(?:SKU|Warehouse)\s*\|/m.test(String(t || ''));

// ── transfer quantity (21 Dec 2026): computed in code, never by the model ────
// need = days × destination avg sale/day − destination stock (avg sale rounded up per day, as the page's DOI does).
// need ≤ 0 → "No transfer needed"; else the quantity and the source warehouse with the most excess DOI (stock beyond the same
// cover there). One SKU, or one product (all its SKUs together).
const TRANSFER_Q = /\b(?:send(?!\s+(?:me|us)\b)|transfer|move|ship|dispatch|allocate|replenish|stock\s+up|top\s+up)\b/i;
const TRANSFER_WORDS = /\b(?:how|much|many|should|shall|can|could|we|i|you|do|does|need|needs|needed|send|transfer|move|ship|dispatch|allocate|replenish|stock|up|top|to|into|from|for|cover|covers|covering|days?|weeks?|months?|of|qty|quantity|units?|the|a|an|enough|more|it|there|what|is|be|would|want|please|pls)\b/gi;
const locInner = re => re.source.replace(/^\\b/, '').replace(/\\b$/, '');
function locAfter(q, words) {
  for (const [code, re] of LOC_WORDS) if (new RegExp(`\\b(?:${words})\\s+(?:the\\s+)?${locInner(re)}`, 'i').test(q)) return code;
  return null;
}
export const transferDest = q => locAfter(String(q || ''), 'to|into|for|in|at') || (TRANSFER_Q.test(q) ? locationOf(String(q || '').replace(new RegExp(`\\bfrom\\s+\\w+`, 'gi'), ' ')) : null);
export const isTransferQuestion = q => TRANSFER_Q.test(String(q || '')) && !!transferDest(q) && !OTHER_METRIC.test(String(q || ''));
function coverDays(q) {
  const t = String(q);
  let m;
  if ((m = /(\d{1,3})\s*(?:-\s*)?days?\b/i.exec(t))) return { days: Number(m[1]), given: true };
  if ((m = /(\d{1,2})\s*(?:-\s*)?weeks?\b/i.exec(t))) return { days: Number(m[1]) * 7, given: true };
  if ((m = /(\d{1,2})\s*(?:-\s*)?months?\b/i.exec(t))) return { days: Number(m[1]) * 30, given: true };
  if (/\b(?:a|one)\s+month\b/i.test(t)) return { days: 30, given: true };
  if (/\b(?:a|one)\s+week\b/i.test(t)) return { days: 7, given: true };
  return { days: 30, given: false };
}
export function transferAnswer(idx, question, opts = {}) {
  const q = String(question || '');
  if (!idx?.rows?.length || !isTransferQuestion(q)) return { ok: false, reason: 'not a transfer question' };
  const st = staleOf(indexFreshness(idx, opts.now ?? nowInstant()));
  if (st) return { ok: true, kind: 'stale', text: staleStockText(st), stale: true };
  const dest = transferDest(q), from = locAfter(q, 'from');
  const { days, given } = coverDays(q);
  const words = stripLocations(q).replace(/\d+\s*(?:-\s*)?(?:days?|weeks?|months?)\b/gi, ' ').replace(TRANSFER_WORDS, ' ').replace(SC_WORDS, ' ');
  const m = matchProducts(catalogOf(idx, opts.names), words);
  const skus = m.mentions.filter(x => x.kind === 'sku'), prods = m.mentions.filter(x => x.kind !== 'sku');
  let rows, label;
  if (skus.length === 1 && !prods.length) {
    const r = idx.rows.find(x => x.s.toUpperCase() === skus[0].text.toUpperCase());
    if (!r) return { ok: false, product: true, reason: `SKU ${skus[0].text} is not in the stock file` };
    const size = r.s.toUpperCase().split('-').slice(2).map(x => x.replace(/1$/, '')).join(' ');
    rows = [r]; label = `${r.s} (${r.p}${size ? `, ${size}` : ''})`;
  } else if (!skus.length && prods.length && !m.none.length) {
    const subs = [...new Set(prods.flatMap(x => x.matches.map(y => y.sub)))];
    if (subs.length !== 1) return { ok: false, product: true, reason: `${subs.length} products match: ask which one` };
    rows = idx.rows.filter(r => r.p === subs[0]); label = subs[0];
    if (!rows.length) return { ok: false, product: true, reason: 'product not in the stock file' };
  } else return { ok: false, product: m.mentions.length > 0 || m.none.length > 0, reason: m.none.length ? `unmatched words "${m.none[0].text}"` : 'no single SKU or product named' };

  const at = loc => ({ loc, ...atLocation(rows, loc) });
  const d = at(dest), daily = Math.ceil(d.avg), needed = days * daily, need = needed - d.units;
  const per = loc => { const w = at(loc); return { ...w, spare: Math.max(0, w.units - days * Math.ceil(w.avg)) }; };
  const others = LOCS.filter(l => l !== dest).map(per).filter(w => w.units > 0);
  const cover = `${days} days${given ? '' : ' (no cover period given, 30 days used)'}`;
  const dDoi = d.doi == null ? 'no sales' : `${n0(d.doi)} days`;
  const head = [];
  if (daily === 0) {
    head.push(`**No transfer needed: ${dest} has no sales of ${label} in the last 7 days** (${n0(d.units)} units there) · stock as of ${idx.time}`);
  } else if (need <= 0) {
    head.push(`**No transfer needed: ${dest} has ${n0(d.units)} units (${dDoi}) vs ${n0(needed)} needed for ${cover}** · ${label} · avg sale ${perDay(d.avg)}/day at ${dest} · stock as of ${idx.time}`);
  } else {
    // source: the asked one, else the warehouse with the most excess DOI that has stock to spare beyond the same cover
    const cands = (from ? others.filter(w => w.loc === from) : others.filter(w => w.spare > 0))
      .sort((a, b) => (b.doi == null ? Infinity : b.doi) - (a.doi == null ? Infinity : a.doi) || b.spare - a.spare);
    head.push(`**Send ${n0(need)} units of ${label} to ${dest}** — ${dest} has ${n0(d.units)} units (${dDoi}) vs ${n0(needed)} needed for ${cover} at ${perDay(d.avg)}/day · stock as of ${idx.time}`);
    if (!cands.length) head.push('', `No other warehouse has stock beyond ${days} days of its own sales to spare${from ? ` (${from} has none)` : ''}: this needs a purchase / production order, not a transfer.`);
    else {
      const best = cands[0];
      const take = Math.min(need, best.spare || best.units);
      let line = `Suggested source: **${best.loc}** — ${n0(best.units)} units, DOI ${best.doi == null ? 'n/a (no sales)' : n0(best.doi)}; can spare ${n0(best.spare)} and still keep ${days} days.`;
      if (take < need) {
        const rest = cands.slice(1).filter(w => w.spare > 0);
        line += rest.length ? ` That covers ${n0(take)}; the other ${n0(need - take)} from ${rest.slice(0, 2).map(w => `${w.loc} (can spare ${n0(w.spare)})`).join(', ')}.` : ` That covers ${n0(take)}; no other warehouse has stock to spare for the other ${n0(need - take)}.`;
      }
      head.push('', line);
    }
  }
  const table = [`| Warehouse | Units | Avg/day | DOI | Spare beyond ${days} d |`, '|---|---|---|---|---|',
    ...[d, ...others.sort((a, b) => b.units - a.units)].filter(w => w.units > 0 || w.avg > 0).map(w => { const p = w.loc === dest ? null : per(w.loc); return `| ${w.loc}${w.loc === dest ? ' (to)' : ''} | ${n0(w.units)} | ${perDay(w.avg)} | ${w.doi == null ? '—' : n0(w.doi)} | ${p ? n0(p.spare) : '—'} |`; })];
  const text = [...head, '', ...table, '', `Rule: need = ${days} days × ${dest} avg sale (rounded up per day) − ${dest} stock; spare = a warehouse's stock beyond ${days} days of its own sales.`, '', source(idx)].join('\n');
  return { ok: true, kind: need > 0 && daily > 0 ? 'transfer' : 'no_transfer', need: daily > 0 ? Math.max(0, need) : 0, text };
}

// Agent path: which code answer replaces the model's text (null = keep the model's). The computed stock / transfer answer
// always; an inventory_products tool answer when it is the only data, or when the model's answer lost the SKU table. A transfer
// / quantity question never gets a plain stock answer in place of its transfer answer (21 Dec 2026).
const QTY_Q = /\b(?:how\s+(?:much|many)|what\s+(?:qty|quantity)|quantity|qty)\b[^?]*\b(?:send|transfer|move|ship|dispatch|allocate|replenish|reorder|order|stock\s+up)\b/i;
export function stockCodeAnswer({ computed = null, toolTexts = [], finalText = '', question = '' } = {}) {
  if (computed?.kind === 'inventory' || computed?.kind === 'transfer') return computed.text;
  if (isTransferQuestion(question) || QTY_Q.test(String(question))) return null;
  const inv = toolTexts.filter(t => String(t).startsWith('Copy these figures as they are (Inventory > Health'));
  if (!inv.length || (inv.length !== toolTexts.length && hasSkuTable(finalText))) return null;
  return inv.map(t => String(t).split(INSTRUCTION)[0].trim()).join('\n\n---\n\n').replace(/^Copy these figures as they are[^\n]*\n+/gm, '');
}

// ── Critical + Low SKU list (Batch A item 2, 24 Dec 2026) ─────────────────────
// The page's status per SKU (Inventory Health, 7-day avg sale). Ranked most urgent first: Critical before Low, then fewest
// days of inventory, then the higher avg sale (sells out sooner in units). Same SKUs the page counts in criticalLowCount.
export const CRIT_LIST_TOP = 10, CRIT_LIST_MAX = 50;
export function criticalLowRows(idx, which = 'both') {
  const want = which === 'critical' ? /^Critical$/ : which === 'low' ? /^Low$/ : /^(Critical|Low)$/;
  const rank = st => (st === 'Critical' ? 0 : 1);
  return (idx?.rows || []).filter(r => want.test(r.st))
    .sort((a, b) => rank(a.st) - rank(b.st) || (a.d ?? 1e9) - (b.d ?? 1e9) || (b.a || 0) - (a.a || 0) || String(a.s).localeCompare(String(b.s)));
}
export function criticalWhich(q) {
  const t = String(q || '').toLowerCase();
  const crit = /\bcritical(?!ly low)\b|\bcritically\b(?! low)/.test(t), low = /\blow\b/.test(t) && !/\bcritically low\b/.test(t);
  if (/\bcritical\s*(?:and|&|\+|or|\/)\s*low\b/.test(t) || /\bcritically low\b/.test(t)) return 'both';
  return crit && !low ? 'critical' : low && !crit ? 'low' : 'both';
}

// Critical + Low SKUs (Batch A item 2): the count AND the ranked SKU list (top 10, then "N more"; "full list" = up to 50).
// a list of CRIT_SHOW_ALL rows or fewer is shown whole (same as lib/fastLane.js CAP_MIN)
const CRIT_SHOW_ALL = 12;
const indianN = n => Math.round(n).toLocaleString('en-IN');
export function criticalLowAnswer(entry, idx, text, full = false) {
  const which = criticalWhich(text);
  const rows = criticalLowRows(idx, which);
  const nC = rows.filter(r => r.st === 'Critical').length, nL = rows.length - nC;
  const label = which === 'critical' ? 'Critical' : which === 'low' ? 'Low' : 'Critical or Low';
  const split = which === 'both' ? ` (${indianN(nC)} Critical · ${indianN(nL)} Low)` : '';
  const out = [`**${indianN(rows.length)} SKUs are ${label}**${split} · company-wide, 7-day avg sale · as of ${istTime(entry.asOf)}`];
  if (!rows.length) { out.push('', `No SKU is ${label} right now.`); }
  else {
    const n = full ? Math.min(rows.length, CRIT_LIST_MAX) : rows.length <= CRIT_SHOW_ALL ? rows.length : CRIT_LIST_TOP;
    out.push('', 'Most urgent first: Critical before Low, then fewest days of inventory (DOI), then higher daily sale.', '',
      '| # | SKU | Product | Status | Stock (units) | Avg sale / day | DOI (days) |', '| --- | --- | --- | --- | --- | --- | --- |');
    rows.slice(0, n).forEach((r, i) => out.push(`| ${i + 1} | ${r.s} | ${r.p || '—'} | ${r.st} | ${indianN(r.u)} | ${indianN(r.a)} | ${r.d ?? '—'} |`));
    if (rows.length > n) out.push('', full ? `${indianN(rows.length - n)} more — the full list is on Inventory > Health (filter Status = Critical, Low).` : `${indianN(rows.length - n)} more — ask for the full list.`);
  }
  out.push('', `Source: Inventory > Health (Regular + Live facilities) · data as of ${istTime(entry.asOf)}.`);
  return out.join('\n');
}
