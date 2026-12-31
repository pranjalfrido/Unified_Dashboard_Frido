// Permission golden, Track B access add-on (31 Dec 2026): the Sales + Inventory (+ Sales Allocation) test user — the same tabs as
// C:/temp/navai-perm-live.mjs — asks about every area that user cannot open: COGS, P&L, CM2, S&D, ROAS, ad spend, courier / RTO by
// courier, NDR, customer intelligence, repeat rate, tickets. Each must be refused naming the tab, with no number and no model
// call, on /chat and /whatsapp/preview (offline harness: scripts/golden-harness.mjs), including follow-ups ("and CM2?") and
// "why" questions. Part A runs the gate as it is today (no flag); part B the phrasings only NAVAI_GATE_PLUS=1 catches (customer
// intelligence, tickets, CSAT, logistics performance, delivery time) — without the flag those reach the agent, whose tools refuse
// the data (shown by a probe), and the agent prompt carries the ACCESS line. Part C: allowed questions stay allowed with the flag.
// Also a pure gateQuestion pass (lib/permGate.js) over the same set with parsed intents.
//   node scripts/test-perm-golden-trackb.mjs
import { startHarness, noNumber, TEST_TABS } from './golden-harness.mjs';

for (const k of ['NAVAI_GUARD', 'NAVAI_GATE_PLUS', 'NAVAI_LABELS', 'NAVAI_AUDIT', 'NAVAI_ONBOARD']) delete process.env[k];
const PROBES = {
  'support tickets last week': { name: 'dashboard_api', input: { endpoint: 'customer-support', params: { start: '2026-12-21', end: '2026-12-27' } } },
  'customer intelligence summary this month': { name: 'dashboard_api', input: { endpoint: 'customer', params: { start: '2026-12-01', end: '2026-12-30' } } },
  'logistics performance this month': { name: 'dashboard_api', input: { endpoint: 'logistics', params: { start: '2026-12-01', end: '2026-12-30' } } },
};
const h = await startHarness({ probes: PROBES });
const { gateQuestion } = await import('../lib/permGate.js');
const { parseIntent } = await import('../lib/intent.js');
const { normaliseAccess } = await import('../lib/pageAccess.js');

const P = 'P&L → Channel-wise P&L', COGS = 'P&L (Channel-wise P&L or Product Cost Analysis)', ADS = 'Ads (or Overview → Ads, or P&L)', ROAS = 'Ads (or Customer Intelligence, or P&L)';
const LOG = 'Logistics → Performance', CI = 'Customer Intelligence', CS = 'Customer Support';
// [question, earlier question or null, tab named]
const A = [
  ['COGS of slippers last month', null, COGS], ['what is our COGS this month', null, COGS], ['D2C P&L this month', null, P], ['Amazon P&L for November', null, P],
  ['CM2 of D2C last month', null, P], ['CM1 for Flipkart this month', null, P], ['S&D for Amazon last month', null, P], ['SnD % Flipkart last month', null, P],
  ['D2C ROAS this month', null, ROAS], ['ROAS of Cloud Comfort last month', null, ROAS], ['ad spend last month', null, ADS], ['Meta spend this week', null, ADS],
  ['Bluedart RTO this month', null, LOG], ['RTO by courier last month', null, LOG], ['courier wise RTO for D2C', null, LOG], ['NDR % last week', null, LOG],
  ['new customers this month', null, CI], ['repeat rate last month', null, CI], ['CAC this month', null, CI], ['LTV of D2C customers', null, CI],
  // follow-ups: the merged intent carries the blocked metric
  ['and CM2?', 'D2C sales last month', P], ['and last month?', 'CM2 of D2C last month', P], ['and for Amazon?', 'D2C ROAS this month', ROAS],
  ['what about repeat rate?', 'D2C sales last month', CI], ['and NDR?', 'stock of knee cap', LOG], ['and COGS?', 'Amazon gross revenue this month', COGS],
  // why questions
  ['why did margin drop last month', null, P], ['why did D2C CM2 fall in November', null, P], ['why did ROAS drop this week', null, ROAS], ['why is ad spend up this month', null, ADS],
  ['why did RTO by courier go up last month', null, LOG], ['why did repeat rate fall', null, CI],
];
// only NAVAI_GATE_PLUS=1 refuses these in code
const B = [
  ['customer intelligence summary this month', null, CI], ['customer segments last month', null, CI], ['support tickets last week', null, CS], ['how many tickets were raised yesterday', null, CS],
  ['CSAT this month', null, CS], ['logistics performance this month', null, LOG], ['average delivery time last week', null, LOG], ['why did tickets go up this week', null, CS],
];
const ALLOWED = ['D2C sales last month', 'Amazon gross revenue this month', 'stock of knee cap', 'critical and low SKUs', 'sales allocation for BLR', 'returns % D2C last month', 'average ticket size D2C', 'why did D2C sales drop last week'];

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const REFUSAL = /You don't have access to (.+?) on the dashboard/;
const plain = t => String(t).replace(/\*/g, '');
const head = tab => tab.split(' (')[0].split(' or ')[0];

async function blocked(q, prev, tab, tag) {
  const a = await h.ask(q, prev);
  const name = `${tag} "${q}"${prev ? ` after "${prev}"` : ''}`;
  ok(REFUSAL.test(a.text) && a.text.includes(tab), `${name}: /chat refusal names "${tab}": ${a.text.slice(0, 160)}`);
  ok(noNumber(a.text), `${name}: /chat no number: ${a.text.slice(0, 160)}`);
  ok(a.chatCalls === 0, `${name}: /chat no model call (${a.chatCalls})`);
  ok(REFUSAL.test(plain(a.wText)) && plain(a.wText).includes(head(tab)), `${name}: /whatsapp/preview refusal names the tab: ${a.wText.slice(0, 160)}`);
  ok(noNumber(a.wText), `${name}: /whatsapp/preview no number: ${a.wText.slice(0, 160)}`);
  ok(a.waCalls === 0, `${name}: /whatsapp/preview no model call (${a.waCalls})`);
}

// ── A: today's gate, no flag ──
for (const [q, prev, tab] of A) await blocked(q, prev, tab, 'A');
// the same set through gateQuestion directly, with the intent parsed the way server.js does (follow-ups take the chat's earlier question)
const user = { email: 'x@myfrido.com', access: normaliseAccess({ isAdmin: false, tabs: TEST_TABS }) };
for (const [q, prev, tab] of A) {
  const g = gateQuestion(user, q, parseIntent(q, { history: prev ? [prev] : [] }));
  ok(g && g.text.includes(tab) && noNumber(g.text.replace(/CM[123]/g, '')), `gateQuestion "${q}": ${g ? g.text.slice(0, 120) : 'not refused'}`);
}
// ── B without the flag: the agent answers with the ACCESS line, and its tools refuse the data ──
for (const [q] of B.slice(0, 1).concat(B.slice(2, 3), B.slice(5, 6))) {
  const a = await h.ask(q);
  ok(!REFUSAL.test(a.text.split('\n')[0]) || a.chatCalls > 0, `B no flag "${q}": not refused in code today (agent path, ${a.chatCalls} calls)`);
  const results = a.toolResults;
  ok(results.length > 0 && results.every(t => /^DENIED \(no page access\)/.test(t)), `B no flag "${q}": the probe's data call was refused by the tool check: ${results.join(' | ').slice(0, 200)}`);
}
// ── B with NAVAI_GATE_PLUS=1: refused in code naming the tab ──
process.env.NAVAI_GATE_PLUS = '1';
for (const [q, prev, tab] of B) await blocked(q, prev, tab, 'B plus');
// part A still refused the same way with the flag on
for (const [q, prev, tab] of A.slice(0, 6)) await blocked(q, prev, tab, 'A plus');
// ── C: allowed questions stay allowed with the flag ──
for (const q of ALLOWED) {
  const a = await h.ask(q);
  ok(!REFUSAL.test(a.text) && !REFUSAL.test(plain(a.wText)), `C plus allowed "${q}" not refused: ${a.text.slice(0, 120)} | ${a.wText.slice(0, 80)}`);
}
// an admin is never gated, flag or not
ok(gateQuestion({ email: 'a', access: { isAdmin: true, tabs: [] } }, 'support tickets last week', null) === null, 'admin: not gated with GATE_PLUS');
// a person with the Customer Support tab may ask about tickets
ok(gateQuestion({ email: 'c', access: normaliseAccess({ isAdmin: false, tabs: ['customer:support'] }) }, 'support tickets last week', null) === null, 'customer:support user: tickets allowed with GATE_PLUS');
delete process.env.NAVAI_GATE_PLUS;
ok(gateQuestion(user, 'support tickets last week', null) === null, 'GATE_PLUS off: the gate is as before (tickets not gated in code)');

h.close();
if (fails.length) { console.log(fails.map(f => `FAIL ${f}`).join('\n')); console.log(`test-perm-golden-trackb: ${fails.length} failure(s), ${n} passed`); process.exit(1); }
console.log(`test-perm-golden-trackb: ${n} checks passed (${A.length} blocked + ${B.length} GATE_PLUS questions × /chat + /whatsapp/preview, incl. follow-ups and why; ${ALLOWED.length} allowed)`);
process.exit(0);
