// The fast-lane snapshot, built inside the connector (D1, 20 Dec 2026): each instance reads the dashboard's static files
// through the normal read path (lib/dashboardApi.js fetchStaticFile: same URL, same x-navai-secret), builds the snapshot
// in memory on startup and again every hour, and keeps the last good one. No GitHub commit, no Vercel deploy, no BigQuery.
// Files are read one at a time and dropped after their entries are taken (pnl-data-lastmonth is ~50 MB).
// Freshness is per source file (lib/snapshot.js maxAgeHours, checked in lib/fastLane.js), so a rebuild that fails or a
// dashboard job that skips a run makes the fast lane decline those metrics; it never serves an old number as current.
import { SNAPSHOT_FILES, addFileEntries, finishSnapshot } from './snapshot.js';
import { fetchStaticFile } from './dashboardApi.js';
import { log } from './logger.js';

export const REBUILD_MS = 60 * 60 * 1000;
let current = null;        // last good snapshot
let building = null;       // in-flight build (single flight)
let lastStart = 0;
let timer = null;

export async function buildLiveSnapshot({ fetchImpl } = {}) {
  const t0 = Date.now();
  const entries = {}, sources = {}, errors = {};
  for (const name of SNAPSHOT_FILES) {
    let data = null;
    try { data = await fetchStaticFile(name, fetchImpl ? { fetchImpl } : {}); }
    catch (e) { errors[name] = String(e.message).slice(0, 120); }
    sources[name] = errors[name] ? { missing: true, error: errors[name] } : addFileEntries(entries, name, data);
    data = null; // let the payload go before the next file
  }
  const snap = finishSnapshot(entries, sources, { prev: current, buildMs: Date.now() - t0 });
  return { snap, errors };
}

// Start a rebuild if none is running and the last one started over an hour ago (or force). Never throws.
export function refreshSnapshot({ force = false, fetchImpl } = {}) {
  if (building) return building;
  if (!force && current && Date.now() - lastStart < REBUILD_MS) return Promise.resolve(current);
  lastStart = Date.now();
  building = buildLiveSnapshot({ fetchImpl })
    .then(({ snap, errors }) => {
      const usable = Object.values(snap.sources).some(s => !s.missing);
      if (usable) current = snap;
      log({ target: 'navai_snapshot_built', allowed: true, ok: usable, entries: snap.count, carried: snap.carried, build_ms: snap.buildMs,
        heap_mb: Math.round(process.memoryUsage().heapUsed / 1048576), sources: Object.fromEntries(Object.entries(snap.sources).map(([k, s]) => [k, s.missing ? `missing${s.error ? ': ' + s.error : ''}` : s.asOf])), errors });
      return current;
    })
    .catch(e => { log({ target: 'navai_snapshot_built', allowed: true, ok: false, error: String(e.message).slice(0, 160) }); return current; })
    .finally(() => { building = null; });
  return building;
}

// Snapshot for a request: the current one at once (a due rebuild starts in the background). Only the very first request
// after start-up waits, up to waitMs, for the first build; after that a request never waits for a rebuild.
export async function getSnapshot({ waitMs = 0, fetchImpl } = {}) {
  const p = refreshSnapshot({ fetchImpl });
  if (!current && waitMs > 0) await Promise.race([p, new Promise(r => setTimeout(r, waitMs))]);
  return current;
}

// On start-up (NAVAI_FAST=1 only): first build now, then every hour. The timer is unref'd so it never keeps the process alive.
// Cloud Run gives CPU only during requests by default, so a timer tick on an idle instance may be slow; the request-time
// check in getSnapshot() covers that.
export function startSnapshotSchedule() {
  if (timer) return;
  refreshSnapshot({ force: true });
  timer = setInterval(() => refreshSnapshot({ force: true }), REBUILD_MS);
  timer.unref?.();
}

export function _resetForTest(snap = null) { current = snap; building = null; lastStart = snap ? Date.now() : 0; if (timer) { clearInterval(timer); timer = null; } }
export const _current = () => current;
