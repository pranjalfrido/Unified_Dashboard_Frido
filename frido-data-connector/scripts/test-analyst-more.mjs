// Analyst mode, more series (item b, lib/analyst/moreSeries.js, NAVAI_ANALYST_DATA): P&L monthly per channel (× product),
// D2C returns by month / reason / category, logistics per courier × day, tickets per week / topic. MOCK page data (offline, no
// BigQuery); numbers checked against independent sums; access: flag off declines as before, Sales+Inventory refused, a
// P&L-tab-limited person only gets their tabs (and a named tab they lack is refused). Plus server wiring.
//   node scripts/test-analyst-more.mjs
import fs from 'node:fs';
import { understand } from '../lib/understand/index.js';
import { runAnalyst, _clearAnalystMemo } from '../lib/analyst/engine.js';
import { _clearSeriesCache } from '../lib/analyst/series.js';
import { makeMoreProviders, analystDataOn } from '../lib/analyst/moreSeries.js';
import { rowsFor, channelValues } from '../lib/pnlProduct.js';
import { normaliseAccess, checkPnl } from '../lib/pageAccess.js';
import { TABS } from '../lib/pnlTool.js';

let n = 0, bad = 0;
const ok = (c, m, x = '') => { n++; if (!c) { bad++; console.log(`FAIL ${m}${x ? ` :: ${String(x).slice(0, 700)}` : ''}`); } };
const now = new Date('2026-12-31T06:00:00Z'), today = '2026-12-31';
const U = q => understand(q, { now });

// ── mock P&L: CM2 % per tab × month (net 100 L; cm2 = pct × net) ──
const CM2 = { shopify: { '2026-06': 8, '2026-07': 9, '2026-08': 10, '2026-09': 11, '2026-10': 12, '2026-11': 14 }, amazon: { '2026-10': 5, '2026-11': 4 }, flipkart: { '2026-10': 3, '2026-11': 9 }, myntra: { '2026-10': 6, '2026-11': 7 } };
const summ = (tab, k) => { const p = CM2[tab]?.[k]; if (p == null) return null; const net = 1e7; return { units: 1000, orders: 900, gross: 1.3e7, net, cm1: net * 0.3, cm2: net * p / 100, gm: net * 0.6, snd: net * 0.1, cogs: net * 0.4, spend: net * 0.16, returnRev: 1e6, kpi: { cm2Pct: p, cm1Pct: 30, gmPct: 60, sndPct: 10, cogsPct: 40, spendPct: 16 }, fvRows: [] }; };
let pnlCalls = 0;
const getSummary = async (tab, start) => { pnlCalls++; const s = summ(tab, start.slice(0, 7)); return s ? { summary: s } : { summary: null }; };
// ── mock Return Analysis / Logistics / Support ──
const monthly = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'].map((m, i) => ({ month: m, totalReturnPct: 18 + i * 0.5, cirPct: 5, rtoPct: 8, cancelPct: 4, qty: 1000 }));
const cats = (shift) => [{ category: 'Orthotics', totalReturnPct: 15 + shift, qty: 500 }, { category: 'Footwear', totalReturnPct: 20 + shift * 3, qty: 400 }, { category: 'Pillows', totalReturnPct: 10, qty: 300 }];
const DAY = 864e5, add = (d, k) => new Date(Date.parse(`${d}T00:00:00Z`) + k * DAY).toISOString().slice(0, 10);
const courierDay = [];
for (let d = '2026-10-01'; d <= '2026-12-30'; d = add(d, 1)) {
  const dec = d >= '2026-12-01';
  courierDay.push({ courier_group: 'Bluedart', period_dt: d, total: 100, delivered: 85, rto: dec ? 12 : 8, d1: 70, ofd_total: 90, avg_intransit_days: 3 });
  courierDay.push({ courier_group: 'Delhivery', period_dt: d, total: 80, delivered: 66, rto: 9, d1: 55, ofd_total: 72, avg_intransit_days: 3.5 });
}
const weeks = []; for (let w = '2026-11-02'; w <= '2026-12-28'; w = add(w, 7)) weeks.push({ bucket: w, ch: 'All', interactions: 2000 + weeks.length * 100 });
const fetches = [];
const fetch = async (ep, p) => {
  fetches.push(ep);
  if (ep === 'return-analysis') return { kpis: { returnPct: 19 }, monthlyTable: monthly, returnReasons: [{ reason: 'Size issue', count: 50 }, { reason: 'Damaged', count: 30 }, { reason: 'Not needed', count: 20 }], categoryTable: p.start >= '2026-12-01' ? cats(2) : cats(0) };
  if (ep === 'logistics') return { byCourierDay: courierDay.filter(r => r.period_dt >= p.start && r.period_dt <= p.end) };
  if (ep === 'customer-support') return { tickets: weeks, dispositions: [{ bucket: '2026-12-07', dispo: 'Order status', n: 60 }, { bucket: '2026-12-07', dispo: 'Refund', n: 25 }, { bucket: '2026-12-07', dispo: '(blank)', n: 99 }, { bucket: '2026-12-07', dispo: 'Product query', n: 15 }] };
  return null;
};
const pnlTabsFor = user => sc => Object.entries(TABS).filter(([ch, tab]) => tab && tab !== 'all' && (sc.length ? sc.includes(ch) : true)).filter(([, tab], i, a) => a.findIndex(x => x[1] === tab) === i).map(([ch, tab]) => ({ scope: ch, tab, ok: checkPnl(user, tab).ok }));
const provFor = user => makeMoreProviders({ getSummary, pnlTabs: pnlTabsFor(user), rowsFor, channelValues, fetch });
const U_ = (access, email = 'x@myfrido.com') => ({ email, access: normaliseAccess(access) });
const admin = U_({ isAdmin: true });
const salesInv = U_({ isAdmin: false, tabs: ['ask', 'sales:all', 'inventory'] });
const pnlShop = U_({ isAdmin: false, tabs: ['ask', 'pnl:shopify', 'pnl:flipkart'] });
const run = async (q, user = admin, env = '1') => { process.env.NAVAI_ANALYST_DATA = env; _clearAnalystMemo(); _clearSeriesCache(); return runAnalyst(q, { user, reading: U(q), today, providers: provFor(user), now: now.getTime() }); };

ok(analystDataOn({}) === false && analystDataOn({ NAVAI_ANALYST_DATA: '1' }) === true, 'NAVAI_ANALYST_DATA off by default');
// flag off: these families decline exactly as before
for (const q of ['D2C CM2 trend last 6 months', "which channel's CM2 improved most from Oct to Nov?", 'D2C return % trend this year', 'Bluedart RTO trend week by week', 'support tickets trend last 8 weeks']) {
  const o = await run(q, admin, '0');
  ok(o?.declined && /not built yet/.test(o.declined), `flag off → declines as today: ${q}`, JSON.stringify(o));
}
// P&L trend
{
  const o = await run('D2C CM2 trend last 6 months');
  ok(o?.text && /^D2C CM2 %: up \+6\.0 pp — 8\.0% in Jun 2026 → 14\.0% in Nov 2026\./.test(o.text), 'P&L trend: D2C CM2 Jun → Nov from the page values', o?.text || JSON.stringify(o));
  ok(['Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov'].every(m => new RegExp(`^${m} 2026: \\d+\\.0%$`, 'm').test(o.text)) && !/Dec 2026:/.test(o.text), 'P&L trend: 6 whole months, the open month left out');
  ok(/Analysis · monthly CM2 % from the P&L page/.test(o.text) && /Source: P&L/.test(o.text), 'P&L trend method + source line');
}
// P&L rank across channels
{
  const o = await run("which channel's CM2 improved most from Oct to Nov?");
  ok(o?.text && /^Flipkart improved most: CM2 % 3\.0% in Oct 2026 → 9\.0% in Nov 2026 \(\+6\.0 pp\)\./.test(o.text), 'P&L rank: Flipkart +6 pp (3 → 9)', o?.text || JSON.stringify(o));
  ok(/^2\. D2C: 12\.0% → 14\.0% \(\+2\.0 pp\)$/m.test(o.text) && /Amazon: 5\.0% → 4\.0% \(−1\.0 pp\)/.test(o.text), 'P&L rank: every channel listed with both months');
}
// P&L access: a person with only the D2C + Flipkart P&L tabs
{
  pnlCalls = 0;
  const o = await run("which channel's CM2 improved most from Oct to Nov?", pnlShop);
  ok(o?.text && !/Amazon|Myntra/.test(o.text.split('\n\n')[0] + o.text.split('\n').filter(l => /^\d\./.test(l)).join('')) && /P&L tabs you can't open are not included/.test(o.text), 'P&L rank for a 2-tab person: only their tabs, says the rest are left out', o?.text || JSON.stringify(o));
  const r = await run('Amazon CM2 trend last 6 months', pnlShop);
  ok(r?.refused && /P&L/.test(r.refused.text) && !/\d+\.\d%/.test(r.refused.text), 'a named P&L tab the person lacks is refused, no number', JSON.stringify(r));
  const si = await run('D2C CM2 trend last 6 months', salesInv);
  ok(si?.refused && !/\d+\.\d%/.test(si.refused.text), 'Sales+Inventory: P&L trend refused', JSON.stringify(si));
}
// returns
{
  const o = await run('D2C return % trend this year');
  ok(o?.text && /^D2C Return %: up/.test(o.text) && /Top return reasons: Size issue 50% · Damaged 30% · Not needed 20%\./.test(o.text) && /still maturing/.test(o.text), 'returns trend: monthly Return %, top reasons with shares, maturity note', o?.text || JSON.stringify(o));
  const am = await run('Amazon return % trend');
  ok(am?.declined && /D2C only/.test(am.declined), 'returns for Amazon: declined honestly (D2C only)', JSON.stringify(am));
  // Return Analysis sits under Sales → All channels: a Sales (all) user opens it on the dashboard, an Amazon-only user does not
  ok((await run('D2C return % trend this year', salesInv))?.text, 'returns for a Sales (all channels) user: answered, as the page allows');
  const am1 = await run('D2C return % trend this year', U_({ isAdmin: false, tabs: ['ask', 'sales:amazon', 'inventory'] }));
  ok(am1?.refused && !/\d+\.\d%/.test(am1.refused.text), 'returns for an Amazon-only user (no Return Analysis): refused, no number', JSON.stringify(am1));
}
// logistics
{
  const o = await run('Bluedart RTO trend week by week');
  ok(o?.text && /^Bluedart RTO %: up/.test(o.text) && /^Week of 7 Dec: 12\.0% · 700 shipments$/m.test(o.text) && !/Delhivery/.test(o.text), 'logistics trend: Bluedart weekly RTO % (12% in Dec weeks), only Bluedart', o?.text || JSON.stringify(o));
  const g = await run("which courier's RTO % got worse in the last 30 days?");
  ok(g?.text && /^Bluedart: RTO % rose most — 8\.0% → 12\.0% \(\+4\.0 pp\)/.test(g.text) && /2\. Delhivery: 11\.3% → 11\.3%/.test(g.text), 'logistics rank: Bluedart 8 → 12%, Delhivery flat', g?.text || JSON.stringify(g));
  const si = await run('Bluedart RTO trend week by week', salesInv);
  ok(si?.refused && /Logistics/.test(si.refused.text), 'logistics for Sales+Inventory: refused naming Logistics', JSON.stringify(si));
}
// tickets
{
  const o = await run('support tickets trend last 8 weeks');
  ok(o?.text && /^Support interactions: /.test(o.text) && /Top topics: Order status 60% · Refund 25% · Product query 15%\./.test(o.text) && !/\(blank\)/.test(o.text), 'tickets trend: weekly interactions + top topics (blank left out)', o?.text || JSON.stringify(o));
}
for (const q of ['D2C CM2 trend last 6 months', 'Bluedart RTO trend week by week', 'support tickets trend last 8 weeks']) { const o = await run(q); ok(o?.waText && o.waText.length <= 900, `WhatsApp ≤ 900 chars: ${q}`); }
// server wiring
const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
ok(/if \(analystDataOn\(\)\) Object\.assign\(providers, makeMoreProviders\(/.test(src) && /pnlTabs: sc => \{ const bq = authorizeToolCall\(user, 'run_command', 'bigquery'\)\.ok;/.test(src) && /checkPnl\(user, tab\)\.ok/.test(src), 'server: more providers behind the flag, per-tab P&L check');
ok(/fetch: async \(endpoint, params\) => \{ if \(!checkEndpoint\(user, endpoint, \{ params \}\)\.ok\) throw/.test(src), 'server: every page read checks the endpoint first');
delete process.env.NAVAI_ANALYST_DATA;
console.log(`test-analyst-more: ${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
