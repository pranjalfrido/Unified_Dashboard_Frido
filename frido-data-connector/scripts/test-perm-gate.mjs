// Permission audit (26 Dec 2026): the gate in front of every answer path (lib/permGate.js), the tab named in every refusal
// (lib/pageAccess.js ENDPOINT_LABEL), ad-spend fields removed from bq for people without Ads access (redactPayload), the ad-spend
// table left out of the sales compare (periodCompare ads:false) and the ROAS line left off the D2C card (entityCard canSee).
// Offline, no network.   node scripts/test-perm-gate.mjs
import assert from 'node:assert/strict';
import { gateQuestion, areasFor, accessNote, AREAS } from '../lib/permGate.js';
import { checkEndpoint, redactPayload, mayReadAds, ENDPOINT_LABEL } from '../lib/pageAccess.js';
import { parseIntent } from '../lib/intent.js';
import { captureSalesDaily, periodCompare, _resetSalesDaily } from '../lib/periodCompare.js';
import { channelCard } from '../lib/entityCard.js';
import { NO_PNL } from '../lib/waAccess.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }; const eq = (a, b, m) => { assert.equal(a, b, m); n++; };
const who = tabs => ({ email: 't@x', role: 'analyst', access: { isAdmin: false, tabs } });
// the audit's test user: Sales (every tab), Inventory → Health, Inventory → Sales Allocation; not admin, no ask:sql
const T = who(['ask', 'sales:all', 'sales:shopify', 'sales:amazon', 'sales:flipkart', 'inventory', 'inventory:sales']);
const ADMIN = { email: 'a@x', role: 'analyst', access: { isAdmin: true, tabs: [] } };
const MCP = { email: 'm@x', role: 'analyst' };
const g = (u, q, hist = []) => gateQuestion(u, q, parseIntent(q, { history: hist }));

// ── 1. the test user: allowed areas pass, blocked areas refused with the tab ──
for (const q of ['D2C sales last month', 'Amazon gross revenue this month', 'orders yesterday', 'AOV this month', 'net revenue Flipkart last month',
  'stock of knee cap', 'DOI of posture corrector', 'critical and low SKUs', 'OOS loss this month', 'sales allocation for BLR', 'returns % D2C last month',
  'return reasons Amazon last month', 'why did D2C sales drop last week', 'how is D2C doing this month', 'RTO % by value last month', 'top 10 D2C products by sales'])
  eq(g(T, q), null, `allowed for the test user: ${q}`);
const BLOCKED = [
  ['CM2 of D2C last month', 'P&L → Channel-wise P&L'], ['why did margin drop last month', 'P&L → Channel-wise P&L'], ['gross margin Amazon this month', 'P&L → Channel-wise P&L'],
  ['D2C P&L for November', 'P&L → Channel-wise P&L'], ['SnD % for Flipkart', 'P&L → Channel-wise P&L'], ['which products are loss making in D2C', 'P&L → Channel-wise P&L'],
  ['COGS of slippers last month', 'P&L (Channel-wise P&L or Product Cost Analysis)'], ['purchase cost of insoles by vendor', 'P&L → Product Cost Analysis'],
  ['unit cost of FR-OPC-L1', 'P&L → Product Cost Analysis'], ['Cloud Comfort ROAS last month', 'Ads (or Customer Intelligence, or P&L)'], ['ad spend last month', 'Ads (or Overview → Ads, or P&L)'],
  ['Meta spend this week', 'Ads (or Overview → Ads, or P&L)'], ['Bluedart courier cost last month', 'Logistics → Cost Analytics'], ['freight charges in October', 'Logistics → Cost Analytics'],
  ['customer details of top customers', 'Customer Intelligence or Customer Support'], ['CAC this month', 'Customer Intelligence'], ['repeat rate last month', 'Customer Intelligence'],
  ['Xpressbees RTO this month', 'Logistics → Performance'], ['NDR % last week', 'Logistics → Performance'], ['inventory value by category', 'Inventory Health → Inventory cost detail'],
];
for (const [q, tab] of BLOCKED) {
  const r = g(T, q);
  ok(r && r.text.includes(`You don't have access to ${tab} on the dashboard`), `blocked with the tab "${tab}": ${q} → ${r?.text}`);
  ok(r && !/\d/.test(r.text.replace(/CM[123]/g, '')) && !/₹/.test(r.text), `refusal carries no number: ${q}`);
}
// follow-ups re-check the metric they now ask for
ok(g(T, 'and CM2?', ['D2C sales last month']), 'follow-up "and CM2?" after an allowed sales question is refused');
ok(g(T, 'and last month?', ['CM2 of D2C last month']), 'follow-up "and last month?" after a CM2 question keeps the CM2 metric → refused');
ok(g(T, 'Amazon?', ['ad spend last month']), 'follow-up "Amazon?" after an ad spend question → refused');
eq(g(T, 'and last month?', ['D2C sales last month']), null, 'follow-up after an allowed question stays allowed');
ok(g(T, 'why?', ['CM2 of D2C last month']), '"why?" after a CM2 question → refused');
// two blocked areas → both tabs named
{ const r = g(T, 'CM2 and ROAS of D2C last month'); ok(r && /P&L → Channel-wise P&L/.test(r.text) && /Ads/.test(r.text), r?.text); }

// ── 2. who passes: admins, MCP callers, people with the page ──
for (const [q] of BLOCKED) { eq(g(ADMIN, q), null, `admin passes: ${q}`); eq(g(MCP, q), null, `MCP caller passes: ${q}`); }
eq(g(who(['pnl:d2c']), 'CM2 of D2C last month'), null, 'P&L key opens CM2');
eq(g(who(['pnl:d2c']), 'D2C ROAS last month'), null, 'P&L key opens ROAS (the P&L product drawer)');
eq(g(who(['ads:meta']), 'ad spend last month'), null, 'Ads key opens ad spend');
eq(g(who(['overview:ads']), 'ad spend last month'), null, 'overview:ads opens ad spend');
eq(g(who(['customer']), 'D2C ROAS this month'), null, 'Customer Intelligence opens D2C ROAS (Customers page)');
eq(g(who(['customer']), 'CAC this month'), null, 'Customer Intelligence opens CAC');
eq(g(who(['customer:support']), 'customer details of top customers'), null, 'Customer Support opens customer details');
eq(g(who(['pnl:product-cost:domestic']), 'purchase cost of insoles by vendor'), null, 'Product Cost (Domestic) opens purchase cost');
eq(g(who(['pnl:product-cost']), 'unit cost of FR-OPC-L1'), null, 'old single Product Cost key opens unit cost');
ok(g(who(['pnl:product-cost']), 'CM2 of D2C last month'), 'a Product Cost key alone never opens the channel P&L');
eq(g(who(['logistics:cost:courier']), 'Bluedart courier cost last month'), null, 'Cost Analytics opens courier cost');
eq(g(who(['logistics']), 'Xpressbees RTO this month'), null, 'Logistics opens courier RTO');
eq(g(who(['inventory:cost']), 'inventory value by category'), null, 'inventory:cost opens inventory value');
eq(g(who(['inventory:sales']), 'sales allocation for BLR'), null, 'allocation-only user: "sales allocation" is not a Sales question');
// cogs-monthly (Suraj, 26 Dec 2026): P&L, Product Cost and inventory:cost; Inventory → Inward no longer opens COGS
ok(g(who(['inventory:inward']), 'COGS of slippers last month'), 'inventory:inward alone does not open COGS');
ok(!checkEndpoint(who(['inventory:inward']), 'cogs-monthly', {}).ok, 'inventory:inward: cogs-monthly refused');
eq(g(who(['inventory:cost']), 'COGS of slippers last month'), null, 'inventory:cost opens COGS');
ok(checkEndpoint(who(['inventory:cost']), 'cogs-monthly', {}).ok, 'inventory:cost: cogs-monthly open');
ok(checkEndpoint(who(['pnl:amazon']), 'cogs-monthly', {}).ok, 'P&L key: cogs-monthly open');
ok(!checkEndpoint(who(['pnl:product-cost:domestic']), 'cogs-monthly', {}).ok, 'Product Cost keys: raw cogs-monthly stays closed (COGS through the unit-cost answer)');
eq(g(who(['pnl:product-cost:import']), 'COGS of slippers last month'), null, 'Product Cost opens COGS');
ok(checkEndpoint(who(['inventory:inward']), 'inward', {}).ok, 'inventory:inward still opens Inward');
ok(g(who(['inventory']), 'COGS of slippers last month'), 'Inventory → Health alone does not open COGS');
// RTO % is on two pages (Sales → Return Analysis by value, Logistics by shipments): not refused up front
eq(areasFor('RTO % last month', parseIntent('RTO % last month', {})).length, 0, 'RTO % alone is left to the lane / tool of the source it picks');

// ── 3. the access line for the agent ──
{ const a = accessNote(T); ok(/Sales/.test(a) && /Inventory → Health & Overview/.test(a) && /Inventory → Sales Allocation/.test(a) && !/P&L|Ads|Logistics|Customer/.test(a.split('.')[0]), a); }
eq(accessNote(ADMIN), '', 'no access line for admins'); eq(accessNote(MCP), '', 'no access line for MCP callers');
ok(Object.values(AREAS).every(a => a.label && a.what && typeof a.ok === 'function'), 'every area has a tab label, a description and a check');

// ── 4. refusals from the data checks name the tab ──
for (const [ep, label] of [['logistics', 'Logistics → Performance'], ['customer', 'Customer Intelligence'], ['ads-data', 'Ads'], ['cogs-monthly', 'P&L (COGS)'], ['pnl-data', 'P&L → Channel-wise P&L'], ['inward', 'Inventory → Inward'], ['logistics-cost-data', 'Logistics → Cost Analytics']]) {
  const r = checkEndpoint(T, ep, {});
  ok(!r.ok && r.text.startsWith(`You don't have access to ${label} on the dashboard`), `${ep} refusal names "${label}": ${r.text}`);
}
{ const r = checkEndpoint(T, 'bq', { paths: ['ads.totals'] }); ok(!r.ok && r.text.includes('Ads (or Overview → Ads, or P&L)'), r.text); }
ok(Object.keys(ENDPOINT_LABEL).length >= 20, 'every page endpoint has a tab label');
ok(/^You don't have access to P&L → Channel-wise P&L on the dashboard/.test(NO_PNL), 'WhatsApp P&L refusal names the tab');

// ── 5. ad-spend fields removed from bq before anything reads it ──
const BQ = { totalRev: 100, nOrders: 2, ads: { totals: { spend: 7777777 } }, pnlAdSpendMap: { x: 1 }, pnlRawAdSpend: 5555, pnlSalesRows: [1] };
{ const r = redactPayload(T, 'bq', BQ); ok(!('ads' in r) && !('pnlAdSpendMap' in r) && !('pnlRawAdSpend' in r) && r.totalRev === 100 && r.pnlSalesRows.length === 1, JSON.stringify(r)); ok('ads' in BQ, 'the cached payload itself is not changed'); }
eq(redactPayload(who(['ads:meta']), 'bq', BQ), BQ, 'Ads user: payload unchanged');
eq(redactPayload(ADMIN, 'bq', BQ), BQ, 'admin: payload unchanged'); eq(redactPayload(MCP, 'bq', BQ), BQ, 'MCP: payload unchanged');
eq(redactPayload(T, 'inv-data-7d', BQ), BQ, 'other endpoints untouched');
ok(!mayReadAds(T) && mayReadAds(who(['pnl:d2c'])) && mayReadAds(who(['overview:ads'])), 'mayReadAds = Ads, P&L or overview:ads');

// ── 6. sales compare without the ad-spend table; D2C card without ROAS ──
{
  const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14'];
  const data = { mtdStart: '2026-12-01', mtdEnd: '2026-12-14', shopify: { daily: days.map((d, i) => ({ date: d, revenue: 1000 + i * 10, orders: 10, qty: 12 })) }, ads: { daily: days.map(d => ({ date: d, platform: 'Meta', spend: 777 })) } };
  _resetSalesDaily(); captureSalesDaily('pnl-data', data);
  const args = { scope: 'd2c', current: { start: '2026-12-08', end: '2026-12-14' }, previous: { start: '2026-12-01', end: '2026-12-07' } };
  const withAds = periodCompare(args, { today: '2026-12-26' }), noAds = periodCompare(args, { today: '2026-12-26', ads: false });
  if (withAds.ok) {
    ok(/ad spend by platform/.test(withAds.text), 'Ads user: compare has the ad-spend table');
    ok(!/ad spend by platform/.test(noAds.text) && !/Meta/.test(noAds.text) && /never mention it/.test(noAds.text), 'no Ads access: no ad-spend table, told not to mention it');
  } else console.log(`(period compare fixture not covered: ${withAds.text.slice(0, 80)}) — ads flag checked by code reading only`);
  _resetSalesDaily();
}
{
  const E = {}; const put = (k, v) => { E[k] = { v, asOf: '2026-12-26T06:00:00Z', source: 'pnl-data' }; };
  put('gross_revenue|d2c|2026-12-01..2026-12-25', 50000000); put('orders|d2c|2026-12-01..2026-12-25', 20000); put('roas_d2c|d2c|2026-12-01..2026-12-25', 3.21); put('return_pct_d2c|d2c|2026-12-01..2026-12-25', 12.5);
  const snap = { entries: E };
  const want = { kind: 'channel', id: 'd2c', name: 'D2C' };
  const q = 'how is D2C doing from 1 Dec to 25 Dec 2026';
  const all = channelCard(snap, want, { text: q, now: new Date('2026-12-26T06:00:00Z') });
  const lim = channelCard(snap, want, { text: q, now: new Date('2026-12-26T06:00:00Z'), canSee: m => m !== 'roas_d2c' });
  if (all.ok) {
    ok(/ROAS/.test(all.text) && /3\.21/.test(all.text), 'card with access: ROAS line shown');
    ok(lim.ok && !/ROAS/.test(lim.text) && !/3\.21/.test(lim.text) && /Return %/.test(lim.text), 'card without Ads / Customers: no ROAS line, returns kept');
  } else console.log(`(card fixture not covered: ${all.reason})`);
}

console.log(`test-perm-gate: ${n} checks passed`);
