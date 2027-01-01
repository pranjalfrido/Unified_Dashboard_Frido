// Analyst mode, safe series tools (phase 2, 31 Dec 2026). Every series the analyst (or the agent's `series` tool) can read goes
// through getSeries(), which
//   1. checks the person's tab access for that series BEFORE any read (the same checks the pages / lanes use):
//        sales → Sales (per channel) · ads → Ads · pnl → P&L · returns → Sales (Return Analysis) · logistics → Logistics
//        stock → Inventory · customers / tickets → Customer Intelligence / Customer Support
//   2. caps the date span (sales ≤ 400 days) and the rows (≤ 20,000),
//   3. caches results for 1 hour keyed by the person's ACCESS SET (never by the question alone), so a series built for a
//      wider access set is never served to a narrower one.
// Providers are injected (deps.providers[id](args) → rows); a series without a provider is "not connected" and the analyst
// declines honestly (the agent then answers as today). Pure apart from the providers it calls.
import { AREAS } from '../permGate.js';
import { checkSalesChannel, checkEndpoint, mayReadAds, checkOos } from '../pageAccess.js';

export const SERIES_TTL_MS = 60 * 60 * 1000;
export const ROW_CAP = 20000;

// id → { area (permGate AREAS key, for the refusal label), label, maxDays, ok(user, args) }
export const SERIES = {
  sales: { area: 'sales', label: 'Sales', maxDays: 400, ok: (u, a) => (a.scopes?.length ? a.scopes : ['all']).every(s => checkSalesChannel(u, s).ok), what: 'daily units / ₹ by channel and product' },
  ads: { area: 'ads', label: AREAS.ads.label, maxDays: 120, ok: u => mayReadAds(u), what: 'daily ad spend by platform and category' },
  pnl: { area: 'pnl', label: AREAS.pnl.label, maxDays: 400, ok: u => checkEndpoint(u, 'pnl-data').ok, what: 'monthly P&L lines by channel' },
  returns: { area: 'sales', label: 'Sales → Return Analysis', maxDays: 400, ok: u => checkEndpoint(u, 'return-analysis').ok, what: 'returns by reason and channel' },
  logistics: { area: 'logistics', label: AREAS.logistics.label, maxDays: 120, ok: u => checkEndpoint(u, 'logistics').ok, what: 'shipments per courier per day (RTO, NDR, delivery days)' },
  stock: { area: 'inventory', label: AREAS.inventory.label, maxDays: 400, ok: u => checkEndpoint(u, 'inv-data-7d').ok || checkOos(u).ok, what: 'ready stock per SKU per day (since 20 Oct 2026)' },
  customers: { area: 'customers', label: AREAS.customers.label, maxDays: 400, ok: u => checkEndpoint(u, 'customer').ok, what: 'new / repeat customers, CAC' },
  tickets: { area: 'customers', label: 'Customer Intelligence or Customer Support', maxDays: 400, ok: u => checkEndpoint(u, 'customer-support').ok || checkEndpoint(u, 'customer').ok, what: 'support tickets by day and reason' },
};

const isFull = u => !u || u.access === undefined || !!u.access?.isAdmin;
// the access set as a cache key: admins / MCP share one key; everyone else by their sorted tab keys (+ hidden-page keys)
export function accessKey(user) {
  if (isFull(user)) return 'full';
  const a = user.access || {};
  return ['t', ...(a.tabs || []).slice().sort(), 'h', ...(a.hidden || []).slice().sort()].join('|');
}
export const maySeries = (user, id, args = {}) => !!SERIES[id] && (isFull(user) || SERIES[id].ok(user, args));
export const allowedSeries = (user, args = {}) => Object.keys(SERIES).filter(id => maySeries(user, id, args));

const cache = new Map();
export function _clearSeriesCache() { cache.clear(); }
export const _seriesCacheKeys = () => [...cache.keys()];

const DAY = 86400000;
const span = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY) + 1;

// → { ok: true, rows, id, source, cached } | { ok: false, refused: { area, label } } | { ok: false, missing: 'not connected' | reason }
export async function getSeries(id, args = {}, { user, providers = {}, now = Date.now() } = {}) {
  const s = SERIES[id];
  if (!s) return { ok: false, missing: `unknown series ${id}` };
  if (!maySeries(user, id, args)) return { ok: false, refused: { area: s.area, label: s.label } };
  if (args.start && args.end && span(args.start, args.end) > s.maxDays) return { ok: false, missing: `longer than ${s.maxDays} days` };
  const fn = providers[id];
  if (typeof fn !== 'function') return { ok: false, missing: 'not connected' };
  const key = `${accessKey(user)}::${id}::${JSON.stringify(args)}`;
  const hit = cache.get(key);
  if (hit && now - hit.at < SERIES_TTL_MS) return { ok: true, rows: hit.rows, id, source: hit.source, cached: true, ...(hit.denied ? { denied: hit.denied } : {}) };
  let got;
  try { got = await fn(args); } catch (e) { return { ok: false, missing: `read failed: ${String(e?.message || e).slice(0, 80)}` }; }
  const rows = (Array.isArray(got) ? got : got?.rows || []).slice(0, ROW_CAP);
  const source = got?.source || s.label;
  // denied: parts of the series this person's tabs exclude (e.g. P&L channel tabs they can't open), never read
  const denied = Array.isArray(got?.denied) && got.denied.length ? got.denied : null;
  // partial: { loaded, wanted } when the provider stopped at its time budget (P&L months still loading) — never cached, so the
  // next ask reads the months that finished loading in the background
  const partial = got?.partial && got.partial.loaded < got.partial.wanted ? { loaded: got.partial.loaded, wanted: got.partial.wanted } : null;
  if (!partial) {
    cache.set(key, { at: now, rows, source, denied });
    if (cache.size > 200) cache.delete(cache.keys().next().value);
  }
  return { ok: true, rows, id, source, cached: false, ...(denied ? { denied } : {}), ...(partial ? { partial } : {}) };
}

// one line naming the tab that would add more ("Ads access would show if ad spend changed")
export const MORE = {
  ads: 'Ads access would show if ad spend changed',
  stock: 'Inventory access would show if stock-outs played a part',
  pnl: 'P&L access would show the margin side',
  logistics: 'Logistics access would show if delivery or RTO changed',
  customers: 'Customer Intelligence access would show new vs repeat buyers',
};
