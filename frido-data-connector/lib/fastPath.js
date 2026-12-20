// Server glue for the fast lane (NAVAI_FAST=1; off by default, and then nothing here runs).
// The snapshot is built inside the connector (lib/snapshotLive.js: on start-up and hourly, from the dashboard's static files).
// NAVAI_SNAPSHOT_URL (optional, an alternative) reads a ready-made snapshot file instead. Checks the asking user's page
// access for the metric, and answers a single simple metric question with no model call.
// Optional NAVAI_ROUTER=haiku: one Haiku call to re-word a declined question (lib/router.js).
import { fastAnswer, parseQuestion, metricDomain } from './fastLane.js';
import { routeWithHaiku } from './router.js';
import { checkEndpoint } from './pageAccess.js';
import { dashAuth } from './dashboardApi.js';
import { nowInstant } from './dates.js';
import { getSnapshot } from './snapshotLive.js';

const TTL_MS = 10 * 60 * 1000, FAIL_TTL_MS = 2 * 60 * 1000;
let snapCache = { at: 0, snap: null, ok: false };

export const fastLaneOn = () => process.env.NAVAI_FAST === '1';
export const routerOn = () => fastLaneOn() && process.env.NAVAI_ROUTER === 'haiku';

export async function loadSnapshot({ fetchImpl = fetch } = {}) {
  if (snapCache.test) return snapCache.snap;
  if (!process.env.NAVAI_SNAPSHOT_URL) return getSnapshot();
  const age = Date.now() - snapCache.at;
  if (age < (snapCache.ok ? TTL_MS : FAIL_TTL_MS)) return snapCache.snap;
  const url = process.env.NAVAI_SNAPSHOT_URL;
  try {
    const r = await fetchImpl(url, { headers: dashAuth(), signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error(`snapshot ${r.status}`);
    const snap = await r.json();
    snapCache = { at: Date.now(), snap, ok: true };
  } catch { snapCache = { at: Date.now(), snap: snapCache.snap, ok: false }; } // keep the last good copy; fastAnswer checks freshness
  return snapCache.snap;
}
export function _setSnapshotForTest(snap) { snapCache = { at: snap ? Date.now() : 0, snap, ok: !!snap, test: !!snap }; }

// The endpoint the live agent would read for this metric: the same page permission applies.
function accessFor(metric) {
  if (metric === 'total_ad_spend') return ['bq', { paths: ['ads.totals'] }];
  const d = metricDomain(metric);
  if (d === 'logistics') return ['logistics-data-forward', {}];
  if (d === 'inventory') return ['inv-data-7d', {}];
  if (d === 'd2c') return [/^(roas|cac|repeat|ltv|new_customers)/.test(metric) ? 'customer' : 'return-analysis', {}];
  return ['bq', {}];
}

// → null (go to the agent) or { text, meta }. Never throws.
export async function tryFastLane({ text, user, attachments = [], anthropic, T, now = nowInstant() }) {
  if (!fastLaneOn() || attachments.length || !text || text.length > 300) return null;
  try {
    const snap = await loadSnapshot();
    T?.mark('fast_snapshot');
    if (!snap) return null;
    let a = fastAnswer(snap, text, { now });
    let routed = null;
    if (!a.ok && routerOn() && anthropic && /^(no known metric|unrecognised words)/.test(a.reason)) {
      T?.label('router');
      const r = await routeWithHaiku(anthropic, text);
      T?.mark('router');
      routed = { ok: r.ok, reason: r.reason, canonical: r.canonical, ms: r.ms, usage: r.usage };
      if (r.ok) a = fastAnswer(snap, r.canonical, { now });
    }
    T?.set('fast_lane', a.ok ? 'answered' : a.reason);
    if (!a.ok) return { declined: a.reason, routed };
    const [endpoint, args] = accessFor(a.metric);
    if (!checkEndpoint(user, endpoint, args).ok) { T?.set('fast_lane', 'no page access'); return { declined: 'no page access', routed }; }
    return { text: a.text, meta: { metric: a.metric, scope: a.scope, key: a.key, source: a.entry.source, asOf: a.entry.asOf, routed } };
  } catch (e) { return { declined: `error: ${String(e.message).slice(0, 80)}` }; }
}

export { parseQuestion };
