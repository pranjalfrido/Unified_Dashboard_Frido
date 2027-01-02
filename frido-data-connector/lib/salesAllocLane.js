// Sales Allocation lane (27 Dec 2026). "sales allocation", "allocation for PCP", "allocation BLR" are questions about the
// Inventory → Sales Allocation page, answered in code from that page's own file (sales-alloc-data, rawRows) with the page's own
// formulas (src/inventory/SalesAllocationPage.jsx filteredData + locationStackedRows), no model. Before this the agent read
// "allocation" as a product name and answered all-channel gross revenue (live check on canary 00175-yoq, 26 Dec 2026).
//
//   wantsAllocation(text)                → true for an allocation question (not courier allocation)
//   compactAllocFile(json)               → the file's rawRows as typed columns (≈45 MB instead of ≈200 MB of objects)
//   defaultWindow(file)                  → the page's default view: 7 days ending the last complete day (latest sales date − 1)
//   computeAllocation(file, filters)     → { units, revenue, asp, fillRate, momentumPct, mix, locations[], days }
//   allocationAnswer(intent, text, deps) → { text, meta } | null (null = not an allocation question → the next lane)
//
// Product source (1 Jan 2027, mirrors src/productSource.js): the file's optional `productSource` column (Import / Domestic / In-house,
// anything else "Not mapped") lets a question be narrowed to one source ("import sales allocation"). "Not mapped" SKUs only count under
// All. A file written before the column existed has no source info: a source question then says so and shows the all-source view.
//
// Filters: product (sub-category) / category / SKU from the intent entity; a warehouse (BLR, PNQ …) is shown as that
// location's row of the page's "Location-Wise Sales vs Allocation" card (the card is never filtered by location on the page:
// demand = units whose nearest warehouse is that location, allocation = units shipped from it).
import { formatRupees, indianInt } from './format.js';
import { rangeLabel } from './dateRange.js';
import { istTime } from './dates.js';
import { buildCatalog, matchProducts, tokens } from './productMatch.js';

const ALLOC = /\ballocat(?:ion|ions|ed|e)\b/i;
const NOT_ALLOC = /\bcourier[\s-]*allocat|\ballocat\w*\s+(?:of\s+)?couriers?\b|\bpincode/i;
export const wantsAllocation = text => ALLOC.test(String(text || '')) && !NOT_ALLOC.test(String(text || ''));

// the same warehouse words as lib/intent.js (a product question can name one too: "allocation of PCP in BLR")
const WAREHOUSE_WORDS = [['BLR', /\bblr\b|\bbangalore\b|\bbengaluru\b/i], ['GGN', /\bggn\b|\bgurgaon\b|\bgurugram\b/i], ['PNQ', /\bpnq\b|\bpune\b/i], ['MUM', /\bmum\b|\bmumbai\b|\bbhiwandi\b/i], ['KOL', /\bkol\b|\bkolkata\b/i], ['HYD', /\bhyd\b|\bhyderabad\b/i], ['CHN', /\bchn\b|\bchennai\b/i]];
// Product source words: the same mapping as src/productSource.js (case and hyphen do not matter; anything else = Not mapped)
const SOURCE_SLUG = { all: 'All', import: 'Import', imported: 'Import', domestic: 'Domestic', 'in-house': 'In-house', inhouse: 'In-house' };
export const SOURCE_VALUES = ['Import', 'Domestic', 'In-house'];
export const NOT_MAPPED = 'Not mapped';
export const parseSource = v => SOURCE_SLUG[String(v ?? '').trim().toLowerCase()] || 'All';
export const normalizeSource = raw => { const s = SOURCE_SLUG[String(raw ?? '').trim().toLowerCase()]; return s && s !== 'All' ? s : null; };
export const sourceLabelOf = raw => normalizeSource(raw) || NOT_MAPPED;
// a source named in the question: "import", "imported", "domestic", "in-house" / "inhouse" / "in house" (null = none named)
const SOURCE_WORDS = [['Import', /\bimport(?:ed|s)?\b(?!\s+(?:duty|order|orders|shipment|shipments|landed|cost))/i], ['Domestic', /\bdomestic\b/i], ['In-house', /\bin[\s-]?house\b/i]];
export const sourceFromText = text => { const hit = SOURCE_WORDS.filter(([, re]) => re.test(String(text || ''))); return hit.length === 1 ? hit[0][0] : null; };
const addDays = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// rawRowsCols = string columns first (each has a dict), then date's dict, then qty, rev (numbers)
export function compactAllocFile(j) {
  if (!j?.rawRowsCols || !j.rawRowsData) return null;
  const cols = j.rawRowsCols, dict = j.rawRowsDict || {}, data = j.rawRowsData, n = data.length;
  const idx = Object.fromEntries(cols.map((c, i) => [c, i]));
  const need = ['sku', 'category', 'subCategory', 'salesType', 'location', 'nearestWH', 'date', 'qty', 'rev'];
  if (need.some(c => idx[c] == null)) return null;
  const col = {};
  for (const c of need.slice(0, 7)) { const a = new Uint32Array(n); const i = idx[c]; for (let r = 0; r < n; r++) a[r] = data[r][i] ?? 0xffffffff; col[c] = a; }
  const hasSource = idx.productSource != null;        // absent in files written before 1 Jan 2027
  if (hasSource) { const a = new Uint32Array(n); const i = idx.productSource; for (let r = 0; r < n; r++) a[r] = data[r][i] ?? 0xffffffff; col.productSource = a; }
  col.qty = new Float64Array(n); col.rev = new Float64Array(n);
  for (let r = 0; r < n; r++) { col.qty[r] = Number(data[r][idx.qty]) || 0; col.rev[r] = Number(data[r][idx.rev]) || 0; }
  const d = c => dict[c] || [];
  // SKU → product (sub-category) + category, first row wins: the product catalog for questions the intent did not resolve
  const skuMeta = new Map();
  for (let r = 0; r < n; r++) { const k = col.sku[r]; if (!skuMeta.has(k)) skuMeta.set(k, [col.subCategory[r], col.category[r]]); }
  return { hasProductSource: hasSource, skuMeta, asOf: j.asOf || null, dateRange: j.dateRange || null, lastSalesDate: j.lastSalesDate || null, n, col,
    dict: { sku: d('sku'), category: d('category'), subCategory: d('subCategory'), salesType: d('salesType'), location: d('location'), nearestWH: d('nearestWH'), date: d('date'), productSource: d('productSource') } };
}

// the page's default view (InventoryPage.jsx useStatic): end = latest sales date − 1 (partial day excluded), start = end − 6
export function defaultWindow(file) {
  const last = file?.lastSalesDate || file?.dateRange?.end;
  if (!last) return null;
  const end = addDays(last, -1);
  return { start: addDays(end, -6), end };
}

const ids = (list, want) => { const s = new Set(); if (!want?.length) return null; const w = new Set(want.map(x => String(x).toLowerCase())); list.forEach((v, i) => { if (v != null && w.has(String(v).toLowerCase())) s.add(i); }); return s; };

// dict indices of the product-source values that belong to the selected source (null = All / no source info): Not mapped only under All
const sourceIds = (file, productSource) => {
  const sel = parseSource(productSource);
  if (sel === 'All' || !file.hasProductSource) return null;
  const s = new Set(); file.dict.productSource.forEach((v, i) => { if (normalizeSource(v) === sel) s.add(i); });
  return s;
};
// per-source unit/revenue partition of a window (All = Import + Domestic + In-house + Not mapped); null without the column
export function sourceTotals(file, { start, end, category, subCategory, sku } = {}) {
  if (!file.hasProductSource) return null;
  const { col, dict, n } = file;
  const dateOk = new Uint8Array(dict.date.length); dict.date.forEach((d, i) => { dateOk[i] = d >= start && d <= end ? 1 : 0; });
  const catS = ids(dict.category, category), subS = ids(dict.subCategory, subCategory), skuS = ids(dict.sku, sku);
  const out = { All: { units: 0, revenue: 0 }, Import: { units: 0, revenue: 0 }, Domestic: { units: 0, revenue: 0 }, 'In-house': { units: 0, revenue: 0 }, [NOT_MAPPED]: { units: 0, revenue: 0 } };
  for (let r = 0; r < n; r++) {
    if (!dateOk[col.date[r]]) continue;
    if (catS && !catS.has(col.category[r])) continue;
    if (subS && !subS.has(col.subCategory[r])) continue;
    if (skuS && !skuS.has(col.sku[r])) continue;
    const k = sourceLabelOf(dict.productSource[col.productSource[r]]);
    out.All.units += col.qty[r]; out.All.revenue += col.rev[r]; out[k].units += col.qty[r]; out[k].revenue += col.rev[r];
  }
  return out;
}

// filters: { start, end, category?: [names], subCategory?: [names], sku?: [codes], productSource?: 'All'|'Import'|'Domestic'|'In-house' } — the page's filter rules, same order
export function computeAllocation(file, { start, end, category, subCategory, sku, productSource } = {}) {
  const { col, dict, n } = file;
  const dateOk = new Uint8Array(dict.date.length); dict.date.forEach((d, i) => { dateOk[i] = d >= start && d <= end ? 1 : 0; });
  const catS = ids(dict.category, category), subS = ids(dict.subCategory, subCategory), skuS = ids(dict.sku, sku), srcS = sourceIds(file, productSource);
  const iPNQ = dict.location.indexOf('PNQ'), iMUM = dict.location.indexOf('MUM'), iUnm = dict.location.indexOf('Unmapped');
  const whName = dict.nearestWH, locName = dict.location;
  let qty = 0, rev = 0, exactCorrect = 0;
  const daily = new Map(), type = new Map(), whDemand = new Map(), whCorrect = new Map(), fac = new Map(), facRev = new Map();
  for (let r = 0; r < n; r++) {
    if (!dateOk[col.date[r]]) continue;
    if (catS && !catS.has(col.category[r])) continue;
    if (subS && !subS.has(col.subCategory[r])) continue;
    if (skuS && !skuS.has(col.sku[r])) continue;
    if (srcS && !srcS.has(col.productSource[r])) continue;
    const q = col.qty[r], v = col.rev[r];
    qty += q; rev += v;
    const dt = dict.date[col.date[r]]; daily.set(dt, (daily.get(dt) || 0) + q);
    const st = dict.salesType[col.salesType[r]]; const t = type.get(st) || { qty: 0, rev: 0 }; t.qty += q; t.rev += v; type.set(st, t);
    const li = col.location[r], wi = col.nearestWH[r];
    const loc = locName[li], wh = whName[wi];
    if (wh) {
      whDemand.set(wh, (whDemand.get(wh) || 0) + q);
      const correct = (li === iPNQ || li === iMUM) ? (wh === 'PNQ' || wh === 'MUM') : loc === wh;
      if (correct) { whCorrect.set(wh, (whCorrect.get(wh) || 0) + q); exactCorrect += q; }
    }
    if (loc && li !== iUnm) { fac.set(loc, (fac.get(loc) || 0) + q); facRev.set(loc, (facRev.get(loc) || 0) + v); }
  }
  const days = [...daily.keys()].sort();
  const first = daily.get(days[0]) || 0, last = daily.get(days.at(-1)) || 0;
  // desktop tile (src/inventory/desktop/sales/salesInsights.js momentum3): last 3 days vs first 3 (2-5 days: half each side)
  const m3n = Math.min(3, Math.floor(days.length / 2));
  const m3sum = ds => ds.reduce((t, d) => t + (daily.get(d) || 0), 0);
  const m3first = m3n ? m3sum(days.slice(0, m3n)) : 0, m3last = m3n ? m3sum(days.slice(-m3n)) : 0;
  const revenueAvailable = Math.round(rev) > 0;
  const mk = revenueAvailable ? 'rev' : 'qty';
  const mixTotal = [...type.values()].reduce((s, t) => s + t[mk], 0);
  const mixPct = name => (mixTotal > 0 ? Math.round(((type.get(name)?.[mk] || 0) / mixTotal) * 100) : null);
  const demandTotal = [...whDemand.values()].reduce((s, x) => s + x, 0);
  const locations = [...fac.entries()].map(([location, shipped]) => {
    const demand = whDemand.get(location) || 0;
    return { location, demand: Math.round(demand), shipped: Math.round(shipped), demandShare: qty > 0 ? demand / qty : null, shippedShare: qty > 0 ? shipped / qty : null,
      allocationPct: demand > 0 ? Math.min(1, shipped / demand) : null, fillRate: demand > 0 ? (whCorrect.get(location) || 0) / demand : null, revenue: Math.round(facRev.get(location) || 0) };
  }).sort((a, b) => b.demand - a.demand);
  return {
    start, end, days: days.length, units: Math.round(qty), revenue: Math.round(rev), revenueAvailable,
    asp: qty > 0 ? Math.round(rev / qty) : 0,
    fillRate: qty > 0 ? exactCorrect / qty : null,
    momentumPct: first > 0 ? ((last - first) / first) * 100 : null,          // phone tile: last day vs first day
    momentum3: m3n && m3first > 0 ? { n: m3n, pct: ((m3last - m3first) / m3first) * 100 } : null,
    mix: mixTotal > 0 ? { b2c: mixPct('B2C Order'), b2b: mixPct('B2B Order'), po: mixPct('Purchase Order'), basis: mk } : null,
    demandTotal: Math.round(demandTotal), locations,
  };
}

const pct0 = f => (f == null ? 'n/a' : `${Math.round(f * 100)}%`);
const signPct = p => (p == null ? 'n/a' : `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(Math.round(p))}%`);

// intent: lib/intent.js parseIntent (entity, period). deps: { load: () => compact file, access: () => { ok, text } }
// Top rows by SKU or product (sub-category) for the window + filters (NAVAI_AGENT_FIXES: "sku wise" / "more" after an allocation
// question; the server passes deps.breakdown only then). Same filter rules as computeAllocation.
export function allocationBreakdown(file, { start, end, category, subCategory, sku, productSource } = {}, by = 'sku', top = 20) {
  const { col, dict, n } = file;
  const dateOk = new Uint8Array(dict.date.length); dict.date.forEach((d, i) => { dateOk[i] = d >= start && d <= end ? 1 : 0; });
  const catS = ids(dict.category, category), subS = ids(dict.subCategory, subCategory), skuS = ids(dict.sku, sku);
  const srcS = sourceIds(file, productSource);
  const key = by === 'product' ? col.subCategory : col.sku, names = by === 'product' ? dict.subCategory : dict.sku;
  const agg = new Map(); let all = 0;
  for (let r = 0; r < n; r++) {
    if (!dateOk[col.date[r]]) continue;
    if (catS && !catS.has(col.category[r])) continue;
    if (subS && !subS.has(col.subCategory[r])) continue;
    if (skuS && !skuS.has(col.sku[r])) continue;
    if (srcS && !srcS.has(col.productSource[r])) continue;
    const k = key[r], a = agg.get(k) || { qty: 0, rev: 0 }; a.qty += col.qty[r]; a.rev += col.rev[r]; all += col.qty[r]; agg.set(k, a);
  }
  const rows = [...agg.entries()].map(([k, a]) => ({ name: names[k] || '—', product: by === 'sku' ? (dict.subCategory[(file.skuMeta.get(k) || [])[0]] || '') : '', units: a.qty, revenue: a.rev, share: all ? a.qty / all : 0 }))
    .sort((x, y) => y.units - x.units || x.name.localeCompare(y.name));
  return { rows: rows.slice(0, top), count: rows.length, units: all };
}
export async function allocationAnswer(intent, text, deps) {
  if (!wantsAllocation(text)) return null;
  const acc = deps.access?.();
  if (acc && !acc.ok) return { text: acc.text, denied: true, meta: { kind: 'allocation_denied' } };
  const file = await deps.load();
  if (!file) return null;
  const notes = [];
  const def = defaultWindow(file);
  if (!def) return null;
  let win = def, defaulted = true;
  const p = intent?.period;
  if (p?.start && p?.end && !intent?.comparison) {
    const lo = file.dateRange?.start || def.start;
    if (p.end > def.end || p.start < lo) notes.push(`The Sales Allocation file holds ${rangeLabel(lo, def.end)} (complete days only), so this shows the page's default view instead.`);
    else { win = { start: p.start, end: p.end }; defaulted = false; }
  }
  // the product / category / SKU: the intent's, else matched against this file's own product list; a warehouse is kept apart
  const ie = intent?.entity;
  const e = ie && ie.level !== 'warehouse' ? ie : entityFromFile(file, text);
  const filters = { ...win };
  let scope = 'all products';
  if (e?.level === 'product') { filters.subCategory = e.names?.length ? e.names : [e.name]; scope = filters.subCategory.length > 1 ? `${filters.subCategory.length} products (${filters.subCategory.slice(0, 3).join(', ')}${filters.subCategory.length > 3 ? ' …' : ''})` : filters.subCategory[0]; }
  else if (e?.level === 'category') { filters.category = [e.name]; scope = `${e.name} (category)`; }
  else if (e?.level === 'sku') { filters.sku = [e.name]; scope = `SKU ${e.name}`; }
  // product source: the intent's (intent.productSource) or a source word in the question; a file without the column cannot split by source
  const wantSource = parseSource(intent?.productSource) !== 'All' ? parseSource(intent.productSource) : (sourceFromText(text) || 'All');
  if (wantSource !== 'All') {
    if (file.hasProductSource) { filters.productSource = wantSource; scope += ` · ${wantSource} products`; }
    else notes.push(`Product source (${wantSource}) is not in the Sales Allocation file yet (it is added on the next hourly refresh), so this shows all sources.`);
  }
  const loc = ie?.level === 'warehouse' ? ie.name : (WAREHOUSE_WORDS.find(([, re]) => re.test(String(text || '')))?.[0] || null);
  const r = computeAllocation(file, filters);
  if (!r.units) {
    return { text: `No sales for ${scope} on the Sales Allocation page for ${rangeLabel(win.start, win.end)}.\n\nSource: Inventory → Sales Allocation · data as of ${istTime(file.asOf)}.`, meta: { kind: 'allocation_empty' } };
  }
  const L = [];
  L.push(`**${indianInt(r.units)} units${r.revenueAvailable ? ` · ${formatRupees(r.revenue)}` : ''}** sold · Sales Allocation · ${scope} · ${rangeLabel(win.start, win.end)}${defaulted ? ' (the page\'s default 7-day view)' : ''}`);
  const tiles = [];
  if (r.revenueAvailable) tiles.push(`Avg selling price ${formatRupees(r.asp, { perUnit: true })}`);
  tiles.push(`Fill rate ${pct0(r.fillRate)} (units shipped from the nearest warehouse ÷ all units)`);
  if (r.momentum3) tiles.push(`Momentum ${signPct(r.momentum3.pct)} (last ${r.momentum3.n} days vs first ${r.momentum3.n}; the phone tile, last day vs first day: ${signPct(r.momentumPct)})`);
  else tiles.push(`Momentum ${signPct(r.momentumPct)} (last day vs first day)`);
  if (r.mix) tiles.push(`Sales type mix ${r.mix.b2c}% B2C · ${r.mix.b2b}% B2B · ${r.mix.po}% PO`);
  L.push(tiles.join(' · '));
  if (loc) {
    const row = r.locations.find(x => x.location === loc);
    L.push('');
    L.push(row
      ? `**${loc}**: ${indianInt(row.shipped)} units shipped from ${loc} (${pct0(row.shippedShare)} of all units) against ${indianInt(row.demand)} units of demand nearest to ${loc} (${pct0(row.demandShare)}) · ${pct0(row.allocationPct)} of that demand covered · fill rate ${pct0(row.fillRate)}.`
      : `${loc} shipped no units for ${scope} in this period.`);
  }
  L.push('', '**Location-wise sales vs allocation**', '', '| Location | Sales (region demand) | % of total | Allocation (shipped from here) | % of total | Fill rate |', '| --- | --- | --- | --- | --- | --- |');
  for (const x of r.locations) L.push(`| ${x.location === loc ? `**${x.location}**` : x.location} | ${indianInt(x.demand)} | ${pct0(x.demandShare)} | ${indianInt(x.shipped)} | ${pct0(x.shippedShare)} | ${pct0(x.fillRate)} |`);
  const bdBy = deps.breakdown ? deps.breakdown(text) : null;
  if (bdBy) {
    const b = allocationBreakdown(file, filters, bdBy, 20);
    L.push('', `**Top ${b.rows.length} of ${indianInt(b.count)} ${bdBy === 'product' ? 'products' : 'SKUs'} by units**`, '', `| # | ${bdBy === 'product' ? 'Product' : 'SKU | Product'} | Units | ${r.revenueAvailable ? 'Revenue | ' : ''}% of units |`, `| --- | --- | ${bdBy === 'product' ? '' : '--- | '}---: | ${r.revenueAvailable ? '---: | ' : ''}---: |`);
    b.rows.forEach((x, i) => L.push(`| ${i + 1} | ${x.name} | ${bdBy === 'product' ? '' : `${x.product || '—'} | `}${indianInt(x.units)} | ${r.revenueAvailable ? `${formatRupees(x.revenue)} | ` : ''}${pct0(x.share)} |`));
  }
  if (filters.productSource) {
    const t = sourceTotals(file, { ...filters, productSource: undefined });
    if (t) L.push('', `Product source split of the same window (units): Import ${indianInt(t.Import.units)} · Domestic ${indianInt(t.Domestic.units)} · In-house ${indianInt(t['In-house'].units)} · Not mapped ${indianInt(t[NOT_MAPPED].units)} (Not mapped SKUs only count under All) = ${indianInt(t.All.units)} in total.`);
  }
  if (notes.length) L.push('', ...notes);
  L.push('', `Sales = units whose nearest warehouse is that location; allocation = units shipped from it. Source: Inventory → Sales Allocation · ${rangeLabel(win.start, win.end)} · data as of ${istTime(file.asOf)}.`);
  return { text: L.join('\n'), meta: { kind: loc ? 'allocation_location' : e ? 'allocation_product' : 'allocation', productSource: filters.productSource || 'All', units: r.units, revenue: r.revenue, start: win.start, end: win.end, location: loc } };
}

// The product a question names, from the file's own SKU → product list (used when the intent has none: the SKU-master catalog
// is a BigQuery read that may not be loaded). Same choice as lib/intent.js findEntity: a category named on its own is the
// category; words in the order asked win over a word-set match ("posture corrector pro" is that product, not all four).
export function entityFromFile(file, text) {
  if (!file.catalog) {
    const rows = [...file.skuMeta.entries()].map(([k, [si, ci]]) => ({ Product_Code: file.dict.sku[k], Sub_category: file.dict.subCategory[si] || '', Category_Name: file.dict.category[ci] || '', Name: '' }));
    file.catalog = buildCatalog(rows.filter(r => r.Product_Code));
  }
  // a SKU code as written first (the shared normaliser reads "PCP" inside "FR-PCP-M" as a product word)
  if (!file.skuIndex) file.skuIndex = new Map(file.dict.sku.map((c, i) => [String(c || '').toUpperCase(), i]));
  for (const w of String(text || '').match(/[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)+/g) || []) {
    const code = w.toUpperCase().replace(/_/g, '-');
    if (file.skuIndex.has(code)) return { level: 'sku', name: file.dict.sku[file.skuIndex.get(code)], names: [file.dict.sku[file.skuIndex.get(code)]] };
  }
  const r = matchProducts(file.catalog, String(text || '').replace(ALLOC, ' ').replace(/\bsales\b/gi, ' '));
  const sku = r.mentions.find(x => x.kind === 'sku');
  if (sku) return { level: 'sku', name: sku.text, names: [sku.text] };
  const m = r.mentions.find(x => x.kind !== 'sku');
  if (!m) return null;
  const words = tokens(m.text).join(' ');
  const cat = file.dict.category.find(c => c && tokens(c).join(' ') === words);
  if (cat) return { level: 'category', name: cat, names: [cat] };
  const phrase = ` ${words} `;
  const inOrder = m.matches.filter(x => ` ${tokens(x.sub).join(' ')} `.includes(phrase));
  const picked = inOrder.length && inOrder.length < m.matches.length ? inOrder : m.matches;
  const subs = picked.map(x => x.sub);
  return { level: 'product', name: subs[0], names: subs };
}

// one compact copy in memory, refreshed hourly (the file is rebuilt hourly by the dashboard job)
const TTL = 60 * 60 * 1000;
let cache = null, inflight = null;
export async function loadAllocFile(fetchStatic) {
  if (cache && Date.now() - cache.at < TTL) return cache.file;
  if (!inflight) inflight = (async () => { try { const j = await fetchStatic('sales-alloc-data'); const f = compactAllocFile(j); if (f) cache = { at: Date.now(), file: f }; return f || cache?.file || null; } finally { inflight = null; } })();
  return inflight;
}
export function _resetAllocCacheForTest() { cache = null; inflight = null; }
