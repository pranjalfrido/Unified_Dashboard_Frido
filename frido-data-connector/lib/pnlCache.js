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
// whole closed months read by the daily prefetch (lib/analyst/prefetch.js, NAVAI_PREFETCH): kept until the next daily run, and
// never pushed out by ordinary entries while another one can go (the analyst's monthly P&L trend reads them)
export const PREFETCH_MS = 26 * 60 * 60 * 1000;
const MAX = 24;
const MAX_PREFETCH = 12;
const cache = new Map();   // key -> { summary, asOf, source, at }

const key = (tab, start, end) => `${tab}|${start}|${end}`;

export function pnlCacheGet(tab, start, end, now = Date.now()) {
  const k = key(tab, start, end);
  const hit = cache.get(k);
  if (!hit) return null;
  if (now - hit.at > (hit.source === 'warm' ? WARM_MS : hit.source === 'warm-lfl' ? LFL_MS : hit.source === 'prefetch' ? PREFETCH_MS : LIVE_MS)) { cache.delete(k); return null; }
  cache.delete(k); cache.set(k, hit);   // most recently used last
  return hit;
}

export function pnlCachePut(tab, start, end, value, now = Date.now()) {
  const k = key(tab, start, end);
  cache.delete(k);
  cache.set(k, { ...value, at: value.at ?? now });
  const isPre = key0 => cache.get(key0)?.source === 'prefetch';
  while ([...cache.keys()].filter(isPre).length > MAX_PREFETCH) cache.delete([...cache.keys()].find(isPre));
  while (cache.size > MAX + MAX_PREFETCH || [...cache.keys()].filter(x => !isPre(x)).length > MAX) {
    const victim = [...cache.keys()].find(x => !isPre(x)) ?? cache.keys().next().value;
    cache.delete(victim);
  }
}

export function warmTabs(env = process.env) {
  return String(env.NAVAI_PNL_WARM ?? 'shopify,amazon').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
}

export const WARM_FILES = new Set(['pnl-data', 'pnl-data-lastmonth']);
// item F2 (25 Dec 2026): the snapshot no longer downloads a P&L file whose content has not changed (data-status time unmoved,
// or a 304). Its warm summaries are still the file's numbers: they are kept (timer restarted) and take the file's newer run time.
export function touchWarm(name, asOf = null, now = Date.now()) {
  let n = 0;
  for (const hit of cache.values()) if (hit.source === 'warm' && hit.file === name) { hit.at = now; if (asOf) hit.asOf = asOf; n++; }
  return n;
}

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
      if (summary) { pnlCachePut(tab, start, end, { summary, asOf, source: 'warm', file: name }); done.push(tab); }
    } catch (e) {
      failed.push(`${tab}: ${String(e?.message || e).slice(0, 80)}`);
    }
  }
  return { range: `${start}..${end}`, tabs: done, ms: Date.now() - t0, ...(failed.length ? { failed } : {}) };
}

// Like-for-like warm (22 Dec 2026, fix 5): "this month vs last month" compares the MTD days with the SAME days of last month
// (1–21 Dec vs 1–21 Nov). The MTD summary is warm from pnl-data; the previous range is not in any file, so once per IST day
// (the range moves daily) it is computed with one live page run per warm channel, off the user's path (the snapshot build
// calls this after pnl-data; it never throws). Kept until the range changes (max 26 h).
const LFL_MS = 26 * 60 * 60 * 1000;
let lflDone = '';   // the previous range already warmed (or being warmed)
export function likeForLikeRange(mtdStart, mtdEnd) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(mtdStart || '') || !/^\d{4}-\d{2}-\d{2}$/.test(mtdEnd || '')) return null;
  const s = new Date(`${mtdStart}T00:00:00Z`), e = new Date(`${mtdEnd}T00:00:00Z`);
  if (s.getUTCDate() !== 1 || s.getUTCMonth() !== e.getUTCMonth()) return null;
  const y = s.getUTCFullYear(), m = s.getUTCMonth() - 1;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const iso = d => d.toISOString().slice(0, 10);
  return { start: iso(new Date(Date.UTC(y, m, 1))), end: iso(new Date(Date.UTC(y, m, Math.min(e.getUTCDate(), last)))) };
}
export async function warmLikeForLike(name, data, run, { tabs = warmTabs(), now = Date.now() } = {}) {
  if (name !== 'pnl-data' || typeof run !== 'function' || !tabs.length) return null;
  const r = likeForLikeRange(data?.mtdStart, data?.mtdEnd);
  if (!r) return null;
  const sig = `${r.start}|${r.end}|${tabs.join(',')}`;
  if (lflDone === sig) return { range: `${r.start}..${r.end}`, skipped: 'already warm' };
  lflDone = sig;
  const t0 = Date.now(), done = [], failed = [];
  for (const tab of tabs) {
    if (pnlCacheGet(tab, r.start, r.end, now)) { done.push(tab); continue; }
    try {
      const summary = await run({ tab, start: r.start, end: r.end });   // no payload: the page's own /api/bq read for that range
      if (summary) { pnlCachePut(tab, r.start, r.end, { summary, asOf: new Date(now).toISOString(), source: 'warm-lfl' }, now); done.push(tab); }
    } catch (e) { failed.push(`${tab}: ${String(e?.message || e).slice(0, 80)}`); }
  }
  if (failed.length) lflDone = '';   // try again at the next build
  return { range: `${r.start}..${r.end}`, like_for_like: done, ms: Date.now() - t0, ...(failed.length ? { failed } : {}) };
}

// Product and category names of the cached P&L rows (lib/intent.js reads products against these; no I/O).
export function cachedPnlNames() {
  const seen = new Map();
  for (const v of cache.values()) for (const r of v.summary?.fvRows || []) if (r.sc && !seen.has(r.sc.toLowerCase())) seen.set(r.sc.toLowerCase(), { sub: r.sc, category: r.cat });
  return [...seen.values()];
}

export function _resetPnlCache() { cache.clear(); lflDone = ''; }
