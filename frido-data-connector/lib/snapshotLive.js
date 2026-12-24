// The fast-lane snapshot, built inside the connector (D1, 20 Dec 2026): each instance reads the dashboard's static files
// through the normal read path (lib/dashboardApi.js fetchStaticText: same URL, same x-navai-secret), builds the snapshot
// in memory on startup and again every hour. No GitHub commit, no Vercel deploy, no BigQuery.
//
// Last good copy per source (20 Dec 2026, after pnl-data / pnl-data-lastmonth timed out on every build from 11:39 IST):
//  - each part downloads on its own (3 at a time, retried twice), each with its own timeout (SOURCES[name].timeoutMs: 300 s for the ~40-55 MB P&L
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
import { SNAPSHOT_FILES, SOURCES, INV_INDEX, ADS_INDEX, addFileEntries, finishSnapshot, maxAgeHours } from './snapshot.js';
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

// Retries per part (item E1, 24 Dec 2026): a failed or timed-out download is tried again before the last good copy is kept.
// A missing file (404) is not retried.
export const RETRIES = 2;
let retryWaitMs = 3000;
export function _setRetryWaitForTest(ms) { retryWaitMs = ms; }
async function download(name, fetchImpl) {
  const t0 = Date.now();
  const timeoutMs = SOURCES[name]?.timeoutMs || DEFAULT_TIMEOUT_MS;
  let error = null, attempts = 0;
  for (let a = 0; a <= RETRIES; a++) {
    attempts++;
    try {
      const body = await fetchStaticText(name, { timeoutMs, ...(fetchImpl ? { fetchImpl } : {}) });
      return { name, body, ms: Date.now() - t0, attempts, status: body == null ? 'not_found' : 'ok' };
    } catch (e) {
      error = String(e?.message || e).slice(0, 120);
      if (a < RETRIES) await new Promise(r => setTimeout(r, retryWaitMs * (a + 1)));
    }
  }
  return { name, body: null, ms: Date.now() - t0, attempts, status: 'error', error };
}

// One part at a time through parsing (only one big payload is a live object at once); downloads run PART_CONCURRENCY at once.
export const PART_CONCURRENCY = 3;
function serial() { let chain = Promise.resolve(); return fn => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; }; }

// Data age of a part in hours (null when the copy has no as-of time).
const ageHours = (asOf, now = Date.now()) => (asOf ? (now - new Date(asOf).getTime()) / 3600e3 : null);
// Parts whose copy is missing or older than the fast lane accepts (maxAgeHours). Optional parts only count when present.
export function staleParts(snap, now = Date.now()) {
  const out = { missing: [], stale: [] };
  for (const name of SNAPSHOT_FILES) {
    const s = snap?.sources?.[name];
    if (!s || s.missing) { if (!SOURCES[name]?.optional) out.missing.push(name); continue; }
    const h = ageHours(s.asOf, now);
    if (h != null && h > maxAgeHours(name)) out.stale.push(name);
  }
  return out;
}

// Loads each part independently (item E1): its own download with retries, its own parse, its own log line. A failure, a
// timeout or a very large file in one part never drops another part; a part that fails keeps its last good copy.
// { only }: re-load just these parts (the stale retry below); every other part keeps its current copy.
export async function buildLiveSnapshot({ fetchImpl, only = null } = {}) {
  const t0 = Date.now();
  loadDisk();
  const names = only ? SNAPSHOT_FILES.filter(n => only.includes(n)) : SNAPSHOT_FILES;
  const report = {}, errors = {};
  const parseOne = serial();
  const ingest = async d => {
    let status = d.status, error = d.error;
    const bytes = typeof d.body === 'string' ? d.body.length : 0;
    let warm = null;
    if (d.body != null) {
      try {
        let data = typeof d.body === 'string' ? JSON.parse(d.body) : d.body;
        d.body = null; // let the text go before the next parse
        const entries = {};
        const meta = addFileEntries(entries, d.name, data);
        if (payloadHook) {
          try { warm = (await payloadHook(d.name, data)) || null; } catch (e) { warm = { error: String(e?.message || e).slice(0, 100) }; }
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
    const asOf = g?.meta?.asOf || null, age = ageHours(asOf);
    const row = {
      status: status === 'ok' ? 'ok' : g ? 'kept_previous' : status,
      kb: Math.round(bytes / 1024), ms: d.ms, attempts: d.attempts, asOf,
      ...(age != null ? { age_h: Math.round(age * 10) / 10 } : {}),
      ...(age != null && age > maxAgeHours(d.name) ? { stale: true } : {}),
      ...(error ? { error } : {}), ...(status !== 'ok' && g?.fromDisk ? { copy: 'disk' } : {}),
      ...(warm ? { pnl_warm: warm } : {}),
    };
    report[d.name] = row;
    // an optional part that does not exist yet (not_found, no copy) is expected: INFO, not a warning on every build
    const bad = (row.status !== 'ok' && !(SOURCES[d.name]?.optional && row.status === 'not_found')) || row.stale;
    const missing = !g && !SOURCES[d.name]?.optional;
    log({ target: 'navai_snapshot_part', allowed: true, part: d.name, severity: missing ? 'ERROR' : bad ? 'WARNING' : 'INFO', ...row });
  };
  const queue = [...names];
  const worker = async () => {
    while (queue.length) {
      const name = queue.shift();
      try { const d = await download(name, fetchImpl); await parseOne(() => ingest(d)); }
      catch (e) { // never let one part stop the others
        errors[name] = String(e?.message || e).slice(0, 120);
        report[name] = { status: good[name] ? 'kept_previous' : 'error', error: errors[name], asOf: good[name]?.meta?.asOf || null };
        log({ target: 'navai_snapshot_part', allowed: true, part: name, severity: 'ERROR', ...report[name] });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(PART_CONCURRENCY, names.length) }, worker));
  // Merge in SOURCES order (a later file wins a shared key, as when all files were added to one object).
  const entries = {}, sources = {};
  for (const name of SNAPSHOT_FILES) {
    const g = good[name];
    if (!g) { sources[name] = { missing: true, ...(errors[name] ? { error: errors[name] } : {}) }; continue; }
    Object.assign(entries, g.entries);
    if (g.inventory) entries[INV_INDEX] = g.inventory;
    if (g.adsDaily) entries[ADS_INDEX] = g.adsDaily;
    sources[name] = { ...g.meta, ...(report[name]?.status === 'kept_previous' ? { kept: true, error: errors[name] || report[name].status } : {}) };
  }
  const snap = finishSnapshot(entries, sources, { prev: current, buildMs: Date.now() - t0 });
  return { snap, errors, report };
}

// A part missing or older than the fast lane accepts is re-loaded after STALE_RETRY_MS instead of waiting for the hourly
// rebuild (24 Dec 2026: the stock file was 3 h late on the dashboard; the canary kept the old copy for another hour and every
// stock question went to the agent). Only those parts are downloaded again.
export const STALE_RETRY_MS = 10 * 60 * 1000;
let lastStaleTry = 0;

// Start a rebuild if none is running and the last one started over an hour ago (or force), or re-load the stale parts
// after STALE_RETRY_MS. Never throws.
export function refreshSnapshot({ force = false, fetchImpl } = {}) {
  if (building) return building;
  let only = null;
  if (!force && current && Date.now() - lastStart < REBUILD_MS) {
    const sp = staleParts(current);
    const due = [...sp.missing, ...sp.stale];
    if (!due.length || Date.now() - Math.max(lastStart, lastStaleTry) < STALE_RETRY_MS) return Promise.resolve(current);
    only = due; lastStaleTry = Date.now();
  } else lastStart = Date.now();
  building = buildLiveSnapshot({ fetchImpl, only })
    .then(({ snap, errors, report }) => {
      const usable = Object.values(snap.sources).some(s => !s.missing);
      if (usable) current = snap;
      const { missing, stale } = staleParts(snap);
      // loud: ERROR when a required part has no copy at all, WARNING when a part is older than the fast lane accepts
      log({ target: 'navai_snapshot_built', allowed: true, ok: usable && !missing.length, severity: !usable || missing.length ? 'ERROR' : stale.length ? 'WARNING' : 'INFO',
        missing, stale, ...(only ? { retry_only: only } : {}), entries: snap.count, carried: snap.carried, build_ms: snap.buildMs,
        heap_mb: Math.round(process.memoryUsage().heapUsed / 1048576), report,
        sources: Object.fromEntries(Object.entries(snap.sources).map(([k, s]) => [k, s.missing ? `missing${s.error ? ': ' + s.error : ''}` : `${s.asOf}${s.kept ? ' (kept)' : ''}`])), errors });
      return current;
    })
    .catch(e => { log({ target: 'navai_snapshot_built', allowed: true, ok: false, severity: 'ERROR', error: String(e.message).slice(0, 160) }); return current; })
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
  lastStaleTry = 0;
  current = snap; building = null; lastStart = snap ? Date.now() : 0;
  if (!keepCopies) { good = {}; diskLoaded = false; }
  if (timer) { clearInterval(timer); timer = null; }
}
export const _current = () => current;
