// The fast-lane snapshot, built inside the connector (D1, 20 Dec 2026): each instance reads the dashboard's static files
// through the normal read path (lib/dashboardApi.js fetchStaticText: same URL, same x-navai-secret), builds the snapshot
// in memory on startup and again every hour. No GitHub commit, no Vercel deploy, no BigQuery.
//
// Last good copy per source (20 Dec 2026, after pnl-data / pnl-data-lastmonth timed out on every build from 11:39 IST):
//  - all files download in parallel, each with its own timeout (SOURCES[name].timeoutMs: 300 s for the ~40-55 MB P&L
//    files, 120 s otherwise); they are parsed one at a time so only one big payload is a live object at once
//  - a source is replaced only when its new download parses; otherwise its last good entries stay (in memory, and in
//    /tmp/navai-snapshot/<name>.json so a restart of the process on the same instance starts with them)
//  - a failed source therefore never empties the fast lane. Every entry keeps the as-of time of the copy it came from,
//    the answer prints that time, and lib/fastLane.js declines the metric once that copy is older than maxAgeHours
//    (3 h for hourly files): the agent answers live instead.
//  - each build logs, per source: status (ok / kept_previous / not_found / error), KB, download ms, as-of.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'fs';
import os from 'os';
import path from 'path';
import { SNAPSHOT_FILES, SOURCES, INV_INDEX, ADS_INDEX, addFileEntries, finishSnapshot } from './snapshot.js';
import { fetchStaticText } from './dashboardApi.js';
import { log } from './logger.js';

// Called with each parsed payload while it is in memory (lib/pnlCache.js pre-warms the P&L from pnl-data); set by server.js.
let payloadHook = null;
export function setPayloadHook(fn) { payloadHook = typeof fn === 'function' ? fn : null; }

export const REBUILD_MS = 60 * 60 * 1000;
export const DEFAULT_TIMEOUT_MS = 120000;
let current = null;        // last merged snapshot
let building = null;       // in-flight build (single flight)
let lastStart = 0;
let timer = null;
let good = {};             // source name -> { entries, inventory, meta, fetchedAt } (last copy that parsed)
let diskLoaded = false;

const tmpDir = () => process.env.NAVAI_SNAPSHOT_DIR || path.join(os.tmpdir(), 'navai-snapshot');

function loadDisk() {
  if (diskLoaded) return;
  diskLoaded = true;
  for (const name of SNAPSHOT_FILES) {
    const f = path.join(tmpDir(), `${name}.json`);
    if (good[name] || !existsSync(f)) continue;
    try { good[name] = { ...JSON.parse(readFileSync(f, 'utf8')), fromDisk: true }; } catch { /* unreadable copy: ignore */ }
  }
}
function saveDisk(name, copy) {
  try { mkdirSync(tmpDir(), { recursive: true }); writeFileSync(path.join(tmpDir(), `${name}.json`), JSON.stringify(copy)); }
  catch { /* /tmp full or read-only: the in-memory copy still works */ }
}

async function download(name, fetchImpl) {
  const t0 = Date.now();
  const timeoutMs = SOURCES[name]?.timeoutMs || DEFAULT_TIMEOUT_MS;
  try {
    const body = await fetchStaticText(name, { timeoutMs, ...(fetchImpl ? { fetchImpl } : {}) });
    return { name, body, ms: Date.now() - t0, status: body == null ? 'not_found' : 'ok' };
  } catch (e) {
    return { name, body: null, ms: Date.now() - t0, status: 'error', error: String(e.message).slice(0, 120) };
  }
}

export async function buildLiveSnapshot({ fetchImpl } = {}) {
  const t0 = Date.now();
  loadDisk();
  const downloads = await Promise.all(SNAPSHOT_FILES.map(name => download(name, fetchImpl)));
  const report = {}, errors = {}, warm = {};
  for (const d of downloads) {
    let status = d.status, error = d.error;
    const bytes = typeof d.body === 'string' ? d.body.length : 0;
    if (d.body != null) {
      try {
        let data = typeof d.body === 'string' ? JSON.parse(d.body) : d.body;
        d.body = null; // let the text go before the next parse
        const entries = {};
        const meta = addFileEntries(entries, d.name, data);
        if (payloadHook) {
          try { const w = await payloadHook(d.name, data); if (w) warm[d.name] = w; } catch (e) { warm[d.name] = { error: String(e?.message || e).slice(0, 100) }; }
        }
        data = null;
        const inventory = entries[INV_INDEX] || null;
        delete entries[INV_INDEX];
        const adsDaily = entries[ADS_INDEX] || null;
        delete entries[ADS_INDEX];
        good[d.name] = { entries, inventory, adsDaily, meta, fetchedAt: new Date().toISOString() };
        saveDisk(d.name, good[d.name]);
      } catch (e) { status = 'error'; error = `parse: ${String(e.message).slice(0, 100)}`; }
    }
    if (error) errors[d.name] = error;
    const g = good[d.name];
    report[d.name] = {
      status: status === 'ok' ? 'ok' : g ? 'kept_previous' : status,
      kb: Math.round(bytes / 1024), ms: d.ms, asOf: g?.meta?.asOf || null,
      ...(error ? { error } : {}), ...(status !== 'ok' && g?.fromDisk ? { copy: 'disk' } : {}),
      ...(warm[d.name] ? { pnl_warm: warm[d.name] } : {}),
    };
  }
  // Merge in SOURCES order (a later file wins a shared key, as when all files were added to one object).
  const entries = {}, sources = {};
  for (const name of SNAPSHOT_FILES) {
    const g = good[name];
    if (!g) { sources[name] = { missing: true, ...(errors[name] ? { error: errors[name] } : {}) }; continue; }
    Object.assign(entries, g.entries);
    if (g.inventory) entries[INV_INDEX] = g.inventory;
    if (g.adsDaily) entries[ADS_INDEX] = g.adsDaily;
    sources[name] = { ...g.meta, ...(report[name].status === 'kept_previous' ? { kept: true, error: errors[name] || report[name].status } : {}) };
  }
  const snap = finishSnapshot(entries, sources, { prev: current, buildMs: Date.now() - t0 });
  return { snap, errors, report };
}

// Start a rebuild if none is running and the last one started over an hour ago (or force). Never throws.
export function refreshSnapshot({ force = false, fetchImpl } = {}) {
  if (building) return building;
  if (!force && current && Date.now() - lastStart < REBUILD_MS) return Promise.resolve(current);
  lastStart = Date.now();
  building = buildLiveSnapshot({ fetchImpl })
    .then(({ snap, errors, report }) => {
      const usable = Object.values(snap.sources).some(s => !s.missing);
      if (usable) current = snap;
      log({ target: 'navai_snapshot_built', allowed: true, ok: usable, entries: snap.count, carried: snap.carried, build_ms: snap.buildMs,
        heap_mb: Math.round(process.memoryUsage().heapUsed / 1048576), report,
        sources: Object.fromEntries(Object.entries(snap.sources).map(([k, s]) => [k, s.missing ? `missing${s.error ? ': ' + s.error : ''}` : `${s.asOf}${s.kept ? ' (kept)' : ''}`])), errors });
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

// Tests: reset the merged snapshot; { keepCopies: false } (default) also forgets the per-source copies and the disk load.
export function _resetForTest(snap = null, { keepCopies = false } = {}) {
  current = snap; building = null; lastStart = snap ? Date.now() : 0;
  if (!keepCopies) { good = {}; diskLoaded = false; }
  if (timer) { clearInterval(timer); timer = null; }
}
export const _current = () => current;
