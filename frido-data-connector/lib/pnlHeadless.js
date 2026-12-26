// P&L for the Pulse `pnl` tool — TEMPORARY COPY of the P&L page logic (docs/BACKLOG.md: replace with a shared module).
// It runs the dashboard's own PnLPage component (vendor/pnl/pnl-bundle.mjs, built from origin/main by
// scripts/build-pnl-bundle.mjs) in a headless DOM in its existing `summaryOnly` mode, with the same /api/bq payload the
// P&L screen gets, and reads the numbers the page itself computes (gross, net, COGS, SnD, CM1, CM1 %, COGS %, marketing %).
import { JSDOM } from 'jsdom';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { getBQ } from './bigquery.js';
import { dashAuth } from './dashboardApi.js';

const DASH = process.env.DASHBOARD_URL || 'https://frido-navigator.vercel.app';
const CACHE_MS = 30 * 60 * 1000;
const payloadCache = new Map();
// 25 Dec (canary 00170-fed ran out of heap twice after ~800 scorecard turns): every new date range added a parsed /api/bq
// payload here that was never removed. Now: expired entries are dropped and at most PAYLOAD_MAX ranges are kept (LRU).
export const PAYLOAD_MAX = Number(process.env.NAVAI_PNL_PAYLOADS) || 6;
export function rememberPayload(key, data, now = Date.now()) {
  for (const [k, v] of payloadCache) if (now - v.at >= CACHE_MS) payloadCache.delete(k);
  payloadCache.delete(key);
  payloadCache.set(key, { at: now, data });
  while (payloadCache.size > PAYLOAD_MAX) payloadCache.delete(payloadCache.keys().next().value);
}
export const _payloadCacheKeys = () => [...payloadCache.keys()];
let PnLPage = null;
let domReady = false;

const realFetch = globalThis.fetch.bind(globalThis);

// The page's authFetch passes `headers` as a Headers object. Spreading one gives {} and silently dropped Content-Type, so
// /api/cogs-monthly got no body and answered 400; the page treats that as "no COGS rows" and falls back to its estimate
// (found 2026-11-24: D2C Oct COGS 47.3% on the canary vs 41.9% on the page). Merge through Headers instead.
export function mergeHeaders(h) {
  const out = new Headers(h || {});
  for (const [k, v] of Object.entries(dashAuth())) out.set(k, v);
  return out;
}
const installed = [];   // DOM globals we added, removed again after every run (the Anthropic SDK refuses to start when window exists)
let chain = Promise.resolve();   // one headless render at a time

function setupDom() {
  if (domReady) return;
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: `${DASH}/`, pretendToBeVisual: true });
  const w = dom.window;
  const def = (k, v) => { try { Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); installed.push(k); } catch { /* ignore */ } };
  def('window', w); def('document', w.document); def('navigator', w.navigator);
  def('localStorage', w.localStorage); def('sessionStorage', w.sessionStorage);
  // Only what the page needs. Event / CustomEvent / Node are left alone: Node's fetch (undici) extends the global Event.
  for (const k of ['HTMLElement', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
    if (w[k]) def(k, typeof w[k] === 'function' && !/^[A-Z]/.test(k) ? w[k].bind(w) : w[k]);
  }
  w.matchMedia = w.matchMedia || (q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  def('matchMedia', w.matchMedia);
  class RO { observe() {} unobserve() {} disconnect() {} }
  def('ResizeObserver', RO); w.ResizeObserver = RO;
  def('IntersectionObserver', RO); w.IntersectionObserver = RO;
  // The page fetches relative URLs (/api/cogs-monthly, /snd-rates.json); point them at the dashboard.
  globalThis.fetch = (url, opts) => (typeof url === 'string' && url.startsWith('/') ? realFetch(DASH + url, { ...opts, headers: mergeHeaders(opts && opts.headers) }) : realFetch(url, opts));
  w.fetch = globalThis.fetch;
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
  domReady = true;
}

function teardownDom() {
  for (const k of installed) { try { delete globalThis[k]; } catch { /* ignore */ } }
  installed.length = 0;
  globalThis.fetch = realFetch;
  domReady = false;
}

// B1 (19 Dec 2026): D2C = Shopify India only; International is its own channel (chMap.International). A payload from an API
// that predates B1 still carries International inside chMap.Shopify (and the previous period's), so this moves it out, exactly
// as the dashboard does (src/intlSplit.js splitLegacyIntl; src/navaiPnlConsistency.test.js keeps the two identical). A payload
// that is already split is left alone, so nothing is subtracted twice.
const numOf = v => Number(v) || 0;
function moveIntl(map, rev, excRev, orders, qty, withCounts) {
  if (!map?.Shopify || !(rev > 1)) return;
  const sh = map.Shopify;
  sh.rev = numOf(sh.rev) - rev; sh.excRev = numOf(sh.excRev) - excRev; sh.netRev = numOf(sh.netRev) - excRev;
  const i = map.International || (map.International = withCounts ? { rev: 0, excRev: 0, netRev: 0, orders: 0, qty: 0 } : { rev: 0, excRev: 0, netRev: 0 });
  i.rev = numOf(i.rev) + rev; i.excRev = numOf(i.excRev) + excRev; i.netRev = numOf(i.netRev) + excRev;
  if (withCounts) { i.orders = Math.max(numOf(i.orders), orders); i.qty = Math.max(numOf(i.qty), qty); }
}
export function splitLegacyIntl(data) {
  const tot = data?.international?.totals;
  if (!data || typeof data !== 'object' || !data.chMap || !tot || tot.chMapSplit) return data;
  const ci = data.chMap.International;
  moveIntl(data.chMap, numOf(tot.rev) - numOf(ci?.rev), numOf(tot.excRev) - numOf(ci?.excRev), numOf(tot.orders), numOf(tot.units), true);
  const pi = data.prevChMap?.International;
  moveIntl(data.prevChMap, numOf(data.international.prevRev) - numOf(pi?.rev), numOf(data.international.prevExcRev) - numOf(pi?.excRev), 0, 0, false);
  tot.chMapSplit = true;
  return data;
}

async function loadPayload(start, end) {
  const key = `${start}|${end}`;
  const hit = payloadCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  const r = await fetch(`${DASH}/api/bq`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...dashAuth() }, body: JSON.stringify({ start, end }), signal: AbortSignal.timeout(170000) });
  if (!r.ok) throw new Error(`dashboard /api/bq returned ${r.status}`);
  const data = splitLegacyIntl(await r.json());
  rememberPayload(key, data);
  return data;
}

// Older-month guard (23 Dec 2026). The page code is today's; a payload saved or served in an older shape can be misread by it
// (the 20 Oct saved Sep payload gives D2C net ₹1.77 Cr where Sales says ₹22.7 Cr, and its ratios are then nonsense). The same
// payload carries the Sales page's own channel net (chMap), which the P&L net equals within 2.5% on every current payload
// (checked on 5 saved months, all 11 tabs). More than 10% apart = the period was not read as the page shows it: fail the run,
// so no answer quotes its numbers or ratios.
const SALES_KEY = { shopify: 'Shopify', amazon: 'Amazon', flipkart: 'Flipkart', ebo: 'EBO', offline: 'offline_sales', blinkit: 'Blinkit', zepto: 'Zepto', instamart: 'Instamart', cred: 'CRED', firstcry: 'Firstcry', myntra: 'Myntra' };
export const MISREAD_LIMIT = 0.10;
export function misreadCheck(tab, start, end, data, summary) {
  const salesNet = Number(data?.chMap?.[SALES_KEY[tab]]?.netRev) || 0, pageNet = Number(summary?.net) || 0;
  if (salesNet > 1e5 && Math.abs(pageNet / salesNet - 1) > MISREAD_LIMIT) {
    const L = v => `₹${(v / 1e5).toFixed(2)} L`;
    const err = new Error(`P&L for ${start} to ${end} could not be read as the P&L page shows it (page net ${L(pageNet)} vs Sales net ${L(salesNet)} in the same data — older data shape). Do not quote any P&L number or ratio for this period; say it can't be read from the data.`);
    err.code = 'PNL_MISREAD';
    throw err;
  }
}

// tab: shopify (D2C) | amazon | flipkart | ebo | offline | blinkit | zepto | instamart | cred | firstcry | myntra
// payload: an /api/bq-shaped object already in memory (the snapshot's pnl-data file, lib/pnlCache.js pre-warm); else fetched.
async function runPnlOnce({ tab, start, end, data: payload }) {
  setupDom();
  if (!PnLPage) PnLPage = (await import('../vendor/pnl/pnl-bundle.mjs')).default;
  const data = payload || await loadPayload(start, end);
  const mount = document.createElement('div');
  document.body.appendChild(mount);
  const root = createRoot(mount);
  try {
    const summary = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('P&L page did not report a summary in time')), 90000);
      root.render(React.createElement(PnLPage, {
        data, filters: { start, end }, setFilters() {}, activeTab: tab, setActiveTab() {},
        amzChannelView: 'all', setAmzChannelView() {}, offlineSub: 'all', setOfflineSub() {}, d2cSubCh: 'all', setD2cSubCh() {},
        summaryOnly: true, withMargins: true,
        onSummary: values => { clearTimeout(timer); resolve(values); },
      }));
    });
    misreadCheck(tab, start, end, data, summary);
    return summary;
  } finally {
    root.unmount();
    mount.remove();
  }
}

export function runPnl(args) {
  const run = chain.then(async () => {
    // React schedules a last bit of work just after unmount; removing the DOM globals first made it throw "window is not
    // defined" (logged as uncaughtException on every pnl call, 00112 / 00114). Let it run, then tear down.
    try { return await runPnlOnce(args); } finally { await new Promise(r => setTimeout(r, 30)); teardownDom(); }
  });
  chain = run.catch(() => {});
  return run;
}
