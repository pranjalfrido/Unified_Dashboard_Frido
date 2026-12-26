// Items F2 / F3 (25 Dec 2026): the snapshot reads each file's real run time from data-status.json (the dashboard job commits a
// data file only when its content changed: pnl-data.json kept its 05:26 UTC stamp until 13:31 UTC on 24 Dec while the job ran
// hourly, so the lane called it 7.9 h old); daily files get 30 h, hourly 3 h; a file whose status time has not moved is not
// downloaded again, other downloads are conditional (ETag → 304); a stale part logs one WARNING an hour; every build logs a
// data-freshness line with each file's age. Pinned files served through a fake fetch. No network, no BigQuery.
//   node scripts/test-snapshot-freshness.mjs
import path from 'path';
import os from 'os';
import { rmSync } from 'fs';
const SNAP_DIR = path.join(os.tmpdir(), `navai-snap-fresh-${process.pid}`);
process.env.NAVAI_SNAPSHOT_DIR = SNAP_DIR;
process.env.LOG_STDOUT = 'true';
const logs = [];
const origErr = process.stderr.write.bind(process.stderr);
process.stderr.write = (s, ...a) => { try { const o = JSON.parse(String(s)); if (o?.target?.startsWith('navai_snapshot')) { logs.push(o); return true; } } catch {} return origErr(s, ...a); };
const { readFiles } = await import('./build-navai-snapshot.mjs');
const { maxAgeHours, SNAPSHOT_FILES } = await import('../lib/snapshot.js');
const L = await import('../lib/snapshotLive.js');
const { fastAnswer } = await import('../lib/fastLane.js');
const { pnlCachePut, pnlCacheGet, touchWarm } = await import('../lib/pnlCache.js');
L._setRetryWaitForTest(0);

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const H = 3600e3;
const iso = ms => new Date(ms).toISOString();
const pinned = readFiles({ rev: '9e21a951' });
const nameOf = url => String(url).split('/').pop().replace(/\.json$/, '');
const stampAll = (d, t) => (d ? { ...d, ...(d.lastSnapshotUpdated ? { lastSnapshotUpdated: t } : {}), asOf: t } : d);
// a fake dashboard: files (with an ETag each), data-status.json, request log with conditional headers
function dashboard(files, status) {
  const reqs = [];
  const etag = name => `"${name}-${JSON.stringify(files[name]?.asOf || '').length}-${files[name]?.asOf}"`;
  const fetchImpl = async (url, opts = {}) => {
    const n = nameOf(url); reqs.push({ n, inm: opts.headers?.['If-None-Match'] || null });
    if (n === 'data-status') return status ? { ok: true, status: 200, text: async () => JSON.stringify(status) } : { ok: false, status: 404, text: async () => '' };
    const d = files[n];
    if (!d) return { ok: false, status: 404, text: async () => '' };
    const e = etag(n);
    if (opts.headers?.['If-None-Match'] === e) return { ok: false, status: 304, headers: { get: k => (k === 'etag' ? e : null) }, text: async () => '' };
    return { ok: true, status: 200, headers: { get: k => (k === 'etag' ? e : k === 'last-modified' ? 'Thu, 24 Dec 2026 05:26:00 GMT' : null) }, text: async () => JSON.stringify(d) };
  };
  return { fetchImpl, reqs };
}
const statusFor = (map) => ({ generatedAt: iso(Date.now()), files: Object.fromEntries(Object.entries(map).map(([k, t]) => [`${k}.json`, typeof t === 'string' ? { asOf: t } : t])) });
const partLogs = name => logs.filter(l => l.target === 'navai_snapshot_part' && l.part === name);
const builtLogs = () => logs.filter(l => l.target === 'navai_snapshot_built');
const reset = () => { L._resetForTest(null); rmSync(SNAP_DIR, { recursive: true, force: true }); logs.length = 0; };

// limits
ok(maxAgeHours('customer-data') === 30 && maxAgeHours('return-analysis-data') === 30 && maxAgeHours('pnl-data') === 3 && maxAgeHours('inv-data-7d') === 3, 'limits: daily files 30 h, hourly 3 h');

// 1. Golden 24 Dec: pnl-data.json still stamped 05:26 UTC (content unchanged since), data-status says the 13:26 UTC run → fresh
reset();
const T0 = Date.now();
const files = Object.fromEntries(Object.entries(pinned).map(([k, d]) => [k, stampAll(d, iso(T0 - 0.5 * H))]));
files['pnl-data'] = stampAll(pinned['pnl-data'], iso(T0 - 7.9 * H));
files['customer-data'] = stampAll(pinned['customer-data'], iso(T0 - 52.8 * H));
files['return-analysis-data'] = stampAll(pinned['return-analysis-data'], iso(T0 - 20 * H));
const st = statusFor(Object.fromEntries(Object.keys(files).filter(k => files[k]).map(k => [k, k === 'pnl-data' ? iso(T0 - 0.3 * H) : files[k].lastSnapshotUpdated ? { asOf: files[k].asOf, lastSnapshotUpdated: files[k].lastSnapshotUpdated } : files[k].asOf])));
const D = dashboard(files, st);
let snap = await L.refreshSnapshot({ force: true, fetchImpl: D.fetchImpl });
const pl = partLogs('pnl-data')[0];
ok(Math.abs(Date.parse(snap.sources['pnl-data'].asOf) - (T0 - 0.3 * H)) < 1000 && pl?.time_from === 'data-status' && !pl.stale, `pnl-data takes its data-status time (0.3 h), not the 7.9 h file stamp (${JSON.stringify(pl)})`);
const ent = Object.values(snap.entries).find(e => e.source === 'pnl-data' && !e.carried);
ok(ent && Math.abs(Date.parse(ent.asOf) - (T0 - 0.3 * H)) < 1000, 'entries carry the data-status time too (answers say "data as of" that time)');
const kal = fastAnswer(snap, 'D2C revenue 15th dec', { now: new Date() });
ok(kal.ok && !kal.grid, `lane answers from the snapshot, not stale (${kal.reason || 'ok'})`);
ok(!partLogs('return-analysis-data')[0]?.stale, 'return-analysis-data at 20 h: within its 30 h limit');
ok(partLogs('customer-data')[0]?.stale === true && partLogs('customer-data')[0]?.severity === 'WARNING' && partLogs('customer-data')[0]?.limit_h === 30, 'customer-data at 52.8 h: stale against 30 h, WARNING');
// F3: data-freshness line
const b1 = builtLogs().at(-1);
ok(typeof b1?.freshness === 'string' && /customer-data 52\.8 h STALE \(limit 30 h\)/.test(b1.freshness) && /pnl-data 0\.3 h/.test(b1.freshness) && /return-analysis-data 20 h/.test(b1.freshness), `built log has the freshness line (${b1?.freshness})`);
ok(b1.freshness.startsWith('customer-data'), 'freshness line: oldest first');
ok(SNAPSHOT_FILES.every(f => b1.freshness.includes(f)), 'freshness line lists every dashboard file');
ok(/logistics-data-forward-lastmonth not on the dashboard/.test(b1.freshness), 'optional file not on the dashboard is named as such');
ok(!D.reqs.some(r => r.n === 'logistics-data-forward-lastmonth') && partLogs('logistics-data-forward-lastmonth')[0]?.severity === 'INFO', 'optional file not listed in data-status: not requested, INFO');
ok(b1.status_file === 'ok' && b1.severity === 'WARNING', `built: status file read, WARNING for the stale part (${b1.status_file} ${b1.severity})`);
const fr = L.freshnessReport(snap);
ok(fr.parts.find(p => p.part === 'customer-data')?.stale && !fr.parts.find(p => p.part === 'pnl-data')?.stale, 'freshnessReport() parts');

// 2. Next hourly build: nothing moved at the source (status times unchanged) → nothing re-downloaded; stale part: INFO (warned < 1 h ago)
D.reqs.length = 0; logs.length = 0;
snap = await L.refreshSnapshot({ force: true, fetchImpl: D.fetchImpl });
ok(D.reqs.map(r => r.n).join() === 'data-status', `unchanged status times → only data-status.json fetched (${D.reqs.map(r => r.n).join()})`);
ok(partLogs('pnl-data')[0]?.status === 'unchanged' && partLogs('customer-data')[0]?.status === 'unchanged', 'parts logged as unchanged');
ok(partLogs('customer-data')[0]?.severity === 'INFO' && partLogs('customer-data')[0]?.warned_recently === true, `stale part within the hour: INFO, not another WARNING (${partLogs('customer-data')[0]?.severity})`);
ok(builtLogs().at(-1)?.severity === 'INFO' && builtLogs().at(-1)?.unchanged?.length >= 7, 'built log INFO; unchanged parts listed');
ok(snap.inventory?.rows?.length > 1000 && !!snap.adsDaily, 'snapshot still complete');

// 3. The stale-part retry (every 10 min): customer-data unchanged at the source → no download, no log at all
logs.length = 0; D.reqs.length = 0;
const realNow = Date.now;
Date.now = () => realNow() + L.STALE_RETRY_MS + 1000;
try { await L.refreshSnapshot({ fetchImpl: D.fetchImpl }); } finally { Date.now = realNow; }
ok(D.reqs.every(r => r.n === 'data-status') && logs.length === 0, `stale retry, source unchanged: no file download, no log (${D.reqs.map(r => r.n).join()} / ${logs.length} logs)`);

// 4. The job ran again (pnl-data status time moved, content the same): conditional download → 304, copy kept, time moved
const T1 = T0 + 0.2 * H;
st.files['pnl-data.json'] = { asOf: iso(T1) };
D.reqs.length = 0; logs.length = 0;
let touched = null;
L.setUnchangedHook((name, asOf) => { if (name === 'pnl-data') touched = asOf; });
pnlCachePut('overview', '2026-12-01', '2026-12-23', { summary: { x: 1 }, asOf: iso(T0 - 7.9 * H), source: 'warm', file: 'pnl-data' }, realNow() - 2.4 * H);
snap = await L.refreshSnapshot({ force: true, fetchImpl: D.fetchImpl });
L.setUnchangedHook(null);
const pr = D.reqs.find(r => r.n === 'pnl-data');
ok(pr && pr.inm, `pnl-data requested with If-None-Match (${JSON.stringify(pr)})`);
ok(partLogs('pnl-data')[0]?.status === 'not_modified' && partLogs('pnl-data')[0]?.kb === 0, `304 → not_modified, 0 KB (${JSON.stringify(partLogs('pnl-data')[0])})`);
ok(Math.abs(Date.parse(snap.sources['pnl-data'].asOf) - T1) < 1000, 'kept copy takes the new data-status time');
ok(Object.values(snap.entries).filter(e => e.source === 'pnl-data' && !e.carried).every(e => Math.abs(Date.parse(e.asOf) - T1) < 1000), 'every pnl-data entry moved to the new time');
ok(touched && Math.abs(Date.parse(touched) - T1) < 1000, 'unchanged hook called with the new time (P&L warm summaries kept)');
ok(D.reqs.filter(r => r.n !== 'data-status').map(r => r.n).join() === 'pnl-data', `only the part whose status moved is requested (${D.reqs.map(r => r.n).join()})`);

// 5. touchWarm keeps a warm P&L summary that would expire (2.5 h) and gives it the file's newer time
pnlCachePut('d2c', '2026-12-01', '2026-12-23', { summary: { y: 1 }, asOf: 'old', source: 'warm', file: 'pnl-data' }, realNow() - 2.4 * H);
ok(touchWarm('pnl-data', iso(T1)) >= 1, 'touchWarm touches the file\'s warm summaries');
const hit = pnlCacheGet('d2c', '2026-12-01', '2026-12-23', realNow() + 0.5 * H);
ok(hit && hit.asOf === iso(T1), 'warm summary still served after the original 2.5 h, with the new time');
ok(touchWarm('pnl-data-lastmonth', iso(T1)) === 0, 'other files\' summaries untouched');

// 6. One WARNING per stale part per hour: after WARN_EVERY_MS the stale part warns again
logs.length = 0;
Date.now = () => realNow() + L.WARN_EVERY_MS + 60e3;
try { await L.buildLiveSnapshot({ fetchImpl: D.fetchImpl, now: Date.now() }); } finally { Date.now = realNow; }
ok(partLogs('customer-data')[0]?.severity === 'WARNING', `an hour later the stale part warns again (${partLogs('customer-data')[0]?.severity})`);

// 7. No data-status.json (older dashboard): the file's own stamps, as before; the build still works
reset();
const D2 = dashboard(files, null);
snap = await L.refreshSnapshot({ force: true, fetchImpl: D2.fetchImpl });
ok(snap.inventory?.rows?.length > 1000 && Math.abs(Date.parse(snap.sources['pnl-data'].asOf) - (T0 - 7.9 * H)) < 1000 && builtLogs().at(-1)?.status_file === 'not_found', 'no status file: own stamps, status_file not_found');
ok(partLogs('pnl-data')[0]?.stale === true, 'then pnl-data at 7.9 h is stale (and the lane uses the grid, test-stale-sales.mjs)');

// 8. A status time OLDER than the file's own stamp never moves the time back
reset();
const st3 = statusFor({ 'pnl-data': iso(T0 - 20 * H) });
snap = await L.refreshSnapshot({ force: true, fetchImpl: dashboard(files, st3).fetchImpl });
ok(Math.abs(Date.parse(snap.sources['pnl-data'].asOf) - (T0 - 7.9 * H)) < 1000, 'older status time ignored');

rmSync(SNAP_DIR, { recursive: true, force: true });
console.log(`snapshot freshness (items F2/F3): ${n} checks passed${fails.length ? `, ${fails.length} FAILED:\n  FAIL ${fails.join('\n  FAIL ')}` : ''}`);
process.exit(fails.length ? 1 : 0);
