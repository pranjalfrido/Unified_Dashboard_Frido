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
//  - each build logs, per source: status (ok / not_modified / unchanged / kept_previous / not_found / error), KB, download ms, as-of.
// Real data time (item F2, 25 Dec 2026): the dashboard job commits a data file only when its content changed, so pnl-data.json
// kept its 05:26 UTC stamp until 13:31 UTC on 24 Dec while the job ran every hour; the fast lane called it 7.9 h old and sent
// every sales question to the agent. Each build now reads data-status.json first (the job writes every file's run time to it on
// every run) and uses that time. A file whose status time has not moved since the copy is not downloaded again; any other
// download sends the copy's ETag / Last-Modified, so an unchanged file costs a 304. A stale part logs one WARNING an hour.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'fs';
import os from 'os';
import path from 'path';
import { SNAPSHOT_FILES, SOURCES, INV_INDEX, ADS_INDEX, addFileEntries, finishSnapshot, maxAgeHours } from './snapshot.js';
import { fetchStaticText, fetchStaticConditional, applyStatusStamps } from './dashboardApi.js';
import { log } from './logger.js';

// Called with each parsed payload while it is in memory (lib/pnlCache.js pre-warms the P&L from pnl-data); set by server.js.
let payloadHook = null;
export function setPayloadHook(fn) { payloadHook = typeof fn === 'function' ? fn : null; }
// Called with (name, asOf) for a part that was not downloaded because it is unchanged (lib/pnlCache.js touchWarm); set by server.js.
let unchangedHook = null;
export function setUnchangedHook(fn) { unchangedHook = typeof fn === 'function' ? fn : null; }
// Called (in the background, never awaited) after a build that produced a usable snapshot (lib/analyst/prefetch.js); set by server.js.
let builtHook = null;
export function setBuiltHook(fn) { builtHook = typeof fn === 'function' ? fn : null; }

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
async function download(name, fetchImpl, copy = null) {
  const t0 = Date.now();
  const timeoutMs = SOURCES[name]?.timeoutMs || DEFAULT_TIMEOUT_MS;
  let error = null, attempts = 0;
  for (let a = 0; a <= RETRIES; a++) {
    attempts++;
    try {
      const r = await fetchStaticConditional(name, { timeoutMs, etag: copy?.etag || null, lastModified: copy?.lastModified || null, ...(fetchImpl ? { fetchImpl } : {}) });
      const status = r.status === 304 ? (copy ? 'not_modified' : 'error') : r.body == null ? 'not_found' : 'ok';
      return { name, body: r.body, etag: r.etag || null, lastModified: r.lastModified || null, ms: Date.now() - t0, attempts, status, ...(status === 'error' ? { error: '304 with no copy' } : {}) };
    } catch (e) {
      error = String(e?.message || e).slice(0, 120);
      if (a < RETRIES) await new Promise(r => setTimeout(r, retryWaitMs * (a + 1)));
    }
  }
  return { name, body: null, ms: Date.now() - t0, attempts, status: 'error', error };
}

// data-status.json: { files: { '<name>.json': { asOf, lastSnapshotUpdated, ... } } }. null when the dashboard has none.
async function fetchStatus(fetchImpl) {
  for (let a = 0; a < 2; a++) {
    try {
      const body = await fetchStaticText('data-status', { timeoutMs: 15000, ...(fetchImpl ? { fetchImpl } : {}) });
      if (body == null) return { files: null, status: 'not_found' };
      const j = typeof body === 'string' ? JSON.parse(body) : body;
      return { files: j?.files && typeof j.files === 'object' ? j.files : null, status: 'ok' };
    } catch (e) { if (a === 1) return { files: null, status: `error: ${String(e?.message || e).slice(0, 80)}` }; }
  }
}
const STAMP_KEYS = ['lastSnapshotUpdated', 'asOf', 'generatedAt'];
// the time the snapshot reads for a source: the same priority as sourceMeta (lastSnapshotUpdated, then asOf)
export const mainStamp = o => (o && STAMP_KEYS.map(k => o[k]).find(v => typeof v === 'string')) || null;
const later = (a, b) => !!a && (!b || Date.parse(a) > Date.parse(b));
// A kept copy whose file is unchanged (304) takes the status entry's newer times: every as-of field holding an old stamp value
// (meta, entries, stock index, ads index) moves to the new one.
function restamp(copy, entry) {
  if (!copy || !entry || !later(mainStamp(entry), copy.meta?.asOf)) return false;
  const map = {};
  for (const k of STAMP_KEYS) { const o = copy.stamps?.[k], n = entry[k]; if (o && typeof n === 'string' && later(n, o)) map[o] = n; }
  if (!Object.keys(map).length && copy.meta?.asOf) map[copy.meta.asOf] = mainStamp(entry);
  const fix = o => { if (o && typeof o.asOf === 'string' && map[o.asOf]) o.asOf = map[o.asOf]; };
  for (const e of Object.values(copy.entries || {})) fix(e);
  fix(copy.inventory); fix(copy.adsDaily); fix(copy.meta);
  for (const k of STAMP_KEYS) if (copy.stamps?.[k] && map[copy.stamps[k]]) copy.stamps[k] = map[copy.stamps[k]];
  return true;
}
// A copy is re-downloaded (conditionally) at least this often even when its status time has not moved.
export const RECHECK_MS = 6 * 3600e3;
// One WARNING per stale part per hour (a little under, so an hourly build is never skipped); repeats in between log INFO.
export const WARN_EVERY_MS = 55 * 60 * 1000;
let lastWarnAt = {};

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
export async function buildLiveSnapshot({ fetchImpl, only = null, now = Date.now() } = {}) {
  const t0 = Date.now();
  loadDisk();
  const st = await fetchStatus(fetchImpl);
  const statusOf = name => st.files?.[`${name}.json`] || null;
  // a copy whose data-status time has not moved since it was loaded is not downloaded again (checked again after RECHECK_MS)
  const unchanged = name => {
    const g = good[name], s = mainStamp(statusOf(name));
    return !!(g && s && g.statusStamp === s && now - Date.parse(g.fetchedAt || 0) < RECHECK_MS);
  };
  // an optional part the status file does not list does not exist on the dashboard yet: no request (logged as not_found)
  const absent = n => !!(st.files && SOURCES[n]?.optional && !statusOf(n) && !good[n]);
  const wanted = only ? SNAPSHOT_FILES.filter(n => only.includes(n)) : SNAPSHOT_FILES;
  const skipped = wanted.filter(unchanged);
  const notListed = wanted.filter(absent);
  const names = wanted.filter(n => !skipped.includes(n) && !notListed.includes(n));
  const report = {}, errors = {};
  const warned = [];
  const parseOne = serial();
  const logPart = (name, row, { missing = false, bad = false } = {}) => {
    let severity = missing ? 'ERROR' : bad ? 'WARNING' : 'INFO';
    // a part that is only stale (downloaded fine, data old at the source) warns once an hour, not on every build / retry
    if (severity === 'WARNING' && row.stale && ['ok', 'not_modified', 'unchanged'].includes(row.status)) {
      if (now - (lastWarnAt[name] || 0) < WARN_EVERY_MS) { severity = 'INFO'; row = { ...row, warned_recently: true }; }
      else lastWarnAt[name] = now;
    }
    if (severity === 'WARNING') warned.push(name);
    log({ target: 'navai_snapshot_part', allowed: true, part: name, severity, ...row });
  };
  const ingest = async d => {
    let status = d.status, error = d.error;
    const bytes = typeof d.body === 'string' ? d.body.length : 0;
    let warm = null, stampFrom = null;
    const sEntry = statusOf(d.name);
    if (status === 'not_modified' || status === 'unchanged') {
      if (restamp(good[d.name], sEntry)) stampFrom = 'data-status';
      if (good[d.name] && unchangedHook) { try { unchangedHook(d.name, good[d.name].meta?.asOf || null); } catch { /* never stops the build */ } }
      if (good[d.name]) { good[d.name].statusStamp = mainStamp(sEntry) || good[d.name].statusStamp || null; if (status === 'not_modified') good[d.name].fetchedAt = new Date(now).toISOString(); saveDisk(d.name, good[d.name]); }
    }
    if (d.body != null) {
      try {
        let data = typeof d.body === 'string' ? JSON.parse(d.body) : d.body;
        d.body = null; // let the text go before the next parse
        // the job's real run time for this file (data-status.json), when it is later than the time stamped inside the file
        if (sEntry && later(mainStamp(sEntry), mainStamp(data))) { applyStatusStamps(data, sEntry); stampFrom = 'data-status'; }
        const stamps = Object.fromEntries(STAMP_KEYS.filter(k => typeof data?.[k] === 'string').map(k => [k, data[k]]));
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
        good[d.name] = { entries, inventory, adsDaily, meta, stamps, fetchedAt: new Date(now).toISOString(), etag: d.etag || null, lastModified: d.lastModified || null, statusStamp: mainStamp(sEntry) };
        saveDisk(d.name, good[d.name]);
      } catch (e) { status = 'error'; error = `parse: ${String(e.message).slice(0, 100)}`; }
    }
    if (error) errors[d.name] = error;
    const g = good[d.name];
    const asOf = g?.meta?.asOf || null, age = ageHours(asOf, now);
    const row = {
      status: ['ok', 'not_modified', 'unchanged'].includes(status) && g ? status : status === 'ok' ? 'ok' : g ? 'kept_previous' : status,
      kb: Math.round(bytes / 1024), ms: d.ms, attempts: d.attempts, asOf,
      ...(age != null ? { age_h: Math.round(age * 10) / 10, limit_h: maxAgeHours(d.name) } : {}),
      ...(age != null && age > maxAgeHours(d.name) ? { stale: true } : {}),
      ...(stampFrom ? { time_from: stampFrom } : {}),
      ...(error ? { error } : {}), ...(status !== 'ok' && g?.fromDisk ? { copy: 'disk' } : {}),
      ...(warm ? { pnl_warm: warm } : {}),
    };
    report[d.name] = row;
    // an optional part that does not exist yet (not_found, no copy) is expected: INFO, not a warning on every build
    const fine = ['ok', 'not_modified', 'unchanged'].includes(row.status) || (SOURCES[d.name]?.optional && row.status === 'not_found');
    logPart(d.name, row, { missing: !g && !SOURCES[d.name]?.optional, bad: !fine || !!row.stale });
  };
  // a stale-part retry where nothing moved at the source: no download, no log, the current snapshot stays
  if (only && !names.length) return { snap: current, errors, report, skipped, nothing: true, statusFile: st.status };
  for (const name of skipped) await parseOne(() => ingest({ name, body: null, ms: 0, attempts: 0, status: 'unchanged' }));
  for (const name of notListed) await parseOne(() => ingest({ name, body: null, ms: 0, attempts: 0, status: 'not_found' }));
  const queue = [...names];
  const worker = async () => {
    while (queue.length) {
      const name = queue.shift();
      try { const d = await download(name, fetchImpl, good[name]); await parseOne(() => ingest(d)); }
      catch (e) { // never let one part stop the others
        errors[name] = String(e?.message || e).slice(0, 120);
        report[name] = { status: good[name] ? 'kept_previous' : 'error', error: errors[name], asOf: good[name]?.meta?.asOf || null };
        logPart(name, report[name], { missing: true });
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
  return { snap, errors, report, skipped, warned, statusFile: st.status };
}

// Data freshness (item F3): every dashboard file's age against its limit, oldest first, as one line for the build log —
// "pnl-data 0.4 h · inv-data-7d 0.6 h · customer-data 52.8 h STALE (limit 30 h) · logistics-data-forward-lastmonth not on the dashboard".
export function freshnessReport(snap, now = Date.now()) {
  const parts = SNAPSHOT_FILES.map(name => {
    const s = snap?.sources?.[name];
    if (!s || s.missing) return { part: name, missing: true, optional: !!SOURCES[name]?.optional, limit_h: maxAgeHours(name) };
    const h = ageHours(s.asOf, now);
    return { part: name, age_h: h == null ? null : Math.round(h * 10) / 10, limit_h: maxAgeHours(name), stale: h != null && h > maxAgeHours(name), asOf: s.asOf || null };
  });
  const rank = p => (p.missing ? (p.optional ? -1 : 1e9) : p.age_h ?? 1e8);
  const line = [...parts].sort((a, b) => rank(b) - rank(a)).map(p => p.missing
    ? `${p.part} ${p.optional ? 'not on the dashboard' : 'MISSING'}`
    : `${p.part} ${p.age_h == null ? 'no time' : `${p.age_h} h`}${p.stale ? ` STALE (limit ${p.limit_h} h)` : ''}`).join(' · ');
  return { line, parts };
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
    .then(({ snap, errors, report, skipped = [], warned = [], nothing, statusFile }) => {
      if (nothing) return current;
      const usable = Object.values(snap.sources).some(s => !s.missing);
      if (usable) current = snap;
      if (usable && builtHook && !only) { try { Promise.resolve(builtHook(snap)).catch(() => {}); } catch { /* never breaks the build */ } }
      const { missing, stale } = staleParts(snap);
      const fr = freshnessReport(snap);
      // loud: ERROR when a required part has no copy at all, WARNING when a part warned in this build (a stale part: once an hour)
      log({ target: 'navai_snapshot_built', allowed: true, ok: usable && !missing.length, severity: !usable || missing.length ? 'ERROR' : warned.length ? 'WARNING' : 'INFO',
        freshness: fr.line, missing, stale, status_file: statusFile, ...(skipped.length ? { unchanged: skipped } : {}),
        ...(only ? { retry_only: only } : {}), entries: snap.count, carried: snap.carried, build_ms: snap.buildMs,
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
  lastStaleTry = 0; lastWarnAt = {};
  current = snap; building = null; lastStart = snap ? Date.now() : 0;
  if (!keepCopies) { good = {}; diskLoaded = false; }
  if (timer) { clearInterval(timer); timer = null; }
}
export const _current = () => current;
export const _copyForTest = name => good[name] || null;
