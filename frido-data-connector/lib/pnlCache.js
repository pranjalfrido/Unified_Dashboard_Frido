// Cached, pre-warmed P&L for the `pnl` tool (Phase 2 step 2, plan P2.7).
//
// The pnl tool runs the P&L page's own code headlessly (lib/pnlHeadless.js) on the /api/bq payload: 18 s p50 when the
// payload has to be fetched. Two things make the common questions instant:
//  1. Result cache: the page's summary (gross … CM2, KPIs, product margins) per (channel tab, start, end), 1 h for a live
//     result, max 24 entries.
//  2. Pre-warm: the hourly snapshot build already downloads pnl-data (MTD) and pnl-data-lastmonth (last month), the same
//     shape as /api/bq. While each payload is in memory, the summaries for the warm channels (NAVAI_PNL_WARM, default D2C and
//     Amazon) are computed from it and cached until the next build (max 2.5 h), so "full D2C P&L last month" and "D2C vs
//     Amazon CM1" need no payload download and no page render on the user's path. The payload is not kept.
// The P&L logic is not copied here: both paths run the same page bundle. The as-of time of the file is kept and printed.
//
//   pnlCacheGet(tab, start, end)            → { summary, asOf, source, at } | null
//   pnlCachePut(tab, start, end, value)
//   warmFromPayload(name, data, run)        run = ({ tab, start, end, data }) → summary (pnlHeadless.runPnl); never throws
//   warmTabs(env)                           the channels to pre-warm
// Unit-tested in scripts/test-pnl-cache.mjs with a stub run().

const LIVE_MS = 60 * 60 * 1000;
const WARM_MS = 2.5 * 60 * 60 * 1000;
const MAX = 24;
const cache = new Map();   // key -> { summary, asOf, source, at }

const key = (tab, start, end) => `${tab}|${start}|${end}`;

export function pnlCacheGet(tab, start, end, now = Date.now()) {
  const k = key(tab, start, end);
  const hit = cache.get(k);
  if (!hit) return null;
  if (now - hit.at > (hit.source === 'warm' ? WARM_MS : LIVE_MS)) { cache.delete(k); return null; }
  cache.delete(k); cache.set(k, hit);   // most recently used last
  return hit;
}

export function pnlCachePut(tab, start, end, value, now = Date.now()) {
  const k = key(tab, start, end);
  cache.delete(k);
  cache.set(k, { ...value, at: value.at ?? now });
  while (cache.size > MAX) cache.delete(cache.keys().next().value);
}

export function warmTabs(env = process.env) {
  return String(env.NAVAI_PNL_WARM ?? 'shopify,amazon').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
}

export const WARM_FILES = new Set(['pnl-data', 'pnl-data-lastmonth']);

// Called by the snapshot build (lib/snapshotLive.js) with each parsed pnl-data payload. Returns a small report for the build log.
export async function warmFromPayload(name, data, run, { tabs = warmTabs(), timeoutMs = 60000 } = {}) {
  if (!WARM_FILES.has(name) || !data?.mtdStart || !data?.mtdEnd || typeof run !== 'function' || !tabs.length) return null;
  const t0 = Date.now();
  const start = data.mtdStart, end = data.mtdEnd, asOf = data.asOf || data.lastSnapshotUpdated || null;
  const done = [], failed = [];
  for (const tab of tabs) {
    if (Date.now() - t0 > timeoutMs) { failed.push(`${tab}: skipped (time)`); continue; }
    try {
      const summary = await run({ tab, start, end, data });
      if (summary) { pnlCachePut(tab, start, end, { summary, asOf, source: 'warm' }); done.push(tab); }
    } catch (e) {
      failed.push(`${tab}: ${String(e?.message || e).slice(0, 80)}`);
    }
  }
  return { range: `${start}..${end}`, tabs: done, ms: Date.now() - t0, ...(failed.length ? { failed } : {}) };
}

export function _resetPnlCache() { cache.clear(); }
