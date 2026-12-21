// lib/pnlCache.js (Phase 2 step 2): P&L result cache + pre-warm from the snapshot's pnl-data files, offline (stub page run).
import assert from 'node:assert/strict';
import os from 'os';
import path from 'path';
process.env.NAVAI_SNAPSHOT_DIR = path.join(os.tmpdir(), `navai-pnl-cache-test-${process.pid}`);
const { pnlCacheGet, pnlCachePut, warmFromPayload, warmTabs, _resetPnlCache } = await import('../lib/pnlCache.js');
const { runPnlTool } = await import('../lib/pnlTool.js');
const { buildLiveSnapshot, setPayloadHook, _resetForTest } = await import('../lib/snapshotLive.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }; const eq = (a, b, m) => { assert.equal(a, b, m); n++; };

const summary = (gross) => ({ gross, net: gross * 0.7, returnRev: gross * 0.21, cogs: gross * 0.28, gm: gross * 0.42, snd: gross * 0.14, cm1: gross * 0.28, spend: gross * 0.23, cm2: gross * 0.05, orders: 181290, units: 248797,
  kpi: { cogsPct: 40, gmPct: 60, sndPct: 19.5, cm1Pct: 40.5, spendPct: 32.5, cm2Pct: 8, roas: 3.91 }, margins: { 'Arch Support Insoles': { cat: 'Orthotics', excRev: 5e6, cm1: 2e6, spend: 1e6, cm2: 1e6 } } });

eq(warmTabs({}).join(), 'shopify,amazon', 'default warm channels: D2C, Amazon');
eq(warmTabs({ NAVAI_PNL_WARM: '' }).length, 0, 'off');

// warm from a payload
_resetPnlCache();
const runs = [];
const run = async ({ tab, start, end, data }) => { runs.push(`${tab}|${start}|${end}|${!!data}`); if (tab === 'amazon') throw new Error('page did not report'); return summary(323263087); };
const rep = await warmFromPayload('pnl-data-lastmonth', { mtdStart: '2026-11-01', mtdEnd: '2026-11-30', asOf: '2026-12-21T01:26:50Z' }, run);
eq(runs.join(';'), 'shopify|2026-11-01|2026-11-30|true;amazon|2026-11-01|2026-11-30|true', 'each warm channel run on the payload in memory');
eq(rep.tabs.join(), 'shopify'); ok(/amazon: page did not report/.test(rep.failed[0]), 'a failed channel is reported, never thrown');
eq(await warmFromPayload('customer-data', { mtdStart: 'x', mtdEnd: 'y' }, run), null, 'other files are not warmed');
const hit = pnlCacheGet('shopify', '2026-11-01', '2026-11-30');
ok(hit && hit.source === 'warm' && hit.asOf === '2026-12-21T01:26:50Z');
ok(pnlCacheGet('shopify', '2026-11-01', '2026-11-30', Date.now() + 3 * 3600e3) === null, 'a warm entry lasts until the next builds, not more than 2.5 h');

// the pnl tool answers from the cache: no page run, data time printed
_resetPnlCache();
pnlCachePut('shopify', '2026-11-01', '2026-11-30', { summary: summary(323263087), asOf: '2026-12-21T01:26:50Z', source: 'warm' });
const t0 = Date.now();
const r = await runPnlTool({ channel: 'd2c', start: '2026-11-01', end: '2026-11-30', breakdown: true });
ok(Date.now() - t0 < 5000, 'no page run');
ok(r.text.startsWith('P&L → D2C · 2026-11-01 to 2026-11-30'), r.text.slice(0, 80));
ok(/^gross_revenue_inc_gst\t₹32\.33 Cr \(raw 323263087\)$/m.test(r.text), 'values from the cached summary');
ok(/^Data as of: 2026-12-21T01:26:50Z \(the P&L page's hourly data file\)$/m.test(r.text), 'data time printed');
ok(/Arch Support Insoles/.test(r.text), 'product margins kept');

// LRU: at most 24 entries
_resetPnlCache();
for (let i = 0; i < 30; i++) pnlCachePut('shopify', `2026-01-${String(i + 1).padStart(2, '0')}`, 'e', { summary: {}, source: 'live' });
eq(pnlCacheGet('shopify', '2026-01-01', 'e'), null, 'oldest dropped');
ok(pnlCacheGet('shopify', '2026-01-30', 'e'), 'newest kept');

// the snapshot build calls the hook with each parsed payload and logs the warm report
_resetPnlCache(); _resetForTest(null);
const files = { 'pnl-data-lastmonth': { totalRev: 1, mtdStart: '2026-11-01', mtdEnd: '2026-11-30', asOf: 'A', chMap: {} }, 'pnl-data': { totalRev: 1, mtdStart: '2026-12-01', mtdEnd: '2026-12-20', asOf: 'B', chMap: {} } };
const fakeFetch = async url => { const name = /\/([\w-]+)\.json$/.exec(url)[1]; return files[name] ? { ok: true, status: 200, text: async () => JSON.stringify(files[name]) } : { ok: false, status: 404 }; };
const seenHook = [];
setPayloadHook((name, data) => { seenHook.push(`${name}:${data.mtdStart}`); return warmFromPayload(name, data, async () => summary(1e8), { tabs: ['shopify'] }); });
const live = await buildLiveSnapshot({ fetchImpl: fakeFetch });
setPayloadHook(null);
eq(seenHook.sort().join(), 'pnl-data-lastmonth:2026-11-01,pnl-data:2026-12-01', 'hook gets each parsed file');
ok(live.report['pnl-data'].pnl_warm?.tabs?.[0] === 'shopify' && live.report['pnl-data-lastmonth'].pnl_warm?.range === '2026-11-01..2026-11-30', JSON.stringify(live.report));
ok(pnlCacheGet('shopify', '2026-12-01', '2026-12-20'), 'MTD warmed');
console.log(`test-pnl-cache: ${n} checks passed`);
process.exit(0);
