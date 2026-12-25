// Item E1 (24 Dec 2026): each snapshot part (stock, sales, ads, P&L, logistics…) loads independently with retries and its
// own log line; one failed, slow or broken download (ads-data.json) never drops another part; a missing or stale part is
// reported loudly (severity ERROR / WARNING) and a stale part is re-loaded after STALE_RETRY_MS, not after an hour.
// Pinned dashboard files at rev 9e21a951 served through a fake fetch. No network, no BigQuery.
import path from 'path';
import os from 'os';
import { rmSync } from 'fs';
const SNAP_DIR = path.join(os.tmpdir(), `navai-snap-parts-${process.pid}`);
process.env.NAVAI_SNAPSHOT_DIR = SNAP_DIR;
process.env.LOG_STDOUT = 'true';
const logs = [];
const origErr = process.stderr.write.bind(process.stderr);
process.stderr.write = (s, ...a) => { try { const o = JSON.parse(String(s)); if (o?.target?.startsWith('navai_snapshot')) { logs.push(o); return true; } } catch {} return origErr(s, ...a); };
const { readFiles } = await import('./build-navai-snapshot.mjs');
const { SNAPSHOT_FILES } = await import('../lib/snapshot.js');
const L = await import('../lib/snapshotLive.js');
L._setRetryWaitForTest(0);

let bad = 0;
const check = (name, ok, detail = '') => { if (!ok) bad++; console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${!ok && detail ? ` — ${detail}` : ''}`); };

const pinned = readFiles({ rev: '9e21a951' });
const stamp = (d, iso) => (d ? { ...d, lastSnapshotUpdated: iso, asOf: iso } : d);
const nowIso = () => new Date().toISOString();
// every part fresh "now" (the pinned data times are hours old by the time this runs)
const fresh = () => Object.fromEntries(Object.entries(pinned).map(([k, d]) => [k, stamp(d, nowIso())]));
const nameOf = url => String(url).split('/').pop().replace(/\.json$/, '');
const serve = (files, hooks = {}) => async url => {
  const n = nameOf(url);
  if (hooks[n]) { const r = await hooks[n](); if (r) return r; }
  const d = files[n];
  return d ? { ok: true, status: 200, text: async () => JSON.stringify(d) } : { ok: false, status: 404, text: async () => '' };
};
const partLogs = name => logs.filter(l => l.target === 'navai_snapshot_part' && l.part === name);
const builtLogs = () => logs.filter(l => l.target === 'navai_snapshot_built');

// 1. Stock and ads load together (the canary 00162 build had both)
L._resetForTest(null); rmSync(SNAP_DIR, { recursive: true, force: true });
let files = fresh();
const a = await L.buildLiveSnapshot({ fetchImpl: serve(files) });
check('both parts load: stock rows + ads daily', a.snap.inventory?.rows?.length > 1000 && !!a.snap.adsDaily, `inv ${a.snap.inventory?.rows?.length} ads ${!!a.snap.adsDaily}`);
check('every required part ok', SNAPSHOT_FILES.filter(n => n !== 'logistics-data-forward-lastmonth').every(n => a.report[n]?.status === 'ok'), JSON.stringify(Object.fromEntries(Object.entries(a.report).map(([k, v]) => [k, v.status]))));
check('one log line per part', SNAPSHOT_FILES.every(n => partLogs(n).length === 1), SNAPSHOT_FILES.map(n => `${n}:${partLogs(n).length}`).join(' '));
check('optional part not on the dashboard yet → INFO, not WARNING', partLogs('logistics-data-forward-lastmonth')[0]?.status === 'not_found' && partLogs('logistics-data-forward-lastmonth')[0]?.severity === 'INFO');
check('part log carries status, kb, ms, attempts, as-of, age', (() => { const l = partLogs('inv-data-7d')[0]; return l?.status === 'ok' && l.kb > 0 && typeof l.ms === 'number' && l.attempts === 1 && !!l.asOf && typeof l.age_h === 'number' && l.severity === 'INFO'; })(), JSON.stringify(partLogs('inv-data-7d')[0]));

// 2. Ads download fails on every attempt, no earlier copy: stock and all other parts still load
L._resetForTest(null); rmSync(SNAP_DIR, { recursive: true, force: true }); logs.length = 0;
let adsCalls = 0;
const b = await L.buildLiveSnapshot({ fetchImpl: serve(files, { 'ads-data': async () => { adsCalls++; throw new Error('The operation was aborted due to timeout'); } }) });
check('ads fails → stock still loads', b.snap.inventory?.rows?.length > 1000 && !b.snap.adsDaily);
check('ads fails → retried (1 + RETRIES attempts)', adsCalls === 1 + L.RETRIES && b.report['ads-data']?.attempts === 1 + L.RETRIES, `${adsCalls} calls`);
check('ads fails → only ads in error; sales, P&L, logistics ok', b.report['ads-data']?.status === 'error' && ['pnl-data', 'pnl-data-lastmonth', 'logistics-data-forward', 'inv-data-7d', 'customer-data'].every(n => b.report[n]?.status === 'ok'));
check('ads part log is a WARNING with the error', partLogs('ads-data')[0]?.severity === 'WARNING' && /timeout/.test(partLogs('ads-data')[0]?.error || ''));

// 3. A transient failure is retried and succeeds
L._resetForTest(null); rmSync(SNAP_DIR, { recursive: true, force: true }); logs.length = 0;
let invCalls = 0;
const c = await L.buildLiveSnapshot({ fetchImpl: serve(files, { 'inv-data-7d': async () => (++invCalls === 1 ? { ok: false, status: 503, text: async () => '' } : null) }) });
check('stock 503 then ok → loaded on attempt 2', c.report['inv-data-7d']?.status === 'ok' && c.report['inv-data-7d'].attempts === 2 && c.snap.inventory?.rows?.length > 1000, JSON.stringify(c.report['inv-data-7d']));

// 4. Broken ads JSON / very slow ads: never drops stock
L._resetForTest(null); rmSync(SNAP_DIR, { recursive: true, force: true }); logs.length = 0;
const d = await L.buildLiveSnapshot({ fetchImpl: serve(files, { 'ads-data': async () => ({ ok: true, status: 200, text: async () => '{"ads": [1,2' }) }) });
check('broken ads JSON → parse error on ads only, stock loads', /parse/.test(d.report['ads-data']?.error || '') && d.snap.inventory?.rows?.length > 1000 && d.report['inv-data-7d']?.status === 'ok');
L._resetForTest(null); rmSync(SNAP_DIR, { recursive: true, force: true }); logs.length = 0;
const order = [];
const e = await L.buildLiveSnapshot({ fetchImpl: async url => { const n = nameOf(url); if (n === 'ads-data') await new Promise(r => setTimeout(r, 400)); const r = await serve(files)(url); order.push(n); return r; } });
check('slow ads → stock finished first and still loaded', order.indexOf('inv-data-7d') < order.indexOf('ads-data') && e.snap.inventory?.rows?.length > 1000 && !!e.snap.adsDaily, order.join(','));

// 5. A part that throws outside fetch (bad payload hook) does not stop the others
L._resetForTest(null); rmSync(SNAP_DIR, { recursive: true, force: true }); logs.length = 0;
L.setPayloadHook(async n => { if (n === 'pnl-data') throw new Error('warm failed'); return null; });
const f = await L.buildLiveSnapshot({ fetchImpl: serve(files) });
L.setPayloadHook(null);
check('payload hook error is contained (pnl-data still ok, stock ok)', f.report['pnl-data']?.status === 'ok' && f.report['pnl-data'].pnl_warm?.error && f.snap.inventory?.rows?.length > 1000);

// 6. Loud report: required part missing → ERROR; stale part → WARNING, listed
L._resetForTest(null); rmSync(SNAP_DIR, { recursive: true, force: true }); logs.length = 0;
await L.refreshSnapshot({ force: true, fetchImpl: serve({ ...files, 'inv-data-7d': null }) });
let bl = builtLogs().at(-1);
check('stock file missing → built log ok:false, severity ERROR, missing lists it', bl?.ok === false && bl.severity === 'ERROR' && bl.missing.includes('inv-data-7d'), JSON.stringify({ ok: bl?.ok, sev: bl?.severity, missing: bl?.missing }));
check('stock missing → its part log is ERROR', partLogs('inv-data-7d').at(-1)?.severity === 'ERROR');
check('stock missing → other parts still served', L._current()?.entries && Object.keys(L._current().entries).length > 100);

L._resetForTest(null); rmSync(SNAP_DIR, { recursive: true, force: true }); logs.length = 0;
const old = new Date(Date.now() - 4.3 * 3600e3).toISOString();
const staleFiles = { ...files, 'inv-data-7d': stamp(pinned['inv-data-7d'], old) };
await L.refreshSnapshot({ force: true, fetchImpl: serve(staleFiles) });
bl = builtLogs().at(-1);
check('stock 4.3 h old → built log severity WARNING, stale lists it', bl?.severity === 'WARNING' && bl.stale.includes('inv-data-7d') && bl.missing.length === 0, JSON.stringify({ sev: bl?.severity, stale: bl?.stale, missing: bl?.missing }));
check('stale part log flags stale + age', partLogs('inv-data-7d').at(-1)?.stale === true && partLogs('inv-data-7d').at(-1)?.age_h >= 4.2);
check('staleParts() names the stale stock part', L.staleParts(L._current()).stale.includes('inv-data-7d'));

// 7. Stale retry: before STALE_RETRY_MS nothing happens; after it, only the stale part is re-downloaded
let fetched = [];
const newer = { ...files, 'inv-data-7d': stamp(pinned['inv-data-7d'], nowIso()) };
const counting = async url => { fetched.push(nameOf(url)); return serve(newer)(url); };
await L.refreshSnapshot({ fetchImpl: counting });
check('within 10 min: no re-download', fetched.length === 0, fetched.join(','));
const realNow = Date.now;
Date.now = () => realNow() + L.STALE_RETRY_MS + 1000;
try {
  await L.refreshSnapshot({ fetchImpl: counting });
} finally { Date.now = realNow; }
bl = builtLogs().at(-1);
check('after 10 min: only the stale part is downloaded (plus the small data-status.json)', fetched.filter(n => n !== 'data-status').join(',') === 'inv-data-7d', fetched.join(','));
check('after retry: stock fresh, other parts kept, log says retry_only', L.staleParts(L._current()).stale.length === 0 && L._current().inventory?.rows?.length > 1000 && !!L._current().adsDaily && bl?.retry_only?.includes('inv-data-7d') && bl.severity === 'INFO', JSON.stringify({ stale: L.staleParts(L._current()).stale, ro: bl?.retry_only, sev: bl?.severity }));
check('after retry: P&L entries still present', Object.keys(L._current().entries).some(k => k.startsWith('gross_revenue|')));

L._resetForTest(null);
rmSync(SNAP_DIR, { recursive: true, force: true });
console.log(bad ? `\n${bad} problem(s)` : '\nAll checks passed');
process.exit(bad ? 1 : 0);
