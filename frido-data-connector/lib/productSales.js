// Product sales lane (31 Dec 2026). Live WhatsApp miss: "Last 15 days drr on amazon for nasal strip and nasal strip pro" went
// to the agent, whose SQL used a column that does not exist (Sub_Category vs SubCategory) and the person saw the raw error.
//
// product(s) / SKU(s) / category × channel(s) × any period → units, gross revenue, orders and DRR (units / day and ₹ / day),
// with the previous equal period, answered in code (no model, no free SQL):
//   * Source: the Sales page's own base rows (lib/salesGridSql.js = api/_bq.js buildQuery, the same rows as the daily sales
//     grid) on the order-date partitioned, channel-clustered fact table, one fixed read-only query per question (≈ the days
//     asked × 2 partitions, 3 GB cap), grouped by day × channel × product × SKU. The product set comes from the shared product
//     matcher (lib/productMatch.js): several products → each one + combined; a SKU code → that SKU; a category → the category.
//   * Channel totals reconcile with the daily sales grid (scripts/check-product-sales-recon.mjs: every product summed per
//     channel = lib/salesGrid.js to the rupee); Amazon Vendor Central 'Return' rows are left out as on the grid / page.
//   * "Last N days" = the last N complete days (today−N → yesterday; lib/dateRange.js). A period reaching today is cut to
//     yesterday (today is still posting). A channel whose last day(s) are not / partly posted is flagged with the grid's
//     not-posted rule (lib/salesTotals.js notPostedChannels), and Flipkart / Myntra late posting is named.
//   * DRR = the period's units and gross revenue (incl. GST) ÷ its calendar days (lib/salesTotals.js drrText: days without a sale
//     count). The previous period: lib/dateRange.js previousPeriod (equal length; a month → the previous month; MTD → the
//     same days last month), or the two periods of a comparison question.
//   * Sales permission per channel (lib/pageAccess.js checkSalesChannel): a named channel the person cannot open is refused
//     naming its Sales tab; with no channel named, only the channels they can open are counted and the rest are named.
// Pure parts (wantsProductSales, itemsFrom, productSalesSql, buildProductSales) are unit-tested (scripts/test-product-sales.mjs).
import { SALES_BASE_SQL } from './salesGridSql.js';
import { scopeOfRow, LATE_POSTING } from './salesGrid.js';
import { notPostedChannels } from './salesTotals.js';
import { CHANNEL_DEFS, ORDER_SCOPES, channelLabel } from './channels.js';
import { formatRupees, indianInt } from './format.js';
import { rangeLabel, previousPeriod, CURRENT_RATE } from './dateRange.js';
import { coversLine } from './productMatch.js';
import { SUBCHANNEL_LABEL } from './intent.js';
import { windowSpec } from './windowSpec.js';

export const PRODUCT_SALES_METRICS = new Set(['drr', 'units', 'gross_revenue', 'gross_revenue_ex_gst', 'orders']);
export const PS_MAX_BYTES = '3000000000';
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const DAY = 864e5;
export const addDay = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const dayCount = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY) + 1;
// words that are not a sales-volume question even with a sales metric in them (forecasts, targets, stock, inward)
export const NOT_THIS = /\b(?:forecast|predict\w*|project(?:ion|ed)?|target|stock|inventory|inward\w*|grn|doi|oos|out of stock|return\w*|rto|cancel\w*|refund\w*|margin|profit|cm[12]?|p\s*&\s*l|pnl|ads?|roas|spend|cac|asp|aov|price|cost|cogs)\b/i;

// Sub-channels of the intent → the data's SubChannel / Channel values.
export const SUB = {
  myfrido: { channels: ['Shopify'], subs: ['MyFrido'], scope: 'd2c' },
  mobility: { channels: ['Shopify'], subs: ['Mobility'], scope: 'd2c' },
  amazon_sc: { channels: ['Amazon'], subs: ['Amazon Seller Central'], scope: 'amazon' },
  amazon_vc: { channels: ['Amazon'], subs: ['Amazon Vendor Central'], scope: 'amazon' },
  quick_commerce: { channels: ['Blinkit', 'Zepto', 'Instamart'], subs: null, scopes: ['blinkit', 'zepto', 'instamart'] },
};
export const DATA_OF = Object.fromEntries(CHANNEL_DEFS.map(c => [c.id, c.data]));
// "daily sales", "units per day", "roz ki sale": a run-rate question (the headline is the DRR; the lane shows units and ₹ either way)
export const DAILY_Q = /\b(?:daily|per day|a day|\/\s*day|each day|every day|per din|prati din|roz(?:ana)?)\b/i;

// intent (lib/intent.js parseIntent) + question → { metric, channels, subChannel } or null (another lane / the agent answers)
export function wantsProductSales(intent, question = '') {
  if (!intent || intent.list || intent.whyChange || intent.goOn) return null;
  if (windowSpec(question)) return null; // best / worst window, peak day, trend: lib/productWindows.js
  const ms = intent.metrics || [];
  if (!ms.length || !ms.every(m => PRODUCT_SALES_METRICS.has(m))) return null;
  const lvl = intent.entity?.level;
  if (!['product', 'sku', 'category'].includes(lvl)) return null;
  const q = String(question || '');
  const daily = DAILY_Q.test(q) && !/\bday[\s-]*wise\b|\bby day\b|\bdate[\s-]*wise\b|\beach day'?s\b/i.test(q);
  if (intent.breakdown && !['channel', 'sku', 'product', 'platform'].includes(intent.breakdown) && !(intent.breakdown === 'day' && daily)) return null;
  if (NOT_THIS.test(q.replace(/\b(?:drr|run[- ]?rate)\b/gi, ' '))) return null;
  const cur = intent.comparison?.current || intent.period;
  if (!cur?.start || !cur?.end || cur.empty || cur.kind === 'today') return null;
  if (intent.subChannel && !SUB[intent.subChannel]) return null;
  return { metric: daily && ms.every(m => m !== 'orders') ? 'drr' : ms[0], metrics: ms, channels: intent.channels?.length ? [...intent.channels] : intent.channel ? [intent.channel] : [], subChannel: intent.subChannel || null };
}

// product matcher result → the items asked: [{ key, label, kind, skus }] ('sku:FR-NSP-15', 'sub:Nasal Strips', 'cat:Personal Care').
// Every mention counts: a mention that fits several products adds each of them (never guessed, never dropped).
export function itemsFrom(match, intent = null) {
  const out = [], seen = new Set();
  const add = (kind, name, skus = []) => { const key = `${kind}:${name}`; if (!name || seen.has(key)) return; seen.add(key); out.push({ key, label: name, kind, skus }); };
  for (const m of match?.mentions || []) {
    if (m.kind === 'sku') { const x = m.matches[0]; add('sku', x.sku, [x.sku]); continue; }
    for (const x of m.matches) add('sub', x.sub, x.skus || []);
  }
  if (!out.length && intent?.entity?.level === 'category' && intent.entity.name) add('cat', intent.entity.name);
  if (!out.length && intent?.entity?.level === 'product') for (const n of intent.entity.names || [intent.entity.name]) add('sub', n);
  return out;
}

// One fixed read-only query: the Sales page's base rows for [min start, cur end], each row tagged with the item asked and the
// period ('cur' / 'prev'), grouped three ways in one scan: day × channel × item × SKU (units, ₹, orders per day), and the
// distinct orders of each item and of all items together per period × channel (an order with two of the products counts once).
// allItems: every product (the reconciliation script). dataChannels / subChannels: the Channel / SubChannel values to keep.
export function productSalesSql({ cur, prev = null, items = [], allItems = false, dataChannels = null, subChannels = null }) {
  for (const d of [cur?.start, cur?.end, prev?.start, prev?.end].filter(x => x != null)) if (!ISO.test(d)) throw new Error('productSalesSql: dates must be YYYY-MM-DD');
  if (!allItems && !items.length) throw new Error('productSalesSql: no items');
  const p = prev || cur;
  const lo = p.start < cur.start ? p.start : cur.start, hi = p.end > cur.end ? p.end : cur.end;
  const base = SALES_BASE_SQL.replaceAll('__START__', lo).replaceAll('__END__', hi);
  const item = allItems ? `'all'` : `CASE WHEN MasterSKU IN UNNEST(@skus) THEN CONCAT('sku:', MasterSKU) WHEN SubCategory IN UNNEST(@subs) THEN CONCAT('sub:', SubCategory) WHEN Category IN UNNEST(@cats) THEN CONCAT('cat:', Category) END`;
  const where = [`NOT (SubChannel = 'Amazon Vendor Central' AND Order_Status = 'Return')`];
  if (dataChannels) where.push('Channel IN UNNEST(@channels)');
  if (subChannels) where.push('SubChannel IN UNNEST(@subchannels)');
  const query = `WITH q AS (${base}), t AS (SELECT CAST(OrderDate AS STRING) AS d, Channel, SubChannel, MasterSKU, OrderId, ItemQty, SellingPrice_Inc_GST AS rev, SellingPrice_Exc_GST AS exc, ${item} AS item, CASE WHEN OrderDate BETWEEN @cs AND @ce THEN 'cur' WHEN OrderDate BETWEEN @ps AND @pe THEN 'prev' END AS per FROM q WHERE ${where.join(' AND ')}) `
    + `SELECT per, d, Channel, SubChannel, item, MasterSKU, ROUND(SUM(rev), 2) AS rev, ROUND(SUM(exc), 2) AS exc, SUM(ItemQty) AS units, COUNT(DISTINCT OrderId) AS orders, GROUPING(d) AS gd, GROUPING(item) AS gi `
    + `FROM t WHERE item IS NOT NULL AND per IS NOT NULL GROUP BY GROUPING SETS ((per, d, Channel, SubChannel, item, MasterSKU), (per, Channel, SubChannel, item), (per, Channel, SubChannel))`;
  const params = { cs: cur.start, ce: cur.end, ps: p.start, pe: p.end };
  const types = { cs: 'DATE', ce: 'DATE', ps: 'DATE', pe: 'DATE' };
  if (!allItems) {
    params.skus = items.filter(i => i.kind === 'sku').map(i => i.label);
    params.subs = items.filter(i => i.kind === 'sub').map(i => i.label);
    params.cats = items.filter(i => i.kind === 'cat').map(i => i.label);
    Object.assign(types, { skus: ['STRING'], subs: ['STRING'], cats: ['STRING'] });
  }
  if (dataChannels) { params.channels = dataChannels; types.channels = ['STRING']; }
  if (subChannels) { params.subchannels = subChannels; types.subchannels = ['STRING']; }
  return { query, params, types };
}

// ── aggregation ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const num = v => Number(v?.value ?? v) || 0;
const zero = () => ({ units: 0, rev: 0, exc: 0, orders: 0, days: new Set() });
// rows → { cur, prev }: per period: byItem[item], byScope[scope], byItemScope[item|scope], bySku[sku], all; scopes seen
export function aggregate(rows, { keepScope = () => true } = {}) {
  const P = { cur: mkPer(), prev: mkPer() };
  const left = new Set();
  for (const r of rows || []) {
    const per = P[r.per];
    if (!per) continue;
    const scope = scopeOfRow(r.Channel, r.SubChannel);
    if (!keepScope(scope)) { left.add(scope); continue; }
    if (!num(r.gd)) {
      const add = (o, k) => { const x = o.get(k) || zero(); x.units += num(r.units); x.rev += num(r.rev); x.exc += num(r.exc); x.days.add(r.d); o.set(k, x); return x; };
      add(per.byItem, r.item); add(per.byScope, scope); add(per.byItemScope, `${r.item}|${scope}`);
      const s = add(per.bySku, r.MasterSKU || '—'); s.item = r.item; s.orders += num(r.orders);
      per.all.units += num(r.units); per.all.rev += num(r.rev); per.all.exc += num(r.exc); per.all.days.add(r.d);
      per.scopes.add(scope);
      const dd = per.daily.get(r.d) || new Map(); dd.set(scope, (dd.get(scope) || 0) + num(r.units)); per.daily.set(r.d, dd);
    } else if (!num(r.gi)) {
      const ord = (o, k) => { const x = o.get(k) || zero(); x.orders += num(r.orders); o.set(k, x); };
      ord(per.byItem, r.item); ord(per.byItemScope, `${r.item}|${scope}`);
    } else {
      const x = per.byScope.get(scope) || zero(); x.orders += num(r.orders); per.byScope.set(scope, x);
      per.all.orders += num(r.orders);
    }
  }
  return { ...P, left: [...left] };
}
function mkPer() { return { byItem: new Map(), byScope: new Map(), byItemScope: new Map(), bySku: new Map(), all: zero(), scopes: new Set(), daily: new Map() }; }

// ── wording ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
export const perDay = v => (v >= 100 ? indianInt(v) : v >= 10 ? (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, '') : (Math.round(v * 10) / 10).toFixed(1));
const pct = (a, b) => (b > 0 ? (a - b) / b * 100 : null);
const chg = p => (p == null ? 'new' : `${p >= 0 ? '▲' : '▼'} ${Math.abs(p).toFixed(1)}%`);
export const short = d => { const [, m, dd] = d.split('-').map(Number); return `${dd} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]}`; };
export const shortRange = (a, b) => (a === b ? short(a) : a.slice(0, 7) === b.slice(0, 7) ? `${Number(a.slice(8))}–${short(b)}` : `${short(a)} – ${short(b)}`);
const METRIC_WORD = { drr: 'DRR', units: 'Units', gross_revenue: 'Gross revenue (incl. GST)', gross_revenue_ex_gst: 'Gross revenue ex GST', orders: 'Orders' };

// The periods: current (cut to yesterday) and previous. → { cur, prev, notes } | { error }
export function periodsFor(intent, today) {
  const yest = addDay(today, -1);
  const notes = [];
  let cur = { ...(intent.comparison?.current || intent.period) };
  let prev = intent.comparison?.previous ? { ...intent.comparison.previous } : null;
  if (cur.end > yest) { cur = { ...cur, end: yest }; notes.push(`Counted to ${rangeLabel(yest, yest)} (yesterday): today is still posting, so it is not in the run rate.`); }
  if (cur.start > cur.end) return { error: 'no complete day in that period yet' };
  if (!prev) {
    const kind = cur.kind === 'last_n_days' || cur.kind === 'months' || cur.kind === 'last_n_months' ? 'range' : cur.kind;
    prev = previousPeriod({ start: cur.start, end: cur.end, kind });
  }
  if (prev.end > yest) prev = { ...prev, end: yest };
  return { cur, prev, notes };
}

const curLabel = cur => (cur.current ? `current rate = last ${dayCount(cur.start, cur.end)} complete days (${rangeLabel(cur.start, cur.end)})` : cur.kind === 'last_n_days' ? `last ${dayCount(cur.start, cur.end)} days (${rangeLabel(cur.start, cur.end)})` : rangeLabel(cur.start, cur.end));
const prevLabel = (prev, cur) => {
  const n = dayCount(prev.start, prev.end);
  if (prev.phrase === 'previous month' || prev.kind === 'month') return rangeLabel(prev.start, prev.end);
  if (prev.phrase && /same days/.test(prev.phrase)) return `same days last ${prev.phrase.includes('week') ? 'week' : 'month'} (${rangeLabel(prev.start, prev.end)})`;
  return n === dayCount(cur.start, cur.end) ? `previous ${n} days (${rangeLabel(prev.start, prev.end)})` : rangeLabel(prev.start, prev.end);
};

// The answer from the aggregated rows (pure). opts: { items, metric, scopeIds (asked, [] = all allowed), subLabel, cur, prev,
// notes, left (channels left out, no access), grid, skuDetail, today }
export function buildProductSales(agg, o) {
  const { items, metric, cur, prev } = o;
  const days = dayCount(cur.start, cur.end), pdays = dayCount(prev.start, prev.end);
  const C = agg.cur, PR = agg.prev;
  const many = items.length > 1;
  const what = !many ? items[0].label : items.length <= 3 ? items.map(i => i.label).join(' + ') : `${items.length} products`;
  const where = o.subLabel || (o.scopeIds.length ? o.scopeIds.map(channelLabel).join(' + ') : 'all channels');
  const ordersOk = [...(o.scopeIds.length ? o.scopeIds : [...C.scopes])].every(s => ORDER_SCOPES.has(s)) && !o.subLabel?.startsWith('Amazon') && (o.scopeIds.length || C.scopes.size);
  const T = C.all, TP = PR.all;
  const rate = (x, n) => ({ u: x.units / n, r: x.rev / n });
  const R = rate(T, days), RP = rate(TP, pdays);
  const when = curLabel(cur);
  const source = `Sales (${where}) · same rows as the Sales page · data to ${rangeLabel(cur.end, cur.end)}`;
  if (!T.units && !T.rev) {
    const prevBit = TP.units ? ` In the ${prevLabel(prev, cur)} it sold ${indianInt(TP.units)} units (${perDay(RP.u)} / day).` : '';
    const text = [`**No sales recorded** for ${what} on ${where} in ${when}.${prevBit}`, ...(o.covers?.length > 1 ? [coversLine(o.covers)] : []), '', ...o.notes, ...(o.left?.length ? [leftNote(o.left)] : []), '', `Source: ${source}.`].join('\n');
    return { text, waText: text, empty: true };
  }
  const head = metric === 'units' ? `**${indianInt(T.units)} units** · ${what} · ${where} · ${when}`
    : metric === 'gross_revenue' ? `**${formatRupees(T.rev)} gross revenue (incl. GST)** · ${what} · ${where} · ${when}`
    : metric === 'gross_revenue_ex_gst' ? `**${formatRupees(T.exc)} gross revenue ex GST** · ${what} · ${where} · ${when}`
    : metric === 'orders' && ordersOk ? `**${indianInt(T.orders)} orders** · ${what} · ${where} · ${when}`
    : `**DRR ${perDay(R.u)} units / day · ${formatRupees(R.r)} / day** · ${what} · ${where} · ${when}`;
  const pu = pct(R.u, RP.u), pr = pct(R.r, RP.r);
  const lines = [head, ...(o.covers?.length > 1 ? [coversLine(o.covers)] : []), ''];
  const drrLine = `DRR ${perDay(R.u)} units / day · ${formatRupees(R.r)} / day${many ? ' (combined)' : ''} = ${indianInt(T.units)} units and ${formatRupees(T.rev)} gross (incl. GST) over ${days} day${days === 1 ? '' : 's'}.`;
  const vsLine = TP.units || TP.rev
    ? `vs ${prevLabel(prev, cur)}: ${perDay(RP.u)} → ${perDay(R.u)} units / day (${chg(pu)}), ${formatRupees(RP.r)} → ${formatRupees(R.r)} / day (${chg(pr)}).`
    : `No sales in the ${prevLabel(prev, cur)} to compare with.`;
  if (metric === 'drr') lines.push(`${indianInt(T.units)} units and ${formatRupees(T.rev)} gross (incl. GST) over ${days} day${days === 1 ? '' : 's'}${ordersOk ? ` · ${indianInt(T.orders)} orders` : ''}.`, vsLine);
  else lines.push(drrLine + (ordersOk && metric !== 'orders' ? ` ${indianInt(T.orders)} orders.` : ''), vsLine);
  if (metric === 'orders' && !ordersOk) lines.push(`Orders are not shown for ${where}: the Sales page counts units as orders there (Amazon Vendor Central and quick commerce have no customer orders), so units are the measure.`);
  // per product table (several products, or SKU detail)
  const moneyKey = metric === 'gross_revenue_ex_gst' ? 'exc' : 'rev';
  const moneyHead = metric === 'gross_revenue_ex_gst' ? 'Gross ex GST' : 'Gross revenue';
  const row = (label, x, xp, bold = false) => {
    const u = x.units / days, up = xp ? xp.units / pdays : 0;
    const cells = [label, indianInt(x.units), formatRupees(x[moneyKey]), ...(ordersOk ? [indianInt(x.orders)] : []), perDay(u), formatRupees(x.rev / days), xp && (xp.units || xp.rev) ? perDay(up) : '—', xp && (xp.units || xp.rev) ? chg(pct(u, up)) : 'new'];
    return `| ${cells.map(c => (bold ? `**${c}**` : c)).join(' | ')} |`;
  };
  const headRow = cols => [`| ${cols.join(' | ')} |`, `| --- |${cols.slice(1).map(() => ' ---: |').join('')}`];
  const cols = first => [first, 'Units', moneyHead, ...(ordersOk ? ['Orders'] : []), 'Units / day', '₹ / day', `Prev units / day`, 'Change'];
  if (many || o.skuDetail) {
    const rows = items.map(i => ({ i, x: C.byItem.get(i.key) || zero(), xp: PR.byItem.get(i.key) || zero() })).sort((a, b) => b.x.units - a.x.units || a.i.label.localeCompare(b.i.label));
    const shown = rows.slice(0, 10), rest = rows.slice(10);
    const body = [];
    for (const r of shown) {
      body.push(row(r.i.label, r.x, r.xp));
      if (o.skuDetail) {
        const skus = [...C.bySku.entries()].filter(([, s]) => s.item === r.i.key).sort((a, b) => b[1].units - a[1].units);
        for (const [sku, s] of skus) body.push(row(`↳ ${sku}`, s, PR.bySku.get(sku)));
      }
    }
    if (rest.length) {
      const sum = (arr, k) => arr.reduce((a, r) => { const z = a; z.units += r[k].units; z.rev += r[k].rev; z.exc += r[k].exc; z.orders += r[k].orders; return z; }, zero());
      body.push(row(`Other ${rest.length} products`, sum(rest, 'x'), sum(rest, 'xp')));
    }
    if (many) body.push(row('Combined', T, TP, true));
    lines.push('', ...headRow(cols(o.skuDetail && !many ? 'SKU' : 'Product')), ...body);
  }
  // by channel (several channels, or none named)
  const scopes = [...new Set([...C.byScope.keys()])].filter(s => (C.byScope.get(s)?.units || C.byScope.get(s)?.rev));
  if (!o.subLabel && (o.scopeIds.length !== 1) && scopes.length > 1) {
    const rows = scopes.map(s => ({ s, x: C.byScope.get(s), xp: PR.byScope.get(s) || zero() })).sort((a, b) => b.x.units - a.x.units);
    const body = rows.slice(0, 8).map(r => row(channelLabel(r.s), r.x, r.xp));
    if (rows.length > 8) body.push(`${rows.length - 8} more channels — ask for the full list.`);
    lines.push('', `By channel${many ? ' (products combined)' : ''}:`, '', ...headRow(cols('Channel')), ...body);
  }
  const notes = [...o.notes, ...postingNotes(o, cur, [...C.scopes]), ...(o.left?.length ? [leftNote(o.left)] : [])];
  if (notes.length) lines.push('', ...notes);
  lines.push('', `DRR = units and gross revenue (incl. GST) ÷ calendar days (days without a sale count). Order-date sales before cancellations and returns, as on the Sales page.`, '', `Source: ${source}.`);
  // WhatsApp short form
  const wa = [`*${what} · ${where} · ${shortRange(cur.start, cur.end)}${cur.current ? ` (current rate = last ${days} complete days)` : cur.kind === 'last_n_days' ? ` (${days} days)` : ''}*`, ...(o.covers?.length > 1 ? [coversLine(o.covers)] : []),
    `DRR: *${perDay(R.u)} units/day · ${formatRupees(R.r)}/day*${TP.units || TP.rev ? ` (${chg(pu)} vs ${shortRange(prev.start, prev.end)})` : ''}`];
  if (many) {
    const rows = items.map(i => ({ i, x: C.byItem.get(i.key) || zero(), xp: PR.byItem.get(i.key) || zero() })).sort((a, b) => b.x.units - a.x.units);
    for (const r of rows.slice(0, 4)) wa.push(`• ${r.i.label}: ${perDay(r.x.units / days)}/day · ${formatRupees(r.x.rev / days)}/day (${r.xp.units ? chg(pct(r.x.units / days, r.xp.units / pdays)) : 'new'})`);
    if (rows.length > 4) wa.push(`• ${rows.length - 4} more products in the details.`);
  } else if (scopes.length > 1 && !o.subLabel && o.scopeIds.length !== 1) {
    const rows = scopes.map(s => ({ s, x: C.byScope.get(s) })).sort((a, b) => b.x.units - a.x.units);
    for (const r of rows.slice(0, 3)) wa.push(`• ${channelLabel(r.s)}: ${perDay(r.x.units / days)}/day · ${formatRupees(r.x.rev / days)}/day`);
    if (rows.length > 3) wa.push(`• ${rows.length - 3} more channels in the details.`);
  }
  wa.push(`Total: ${indianInt(T.units)} units · ${formatRupees(T.rev)} gross${ordersOk ? ` · ${indianInt(T.orders)} orders` : ''}`);
  for (const n of postingNotes(o, cur, [...C.scopes], true)) wa.push(n);
  if (o.left?.length) wa.push(leftNote(o.left, true));
  wa.push(`Source: Sales · to ${short(cur.end)}`);
  return { text: lines.join('\n'), waText: wa.join('\n'), value: metric === 'drr' ? R.u : T.units };
}

export function leftNote(left, brief = false) {
  const names = left.map(channelLabel).join(', ');
  return brief ? `Not counted (no Sales access): ${names}` : `Not counted: ${names} — you don't have access to ${left.length === 1 ? 'that Sales tab' : 'those Sales tabs'} on the dashboard.`;
}

// Not / partly posted last days (the grid's rule) + Flipkart / Myntra late posting, for the channels in the answer.
export function postingNotes(o, cur, scopes, brief = false) {
  const out = [];
  const g = o.grid;
  const today = o.today;
  if (!today || cur.end < addDay(today, -2)) return out;
  if (g?.days && g.end >= cur.end) {
    const valueOf = (sc, d) => g.days.get(d)?.get(sc)?.[0] || 0;
    const flagged = new Map();
    for (const day of [cur.end, addDay(cur.end, -1)].filter(d => d >= cur.start && d >= addDay(today, -2))) {
      for (const x of notPostedChannels({ day, valueOf, scopes, partly: day < today })) if (!flagged.has(x.scope)) flagged.set(x.scope, { ...x, day });
    }
    for (const x of flagged.values()) {
      out.push(brief
        ? `⚠️ ${channelLabel(x.scope)} ${short(x.day)} ${x.partly ? 'partly posted' : 'not posted yet'}, DRR may read low`
        : `⚠️ ${channelLabel(x.scope)}'s data for ${rangeLabel(x.day, x.day)} ${x.partly ? `looks partly posted (${formatRupees(x.value)} so far, usually ~${formatRupees(x.usual)} a day)` : `has not posted yet (usually ~${formatRupees(x.usual)} a day)`}: that day will still rise, so the run rate may read a little low.`);
    }
  }
  const late = scopes.filter(s => LATE_POSTING.has(s));
  if (late.length && cur.end >= addDay(today, -3)) out.push(brief ? `${late.map(channelLabel).join(' and ')} post the latest days late` : `${late.map(channelLabel).join(' and ')} post${late.length === 1 ? 's' : ''} the latest 2–3 days late: those days may still rise (the Sales page shows an estimate for them).`);
  return out;
}

// The product set of the question: its own product words; for a follow-up with none ("and on flipkart?") the latest of the
// 3 earlier questions that named products. A word that matches no product (or an unknown SKU code) → null (the agent says so).
export function productSetFor(matchFn, text, history = [], followUp = false) {
  const here = matchFn(text);
  if (here.none?.length) return null;
  if (here.mentions?.length || !followUp) return here;
  for (const t of [...history].reverse().slice(0, 3)) { const r = matchFn(t); if (r.mentions?.length) return r.none?.length ? null : r; }
  return here;
}

// Channels of the question and the Sales permission per channel (shared with lib/productWindows.js).
// spec: { channels, subChannel }; access(scope) → { ok, text }.
// → { denied: answer } | { sub, asked, scopeIds, dataChannels, keepScope(scope), left (channels not counted, no access) }
export function salesScope(spec, access) {
  const sub = spec.subChannel ? SUB[spec.subChannel] : null;
  const asked = sub ? (sub.scopes || [sub.scope]) : spec.channels;
  if (asked.length) {
    const refused = asked.filter(s => !access(s).ok);
    if (refused.length === asked.length) return { denied: { text: access(refused[0]).text, denied: true, meta: { kind: 'denied' } } };
    if (refused.length) return { denied: { text: `${access(refused[0]).text} (Ask without ${refused.map(channelLabel).join(', ')} to see the rest.)`, denied: true, meta: { kind: 'denied' } } };
  }
  const restricted = !asked.length && CHANNEL_DEFS.some(c => !access(c.id).ok);
  const allowedAll = CHANNEL_DEFS.filter(c => access(c.id).ok).map(c => c.id);
  if (!asked.length && !allowedAll.length) return { denied: { text: access('all').text || "You don't have access to Sales on the dashboard, so NavAI can't answer from it. Ask your admin for access.", denied: true, meta: { kind: 'denied' } } };
  const scopeIds = sub ? [] : asked;
  const dataChannels = sub ? sub.channels : asked.length ? asked.flatMap(s => DATA_OF[s] || []) : restricted ? allowedAll.flatMap(s => DATA_OF[s] || []) : null;
  const keepScope = s => (asked.length || sub ? true : !restricted || allowedAll.includes(s));
  const left = restricted ? CHANNEL_DEFS.map(c => c.id).filter(s => !allowedAll.includes(s)) : [];
  return { sub, asked, scopeIds, dataChannels, keepScope, left, subLabel: sub ? SUBCHANNEL_LABEL[spec.subChannel] : null };
}

// ── the lane ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// deps: { match(text) → matcher result (current question first, then the follow-up's earlier question), access(scope) →
// { ok, text }, run({query, params, types}) → rows, grid() → daily sales grid or null, today: 'YYYY-MM-DD', status? }
// → null (not this lane / not answerable: the agent answers) | { text, waText, denied?, meta }
const memo = new Map();
export function _clearProductSalesMemo() { memo.clear(); }
export async function productSalesAnswer(intent, question, deps) {
  const spec = wantsProductSales(intent, question);
  if (!spec) return null;
  const match = await deps.match();
  if (!match || match.none?.length) return null;
  const items = itemsFrom(match, intent);
  if (!items.length) return null;
  const per = periodsFor(intent, deps.today);
  if (!per.error && CURRENT_RATE.test(String(question || '').toLowerCase())) per.cur = { ...per.cur, current: true };   // "current DRR" = last 7 complete days, said so
  if (per.error) return { text: `There is no complete day in that period yet: today is still posting. Ask for yesterday or the last 7 days instead.`, meta: { kind: 'no_day' } };
  const sc = salesScope(spec, deps.access);
  if (sc.denied) return sc.denied;
  const { sub, asked, scopeIds, dataChannels, keepScope, left } = sc;
  const sql = productSalesSql({ cur: per.cur, prev: per.prev, items, dataChannels, subChannels: sub?.subs || null });
  const key = JSON.stringify([sql.params, sql.query.length, deps.today]);
  let rows = memo.get(key)?.rows;
  if (!rows) {
    const done = deps.status?.('Reading product sales');
    try { rows = await deps.run(sql); } finally { done?.(); }
    memo.set(key, { rows, at: Date.now() });
    if (memo.size > 50) memo.delete(memo.keys().next().value);
  }
  const agg = aggregate(rows, { keepScope });
  const covers = (match.mentions || []).filter(m => m.kind === 'several' && (m.small || m.pinned)).flatMap(m => m.matches.map(x => x.sub));
  const out = buildProductSales(agg, { items, covers, metric: spec.metric, scopeIds, subLabel: sub ? SUBCHANNEL_LABEL[spec.subChannel] : null, cur: per.cur, prev: per.prev, notes: per.notes, left, grid: deps.grid?.(), skuDetail: !!deps.skuDetail, today: deps.today });
  return { ...out, meta: { kind: out.empty ? 'empty' : 'product_sales', items: items.length, channels: asked.length || 'all', rows: rows.length } };
}
