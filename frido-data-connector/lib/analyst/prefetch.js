// Prefetch of common analyst series after each hourly snapshot (item 22, 31 Dec 2026; flag NAVAI_PREFETCH=1, default OFF).
// Warms the SHARED source caches the analyst's providers read — never the per-person series / answer caches, so nothing built
// here can reach someone whose tabs would not allow it (every answer still goes through getSeries' tab check).
//   hourly (after each snapshot build): the daily sales grid and the Ads file (files, no BigQuery)
//   daily (first build at / after 08:00 IST): the page reads with EXACTLY the parameters the analyst asks for by default —
//     Return Analysis 12 months, Logistics 8 weeks (trend) and 60 days (courier ranking), Customer Support 8 weeks (week grain),
//     the D2C P&L for the last 6 whole months. These run BigQuery behind the dashboard, so once a day only.
// Sequential, one job at a time, a total time cap, and a heap guard (skips the rest above NAVAI_PREFETCH_HEAP_MB, default 900).
export const prefetchOn = (env = process.env) => env.NAVAI_PREFETCH === '1';
export const DAILY_HOUR_IST = 8;

const DAY = 864e5;
const addDay = (d, k) => new Date(Date.parse(`${d}T00:00:00Z`) + k * DAY).toISOString().slice(0, 10);
const prevMonth = k => { const y = Number(k.slice(0, 4)), m = Number(k.slice(5, 7)); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
const nextMonth = k => { const y = Number(k.slice(0, 4)), m = Number(k.slice(5, 7)); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; };
const monthEnd = k => addDay(`${nextMonth(k)}-01`, -1);

// today = 'YYYY-MM-DD' IST, hourIst = 0–23, lastDailyDay = the IST day the daily set last ran (or null)
export function prefetchPlan({ today, hourIst, lastDailyDay = null }) {
  const y = addDay(today, -1);
  const jobs = [{ id: 'sales_grid', kind: 'grid' }, { id: 'ads_file', kind: 'endpoint', endpoint: 'ads-data', params: {} }];
  const daily = hourIst >= DAILY_HOUR_IST && lastDailyDay !== today;
  if (daily) {
    jobs.push(
      { id: 'returns_12m', kind: 'endpoint', endpoint: 'return-analysis', params: { start: addDay(y, -364), end: y, subChannel: '' } },
      { id: 'logistics_8w', kind: 'endpoint', endpoint: 'logistics', params: { start: addDay(y, -55), end: y, shipmentType: 'forward' } },
      { id: 'logistics_60d', kind: 'endpoint', endpoint: 'logistics', params: { start: addDay(y, -59), end: y, shipmentType: 'forward' } },
      { id: 'tickets_8w', kind: 'endpoint', endpoint: 'customer-support', params: { grain: 'week', start: addDay(y, -55), end: y } },
    );
    let k = prevMonth(today.slice(0, 7));
    const months = []; for (let i = 0; i < 6; i++) { months.unshift(k); k = prevMonth(k); }
    for (const m of months) jobs.push({ id: `pnl_d2c_${m}`, kind: 'pnl', tab: 'shopify', start: `${m}-01`, end: monthEnd(m) });
  }
  return { jobs, daily, today };
}

// deps: grid() → Promise, fetchEndpoint(endpoint, params) → Promise, pnl(tab, start, end) → Promise, heapMb() → number,
//       capMs (total), jobMs (each), now() → ms
export async function runPrefetch(plan, deps = {}) {
  const capMs = deps.capMs ?? 4 * 60 * 1000, jobMs = deps.jobMs ?? 90 * 1000, now = deps.now || (() => Date.now());
  const heapCap = Number(process.env.NAVAI_PREFETCH_HEAP_MB) || 900;
  const t0 = now(), done = [], failed = [], skipped = [];
  for (const j of plan.jobs) {
    if (now() - t0 > capMs) { skipped.push(`${j.id}: time cap`); continue; }
    if (deps.heapMb && deps.heapMb() > heapCap) { skipped.push(`${j.id}: heap`); continue; }
    const work = j.kind === 'grid' ? deps.grid?.() : j.kind === 'endpoint' ? deps.fetchEndpoint?.(j.endpoint, j.params) : j.kind === 'pnl' ? deps.pnl?.(j.tab, j.start, j.end) : null;
    if (!work) { skipped.push(`${j.id}: no runner`); continue; }
    let timer;
    try {
      await Promise.race([Promise.resolve(work), new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('timeout')), jobMs); })]);
      done.push(j.id);
    } catch (e) { failed.push(`${j.id}: ${String(e?.message || e).slice(0, 60)}`); } finally { clearTimeout(timer); }
  }
  return { daily: plan.daily, today: plan.today, done, failed, skipped, ms: now() - t0 };
}
