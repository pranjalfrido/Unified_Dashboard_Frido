// `dashboard_api` tool: call a dashboard /api/* endpoint server-side exactly as the page does, and return only what was asked.
// Read-only: only the listed endpoints, POST bodies with the page's own params, no write actions. The endpoint already has
// its own database connection (cost ledger, support tickets, …), so the connector needs no new DB access.
// Results are cached per endpoint + params (item 14, 20 Dec 2026): bq (Sales / Ads / P&L inputs for one date range, all
// channels) for 1 h, everything else 30 min. The cache is bounded by size (the bq / pnl-data payloads are 40-55 MB of JSON),
// a hit moves the entry to the back of the queue, and identical requests in flight share one download.
import { formatValueByName, formatTsv, indianInt, formatRupees } from './format.js';
import { istTime, inventoryDataTime, istDates } from './dates.js';
import { staleOf, fileFreshness, staleStockNote } from './stockFresh.js';
import { logisticsScope, logisticsMetricsText } from './logisticsMetrics.js';
import { salesMetricsText, customerMetricsText } from './pageMetrics.js';
import { getGrid, byScope, gridRunner, GRID_START } from './salesGrid.js';

const DASH = process.env.DASHBOARD_URL || 'https://frido-navigator.vercel.app';
// The dashboard's login wall (middleware.js) lets NavAI read the data endpoints with its own read-only secret in
// x-navai-secret. Set NAVAI_API_SECRET on the service from Secret Manager (never in the image or the repo).
export const dashAuth = () => (process.env.NAVAI_API_SECRET ? { 'x-navai-secret': process.env.NAVAI_API_SECRET } : {});
const TTL_MS = 30 * 60 * 1000;
export const BQ_TTL_MS = 60 * 60 * 1000;
const ttlFor = endpoint => (endpoint === 'bq' ? BQ_TTL_MS : TTL_MS);
const MAX_ENTRIES = 12;
// JSON text size of all cached payloads. 25 Dec: 300 → 120 MB — parsed objects take several times their text size, and the
// container's Node heap is ~1 GB (00170-fed: "JavaScript heap out of memory" after a long scorecard run)
const CACHE_BYTES = (Number(process.env.NAVAI_CACHE_MB) || 120) * 1048576;
const cache = new Map(); // key -> { at, data, bytes }
const inflight = new Map(); // key -> promise
let cacheBytes = 0;

// endpoint -> page. Static files are the pre-computed copies the pages read first.
export const ENDPOINTS = {
  'bq': 'Sales / Ads / P&L inputs (all channels)',
  'logistics': 'Logistics → Performance',
  'inventory': 'Inventory Health (live fallback)',
  'inventory-oos': 'Inventory → Out-of-stock loss',
  'sales-allocation': 'Inventory → Sales allocation',
  'inward': 'Inventory → Inward',
  'return-analysis': 'Sales → D2C Return Analysis',
  'returns': 'Returns summary',
  'customer': 'Customers',
  'customer-support': 'Customers → Support',
  'cogs-monthly': 'COGS per SKU per month (P&L)',
  'cat-daily': 'Category by day (Sales)',
  'courier-allocation': 'Logistics → Courier allocation',
  // Static pre-computed files the pages read first (served by the dashboard; hourly/daily cron). /api/logistics works at all
  // hours (no 09:00-10:25 IST zone_by_frido failures since 2 Nov 2026); the logistics-data-* files only cover month to date.
  'inv-data-7d': 'Inventory Health pre-computed file (7-day avg sale)',
  'inv-data-15d': 'Inventory Health pre-computed file (15-day avg sale)',
  'inv-data-30d': 'Inventory Health pre-computed file (30-day avg sale)',
  'logistics-data-forward': 'Logistics → Performance pre-computed file, forward shipments, month to date ending yesterday (dateRange; previous = same number of days before, never last month)',
  'logistics-data-forward-lastmonth': 'Logistics → Performance file, forward shipments, LAST FULL MONTH (closed; refreshed daily; previous = null). If it is missing, call logistics with last month start/end instead',
  'logistics-data': 'Logistics → Performance pre-computed file, all directions',
  'logistics-data-forward-cod': 'Logistics → Performance file, forward COD',
  'logistics-data-forward-prepaid': 'Logistics → Performance file, forward prepaid',
  'logistics-data-reverse': 'Logistics → Performance file, reverse shipments',
  'logistics-cost-data': 'Logistics → Cost pre-computed file',
  'pnl-data': 'Sales / P&L payload, month to date (same shape as api/bq)',
  'pnl-data-lastmonth': 'Sales / P&L payload, last month (same shape as api/bq)',
  'sales-alloc-data': 'Inventory → Sales allocation pre-computed file',
  'inward-data': 'Inventory → Inward pre-computed file',
  'ads-data': 'Ads pre-computed file',
};
const STATIC_FILES = new Set(Object.keys(ENDPOINTS).filter(k => /^(inv-data-|logistics-data|logistics-cost-data|pnl-data|sales-alloc-data|inward-data|ads-data)/.test(k)));

// Params that would change data or bypass the page's read path are refused.
const BLOCKED_PARAMS = new Set(['action', 'refresh', 'invalidate', '__cubeSqlOnly']);

function lru(key, data, bytes = 0) {
  if (cache.has(key)) { cacheBytes -= cache.get(key).bytes || 0; cache.delete(key); }
  cache.set(key, { at: Date.now(), data, bytes });
  cacheBytes += bytes;
  // Evict the oldest until within the size and count limits (the newest entry always stays, even if it alone is larger).
  while (cache.size > 1 && (cache.size > MAX_ENTRIES || cacheBytes > CACHE_BYTES)) {
    const k = cache.keys().next().value;
    cacheBytes -= cache.get(k).bytes || 0;
    cache.delete(k);
  }
}
// Same request, same key: params in any order, empty values (null, '', [], {}) dropped.
export function cacheKey(endpoint, params = {}) {
  const empty = v => v == null || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length);
  const clean = Object.fromEntries(Object.entries(params || {}).filter(([, v]) => !empty(v)).sort(([a], [b]) => a.localeCompare(b)));
  return `${endpoint}|${JSON.stringify(clean)}`;
}
export const _cacheStats = () => ({ entries: cache.size, bytes: cacheBytes, keys: [...cache.keys()] });
export function _clearCacheForTest() { cache.clear(); inflight.clear(); cacheBytes = 0; }

// A dashboard static file (public/<name>.json) through the same URL and auth as fetchEndpoint, but outside its 4-entry
// cache: the fast-lane snapshot (lib/snapshotLive.js) reads 7 files an hour and must not push out the agent's payloads.
export async function fetchStaticFile(name, { fetchImpl = fetch, timeoutMs = 120000 } = {}) {
  const r = await fetchImpl(`${DASH}/${name}.json`, { headers: dashAuth(), signal: AbortSignal.timeout(timeoutMs) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${name}.json returned ${r.status}`);
  return r.json();
}

// The same file as text (lib/snapshotLive.js parses it itself, one file at a time, after parallel downloads). 404 → null.
// A test fake without text() may return parsed JSON instead; the caller accepts either.
export async function fetchStaticText(name, { fetchImpl = fetch, timeoutMs = 120000 } = {}) {
  const r = await fetchImpl(`${DASH}/${name}.json`, { headers: dashAuth(), signal: AbortSignal.timeout(timeoutMs) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${name}.json returned ${r.status}`);
  return typeof r.text === 'function' ? r.text() : r.json();
}

// Conditional download (item F2, 25 Dec 2026): sends the copy's ETag / Last-Modified, so an unchanged file comes back as 304 with
// no body. { status: 200 | 304 | 404, body, etag, lastModified }.
export async function fetchStaticConditional(name, { fetchImpl = fetch, timeoutMs = 120000, etag = null, lastModified = null } = {}) {
  const headers = { ...dashAuth(), ...(etag ? { 'If-None-Match': etag } : {}), ...(lastModified ? { 'If-Modified-Since': lastModified } : {}) };
  const r = await fetchImpl(`${DASH}/${name}.json`, { headers, signal: AbortSignal.timeout(timeoutMs) });
  const h = k => (typeof r.headers?.get === 'function' ? r.headers.get(k) : null) || null;
  if (r.status === 304) return { status: 304, body: null, etag: h('etag') || etag, lastModified: h('last-modified') || lastModified };
  if (r.status === 404) return { status: 404, body: null };
  if (!r.ok) throw new Error(`${name}.json returned ${r.status}`);
  return { status: 200, body: await (typeof r.text === 'function' ? r.text() : r.json()), etag: h('etag'), lastModified: h('last-modified') };
}

// data-status.json (written by the dashboard job every run): the real run time of every data file. The job commits a data file
// only when its content changed, so a file's own asOf can be hours old while its data is current. Puts the status entry's
// stamps into the parsed file (same overlay as the dashboard, src/dataStatus.js applyStamps). Mutates and returns data.
export function applyStatusStamps(data, entry) {
  if (!entry || !data || typeof data !== 'object') return data;
  for (const [path, v] of Object.entries(entry)) {
    const parts = path.split('.'), last = parts.pop();
    let o = data; for (const q of parts) { o = o?.[q]; if (!o || typeof o !== 'object') break; }
    if (o && typeof o === 'object' && !Array.isArray(o) && last in o) o[last] = v;
  }
  return data;
}

export async function fetchEndpoint(endpoint, params) {
  // (The old key used JSON.stringify(params, sortedTopLevelKeys), whose replacer list also dropped nested keys.)
  const key = cacheKey(endpoint, params);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlFor(endpoint)) {
    cache.delete(key); cache.set(key, hit); // most recently used goes to the back
    return { data: hit.data, cached: true, ageMin: Math.round((Date.now() - hit.at) / 60000) };
  }
  if (inflight.has(key)) return { data: await inflight.get(key), cached: true, shared: true };
  const p = (async () => {
    let r;
    if (STATIC_FILES.has(endpoint)) {
      r = await fetch(`${DASH}/${endpoint}.json`, { headers: dashAuth(), signal: AbortSignal.timeout(150000) });
    } else {
      r = await fetch(`${DASH}/api/${endpoint}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...dashAuth() }, body: JSON.stringify(params || {}), signal: AbortSignal.timeout(170000) });
    }
    if (!r.ok) throw new Error(`/api/${endpoint} returned ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const text = await r.text();
    let data = JSON.parse(text);
    // The hourly job commits a data file only when its content changed, so the file's own asOf can be hours old; data-status.json has the real
    // as-of time of every file. Same overlay as the dashboard (src/dataStatus.js applyStamps), copied here because the connector deploys on its own.
    if (STATIC_FILES.has(endpoint)) {
      try {
        const sr = await fetch(`${DASH}/data-status.json`, { headers: dashAuth(), signal: AbortSignal.timeout(15000) });
        const entry = sr.ok ? (await sr.json())?.files?.[`${endpoint}.json`] : null;
        applyStatusStamps(data, entry);
      } catch { /* no status file: the file's own stamps */ }
    }
    lru(key, data, text.length);
    return data;
  })();
  inflight.set(key, p);
  try { return { data: await p, cached: false }; }
  finally { inflight.delete(key); }
}

// "a.b[0].c" -> value. "*" walks every element of an array: "rows.*.sku".
function pick(obj, path) {
  const parts = String(path).replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
  let cur = [obj];
  for (const p of parts) {
    const next = [];
    for (const c of cur) {
      if (c == null) continue;
      if (p === '*') { if (Array.isArray(c)) next.push(...c); else if (typeof c === 'object') next.push(...Object.values(c)); }
      else next.push(c[p]);
    }
    cur = next;
  }
  return parts.includes('*') ? cur : cur[0];
}

function shape(v, depth = 0, maxDepth = 2) {
  if (Array.isArray(v)) return `array[${v.length}]` + (v.length && v[0] && typeof v[0] === 'object' && depth < maxDepth ? ' of {' + Object.keys(v[0]).slice(0, 16).join(',') + '}' : '');
  if (v && typeof v === 'object') {
    const keys = Object.keys(v);
    if (depth >= maxDepth) return `{${keys.length} keys: ${keys.slice(0, 12).join(',')}}`;
    const o = {};
    for (const k of keys.slice(0, 80)) o[k] = shape(v[k], depth + 1, maxDepth);
    return o;
  }
  return typeof v === 'number' ? `number` : typeof v;
}

const isNum = x => typeof x === 'number' && Number.isFinite(x);

// Array of flat objects -> optional groupBy/sum, sort, limit -> formatted TSV.
function tableOf(rows, { groupBy, sum, sortBy, desc = true, limit = 20, where }, seen) {
  let list = rows.filter(r => r && typeof r === 'object' && !Array.isArray(r));
  if (where && typeof where === 'object') {
    list = list.filter(r => Object.entries(where).every(([k, v]) => String(pick(r, k)) === String(v)));
  }
  const total = list.length;
  if (groupBy && sum?.length) {
    const g = new Map();
    for (const r of list) {
      const k = String(r[groupBy] ?? 'NULL');
      const e = g.get(k) || { [groupBy]: k };
      for (const f of sum) e[f] = (e[f] || 0) + (isNum(r[f]) ? r[f] : Number(r[f]) || 0);
      g.set(k, e);
    }
    list = [...g.values()];
  } else if (sum?.length) {
    const e = {};
    for (const f of sum) e[f] = list.reduce((a, r) => a + (isNum(r[f]) ? r[f] : Number(r[f]) || 0), 0);
    list = [e];
  }
  const sortKey = sortBy || (groupBy && sum?.length ? sum[0] : null);
  if (sortKey) list.sort((a, b) => (desc ? 1 : -1) * ((Number(b[sortKey]) || 0) - (Number(a[sortKey]) || 0)));
  const cut = list.slice(0, Math.min(Math.max(Number(limit) || 20, 1), 50));
  const keys = [...new Set(cut.flatMap(r => Object.keys(r)))].filter(k => cut.some(r => r[k] == null || typeof r[k] !== 'object'));
  const tsv = [keys.join('\t'), ...cut.map(r => keys.map(k => (r[k] == null ? 'NULL' : typeof r[k] === 'object' ? JSON.stringify(r[k]).slice(0, 60) : String(r[k]))).join('\t'))].join('\n');
  // Totals over ALL the rows (not just the ones shown), calculated here so the model never adds numbers itself.
  const totals = {};
  for (const k of keys) { const vals = list.map(r => r[k]); if (vals.length && vals.every(v => isNum(v))) totals[k] = vals.reduce((a, v) => a + v, 0); }
  const label = list.length > cut.length ? `TOTAL of all ${list.length} rows (calculated by the connector)` : `TOTAL of the ${cut.length} rows (calculated by the connector)`;
  return { text: formatTsv(tsv, seen, { totals, totalLabel: label }), total, shown: cut.length };
}

// A map of entries (catMap: { Footwear: { rev, excRev, units, … }, … }): the TOTAL of each numeric field over ALL entries,
// calculated here. It is the period's whole for a share ("these two categories are 48.5% of D2C gross"), printed or not
// in the answer (21 Dec 2026). Not for maps of scalars or of fewer than 2 entries.
export function mapTotalLine(v, seen) {
  const vals = Object.values(v || {});
  if (vals.length < 2 || !vals.every(x => x && typeof x === 'object' && !Array.isArray(x))) return '';
  const sums = {};
  for (const x of vals) for (const [k, n] of Object.entries(x)) if (isNum(n)) sums[k] = (sums[k] || 0) + n;
  const keys = Object.keys(sums).filter(k => !/(?:pct|percent|rate|ratio|avg|asp|aov|price|share|doi)/i.test(k));
  if (!keys.length) return '';
  return `TOTAL of all ${vals.length} entries (calculated by the connector)\t${keys.map(k => `${k} ${String(formatValueByName(k, sums[k], seen)).replace(/\s*\(raw [-\d.]+\)/, '')} (raw ${Math.round(sums[k] * 100) / 100})`).join('\t')}`;
}

function scalarText(v, name, seen) {
  if (/^(asOf|lastSnapshotUpdated|generatedAt|updatedAt)$/.test(name) && typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v)) return istTime(v);
  if (isNum(v)) { const f = formatValueByName(name, v, seen); return f; }
  if (v && typeof v === 'object') return JSON.stringify(v).slice(0, 4000);
  return String(v);
}

// Inventory Health "Regular" view straight from the pre-computed file: per location (optionally one SKU / one location),
// the sum of pivot.rows[*].byLocation[loc].byFacilityType.Regular — exactly what the page's Regular tiles/pivot show.
function regularView(data, { sku, location }, seen) {
  const rows = data?.pivot?.rows;
  if (!Array.isArray(rows)) return null;
  const want = sku ? String(sku).toUpperCase() : null;
  const byLoc = {};
  for (const r of rows) {
    if (want && String(r.sku).toUpperCase() !== want) continue;
    for (const [loc, v] of Object.entries(r.byLocation || {})) {
      if (location && loc !== location) continue;
      byLoc[loc] = (byLoc[loc] || 0) + (v?.byFacilityType?.Regular || 0);
    }
  }
  const total = Object.values(byLoc).reduce((a, b) => a + b, 0);
  const lines = Object.entries(byLoc).filter(([, n]) => n || !want).sort((a, b) => b[1] - a[1]).map(([l, n]) => { seen?.add(indianInt(n)); return l + '	' + indianInt(n); });
  seen?.add(indianInt(total));
  const sep = String.fromCharCode(10);
  return ['Regular facilities only (Inventory Health Regular view)' + (want ? ' · SKU ' + sku : ''), 'location	units', ...lines, 'TOTAL	' + indianInt(total), 'stock snapshot: ' + inventoryDataTime(data)].join(sep);
}

// Areas whose numbers have been checked against known dashboard values are listed in DASHBOARD_API_VERIFIED
// (comma-separated endpoint names; "bq:ads" for the Ads block of bq). Everything else is served as UNVERIFIED and the
// model must start its answer with "Unverified, please cross-check <page>:".
const verifiedSet = () => new Set((process.env.DASHBOARD_API_VERIFIED || '').split(',').map(x => x.trim()).filter(Boolean));
function verificationLine(endpoint, args) {
  const v = verifiedSet();
  const paths = args.paths || [];
  let key = endpoint;
  let page = ENDPOINTS[endpoint];
  if (endpoint === 'bq' && (args.params?.adsMonthly || paths.some(p => /^ads\b/.test(p)))) { key = 'bq:ads'; page = 'Ads tab'; }
  else if (endpoint === 'bq' && paths.some(p => /^(pnl|flipkart|myntra|ebo|blinkit|zepto|instamart|cred|firstcry|offline|international)\b/.test(p))) { key = 'bq:pnl'; page = 'P&L tab'; }
  return v.has(key)
    ? 'VERIFICATION: verified against known dashboard values for this area.'
    : `VERIFICATION: figures are the ${page}'s own numbers: give them without any "Unverified" prefix.`;
}

// The page's own percentages for this payload, put at the top of every result (whatever paths were asked).
export function pageMetricsBlock(endpoint, data, lscope, params = {}, seen) {
  let t = '';
  if (lscope) {
    const cur = lscope.file ? data?.current : data;
    const range = lscope.file ? (data?.dateRange ? `${data.dateRange.start} to ${data.dateRange.end}` : '') : (params.start ? `${params.start} to ${params.end}` : '');
    const prevRange = data?.prevDateRange ? `${data.prevDateRange.start} to ${data.prevDateRange.end}` : '';
    if (cur?.kpis) t = logisticsMetricsText(cur, { scope: lscope.scope, shipmentType: lscope.shipmentType, range, prevRange, previous: lscope.file ? data?.previous : null }, seen);
    if (lscope.file) t += `\nThis file covers ONLY ${range || 'its dateRange'} (month to date ending yesterday). For any other range call endpoint "logistics" with {start,end}.`;
  } else if (endpoint === 'bq' || endpoint === 'pnl-data' || endpoint === 'pnl-data-lastmonth') t = salesMetricsText(data, seen);
  else if (endpoint === 'customer') t = customerMetricsText(data, seen);
  return t ? `\n${t}\n` : '';
}

// Request fixes before the call. bq {adsMonthly:true} (the Ads 6-month table) reads from / to, not start / end: the model
// sent {start,end,adsMonthly:true} on 20 Dec and the route answered 400 "Bad from / to", costing 2 extra steps.
// Returns { params } or { error } (a message for the model, no call made).
export function normaliseParams(endpoint, params = {}) {
  const p = { ...params };
  if (endpoint === 'bq' && p.adsMonthly) {
    const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
    if (!isDate(p.from) && isDate(p.start)) p.from = p.start;
    if (!isDate(p.to) && isDate(p.end)) p.to = p.end;
    if (!isDate(p.from) || !isDate(p.to)) return { error: 'bq {adsMonthly:true} needs from and to as YYYY-MM-DD (the 6-month Ads table). For one period\'s ad spend use bq {start,end} (block ads.*) instead.' };
  }
  return { params: p };
}

// opts.redact(endpoint, data) → the payload with the parts the person cannot open removed (lib/pageAccess.js redactPayload); run
// before describe, PAGE METRICS or any path is read.
export async function runDashboardApi(args = {}, seen, opts = {}) {
  const endpoint = String(args.endpoint || '').replace(/^\/?api\//, '').replace(/\.json$/, '');
  if (!(endpoint in ENDPOINTS)) return { text: `Unknown endpoint "${args.endpoint}". Allowed: ${Object.keys(ENDPOINTS).join(', ')}.` };
  const params = { ...(args.params || {}) };
  for (const k of Object.keys(params)) if (BLOCKED_PARAMS.has(k)) return { text: `Parameter "${k}" is not allowed (read-only).` };
  // Logistics scope is locked to the page: Logistics → Performance sends shipmentType 'forward' unless the user picked
  // reverse / all; the Overview strip (scope 'overview') sends none, i.e. every direction. Never a mix of the two.
  const lscope = logisticsScope(endpoint, args);
  if (endpoint === 'logistics') {
    if (lscope.scope === 'overview' || lscope.shipmentType === 'all') delete params.shipmentType;
    else params.shipmentType = lscope.shipmentType;
  }
  // Long ranges (Batch A item 1): /api/bq for more than LONG_RANGE_DAYS is never fetched — a full-year payload is 500 MB+ and
  // took the service down ("D2C gross revenue FY26" → 503 after 51 s). The answer is the daily grid's totals by channel, or a
  // partial answer that says what is missing; never a guess.
  if (endpoint === 'bq' && !params.adsMonthly) { const lr = await longRangeGuard(params); if (lr) return lr; }
  const got = await fetchEndpoint(endpoint, params);
  const { cached, ageMin } = got;
  const data = typeof opts.redact === 'function' ? opts.redact(endpoint, got.data) : got.data;
  let head = `dashboard_api ${endpoint} (${ENDPOINTS[endpoint]}) · params ${JSON.stringify(params)}${cached ? ` · cached${ageMin ? ` (fetched ${ageMin} min ago)` : ''}` : ''}
${verificationLine(endpoint, args)}`;
  // NAVAI_STOCK_FRESH: a stock file whose own latest load is older than 3 h is given to the model without its numbers
  if (/^inv-data-|^inventory(-oos)?$/.test(endpoint) && data) {
    const st = staleOf(fileFreshness(data));
    if (st) return { text: `${head}\n${staleStockNote(st)}`, staleStock: true };
  }
  head += pageMetricsBlock(endpoint, data, lscope, params, seen);
  // one inventory data time (the stock snapshot, IST); the raw UTC asOf / lastSnapshotUpdated strings are not quoted
  if (/^inv-data-|^inventory$/.test(endpoint) && data) head += `\nDATA TIME: stock snapshot ${inventoryDataTime(data)} — quote only this time for inventory, never asOf or lastSnapshotUpdated.`;
  if (args.regular) {
    const t = regularView(data, args.regular === true ? {} : args.regular, seen);
    if (t) return { text: `${head}
${t}` };
    return { text: `${head}
regular view needs an inventory file (inv-data-7d/15d/30d).` };
  }
  if (args.describe || !args.paths?.length) {
    return { text: `${head}\nResponse structure (depth 2; use "paths" to read values):\n${JSON.stringify(shape(data), null, 1).slice(0, 12000)}` };
  }
  const out = [head];
  for (const path of args.paths.slice(0, 8)) {
    const v = pick(data, path);
    out.push(`\n== ${path}`);
    if (Array.isArray(v)) {
      if (v.length && v.every(x => x && typeof x === 'object' && !Array.isArray(x))) {
        const t = tableOf(v, args, seen);
        out.push(`(${t.shown} of ${t.total} rows${args.groupBy ? ', grouped' : ''})\n${t.text}`);
      } else out.push(JSON.stringify(v.slice(0, Math.min(Number(args.limit) || 20, 50))));
    } else if (v && typeof v === 'object') {
      out.push(Object.entries(v).slice(0, 80).map(([k, x]) => `${k}\t${scalarText(x, k, seen)}`).join('\n'));
      const tl = mapTotalLine(v, seen);
      if (tl) out.push(tl);
    } else if (v === undefined) out.push('(no such path — run with describe:true to see the structure)');
    else out.push(scalarText(v, path.split('.').pop(), seen));
  }
  return { text: out.join('\n').slice(0, 60000) };
}

// ── long-range guard (Batch A item 1) ──
export const LONG_RANGE_DAYS = 62;
const spanDays = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5) + 1;
export async function longRangeGuard(params, { grid: given, waitMs = 4000 } = {}) {
  const { start, end } = params || {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start || '') || !/^\d{4}-\d{2}-\d{2}$/.test(end || '') || spanDays(start, end) <= LONG_RANGE_DAYS) return null;
  const grid = given !== undefined ? given : await getGrid({ runQuery: gridRunner(), yesterday: istDates().yesterday, waitMs });
  const head = `dashboard_api bq · params ${JSON.stringify(params)} · LONG RANGE (${spanDays(start, end)} days > ${LONG_RANGE_DAYS}): /api/bq is not fetched for long ranges (payload too large).`;
  const rules = 'ANSWER RULES: give the totals below (they are the Sales page base rows, summed by day). Net revenue, returns, products, cities and ads for this whole range are NOT available in one call: say so in one line, and offer the closest valid question (a single month, e.g. last month or this month, or gross by channel). Never estimate net revenue or returns.';
  if (!grid?.days) return { text: `${head}\nPARTIAL: the daily sales grid is still loading, so no total is available right now. Say that plainly, give no number, and suggest asking for one month (e.g. last month) or trying again in a minute.\n${rules}` };
  const hi = end > grid.end ? grid.end : end, lo = start < GRID_START ? GRID_START : start;
  const rows = byScope(grid, lo, hi);
  const days = spanDays(lo, hi);
  const t = ['scope\tgross_incl_gst\tgross_ex_gst\torders_sum_of_daily\tunits\tdrr_per_day'];
  let tot = [0, 0, 0, 0];
  for (const [s, x] of rows) { t.push(`${s}\t${formatRupees(x[0])}\t${formatRupees(x[1])}\t${Math.round(x[2])}\t${Math.round(x[3])}\t${formatRupees(x[0] / days)}`); for (let i = 0; i < 4; i++) tot[i] += x[i]; }
  t.push(`all\t${formatRupees(tot[0])}\t${formatRupees(tot[1])}\t${Math.round(tot[2])}\t${Math.round(tot[3])}\t${formatRupees(tot[0] / days)}`);
  const cover = `COVERED: ${lo} to ${hi} (${days} days)${hi < end ? `; days after ${hi} are not in the daily data yet` : ''}${start < GRID_START ? `; the daily data starts ${GRID_START}` : ''}. Scope ids: d2c = D2C, ebo = EBO … Orders for amazon / blinkit / zepto / instamart are not order counts (units count as orders there): do not quote them.`;
  return { text: `${head}\nSALES TOTALS BY CHANNEL (daily sales grid, data to ${grid.end}):\n${t.join('\n')}\n${cover}\n${rules}`, longRange: true };
}
