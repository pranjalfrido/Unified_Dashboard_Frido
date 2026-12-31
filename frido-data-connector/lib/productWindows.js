// Product sales windows (31 Dec 2026): product(s) / SKU(s) / category × channel(s) × lookback period →
//   "best / worst N-day window", "peak day", "best week / month", "at least N days" (= the best N-day rolling window, with the
//   best 2N-day and 30-day windows for context) and "trend" (weekly DRR series and its direction). Answered in code (no model,
//   no free SQL); first golden chat: "last 180 days best sales window of nasal strip atleast of 7 days".
//   * Source: the Sales page's own base rows (lib/salesGridSql.js = api/_bq.js buildQuery, the rows of the daily sales grid),
//     one fixed read-only query per question grouped by day × channel × product × SKU over the lookback (partition-pruned).
//   * Every calendar day counts (a day without a sale = 0). A product that first sold after the lookback began is counted
//     from its first sale day (said in the answer). Lookback with none named: the last 90 complete days; at most 366 days.
//   * Windows are consecutive calendar days; the top 3 never overlap; ranked by units / day (₹ / day when the question is
//     about revenue). × avg = the window's per-day figure ÷ the whole period's. Weeks are Mon–Sun inside the period; months are
//     calendar months with at least 20 days inside it.
//   * Partly posted days (the grid's not-posted rule, lib/salesTotals.js notPostedChannels; Flipkart / Myntra late posting) are
//     flagged; a window with ≥ 10% such days is never called the weakest.
//   * Likely driver lines only when the data shows one: channel-wide sale days (the channel's total sales on the daily grid
//     ≥ 1.5× its median day), a one-day spike (≥ 3× the product's median day), a channel-mix shift (≥ 15 pp), ad spend on the
//     product's sub-category (Ads page file, ≥ 1.3× / ≤ 0.75× the period's average; only with Ads access) and stock-outs (our
//     warehouses' ready stock, production.inventory_daily_page since 20 Oct 2026; only with Inventory access).
//   * Sales permission per channel: lib/productSales.js salesScope (the same rule as the product sales lane).
// Pure parts (wantsProductWindows, windowsSql, stockSql, analyseWindows, buildWindows) are unit-tested
// (scripts/test-product-windows.mjs).
import { SALES_BASE_SQL } from './salesGridSql.js';
import { scopeOfRow, LATE_POSTING } from './salesGrid.js';
import { notPostedChannels } from './salesTotals.js';
import { channelLabel } from './channels.js';
import { formatRupees, indianInt } from './format.js';
import { rangeLabel } from './dateRange.js';
import { windowSpec } from './windowSpec.js';
import { itemsFrom, salesScope, SUB, NOT_THIS, addDay, dayCount, perDay, short, shortRange, leftNote } from './productSales.js';

export const PW_MAX_BYTES = '3000000000';
export const STOCK_START = '2026-10-20';
export const DEFAULT_LOOKBACK = 90;
export const MAX_LOOKBACK = 366;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const SALES_METRICS = new Set(['drr', 'units', 'gross_revenue', 'gross_revenue_ex_gst', 'orders']);
const STOCK_TABLE = '`frido-429506.production.inventory_daily_page`';
// Ads platforms → the Sales channel they sell on (Meta / Google → D2C)
// channels whose peaks are stockist / bulk orders, not sale events
const BULK_SCOPES = new Set(['offline', 'ebo', 'international']);
const AD_SCOPE = { Meta: 'd2c', Google: 'd2c', Amazon: 'amazon', Flipkart: 'flipkart', Myntra: 'myntra', Blinkit: 'blinkit', Zepto: 'zepto', Instamart: 'instamart' };

// Not a sales question even when a product is named (31 Dec 2026, canary 00190-rih: "support tickets trend last 8 weeks" matched
// the Knee / Lumbar Support products and got a sales trend). Support, logistics, customer and review topics go to their own
// lanes / the analyst; this lane answers sales (units / revenue / orders / DRR) only. NOT_THIS covers stock, returns, P&L, ads.
export const NON_SALES_TOPIC = /\b(?:tickets?|complaints?|csat|nps|interactions?|dispositions?|escalations?|queries|enquir(?:y|ies)|inquir(?:y|ies)|calls?|chats?|customer\s+(?:support|service|care)|support\s+(?:team|queue|volume)|reviews?|ratings?|stars?|feedback|ndr|deliver(?:y|ies|ed)|shipments?|shipped|courier\w*|awb|tat|s2d|pick\s*-?ups?|in[\s-]*transit|dispatch\w*|fulfil\w*|zones?|pincodes?|customers?|repeat|retention|cohort|ltv|traffic|sessions?|visitors?|conversion|cvr|ctr|impressions?|clicks?)\b/i;

// intent + question → { ...windowSpec, channels, subChannel } or null
export function wantsProductWindows(intent, question = '') {
  const w = windowSpec(question);
  if (!w || !intent || intent.whyChange || intent.goOn) return null;
  if (!['product', 'sku', 'category'].includes(intent.entity?.level)) return null;
  if ((intent.metrics || []).some(m => !SALES_METRICS.has(m))) return null;
  if (NOT_THIS.test(String(question).replace(/\b(?:drr|run[- ]?rate)\b/gi, ' '))) return null;
  if (NON_SALES_TOPIC.test(String(question))) return null;
  if (intent.subChannel && !SUB[intent.subChannel]) return null;
  const by = w.by === 'rev' || (intent.metrics || []).some(m => m === 'gross_revenue' || m === 'gross_revenue_ex_gst') && /\b(?:revenue|value|gmv|amount|rupee|rs)\b|₹/i.test(question) ? 'rev' : 'units';
  return { ...w, by, channels: intent.channels?.length ? [...intent.channels] : intent.channel ? [intent.channel] : [], subChannel: intent.subChannel || null };
}

// The lookback: the question's period cut to yesterday (today is still posting), none → the last 90 complete days, at most 366.
export function lookbackFor(intent, today) {
  const yest = addDay(today, -1);
  const notes = [];
  const p = intent?.comparison?.current || intent?.period;
  let start, end, kind = p?.kind || null;
  if (!p?.start || !p?.end || p.empty) { start = addDay(today, -DEFAULT_LOOKBACK); end = yest; kind = 'default'; notes.push(`No period named, so this looks at the last ${DEFAULT_LOOKBACK} complete days.`); }
  else { start = p.start; end = p.end > yest ? yest : p.end; if (p.end > yest && p.start <= yest) notes.push(`Counted to ${rangeLabel(yest, yest)} (yesterday): today is still posting.`); }
  if (start > end) return { error: 'no complete day in that period yet' };
  if (dayCount(start, end) > MAX_LOOKBACK) { start = addDay(end, -(MAX_LOOKBACK - 1)); notes.push(`Looked at the latest ${MAX_LOOKBACK} days (${rangeLabel(start, end)}), the most this answer covers.`); }
  return { start, end, kind, notes };
}

const itemCase = `CASE WHEN MasterSKU IN UNNEST(@skus) THEN CONCAT('sku:', MasterSKU) WHEN SubCategory IN UNNEST(@subs) THEN CONCAT('sub:', SubCategory) WHEN Category IN UNNEST(@cats) THEN CONCAT('cat:', Category) END`;
// One fixed read-only query: the Sales page's base rows over the lookback, units and gross (incl. GST) per day × channel ×
// sub-channel × item × SKU. Amazon Vendor Central 'Return' rows left out, as on the grid / page.
export function windowsSql({ start, end, items, dataChannels = null, subChannels = null }) {
  if (!ISO.test(start) || !ISO.test(end)) throw new Error('windowsSql: dates must be YYYY-MM-DD');
  if (!items?.length) throw new Error('windowsSql: no items');
  const base = SALES_BASE_SQL.replaceAll('__START__', start).replaceAll('__END__', end);
  const where = [`NOT (SubChannel = 'Amazon Vendor Central' AND Order_Status = 'Return')`, 'OrderDate BETWEEN @s AND @e'];
  if (dataChannels) where.push('Channel IN UNNEST(@channels)');
  if (subChannels) where.push('SubChannel IN UNNEST(@subchannels)');
  const query = `WITH q AS (${base}), t AS (SELECT CAST(OrderDate AS STRING) AS d, Channel, SubChannel, MasterSKU, ItemQty, SellingPrice_Inc_GST AS rev, ${itemCase} AS item FROM q WHERE ${where.join(' AND ')}) `
    + `SELECT d, Channel, SubChannel, item, MasterSKU, SUM(ItemQty) AS units, ROUND(SUM(rev), 2) AS rev FROM t WHERE item IS NOT NULL GROUP BY d, Channel, SubChannel, item, MasterSKU`;
  const params = { s: start, e: end, skus: items.filter(i => i.kind === 'sku').map(i => i.label), subs: items.filter(i => i.kind === 'sub').map(i => i.label), cats: items.filter(i => i.kind === 'cat').map(i => i.label) };
  const types = { s: 'DATE', e: 'DATE', skus: ['STRING'], subs: ['STRING'], cats: ['STRING'] };
  if (dataChannels) { params.channels = dataChannels; types.channels = ['STRING']; }
  if (subChannels) { params.subchannels = subChannels; types.subchannels = ['STRING']; }
  return { query, params, types };
}

// Ready stock (RTD) per day × SKU in our warehouses (all facilities), from the Inventory history table (partitioned by day).
export function stockSql({ start, end, skus }) {
  if (!ISO.test(start) || !ISO.test(end)) throw new Error('stockSql: dates must be YYYY-MM-DD');
  if (!skus?.length) throw new Error('stockSql: no skus');
  return { query: `SELECT CAST(inventory_date AS STRING) AS d, master_sku, SUM(IFNULL(rtd, 0)) AS rtd FROM ${STOCK_TABLE} WHERE inventory_date BETWEEN @s AND @e AND master_sku IN UNNEST(@skus) GROUP BY d, master_sku`, params: { s: start, e: end, skus }, types: { s: 'DATE', e: 'DATE', skus: ['STRING'] } };
}

// ── analysis (pure) ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const num = v => Number(v?.value ?? v) || 0;
const median = a => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); if (!s.length) return 0; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const dow = d => (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7; // Mon = 0

// rows → the daily series over [start, end] (kept channels only): { days[], U[], R[], S[] (Map scope → units), skuUnits, itemUnits, scopes, left }
export function seriesOf(rows, { start, end, keepScope = () => true }) {
  const n = dayCount(start, end);
  const days = Array.from({ length: n }, (_, i) => addDay(start, i));
  const idx = new Map(days.map((d, i) => [d, i]));
  const U = new Array(n).fill(0), R = new Array(n).fill(0), S = days.map(() => new Map());
  const skuUnits = new Map(), itemUnits = new Map(), scopes = new Set(), left = new Set();
  for (const r of rows || []) {
    const i = idx.get(r.d);
    if (i == null) continue;
    const scope = scopeOfRow(r.Channel, r.SubChannel);
    if (!keepScope(scope)) { left.add(scope); continue; }
    const u = num(r.units), v = num(r.rev);
    U[i] += u; R[i] += v; S[i].set(scope, (S[i].get(scope) || 0) + u); scopes.add(scope);
    if (r.MasterSKU) { const k = r.MasterSKU; const x = skuUnits.get(k) || { units: 0, item: r.item }; x.units += u; skuUnits.set(k, x); }
    itemUnits.set(r.item, (itemUnits.get(r.item) || 0) + u);
  }
  return { days, U, R, S, skuUnits, itemUnits, scopes, left: [...left] };
}

// Days that are not / partly posted on the daily grid (the last 2 days) or still arriving (Flipkart / Myntra, last 3 days),
// for the channels in the answer. → Map day → [{ scope, partly }]
export function flaggedDays({ grid, today, end, scopes }) {
  const out = new Map();
  if (!today) return out;
  const add = (d, x) => { if (d > end) return; const a = out.get(d) || []; if (!a.some(y => y.scope === x.scope)) a.push(x); out.set(d, a); };
  if (grid?.days && grid.end >= addDay(today, -2)) {
    const valueOf = (sc, d) => grid.days.get(d)?.get(sc)?.[0] || 0;
    for (const day of [addDay(today, -1), addDay(today, -2)]) for (const x of notPostedChannels({ day, valueOf, scopes, partly: true })) add(day, { scope: x.scope, partly: x.partly, value: x.value, usual: x.usual });
  }
  for (const s of scopes.filter(x => LATE_POSTING.has(x))) for (let i = 1; i <= 3; i++) add(addDay(today, -i), { scope: s, partly: true, late: true });
  return out;
}

// Candidate windows over the series: { s, e (indexes), len, u, r, du, dr }
function rolling(U, R, n, from = 0) {
  const out = [];
  let u = 0, r = 0;
  for (let i = from; i < U.length; i++) {
    u += U[i]; r += R[i];
    if (i - from >= n) { u -= U[i - n]; r -= R[i - n]; }
    if (i - from >= n - 1) out.push({ s: i - n + 1, e: i, len: n, u, r });
  }
  return out;
}
function calendar(days, U, R, from, kind) {
  const groups = new Map();
  for (let i = from; i < days.length; i++) {
    const d = days[i];
    const key = kind === 'week' ? addDay(d, -dow(d)) : d.slice(0, 7);
    const g = groups.get(key) || { s: i, e: i, u: 0, r: 0 };
    g.e = i; g.u += U[i]; g.r += R[i]; groups.set(key, g);
  }
  const out = [];
  for (const [key, g] of groups) {
    const len = g.e - g.s + 1;
    if (kind === 'week' && len < 7) continue;
    if (kind === 'month') { const full = new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)), 0)).getUTCDate(); g.full = len >= full; if (len < 20) continue; }
    out.push({ ...g, len });
  }
  return out;
}
const score = (w, by) => (by === 'rev' ? w.r / w.len : w.u / w.len);
const overlaps = (a, b) => a.s <= b.e && b.s <= a.e;
function pick(cands, k, cmp, ok = () => true) {
  const out = [];
  for (const c of [...cands].sort(cmp)) { if (!ok(c) || out.some(p => overlaps(p, c))) continue; out.push(c); if (out.length === k) break; }
  return out;
}

// The analysis: series + spec → { windows (ranked), weakest / strongest, context, trend, avg, ... }
export function analyseWindows(series, spec, { flags = new Map() } = {}) {
  const { days, U, R } = series;
  let from = 0;
  const firstSale = U.findIndex(u => u > 0);
  if (firstSale < 0) return { empty: true };
  if (firstSale >= 7) from = firstSale;
  const len = days.length - from;
  const tu = U.slice(from).reduce((a, v) => a + v, 0), tr = R.slice(from).reduce((a, v) => a + v, 0);
  const avg = { du: tu / len, dr: tr / len, u: tu, r: tr, len, from };
  const by = spec.by;
  const flaggedIn = w => { let c = 0; for (let i = w.s; i <= w.e; i++) if (flags.has(days[i])) c++; return c; };
  const eligibleLow = w => flaggedIn(w) / w.len < 0.1;
  const desc = (a, b) => score(b, by) - score(a, by) || a.s - b.s, asc = (a, b) => score(a, by) - score(b, by) || a.s - b.s;
  const dec = w => ({ ...w, du: w.u / w.len, dr: w.r / w.len, x: by === 'rev' ? (avg.dr ? w.r / w.len / avg.dr : 0) : (avg.du ? w.u / w.len / avg.du : 0), start: days[w.s], end: days[w.e], flagged: flaggedIn(w) });
  if (spec.mode === 'trend') {
    const weeks = calendar(days, U, R, from, 'week').map(dec);
    // a partial last week (≥ 3 days) is shown, never used for the direction
    const lastFull = weeks.length ? weeks[weeks.length - 1].e : from - 1;
    const tail = days.length - 1 - lastFull;
    const partial = tail >= 3 ? dec({ s: lastFull + 1, e: days.length - 1, len: tail, u: U.slice(lastFull + 1).reduce((a, v) => a + v, 0), r: R.slice(lastFull + 1).reduce((a, v) => a + v, 0) }) : null;
    if (weeks.length < 3) return { avg, trend: { weeks, partial, few: true }, from, firstSale: from ? days[from] : null };
    // direction: medians of the first and last k weeks + the Theil–Sen slope (median of pairwise slopes), so one bulk / deal
    // week cannot swing it; both units and ₹ are worked out, the ranked measure leads
    const dirOf = key => {
      const vals = weeks.map(w => score(w, key));
      const k = Math.min(4, Math.floor(weeks.length / 2));
      const first = median(vals.slice(0, k)), last = median(vals.slice(-k)), mid = median(vals);
      const sl = [];
      for (let i = 0; i < vals.length; i++) for (let j = i + 1; j < vals.length; j++) sl.push((vals[j] - vals[i]) / (j - i));
      const slope = median(sl);
      const change = first > 0 ? (last - first) / first * 100 : null;
      const direction = change == null ? 'new' : change >= 10 && slope > 0 ? 'rising' : change <= -10 && slope < 0 ? 'falling' : Math.abs(change) < 10 ? 'flat' : 'mixed';
      return { k, first, last, change, slope, slopePct: mid ? slope / mid * 100 : 0, direction };
    };
    const main = dirOf(by), other = dirOf(by === 'rev' ? 'units' : 'rev');
    const med = median(weeks.map(w => score(w, by)));
    const outliers = weeks.filter(w => med > 0 && score(w, by) >= 3 * med);
    const peak = pick(weeks, 1, desc)[0], low = pick(weeks, 1, asc, eligibleLow)[0] || null;
    return { avg, trend: { weeks, partial, ...main, other, outliers, peak, low }, from, firstSale: from ? days[from] : null };
  }
  const n = spec.mode === 'day' ? 1 : spec.mode === 'window' ? spec.n : null;
  const cands = n ? (n <= len ? rolling(U, R, n, from) : []) : calendar(days, U, R, from, spec.mode);
  if (!cands.length) return { avg, tooShort: true, from, firstSale: from ? days[from] : null, len };
  const top = spec.dir === 'worst' ? pick(cands, 3, asc, eligibleLow) : pick(cands, 3, desc);
  const other = spec.dir === 'worst' ? pick(cands, 1, desc)[0] : pick(cands, 1, asc, eligibleLow)[0];
  const context = [];
  if (spec.atLeast) {
    for (const m of [2 * spec.n, 30]) {
      if (m === spec.n || m > len || context.some(c => c.len === m)) continue;
      const c = pick(rolling(U, R, m, from), 1, desc)[0];
      if (c) context.push(dec(c));
    }
  }
  // ranked the other way (₹ when ranked by units, units when by ₹): named when its best window differs
  const alt = spec.dir === 'best' ? pick(cands, 1, (a, b) => score(b, by === 'rev' ? 'units' : 'rev') - score(a, by === 'rev' ? 'units' : 'rev') || a.s - b.s)[0] : null;
  const altTop = alt && top[0] && !overlaps(alt, top[0]) ? dec(alt) : null;
  return { avg, altTop, windows: top.map(dec), other: other && !top.some(t => t.s === other.s && t.e === other.e) ? dec(other) : null, context, from, firstSale: from ? days[from] : null, len };
}

// ── likely drivers (pure; each only when the data shows it) ────────────────────────────────────────────────────────────────
// w: a window (start / end / s / e); kind 'high' | 'low'. env: { series, avg, grid, ads, stock, adSubs, adCats, adScopes, skuShare }
export function driversFor(w, kind, env) {
  const { series } = env;
  const { days, U, S } = series;
  const out = [];
  const from = env.avg.from;
  const wDays = days.slice(w.s, w.e + 1);
  const scopeUnits = (a, b) => { const m = new Map(); for (let i = a; i <= b; i++) for (const [k, v] of S[i]) m.set(k, (m.get(k) || 0) + v); return m; };
  const winScopes = scopeUnits(w.s, w.e), allScopes = scopeUnits(from, days.length - 1);
  const wTot = [...winScopes.values()].reduce((a, v) => a + v, 0), aTot = [...allScopes.values()].reduce((a, v) => a + v, 0);
  // 1. channel-wide sale (or slow) days on the daily grid
  if (env.grid?.days) {
    for (const [sc, u] of [...winScopes].sort((a, b) => b[1] - a[1])) {
      if (!wTot || u / wTot < 0.2) continue;
      const v = d => env.grid.days.get(d)?.get(sc)?.[0] || 0;
      const med = median(days.slice(from).map(v).filter(x => x > 0));
      if (!med) continue;
      const hits = wDays.filter(d => (kind === 'high' ? v(d) >= 1.5 * med : v(d) > 0 && v(d) <= 0.67 * med));
      if (hits.length && hits.length >= Math.ceil(wDays.length / 2)) {
        const when = hits.length === wDays.length ? (wDays.length === 1 ? short(hits[0]) : 'all of these days') : hits.length <= 3 ? hits.map(short).join(', ') : `${hits.length} of these ${wDays.length} days`;
        const bulk = BULK_SCOPES.has(sc);
        out.push(kind === 'high'
          ? { k: 'sale', t: bulk ? `${channelLabel(sc)} peak: ${channelLabel(sc)}'s total sales (all products) were 1.5× or more a normal day on ${when} (large stockist / bulk orders), so the whole channel was up, not just this product.` : `${channelLabel(sc)}-wide sale days: ${channelLabel(sc)}'s total sales (all products) were 1.5× or more a normal day on ${when}, so the whole channel was up, not just this product.`, s: bulk ? `${channelLabel(sc)} bulk orders (whole channel 1.5×+ on ${hits.length}/${wDays.length} days)` : `${channelLabel(sc)}-wide sale (whole channel 1.5×+ on ${hits.length}/${wDays.length} days)` }
          : { k: 'sale', t: `${channelLabel(sc)} as a whole was slow too: its total sales (all products) were below two-thirds of a normal day on ${when}.`, s: `${channelLabel(sc)} slow overall (${hits.length}/${wDays.length} days)` });
        break;
      }
    }
  }
  // 2. stock-outs (low windows; our warehouses, from 20 Oct 2026)
  if (kind === 'low' && env.stock?.size) {
    const known = wDays.filter(d => env.stock.has(d));
    if (known.length >= Math.min(3, wDays.length)) {
      const big = [...(env.skuShare || [])].filter(([, sh]) => sh >= 0.2).map(([k]) => k);
      const allOut = known.filter(d => { const m = env.stock.get(d); return [...(env.skuShare || []).keys()].every(k => (m.get(k) || 0) <= 0); });
      if (allOut.length >= 2 || (allOut.length && allOut.length / known.length >= 0.3)) out.push({ k: 'stock', t: `Stock-out: no ready stock of any of its SKUs in our warehouses on ${allOut.length} of these ${known.length} day${known.length === 1 ? '' : 's'} with stock data.`, s: `stock-out ${allOut.length}/${known.length} days` });
      else {
        for (const sku of big) {
          const o = known.filter(d => (env.stock.get(d).get(sku) || 0) <= 0);
          if (o.length >= 2 || (o.length && o.length / known.length >= 0.3)) { out.push({ k: 'stock', t: `Stock-out: ${sku} (${Math.round((env.skuShare.get(sku) || 0) * 100)}% of its units) had no ready stock in our warehouses on ${o.length} of these ${known.length} days.`, s: `${sku} out of stock ${o.length}/${known.length} days` }); break; }
        }
      }
    }
  }
  // 3. ad spend on the product's sub-category (Ads page file), only when the file covers the window
  if (env.ads?.rows?.length && w.start >= env.ads.start && w.end <= env.ads.end) {
    const inScope = r => AD_SCOPE[r.platform] && (!env.adScopes || env.adScopes.has(AD_SCOPE[r.platform])) && ((r.subCategory && env.adSubs?.has(r.subCategory)) || (r.category && env.adCats?.has(r.category)));
    const cs = days[from] > env.ads.start ? days[from] : env.ads.start, ce = days[days.length - 1] < env.ads.end ? days[days.length - 1] : env.ads.end;
    const cDays = dayCount(cs, ce);
    if (cDays >= 14) {
      let ws = 0, as = 0; const plats = new Set();
      for (const r of env.ads.rows) { if (!inScope(r)) continue; if (r.date >= cs && r.date <= ce) { as += r.spend || 0; plats.add(r.platform); } if (r.date >= w.start && r.date <= w.end) ws += r.spend || 0; }
      const wd = ws / wDays.length, ad = as / cDays;
      if (ad >= 100) {
        const x = wd / ad;
        const what = [...plats].sort().join(' + ');
        if (kind === 'high' && x >= 1.3) out.push({ k: 'ads', t: `Ad spend up: ${formatRupees(wd)} / day on ${what} ads for it in these days vs ${formatRupees(ad)} / day on average (${x.toFixed(1)}×).`, s: `ad spend ${x.toFixed(1)}× avg (${formatRupees(wd)}/day)` });
        if (kind === 'low' && x <= 0.75) out.push({ k: 'ads', t: wd < 1 ? `Ads off: no ad spend for it in these days vs ${formatRupees(ad)} / day on average (${what}).` : `Ad spend down: ${formatRupees(wd)} / day on ${what} ads for it in these days vs ${formatRupees(ad)} / day on average (${x.toFixed(1)}×).`, s: wd < 1 ? 'no ad spend' : `ad spend ${x.toFixed(1)}× avg (${formatRupees(wd)}/day)` });
      }
    }
  }
  // 4. a one-day spike (high windows) that is not a channel-wide sale day
  if (kind === 'high' && !out.some(o => o.k === 'sale')) {
    const med = median(U.slice(from));
    if (med > 0) {
      const sp = wDays.map((d, j) => ({ d, u: U[w.s + j] })).filter(x => x.u >= 3 * med).sort((a, b) => b.u - a.u);
      if (sp.length && sp.length <= Math.max(1, Math.floor(wDays.length / 3)) && sp[0].u >= 0.3 * (w.u || 1)) out.push({ k: 'spike', t: `${short(sp[0].d)} alone sold ${indianInt(sp[0].u)} units, ${(sp[0].u / med).toFixed(1)}× a normal day: a one-day deal or a bulk order.`, s: `${short(sp[0].d)}: ${indianInt(sp[0].u)} units in one day (deal / bulk order)` });
    }
  }
  // 5. channel mix
  if (wTot && aTot && allScopes.size > 1) {
    let best = null;
    for (const [sc, u] of allScopes) { const d = (winScopes.get(sc) || 0) / wTot - u / aTot; if (!best || Math.abs(d) > Math.abs(best.d)) best = { sc, d, w: (winScopes.get(sc) || 0) / wTot, a: u / aTot }; }
    if (best && Math.abs(best.d) >= 0.15) out.push({ k: 'mix', t: best.w === 0 ? `No ${channelLabel(best.sc)} units in these days (${channelLabel(best.sc)} gave ${Math.round(best.a * 100)}% of the units over the whole period).` : `${channelLabel(best.sc)} gave ${Math.round(best.w * 100)}% of the units in these days vs ${Math.round(best.a * 100)}% over the whole period.`, s: best.w === 0 ? `no ${channelLabel(best.sc)} units (usually ${Math.round(best.a * 100)}%)` : `${channelLabel(best.sc)} ${Math.round(best.w * 100)}% of units (usually ${Math.round(best.a * 100)}%)` });
  }
  return out.slice(0, 2);
}

// ── wording (pure) ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const xs = v => `${(Math.round(v * 10) / 10).toFixed(1)}×`;
const dates = w => (w.len === 1 ? short(w.start) : shortRange(w.start, w.end));
const KIND_WORD = { window: n => `${n}-day window`, day: () => 'day', week: () => 'week (Mon–Sun)', month: () => 'month' };
const monthName = d => `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
const label = (w, mode) => (mode === 'month' ? `${monthName(w.start)}${w.full === false ? ` (${shortRange(w.start, w.end)})` : ''}` : mode === 'week' ? `${shortRange(w.start, w.end)}` : dates(w));

// o: { spec, items, where, lookback {start, end, kind, notes}, an (analyseWindows), drivers { top, other }, flags, left, sources }
export function buildWindows(o) {
  const { spec, an, lookback } = o;
  const what = o.items.length === 1 ? o.items[0].label : o.items.length <= 3 ? o.items.map(i => i.label).join(' + ') : `${o.items.length} products`;
  const where = o.where;
  const lbDays = dayCount(lookback.start, lookback.end);
  const when = lookback.kind === 'last_n_days' || lookback.kind === 'default' ? `last ${lbDays} days (${rangeLabel(lookback.start, lookback.end)})` : rangeLabel(lookback.start, lookback.end);
  const src = `Sales (${where}) · same rows as the Sales page · data to ${rangeLabel(lookback.end, lookback.end)}${o.sources?.length ? ` · ${o.sources.join(' · ')}` : ''}`;
  const notes = [...lookback.notes];
  if (an.firstSale) notes.push(`${what} first sold in this period on ${rangeLabel(an.firstSale, an.firstSale)}, so windows and the average are counted from then.`);
  const flagNotes = flagText(o.flags, lookback);
  if (o.left?.length) notes.push(leftNote(o.left));
  if (an.empty) {
    const t = [`**No sales recorded** for ${what} on ${where} in ${when}.`, ...notes.length ? ['', ...notes] : [], '', `Source: ${src}.`].join('\n');
    return { text: t, waText: t, empty: true };
  }
  const A = an.avg;
  const avgLine = `Period average: ${perDay(A.du)} units / day · ${formatRupees(A.dr)} / day (${indianInt(A.u)} units, ${formatRupees(A.r)} gross over ${A.len} days).`;
  const rankWord = spec.by === 'rev' ? '₹ / day' : 'units / day';
  const defs = `Windows are consecutive calendar days (days without a sale count as 0); the top ${spec.mode === 'trend' || spec.mode === 'week' ? 'weeks' : spec.mode === 'month' ? 'months' : spec.mode === 'day' ? 'days' : 'windows'} never overlap and are ranked by ${rankWord}${spec.by === 'rev' ? '' : ' (ask "by revenue" to rank by ₹)'}. × avg = the ${spec.mode === 'trend' || spec.mode === 'week' ? 'week' : spec.mode === 'month' ? 'month' : spec.mode === 'day' ? 'day' : 'window'}'s ${rankWord} ÷ the whole period's. Order-date gross sales (incl. GST) before cancellations and returns, as on the Sales page.`;
  const wa = [];
  if (spec.mode === 'trend') {
    const T = an.trend;
    const val = w => (spec.by === 'rev' ? formatRupees(w.dr) : perDay(w.du));
    if (T.few) {
      const t = [`**Not enough full weeks for a trend**: ${what} · ${where} · ${when} has ${T.weeks.length} full Mon–Sun week${T.weeks.length === 1 ? '' : 's'}; a trend needs 3 or more. Ask for the last 8 or 12 weeks.`, '', avgLine, ...notes.length ? ['', ...notes] : [], '', `Source: ${src}.`].join('\n');
      return { text: t, waText: t };
    }
    const dirWord = { rising: '📈 Rising', falling: '📉 Falling', flat: '➡️ Flat', mixed: '↕️ Mixed', new: 'New' }[T.direction];
    const unitWord = spec.by === 'rev' ? '/ day' : 'units / day';
    const head = `**${dirWord}: ${what} · ${where} · weekly ${spec.by === 'rev' ? 'revenue' : 'DRR'}, ${when}**`;
    const kTxt = T.k === 1 ? 'first week vs last week' : `first ${T.k} weeks vs last ${T.k}`;
    const pctTxt = c => (c == null ? 'new' : `${c >= 0 ? '▲' : '▼'} ${Math.abs(c).toFixed(1)}%`);
    const oVal = v => (spec.by === 'rev' ? perDay(v) : formatRupees(v));
    const lines = [head, '', `Median week, ${kTxt}: ${val({ du: T.first, dr: T.first })} → ${val({ du: T.last, dr: T.last })} ${unitWord} (${pctTxt(T.change)}); typical change ${T.slopePct >= 0 ? '+' : '−'}${Math.abs(T.slopePct).toFixed(1)}% a week.`,
      `${spec.by === 'rev' ? 'Units' : '₹'} / day: ${T.other.direction} (${oVal(T.other.first)} → ${oVal(T.other.last)}, ${pctTxt(T.other.change)}).`,
      ...(T.outliers.length ? [`${T.outliers.map(w => shortRange(w.start, w.end)).join(', ')} ${T.outliers.length === 1 ? 'was a one-off week' : 'were one-off weeks'} (3× or more the median week): medians keep ${T.outliers.length === 1 ? 'it' : 'them'} from swinging the direction.`] : []),
      `Peak week ${shortRange(T.peak.start, T.peak.end)}: ${perDay(T.peak.du)} units / day · ${formatRupees(T.peak.dr)} / day (${xs(T.peak.x)} avg)${T.low ? ` · lowest ${shortRange(T.low.start, T.low.end)}: ${perDay(T.low.du)} units / day · ${formatRupees(T.low.dr)} / day (${xs(T.low.x)})` : ''}.`, avgLine, '',
      '| Week (Mon–Sun) | Units | Units / day | ₹ / day | × avg |', '| --- | ---: | ---: | ---: | ---: |'];
    const shown = T.weeks.slice(-26);
    if (T.weeks.length > 26) lines.push(`| … ${T.weeks.length - 26} earlier weeks | | | | |`);
    for (const w of shown) lines.push(`| ${shortRange(w.start, w.end)}${w.flagged ? ' ⚠️' : ''} | ${indianInt(w.u)} | ${perDay(w.du)} | ${formatRupees(w.dr)} | ${xs(w.x)} |`);
    if (T.partial) lines.push(`| ${shortRange(T.partial.start, T.partial.end)} (partial, ${T.partial.len} days) | ${indianInt(T.partial.u)} | ${perDay(T.partial.du)} | ${formatRupees(T.partial.dr)} | ${xs(T.partial.x)} |`);
    if (o.drivers?.top?.length || o.drivers?.other?.length) lines.push('', ...(o.drivers.top || []).map(d => `Likely driver (peak week): ${d.t}`), ...(o.drivers.other || []).map(d => `Likely driver (lowest week): ${d.t}`));
    lines.push(...[...notes, ...flagNotes.long].length ? ['', ...notes, ...flagNotes.long] : [], '', defs.replace('Windows are consecutive calendar days', 'Weeks are Mon–Sun inside the period'), '', `Source: ${src}.`);
    wa.push(`*${what} · ${where} · weekly ${spec.by === 'rev' ? 'revenue' : 'DRR'} · ${shortRange(lookback.start, lookback.end)}*`, `${dirWord}: ${val({ du: T.first, dr: T.first })} → ${val({ du: T.last, dr: T.last })} ${spec.by === 'rev' ? '/day' : 'units/day'} (${pctTxt(T.change)}, median ${kTxt})`, `${spec.by === 'rev' ? 'Units' : '₹'}/day: ${T.other.direction} (${pctTxt(T.other.change)})`);
    for (const w of T.weeks.slice(-6)) wa.push(`• ${shortRange(w.start, w.end)}: ${perDay(w.du)}/day · ${formatRupees(w.dr)}/day (${xs(w.x)})`);
    wa.push(`Avg: ${perDay(A.du)} units/day · ${formatRupees(A.dr)}/day`, ...flagNotes.short, `Source: Sales · to ${short(lookback.end)}`);
    return { text: lines.join('\n'), waText: wa.join('\n'), value: T.change };
  }
  if (an.tooShort) {
    const t = [`**The period is too short for that**: ${what} · ${where} · ${when} has ${an.len} day${an.len === 1 ? '' : 's'} to count, fewer than one ${KIND_WORD[spec.mode](spec.n)}. Ask over a longer period (e.g. the last 90 or 180 days).`, '', avgLine, ...notes.length ? ['', ...notes] : [], '', `Source: ${src}.`].join('\n');
    return { text: t, waText: t };
  }
  const worst = spec.dir === 'worst';
  const kw = KIND_WORD[spec.mode](spec.n);
  const first = an.windows[0];
  const lead = spec.mode === 'day' ? (worst ? 'Weakest day' : 'Peak day') : `${worst ? 'Weakest' : 'Best'} ${kw}`;
  const flagMark = w => (w.flagged ? ' ⚠️' : '');
  const oneDay = spec.mode === 'day';
  const rate = w => (oneDay ? `${indianInt(w.u)} units · ${formatRupees(w.r)}` : `${perDay(w.du)} units / day · ${formatRupees(w.dr)} / day`);
  const head = `**${lead}: ${label(first, spec.mode)} · ${rate(first)} (${xs(first.x)} the period's ${oneDay ? 'average day' : 'average'})** · ${what} · ${where} · ${when}`;
  const lines = [head, '', avgLine, '', oneDay ? '| # | Date | Units | Gross | × avg day |' : `| # | ${spec.mode === 'month' ? 'Month' : 'Dates'} | Units | Gross | Units / day | ₹ / day | × avg |`, oneDay ? '| --- | --- | ---: | ---: | ---: |' : '| --- | --- | ---: | ---: | ---: | ---: | ---: |'];
  const cells = w => (oneDay ? `${indianInt(w.u)} | ${formatRupees(w.r)} | ${xs(w.x)}` : `${indianInt(w.u)} | ${formatRupees(w.r)} | ${perDay(w.du)} | ${formatRupees(w.dr)} | ${xs(w.x)}`);
  an.windows.forEach((w, i) => lines.push(`| ${i + 1} | ${label(w, spec.mode)}${flagMark(w)} | ${cells(w)} |`));
  if (an.other) lines.push(`| ${worst ? 'Strongest' : 'Weakest'} | ${label(an.other, spec.mode)}${flagMark(an.other)} | ${cells(an.other)} |`);
  if (an.altTop) { const t = an.altTop, f = flagMark(t), pd = oneDay ? '' : ' / day'; lines.push('', spec.by === 'rev' ? `By units the best ${kw} is ${label(t, spec.mode)}${f}: ${oneDay ? indianInt(t.u) : perDay(t.du)} units${pd} (${xs(t.du / (A.du || 1))} avg), ${formatRupees(oneDay ? t.r : t.dr)}${pd}.` : `By ₹ the best ${kw} is ${label(t, spec.mode)}${f}: ${formatRupees(oneDay ? t.r : t.dr)}${pd} (${xs(t.dr / (A.dr || 1))} avg), ${oneDay ? indianInt(t.u) : perDay(t.du)} units${pd}.`); }
  if (an.windows.length < 3) lines.push('', `Only ${an.windows.length} non-overlapping ${kw}${an.windows.length === 1 ? '' : 's'} fit in this period.`);
  if (an.context?.length) lines.push('', `Longer stretches: ${an.context.map(c => `best ${c.len} days ${dates(c)}: ${perDay(c.du)} units / day · ${formatRupees(c.dr)} / day (${xs(c.x)})`).join('; ')}.`);
  const dTop = o.drivers?.top || [], dOther = o.drivers?.other || [];
  if (dTop.length || dOther.length) {
    const nTop = worst ? 'weakest' : spec.mode === 'day' ? 'peak day' : 'best';
    const nOther = worst ? 'strongest' : 'weakest';
    lines.push('', ...dTop.map(d => `Likely driver (${nTop}): ${d.t}`), ...dOther.map(d => `Likely driver (${nOther}): ${d.t}`));
  }
  if (an.windows.some(w => w.flagged) || an.other?.flagged) notes.push(`⚠️ marks a ${spec.mode === 'month' ? 'month' : spec.mode === 'week' ? 'week' : 'window'} with days not fully posted yet: it may still rise.`);
  if ([...notes, ...flagNotes.long].length) lines.push('', ...notes, ...flagNotes.long);
  lines.push('', defs.replace('Windows are consecutive calendar days', spec.mode === 'week' ? 'Weeks are Mon–Sun inside the period' : spec.mode === 'month' ? 'Months are calendar months with at least 20 days inside the period' : 'Windows are consecutive calendar days'), '', `Source: ${src}.`);
  // WhatsApp short form
  wa.push(`*${what} · ${where} · ${worst ? 'weakest' : spec.mode === 'day' ? 'peak' : 'best'} ${spec.mode === 'day' ? 'days' : spec.mode === 'window' ? `${spec.n}-day windows` : `${spec.mode}s`} · ${shortRange(lookback.start, lookback.end)}*`);
  const waRate = w => (oneDay ? `${indianInt(w.u)} units · ${formatRupees(w.r)}` : `${perDay(w.du)} units/day · ${formatRupees(w.dr)}/day`);
  an.windows.forEach((w, i) => wa.push(`${i + 1}. ${label(w, spec.mode)}: *${waRate(w)}* (${xs(w.x)})${flagMark(w)}`));
  if (an.other) wa.push(`${worst ? 'Strongest' : 'Weakest'}: ${label(an.other, spec.mode)}: ${waRate(an.other)} (${xs(an.other.x)})${flagMark(an.other)}`);
  if (an.context?.length) wa.push(an.context.map(c => `Best ${c.len} days: ${dates(c)} (${perDay(c.du)}/day, ${xs(c.x)})`).join(' · '));
  if (an.altTop) wa.push(spec.by === 'rev' ? `By units: ${label(an.altTop, spec.mode)}${flagMark(an.altTop)} (${oneDay ? `${indianInt(an.altTop.u)} units` : `${perDay(an.altTop.du)}/day`})` : `By ₹: ${label(an.altTop, spec.mode)}${flagMark(an.altTop)} (${formatRupees(oneDay ? an.altTop.r : an.altTop.dr)}${oneDay ? '' : '/day'})`);
  wa.push(`Avg: ${perDay(A.du)} units/day · ${formatRupees(A.dr)}/day`);
  const dWa = [...(dTop.length ? [`Why (${worst ? 'weakest' : spec.mode === 'day' ? 'peak' : 'best'}): ${dTop.map(d => d.s).join('; ')}`] : []), ...(dOther.length ? [`Why (${worst ? 'strongest' : 'weakest'}): ${dOther.map(d => d.s).join('; ')}`] : [])];
  wa.push(...dWa, ...flagNotes.short, ...(o.left?.length ? [leftNote(o.left, true)] : []), `Source: Sales · to ${short(lookback.end)}`);
  return { text: lines.join('\n'), waText: wa.join('\n'), value: first.du };
}

function flagText(flags, lookback) {
  const long = [], brief = [];
  const byScope = new Map();
  for (const [d, xsList] of flags || []) for (const x of xsList) { if (d < lookback.start || d > lookback.end) continue; const a = byScope.get(x.scope) || []; a.push({ d, ...x }); byScope.set(x.scope, a); }
  for (const [sc, list] of byScope) {
    list.sort((a, b) => a.d.localeCompare(b.d));
    const late = list.every(x => x.late);
    const ds = list.map(x => short(x.d)).join(', ');
    long.push(late ? `${channelLabel(sc)} posts the latest 2–3 days late (${ds}): those days may still rise.` : `⚠️ ${channelLabel(sc)}: ${ds} ${list.length === 1 ? 'is' : 'are'} not fully posted yet, so ${list.length === 1 ? 'it reads' : 'they read'} low for now.`);
    brief.push(late ? `${channelLabel(sc)} posts latest days late` : `⚠️ ${channelLabel(sc)} ${ds} not fully posted`);
  }
  return { long, short: brief.slice(0, 2) };
}

// ── the lane ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// deps: { match(), access(scope), run(sql) → rows, grid(), today, status?, ads() → { start, end, rows } | null (only called with
// Ads access), mayAds, mayStock }
const memo = new Map();
export function _clearProductWindowsMemo() { memo.clear(); }
async function cached(key, fn) {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < 30 * 60e3) return hit.v;
  const v = await fn();
  memo.set(key, { v, at: Date.now() });
  if (memo.size > 50) memo.delete(memo.keys().next().value);
  return v;
}
export async function productWindowsAnswer(intent, question, deps) {
  const spec = wantsProductWindows(intent, question);
  if (!spec) return null;
  const match = await deps.match();
  if (!match || match.none?.length) return null;
  const items = itemsFrom(match, intent);
  if (!items.length) return null;
  const lb = lookbackFor(intent, deps.today);
  if (lb.error) return { text: 'There is no complete day in that period yet: today is still posting. Ask over the last 90 or 180 days instead.', meta: { kind: 'no_day' } };
  const sc = salesScope(spec, deps.access);
  if (sc.denied) return sc.denied;
  const sql = windowsSql({ start: lb.start, end: lb.end, items, dataChannels: sc.dataChannels, subChannels: sc.sub?.subs || null });
  const rows = await cached(JSON.stringify(['w', sql.params, deps.today]), async () => {
    const done = deps.status?.('Reading product sales by day');
    try { return await deps.run(sql); } finally { done?.(); }
  });
  const series = seriesOf(rows, { start: lb.start, end: lb.end, keepScope: sc.keepScope });
  const grid = deps.grid?.() || null;
  const scopes = [...series.scopes];
  const flags = flaggedDays({ grid, today: deps.today, end: lb.end, scopes });
  const an = analyseWindows(series, spec, { flags });
  const where = sc.subLabel || (sc.scopeIds.length ? sc.scopeIds.map(channelLabel).join(' + ') : 'all channels');
  const drivers = { top: [], other: [] };
  const sources = [];
  if (!an.empty && !an.tooShort && !an.trend?.few) {
    // SKU shares (for stock), ads (Ads access) and stock (Inventory access) only when needed
    const tot = [...series.skuUnits.values()].reduce((a, x) => a + x.units, 0) || 1;
    const skuShare = new Map([...series.skuUnits].sort((a, b) => b[1].units - a[1].units).slice(0, 20).map(([k, x]) => [k, x.units / tot]));
    let ads = null, stock = null;
    if (deps.mayAds && deps.ads) { try { ads = await deps.ads(); } catch { ads = null; } }
    const lowW = spec.mode === 'trend' ? an.trend.low : spec.dir === 'worst' ? an.windows[0] : an.other;
    if (deps.mayStock && lowW && skuShare.size && lowW.end >= STOCK_START) {
      const s0 = lb.start > STOCK_START ? lb.start : STOCK_START;
      try {
        const srows = await cached(JSON.stringify(['s', s0, lb.end, [...skuShare.keys()]]), () => deps.run(stockSql({ start: s0, end: lb.end, skus: [...skuShare.keys()] })));
        stock = new Map();
        for (const r of srows || []) { const m = stock.get(r.d) || new Map(); m.set(r.master_sku, (m.get(r.master_sku) || 0) + num(r.rtd)); stock.set(r.d, m); }
      } catch { stock = null; }
    }
    const adSubs = new Set(), adCats = new Set();
    for (const m of match.mentions || []) for (const x of m.matches || []) if (x.sub) adSubs.add(x.sub);
    for (const i of items) { if (i.kind === 'sub') adSubs.add(i.label); if (i.kind === 'cat') adCats.add(i.label); }
    const adScopes = sc.asked.length ? new Set(sc.asked) : sc.left.length ? new Set(scopes) : null;
    const env = { series, avg: an.avg, grid, ads, stock, adSubs, adCats, adScopes, skuShare };
    const hi = spec.mode === 'trend' ? an.trend.peak : spec.dir === 'worst' ? an.other : an.windows[0];
    const lo = lowW;
    const topW = spec.dir === 'worst' && spec.mode !== 'trend' ? lo : hi, otherW = spec.dir === 'worst' && spec.mode !== 'trend' ? hi : lo;
    if (topW) drivers.top = driversFor(topW, topW === hi ? 'high' : 'low', env);
    if (otherW) drivers.other = driversFor(otherW, otherW === hi ? 'high' : 'low', env);
    const used = [...drivers.top, ...drivers.other].map(d => d.k);
    if (used.includes('ads')) sources.push('ad spend: Ads page');
    if (used.includes('stock')) sources.push('stock: Inventory history');
  }
  const out = buildWindows({ spec, items, where, lookback: lb, an, drivers, flags, left: sc.left, sources });
  return { ...out, meta: { kind: out.empty ? 'empty' : `window_${spec.mode}`, items: items.length, channels: sc.asked.length || 'all', rows: rows.length } };
}
