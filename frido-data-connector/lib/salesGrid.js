// Daily sales grid (23 Dec 2026, canary 00154 preview): one small table of date × channel × sub-channel with gross (incl. and
// ex GST), orders and units, from 1 Apr 2024 to yesterday, built from the Sales page's own base query (lib/salesGridSql.js =
// api/_bq.js buildQuery). Any sales total for any range — a day, a week, a quarter, FY26, YTD — is a sum of its days, in
// under a millisecond, so long ranges never fetch /api/bq (a full-year /api/bq payload is 500 MB+ and crashed the service:
// "D2C gross revenue FY26" → 503 after 51 s).
//
// Parity (checked 23 Dec 2026 against the committed pnl-data files): every channel matches the Sales page to the rupee for a
// closed month (Nov 2026: all channels ₹57.78 Cr, 4,57,162 units = totalRev / totalQty exactly), with one rule from the page:
// Amazon Vendor Central rows with Order_Status 'Return' are left out of gross (the page's Amazon = SC gross + VC ordered
// revenue). Orders are summed per day (an order is counted on its order date; the page's distinct count over the whole range
// can be ~0.2% lower). Flipkart and Myntra post their latest days late; the page adds an estimate for those days, this does not.
//
// Built once on start-up and every GRID_TTL_H hours (≈8 s, ≈1 GB read, fixed read-only SQL, 3 GB cap); ~13 k rows in memory.
import { SALES_BASE_SQL } from './salesGridSql.js';

export const GRID_START = '2024-04-01';
export const GRID_TTL_H = 3;
export const GRID_MAX_BYTES = '3000000000';
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function gridSql(start, end) {
  if (!ISO.test(start) || !ISO.test(end)) throw new Error('gridSql: dates must be YYYY-MM-DD');
  const base = SALES_BASE_SQL.replaceAll('__START__', start).replaceAll('__END__', end);
  return `WITH q AS (${base}) SELECT CAST(OrderDate AS STRING) AS date, Channel, SubChannel, ROUND(SUM(SellingPrice_Inc_GST),2) AS rev, ROUND(SUM(SellingPrice_Exc_GST),2) AS exc_rev, COUNT(DISTINCT OrderId) AS orders, SUM(ItemQty) AS units, SUM(CASE WHEN UPPER(COALESCE(MasterSKU,'')) NOT LIKE '%COUP%' AND UPPER(COALESCE(MasterSKU,'')) NOT LIKE '%DFA%' THEN ItemQty ELSE 0 END) AS asp_units FROM q WHERE NOT (SubChannel = 'Amazon Vendor Central' AND Order_Status = 'Return') GROUP BY 1,2,3`;
}

// Channel / sub-channel of a row → the fast lane's scope id (lib/snapshot.js CHANNEL_LABEL). Unknown channels count in 'all' only.
// (lib/channels.js: one channel list; an unknown channel gets its own id and still counts in 'all')
import { scopeOfDataKey } from './channels.js';
export function scopeOfRow(channel, subChannel) {
  if (channel === 'Shopify' && /international/i.test(subChannel || '')) return 'international';
  return scopeOfDataKey(channel);
}
export const LATE_POSTING = new Set(['flipkart', 'myntra']);

// rows from BigQuery → compact grid
export function buildGrid(rows, { builtAt = new Date().toISOString(), start = GRID_START, end = null } = {}) {
  const days = new Map();   // date -> Map(scope -> [rev, exc, orders, units])
  let last = null, first = null;
  for (const r of rows || []) {
    const d = String(r.date || '').slice(0, 10);
    if (!ISO.test(d)) continue;
    const s = scopeOfRow(r.Channel, r.SubChannel);
    let m = days.get(d); if (!m) { m = new Map(); days.set(d, m); }
    // x[4] = ASP units (coupon / free-gift COUP / DFA SKUs left out, the Sales page's asp_qty); absent on rows built before 1 Jan 2027
    const x = m.get(s) || [0, 0, 0, 0];
    x[0] += Number(r.rev) || 0; x[1] += Number(r.exc_rev) || 0; x[2] += Number(r.orders) || 0; x[3] += Number(r.units) || 0;
    if (r.asp_units == null) x.noAsp = true; else x[4] = (x[4] || 0) + (Number(r.asp_units) || 0);
    m.set(s, x);
    if (!last || d > last) last = d;
    if (!first || d < first) first = d;
  }
  return { builtAt, start, end: end || last, first, last, days };
}

// Sum of [start, end] for a scope ('all' = every channel). Days outside the grid are reported, never guessed.
export function sumRange(grid, scope, start, end) {
  const out = { rev: 0, exc: 0, orders: 0, units: 0, aspUnits: 0, aspKnown: true, daysWithData: 0, start, end, coveredStart: null, coveredEnd: null };
  if (!grid?.days) return out;
  const lo = start < grid.start ? grid.start : start;
  const hi = end > grid.end ? grid.end : end;
  if (lo > hi) return out;
  out.coveredStart = lo; out.coveredEnd = hi;
  for (const [d, m] of grid.days) {
    if (d < lo || d > hi) continue;
    let any = false;
    for (const [s, x] of m) {
      if (scope !== 'all' && s !== scope) continue;
      out.rev += x[0]; out.exc += x[1]; out.orders += x[2]; out.units += x[3]; any = true;
      if (x.length > 4 && !x.noAsp) out.aspUnits += x[4]; else out.aspKnown = false;
    }
    if (any) out.daysWithData++;
  }
  return out;
}

// Per-scope totals of a range (the "by channel" table, and the long-range answer the agent gets instead of /api/bq).
export function byScope(grid, start, end) {
  const acc = new Map();
  if (!grid?.days) return [];
  for (const [d, m] of grid.days) {
    if (d < start || d > end) continue;
    for (const [s, x] of m) { const a = acc.get(s) || [0, 0, 0, 0]; for (let i = 0; i < 4; i++) a[i] += x[i]; acc.set(s, a); }
  }
  return [...acc.entries()].sort((a, b) => b[1][0] - a[1][0]);
}

// The BigQuery runner, set once by the server (lib/fastPath.js configureSalesGrid). Tests never set it: no live query.
let runner = null;
export const setGridRunner = fn => { runner = fn || null; };
export const gridRunner = () => runner;

// ── live store (server) ──────────────────────────────────────────────────────────────────────────────────────────────
let state = { grid: null, loading: null, error: null, at: 0 };
export function _setGridForTest(grid) { state = { grid, loading: null, error: null, at: grid ? Date.now() : 0 }; }
export const gridStatus = () => ({ ready: !!state.grid, builtAt: state.grid?.builtAt || null, end: state.grid?.end || null, loading: !!state.loading, error: state.error });

// runQuery(sql) → rows. yesterday = IST yesterday (YYYY-MM-DD). Never throws; keeps the last good grid on failure.
export function refreshGrid({ runQuery, yesterday, now = Date.now() } = {}) {
  if (state.loading) return state.loading;
  if (state.grid && now - state.at < GRID_TTL_H * 3600e3 && state.grid.end >= yesterday) return Promise.resolve(state.grid);
  if (!runQuery || !ISO.test(yesterday || '')) return Promise.resolve(state.grid);
  if (state.error && now - (state.errAt || 0) < 5 * 60e3) return Promise.resolve(state.grid);   // failed < 5 min ago: no retry storm
  const t0 = Date.now();
  state.loading = (async () => {
    try {
      const rows = await runQuery(gridSql(GRID_START, yesterday));
      const g = buildGrid(rows, { end: yesterday });
      state = { grid: g, loading: null, error: null, at: Date.now() };
      console.log(JSON.stringify({ target: 'sales_grid', ok: true, rows: rows.length, days: g.days.size, ms: Date.now() - t0 }));
      return g;
    } catch (e) {
      state = { ...state, loading: null, error: String(e?.message || e).slice(0, 120), errAt: Date.now() };
      console.error(JSON.stringify({ target: 'sales_grid', ok: false, error: state.error, ms: Date.now() - t0 }));
      return state.grid;
    }
  })();
  return state.loading;
}

// The grid, waiting at most waitMs for a load in progress (the hard time budget). null when not ready in time.
export async function getGrid({ runQuery, yesterday, waitMs = 6000 } = {}) {
  const p = refreshGrid({ runQuery, yesterday });
  if (state.grid && (!state.loading || state.grid.end >= yesterday)) return state.grid;
  let timer;
  const r = await Promise.race([p, new Promise(res => { timer = setTimeout(() => res(null), waitMs); })]);
  clearTimeout(timer);
  return r || state.grid || null;
}
export const currentGrid = () => state.grid;
