// NAVAI_ANALYST_DATA fixes after canary 00190-rih (31 Dec 2026). MOCK data only (no BigQuery):
//  1. P&L trend / rank: cached months at once; missing months read newest first inside a hard budget; past it a partial answer
//     ("based on N of M months loaded"), never a timeout; the late months finish in the background (one read per month, shared);
//     a partial answer is never cached (series cache, analyst memo) so the next ask gets the full trend.
//  2. "support tickets trend" and other non-sales trends that name a product-like word are not taken by the windows lane
//     (route tests on the windows lane trigger), and reach the analyst's tickets series.
//  3. Logistics trends: weeks with more than 10% of shipments still in transit are marked "open, not final"; the headline compares
//     closed weeks only; the courier ranking leaves out open days.
//   node scripts/test-analyst-data-fixes.mjs
// fixed clock: the mock P&L months (Jun–Nov 2026) are "the last 6 whole months" only from a December 2026 / early-January "now"
process.env.PULSE_NOW ||= '2026-12-31T12:00:00Z';
import fs from 'node:fs';
import { understand } from '../lib/understand/index.js';
import { runAnalyst, _clearAnalystMemo } from '../lib/analyst/engine.js';
import { _clearSeriesCache, getSeries } from '../lib/analyst/series.js';
import { makeMoreProviders, _pnlLoading, OPEN_MAX } from '../lib/analyst/moreSeries.js';
import { rowsFor, channelValues } from '../lib/pnlProduct.js';
import { normaliseAccess, checkPnl } from '../lib/pageAccess.js';
import { TABS } from '../lib/pnlTool.js';
import { buildCatalog } from '../lib/productMatch.js';
import { parseIntent } from '../lib/intent.js';
import { wantsProductWindows, NON_SALES_TOPIC } from '../lib/productWindows.js';

let n = 0, bad = 0;
const ok = (c, m, x = '') => { n++; if (!c) { bad++; console.log(`FAIL ${m}${x ? ` :: ${String(x).slice(0, 700)}` : ''}`); } };
const now = new Date('2026-12-31T06:00:00Z'), today = '2026-12-31';
const U = q => understand(q, { now });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const admin = { email: 'a@myfrido.com', access: normaliseAccess({ isAdmin: true }) };
const pnlTabsFor = user => sc => Object.entries(TABS).filter(([ch, tab]) => tab && tab !== 'all' && (sc.length ? sc.includes(ch) : true)).filter(([, tab], i, a) => a.findIndex(x => x[1] === tab) === i).map(([ch, tab]) => ({ scope: ch, tab, ok: checkPnl(user, tab).ok }));

// ── 1. P&L budget ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const CM2 = { shopify: { '2026-06': 8, '2026-07': 9, '2026-08': 10, '2026-09': 11, '2026-10': 12, '2026-11': 14 }, amazon: { '2026-10': 5, '2026-11': 4 }, flipkart: { '2026-10': 3, '2026-11': 9 } };
const summ = (tab, k) => { const p = CM2[tab]?.[k]; if (p == null) return null; const net = 1e7; return { units: 1000, orders: 900, gross: 1.3e7, net, cm1: net * 0.3, cm2: net * p / 100, gm: net * 0.6, snd: net * 0.1, cogs: net * 0.4, spend: net * 0.16, returnRev: 1e6, kpi: { cm2Pct: p, cm1Pct: 30, gmPct: 60, sndPct: 10, cogsPct: 40, spendPct: 16 }, fvRows: [] }; };
// a P&L cache: cached months answer at once, others take `slowMs` (the page render) and are cached when done
let cache = new Map(), calls = [], slowMs = 120;
const getSummary = async (tab, start) => {
  const k = `${tab}|${start.slice(0, 7)}`;
  if (cache.has(k)) return cache.get(k);
  calls.push(k);
  await sleep(slowMs);
  const v = { summary: summ(tab, start.slice(0, 7)) };
  cache.set(k, v);
  return v;
};
const prov = budgetMs => makeMoreProviders({ getSummary, pnlTabs: pnlTabsFor(admin), rowsFor, channelValues, fetch: async () => null, budgetMs });
const runP = async (q, budgetMs) => { process.env.NAVAI_ANALYST_DATA = '1'; return runAnalyst(q, { user: admin, reading: U(q), today, providers: prov(budgetMs), now: now.getTime() }); };
const waitIdle = async () => { for (let i = 0; i < 100 && _pnlLoading().length; i++) await sleep(25); };

{
  _clearAnalystMemo(); _clearSeriesCache(); cache = new Map(); calls = [];
  // Oct + Nov already cached (prefetched): both instant; budget 300 ms at 120 ms a month → 2 more read (Sep, Aug), Jul in flight
  cache.set('shopify|2026-11', { summary: summ('shopify', '2026-11') }); cache.set('shopify|2026-10', { summary: summ('shopify', '2026-10') });
  const t0 = Date.now();
  const o = await runP('D2C CM2 trend last 6 months', 300);
  const ms = Date.now() - t0; if (process.env.SHOW) console.log(o.text);
  ok(ms < 700, `1a partial answer comes back inside the budget (${ms} ms)`);
  ok(o?.text && /^Based on [345] of 6 months loaded — the older months are still loading; ask again in a minute for the full trend\.$/m.test(o.text), '1a partial answer says "based on N of 6 months loaded"', o?.text || JSON.stringify(o));
  ok(/Nov 2026: 14\.0%/.test(o.text) && /Oct 2026: 12\.0%/.test(o.text) && !/Jun 2026:/.test(o.text), '1a newest months first: Nov / Oct shown, Jun not yet', o?.text);
  ok(/^D2C CM2 %: up \+\d\.0 pp — \d+\.0% in (Jul|Aug|Sep) 2026 → 14\.0% in Nov 2026\./.test(o.text), '1a headline over the months loaded', o?.text);
  ok(/months loaded\)/.test(o.text.split('\n').pop()) || /months loaded/.test(o.text), '1a method line names the partial load');
  ok(!calls.includes('shopify|2026-11') && !calls.includes('shopify|2026-10'), '1a cached months are not read again');
  await waitIdle();
  ok(['2026-06', '2026-07', '2026-08', '2026-09'].every(k => cache.has(`shopify|${k}`)), '1b the late months finished loading in the background');
  ok(new Set(calls).size === calls.length, '1b no month read twice (one shared read per month)', calls.join(','));
  // next ask: the series cache / memo did not keep the partial answer → full trend now, no partial note
  const o2 = await runP('D2C CM2 trend last 6 months', 300);
  ok(o2?.text && /^D2C CM2 %: up \+6\.0 pp — 8\.0% in Jun 2026 → 14\.0% in Nov 2026\./.test(o2.text) && !/Based on/.test(o2.text), '1c the next ask: the full 6-month trend (partial answer never cached)', o2?.text || JSON.stringify(o2));
  const before = calls.length;
  const o3 = await runP('D2C CM2 trend last 6 months', 300);
  ok(o3?.text === o2.text && calls.length === before, '1c a full answer is cached as before (no new reads)');
}
{
  // nothing cached and a budget shorter than one month → a quick "still loading" answer, not a timeout or a decline
  _clearAnalystMemo(); _clearSeriesCache(); cache = new Map(); calls = []; slowMs = 200;
  const t0 = Date.now();
  const o = await runP('D2C CM2 trend last 6 months', 50);
  ok(Date.now() - t0 < 400 && o?.text && /still loading \(0 of 6 ready\)\. Ask again in a minute for the trend\./.test(o.text) && !o.declined, '1d cold cache + tiny budget: "still loading (0 of 6 ready)", fast', o?.text || JSON.stringify(o));
  await waitIdle();
  ok(cache.size === 6 && new Set(calls).size === calls.length, '1d all 6 months loaded in the background, each once', calls.join(','));
  slowMs = 120;
}
{
  // two asks at once share the in-flight reads (no duplicate page renders)
  _clearAnalystMemo(); _clearSeriesCache(); cache = new Map(); calls = [];
  await Promise.all([runP('D2C CM2 trend last 6 months', 150), (async () => { await sleep(10); _clearSeriesCache(); _clearAnalystMemo(); return runP('D2C CM2 trend last 6 months', 150); })()]);
  await waitIdle();
  ok(new Set(calls).size === calls.length && calls.length === 6, '1e concurrent asks: each month read once', calls.join(','));
}
{
  // channel rank with a budget: partial note when not every channel-month is in
  _clearAnalystMemo(); _clearSeriesCache(); cache = new Map(); calls = [];
  const o = await runP("which channel's CM2 improved most from Oct to Nov?", 300);
  ok(o?.text && /channel-months/.test(o.text), '1f channel rank under the budget: partial or loading note names channel-months', o?.text || JSON.stringify(o));
  await waitIdle();
  _clearAnalystMemo();
  const o2 = await runP("which channel's CM2 improved most from Oct to Nov?", 300);
  ok(o2?.text && /^Flipkart improved most: CM2 % 3\.0% in Oct 2026 → 9\.0% in Nov 2026/.test(o2.text) && !/channel-months loaded/.test(o2.text), '1f next ask: the full ranking', o2?.text || JSON.stringify(o2));
}
{
  // getSeries never caches a partial series
  _clearSeriesCache();
  let k = 0;
  const providers = { pnl: async () => { k++; return { rows: [], partial: { loaded: 1, wanted: 6 } }; } };
  const a = await getSeries('pnl', { months: ['2026-11'], scopes: ['d2c'] }, { user: admin, providers });
  const b = await getSeries('pnl', { months: ['2026-11'], scopes: ['d2c'] }, { user: admin, providers });
  ok(a.partial?.loaded === 1 && !b.cached && k === 2, '1g getSeries: a partial series is passed on and not cached');
  const c = { pnl: async () => ({ rows: [], partial: { loaded: 6, wanted: 6 } }) };
  _clearSeriesCache();
  await getSeries('pnl', { months: ['2026-10'] }, { user: admin, providers: c });
  ok((await getSeries('pnl', { months: ['2026-10'] }, { user: admin, providers: c })).cached === true, '1g a complete series (6 of 6) is cached as before');
}

{
  // heap guard: above NAVAI_PREFETCH_HEAP_MB the background loader stops after the read already in flight
  process.env.NAVAI_PREFETCH_HEAP_MB = '1';
  let k = 0;
  const p = makeMoreProviders({ getSummary: async () => { k++; await sleep(60); return { summary: null }; }, pnlTabs: () => [{ scope: 'd2c', tab: 'shopify', ok: true }], rowsFor: () => [], channelValues: () => null, fetch: async () => null, budgetMs: 20 });
  const r = await p.pnl({ months: ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'], scopes: ['d2c'] });
  await sleep(300);
  ok(r.partial?.wanted === 6 && k === 1, '1h heap guard: only the in-flight month finishes, the rest wait for the next ask', `reads ${k}`);
  delete process.env.NAVAI_PREFETCH_HEAP_MB;
}

// ── 2. windows lane: sales questions only ─────────────────────────────────────────────────────────────────────────────────
{
  const R = (sub, cat, ...codes) => codes.map(c => ({ Product_Code: c, Name: `Frido ${sub} ${c}`, Sub_category: sub, Category_Name: cat }));
  const catalog = buildCatalog([...R('Nasal Strips', 'Personal Care', 'FR-NS-15'), ...R('Lumbar Support Belt', 'Orthotics', 'FR-LSB-M'), ...R('Knee Support', 'Orthotics', 'FR-KS-M'), ...R('Car Comfort Bundle', 'Car', 'FR-CCB')]);
  const names = { products: catalog.products.map(p => ({ sub: p.sub, category: p.category })), categories: ['Personal Care', 'Orthotics', 'Car'] };
  const P = q => parseIntent(q, { now, names });
  const NOT = ['support tickets trend last 8 weeks', 'support tickets trend', 'ticket volume trend for knee support', 'knee support complaints trend', 'knee support complaints last 8 weeks trend', 'customer support interactions trend', 'knee support reviews trend', 'knee support ratings trend last 3 months',
    'nasal strip delivery trend', 'knee support shipments trend', 'nasal strip ndr trend', 'knee support customers trend', 'nasal strip repeat customers trend', 'nasal strip return trend', 'knee support rto trend', 'nasal strip stock trend', 'nasal strip ad spend trend', 'knee support margin trend', 'best week for knee support tickets', 'peak day of support calls'];
  for (const q of NOT) ok(!wantsProductWindows(P(q), q), `2 not the windows lane: "${q}"`);
  const YES = ['last 180 days best sales window of nasal strip atleast of 7 days', 'nasal strip trend', 'knee support trend last 8 weeks', 'nasal strip sales trend', 'best week for knee support', 'lumbar support belt weekly sales', 'worst 10 days for nasal strip', 'nasal strip revenue trend', 'peak day for knee support units'];
  for (const q of YES) ok(!!wantsProductWindows(P(q), q), `2 still the windows lane: "${q}"`);
  ok(!NON_SALES_TOPIC.test('Lumbar Support Belt') && !NON_SALES_TOPIC.test('Knee Support') && !NON_SALES_TOPIC.test('Car Comfort Bundle'), '2 product names themselves are not non-sales topics');
  // the real catalogue's names (inventory cache, 234 names checked 31 Dec 2026) contain none of the words
  const inv = new URL('../../public/inv-data.json', import.meta.url);
  if (fs.existsSync(inv)) {
    const t = fs.readFileSync(inv, 'utf8'); const hits = new Set();
    for (const m of t.matchAll(/"(?:subCategory|sub_category|SubCategory|productName|product_name|category|Category)"\s*:\s*"([^"]+)"/g)) if (NON_SALES_TOPIC.test(m[1])) hits.add(m[1]);
    ok(hits.size === 0, '2 no product / category name in the inventory file matches the non-sales words', [...hits].join(', '));
  }
  // and the analyst then takes it: tickets series (flag on)
  process.env.NAVAI_ANALYST_DATA = '1'; _clearAnalystMemo(); _clearSeriesCache();
  const weeks = []; for (let w = '2026-11-02'; w <= '2026-12-28'; w = new Date(Date.parse(`${w}T00:00:00Z`) + 7 * 864e5).toISOString().slice(0, 10)) weeks.push({ bucket: w, ch: 'All', interactions: 2000 + weeks.length * 100 });
  const providers = makeMoreProviders({ getSummary, pnlTabs: pnlTabsFor(admin), rowsFor, channelValues, fetch: async ep => (ep === 'customer-support' ? { tickets: weeks, dispositions: [{ bucket: '2026-12-07', dispo: 'Order status', n: 60 }] } : null) });
  const o = await runAnalyst('support tickets trend last 8 weeks', { user: admin, reading: U('support tickets trend last 8 weeks'), today, providers, now: now.getTime() });
  ok(o?.meta?.family === 'tickets' && /^Support interactions: /.test(o.text), '2 "support tickets trend last 8 weeks" → the analyst tickets trend', o?.text || JSON.stringify(o));
  // server order: the windows lane is checked before the analyst's strong-task lane, so its trigger is what keeps tickets out
  const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  ok(src.indexOf('wantsProductWindows(intent, lastUserMsg)') > 0 && src.indexOf('wantsProductWindows(intent, lastUserMsg)') < src.indexOf('strongAnalysis(lastUserMsg)'), '2 server: windows lane before the strong analyst lane (the trigger decides)');
}

// ── 3. logistics: open weeks ──────────────────────────────────────────────────────────────────────────────────────────────
{
  const add = (d, k) => new Date(Date.parse(`${d}T00:00:00Z`) + k * 864e5).toISOString().slice(0, 10);
  const rows = [];
  // Bluedart: RTO 10% when closed; the last 10 days mostly in transit (RTO marked late → 0.6% looks "down")
  for (let d = '2026-11-02'; d <= '2026-12-30'; d = add(d, 1)) {
    const open = d >= '2026-12-21';
    rows.push({ courier_group: 'Bluedart', period_dt: d, total: 100, delivered: open ? 40 : 88, rto: open ? 0.6 : 10, cancelled: open ? 0 : 1, d1: 60, ofd_total: 80, avg_intransit_days: 3 });
    rows.push({ courier_group: 'Delhivery', period_dt: d, total: 100, delivered: open ? 45 : 85, rto: open ? 1 : d >= '2026-12-01' ? 14 : 12, cancelled: 1, d1: 60, ofd_total: 80, avg_intransit_days: 3 });
  }
  const providers = makeMoreProviders({ getSummary, pnlTabs: pnlTabsFor(admin), rowsFor, channelValues, fetch: async (ep, p) => (ep === 'logistics' ? { byCourierDay: rows.filter(r => r.period_dt >= p.start && r.period_dt <= p.end) } : null) });
  const go = q => { process.env.NAVAI_ANALYST_DATA = '1'; _clearAnalystMemo(); _clearSeriesCache(); return runAnalyst(q, { user: admin, reading: U(q), today, providers, now: now.getTime() }); };
  const o = await go('Bluedart RTO trend week by week');
  if (process.env.SHOW) console.log(o.text); ok(OPEN_MAX === 0.1, '3 open = more than 10% of shipments in transit');
  ok(o?.text && /^Bluedart RTO %: flat — 10\.0% in the week of \d+ (Nov|Dec) → 10\.0% in the week of 14 Dec \(closed weeks\)\./.test(o.text), '3a headline from closed weeks only (10% → 10%, not "down to 0.6%")', o?.text || JSON.stringify(o));
  ok(/^Week of 21 Dec: 0\.6% · 700 shipments \(open, not final: 59% still in transit\)$/m.test(o.text) && /^Week of 28 Dec: 0\.6% · 300 shipments \(open, not final: 59% still in transit\)$/m.test(o.text), '3a open weeks marked "open, not final" with the in-transit share', o?.text);
  ok(/^Week of 14 Dec: 10\.0% · 700 shipments$/m.test(o.text), '3a closed weeks unmarked');
  ok(/2 recent weeks are still open \(more than 10% of shipments in transit\), so their RTO % can still move; the headline compares closed weeks only\./.test(o.text), '3a footer explains the open weeks');
  ok(o.meta?.numbers?.closed?.length >= 2 && !o.meta.numbers.closed.includes('2026-12-21'), '3a numbers: closed weeks listed without the open ones');
  const g = await go("which courier's RTO % got worse in the last 30 days?");
  ok(g?.text && /^Delhivery: RTO % rose most — 12\.0% → 14\.0% \(\+2\.0 pp\)/.test(g.text), '3b courier rank on closed days (Delhivery 12 → 14%), open days not dragging RTO down', g?.text || JSON.stringify(g));
  ok(/Left out 10 recent days still open \(from 21 Dec: more than 10% of shipments in transit\), so the ranking uses closed days only\./.test(g.text), '3b says which recent days were left out', g?.text);
  // every week open → declined honestly, no headline from open weeks
  const allOpen = rows.map(r => ({ ...r, delivered: 30, rto: 1 }));
  const p2 = makeMoreProviders({ getSummary, pnlTabs: pnlTabsFor(admin), rowsFor, channelValues, fetch: async (ep, p) => ({ byCourierDay: allOpen.filter(r => r.period_dt >= p.start && r.period_dt <= p.end) }) });
  _clearAnalystMemo(); _clearSeriesCache();
  const d = await runAnalyst('Bluedart RTO trend week by week', { user: admin, reading: U('Bluedart RTO trend week by week'), today, providers: p2, now: now.getTime() });
  ok(d?.declined && /closed weeks/.test(d.declined), '3c no closed weeks → declined (no headline from open weeks)', JSON.stringify(d));
}

// ── 4. tickets / returns headlines from whole periods (canary 00193-bug: "7,979 in the week of 2 Nov → 8,162 in the week of
//      28 Dec" compared two part weeks; returns ended on the month to date; "Comfort Issue" listed twice; "Covers 18 products")
{
  const wk = [['2026-11-02', 7979], ['2026-11-09', 15440], ['2026-11-16', 15032], ['2026-11-23', 14015], ['2026-11-30', 18929], ['2026-12-07', 19513], ['2026-12-14', 14195], ['2026-12-21', 15387], ['2026-12-28', 8162]];
  const monthly = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'].map((m, i) => ({ month: m, totalReturnPct: [16.8, 20, 20.4, 19.7, 21.1, 22.4, 21.8, 19, 19.1, 19.5, 21.4, 16.6][i] }));
  const providers = makeMoreProviders({ getSummary, pnlTabs: pnlTabsFor(admin), rowsFor, channelValues, fetch: async ep => (
    ep === 'customer-support' ? { tickets: wk.map(([b, n]) => ({ bucket: b, ch: 'All', interactions: n })), dispositions: [{ bucket: '2026-12-07', dispo: 'Order Status Query.', n: 18 }, { bucket: '2026-12-07', dispo: 'Exchange.', n: 17 }] }
    : ep === 'return-analysis' ? { kpis: {}, monthlyTable: monthly, returnReasons: [{ reason: 'Comfort Issue', count: 100 }, { reason: 'Comfort Issue', count: 70 }, { reason: 'Not as expected', count: 60 }, { reason: 'comfort issue.', count: 5 }], categoryTable: [] } : null) });
  const go = q => { process.env.NAVAI_ANALYST_DATA = '1'; _clearAnalystMemo(); _clearSeriesCache(); return runAnalyst(q, { user: admin, reading: U(q), today, providers, now: now.getTime() }); };
  const t = await go('support tickets trend last 8 weeks');
  ok(t?.text && /^Support interactions: 15,440 in the week of 9 Nov → 15,387 in the week of 21 Dec \(whole weeks\)\./.test(t.text), '4a tickets headline from whole weeks (not the part weeks 7,979 → 8,162)', t?.text || JSON.stringify(t));
  ok(/^Week of 2 Nov: 7,979 \(part week: \d days\)$/m.test(t.text) && /^Week of 28 Dec: 8,162 \(part week: 3 days\)$/m.test(t.text) && /Part weeks are listed but not used in the headline/.test(t.text), '4a part weeks marked with their days', t?.text);
  process.env.NAVAI_ANALYST_DATA = '1'; _clearAnalystMemo(); _clearSeriesCache();
  const rd = { ...U('support tickets trend last 8 weeks'), products: ['Knee Support', 'Lumbar Support Belt', 'Arch Support Insoles'] };
  const tp = await runAnalyst('support tickets trend last 8 weeks', { user: admin, reading: rd, today, providers, now: now.getTime() });
  ok(tp?.text && !/Covers \d+ products/.test(tp.text) && /Support tickets are not split by product/.test(tp.text), '4a "support" matched 3 products: no "Covers N products" line, says tickets are not per product', tp?.text || JSON.stringify(tp));
  ok(/Top topics: Order Status Query 51% · Exchange 49%\./.test(t.text), '4a topic names without trailing dots', t?.text);
  const r = await go('D2C return % trend this year');
  ok(r?.text && /^D2C Return %: up \+4\.6 pp — 16\.8% in Jan 2026 → 21\.4% in Nov 2026 \(whole months\)\./.test(r.text), '4b returns headline ends on the last whole month (Nov), not Dec to date', r?.text || JSON.stringify(r));
  ok(/^Dec 2026: 16\.6% \(month to date, still maturing\)$/m.test(r.text) && /the headline compares whole months only/.test(r.text), '4b current month marked "month to date, still maturing"', r?.text);
  ok(/Top return reasons: Comfort Issue 74% · Not as expected 26%\./.test(r.text) && (r.text.match(/Comfort Issue/g) || []).length === 1, '4b the same reason is merged (case / trailing dot), listed once', r?.text);
  // a sales answer still names the products it covers
  const src0 = fs.readFileSync(new URL('../lib/analyst/engine.js', import.meta.url), 'utf8');
  ok(/const covers = \['sales', 'stock'\]\.includes\(fam\) && /.test(src0), '4c "Covers N products" only on sales / stock answers');
}

// ── server / prefetch wiring ─────────────────────────────────────────────────────────────────────────────────────────────
{
  const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  ok(/pnl: \(tab, s, e\) => getPnlSummary\(tab, s, e, \{ keep: 'prefetch' \}\)/.test(src), 'prefetch keeps whole P&L months for the day (keep: prefetch)');
  ok(/getSummary: \(tab, start, end\) => getPnlSummary\(tab, start, end\),\r?\n\s*pnlTabs: sc =>/.test(src), 'analyst P&L reads go through the shared P&L cache (prefetched months hit)');
}

delete process.env.NAVAI_ANALYST_DATA;
console.log(`test-analyst-data-fixes: ${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
