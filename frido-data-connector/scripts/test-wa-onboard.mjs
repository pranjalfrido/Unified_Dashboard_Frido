// WhatsApp onboarding (lib/waOnboard.js + lib/whatsapp.js, NAVAI_ONBOARD=1; Track B item 32): a number's first message gets a
// welcome + 5 example questions from that person's own tabs (never a tab they lack: each example passes its tab check and the
// permission gate); "help" / "hi" / "menu" show the same list; flag off = today's quick-question menu, unchanged.
//   node scripts/test-wa-onboard.mjs
import { onboardOn, examplesFor, welcomeText } from '../lib/waOnboard.js';
import { createWhatsApp } from '../lib/whatsapp.js';
import { gateQuestion } from '../lib/permGate.js';
import { normaliseAccess } from '../lib/pageAccess.js';
import { menuMessage } from '../lib/waFormat.js';

let n = 0; const fails = [];
const ok = (c, m) => { if (c) n++; else fails.push(m); };
const TABS = ['ask', 'sales:all', 'sales:shopify', 'sales:amazon', 'sales:flipkart', 'sales:myntra', 'sales:blinkit', 'sales:zepto', 'sales:instamart', 'sales:ebo', 'inventory', 'inventory:sales'];
const BLOCKED_WORDS = /\bP&L\b|\bCM[12]\b|\bCOGS\b|\bROAS\b|\bad spend\b|\bRTO\b|\bNDR\b|\brepeat rate\b|\bcustomers?\b|\bunit cost\b|\bGRN|\bloss making\b|\bmargin\b/i;

ok(onboardOn({}) === false && onboardOn({ NAVAI_ONBOARD: '1' }) === true, 'NAVAI_ONBOARD: off by default, on only at 1');

// ── examples per person ──
const si = examplesFor({ isAdmin: false, tabs: TABS });
ok(si.length === 6 && /^Why did D2C sales change last week\?$/.test(si[5]), `Sales + Inventory user: 5 examples + a "why" example (${si.length}): ${si.join(' | ')}`);
ok(si.every(q => !BLOCKED_WORDS.test(q)), `Sales + Inventory user: no P&L / Ads / Logistics / Customer example: ${si.join(' | ')}`);
const siUser = { email: 'x', access: normaliseAccess({ isAdmin: false, tabs: TABS }) };
ok(si.every(q => !gateQuestion(siUser, q, null)), 'Sales + Inventory user: every example passes the permission gate');
ok(si.some(q => /D2C/.test(q)) && si.some(q => /stock|SKU/i.test(q)) && si.some(q => /allocation/i.test(q)), `Sales + Inventory user: sales, stock and allocation examples: ${si.join(' | ')}`);
const admin = examplesFor({ isAdmin: true, tabs: [] });
ok(admin.length === 6 && admin.some(q => /^Why did /.test(q)) && admin.some(q => /P&L/.test(q)) && admin.some(q => /ad spend/i.test(q)), `admin: P&L and Ads examples: ${admin.join(' | ')}`);
const amazonOnly = examplesFor({ isAdmin: false, tabs: ['ask', 'sales:amazon'] });
ok(amazonOnly.length >= 3 && amazonOnly.every(q => !/D2C/.test(q)) && amazonOnly.some(q => /Amazon/.test(q)), `Amazon-only user: Amazon examples, never D2C: ${amazonOnly.join(' | ')}`);
const invOnly = examplesFor({ isAdmin: false, tabs: ['ask', 'inventory'] });
ok(invOnly.length >= 2 && invOnly.every(q => !/revenue|sales|products by units|return %|^Why did/i.test(q)), `Inventory-only user: no sales example: ${invOnly.join(' | ')}`);
const pnlUser = examplesFor({ isAdmin: false, tabs: ['ask', 'pnl:shopify', 'logistics'] });
ok(pnlUser.some(q => /P&L/.test(q)) && pnlUser.some(q => /RTO|NDR/.test(q)), `P&L + Logistics user: P&L and logistics examples: ${pnlUser.join(' | ')}`);
for (const [name, acc] of [['amazon-only', { tabs: ['ask', 'sales:amazon'] }], ['inventory-only', { tabs: ['ask', 'inventory'] }], ['pnl+logistics', { tabs: ['ask', 'pnl:shopify', 'logistics'] }]]) {
  const u = { email: 'x', access: normaliseAccess({ isAdmin: false, ...acc }) };
  ok(examplesFor({ isAdmin: false, ...acc }).every(q => !gateQuestion(u, q, null)), `${name}: every example passes the gate`);
}
ok(/You don't have any dashboard tabs/.test(welcomeText({ access: { isAdmin: false, tabs: ['ask'] } })), 'no readable tab: says so, no examples');
const w = welcomeText({ name: 'Riya Sharma', access: { isAdmin: false, tabs: TABS } });
ok(/^Welcome to NavAI, Riya!/.test(w) && si.every((q, i) => w.includes(`${i + 1}. ${q}`)) && /"help"/.test(w), `welcome text: greeting by first name, numbered examples, help hint:\n${w}`);
const help = welcomeText({ access: { isAdmin: false, tabs: TABS }, first: false });
ok(!/Welcome/.test(help) && si.every(q => help.includes(q)), 'help text: same list, no welcome line');

// ── WhatsApp flow ──
function wa(flag) {
  const sent = [], answered = [];
  const w = createWhatsApp({ env: { WA_APP_SECRET: 's', WA_VERIFY_TOKEN: 'v', WA_PHONE_NUMBER_ID: '1111', ...(flag ? { NAVAI_ONBOARD: '1' } : {}) }, log: () => {},
    meta: { text: async (to, b) => { sent.push({ type: 'text', b }); return { ok: true }; }, interactive: async (to, i) => { sent.push({ type: 'interactive', i }); return { ok: true }; } },
    lookup: async () => ({ email: 's.i@myfrido.com', full_name: 'Riya Sharma', enabled: true, is_active: true, is_admin: false, tabs: TABS }),
    answer: async a => { answered.push(a.messages.at(-1).content); return { text: 'D2C gross revenue yesterday was ₹1.00 Cr.\n\nSource: Sales · to 30 Dec 2026', fast: true }; } });
  return { w, sent, answered };
}
{
  // flag on: "hi" first → welcome; "help" → the same list (no welcome line); a question → answered, no welcome again
  const { w, sent, answered } = wa(true);
  let p = await w.preview({ phone: '+919800000501', text: 'hi' });
  ok(p.messages.length === 1 && /^Welcome to NavAI, Riya!/.test(p.messages[0].text) && p.status === 'welcome', `on: first "hi" → welcome (${p.status}): ${p.messages[0]?.text.slice(0, 80)}`);
  ok(si.every(q => p.messages[0].text.includes(q)), 'on: the welcome lists the 5 examples from the person\'s tabs');
  p = await w.preview({ phone: '+919800000501', text: 'help' });
  ok(p.messages.length === 1 && !/Welcome/.test(p.messages[0].text) && si.every(q => p.messages[0].text.includes(q)) && p.status === 'help', `on: "help" → the same list (${p.status})`);
  p = await w.preview({ phone: '+919800000501', text: 'D2C gross revenue yesterday' });
  ok(p.messages.length === 1 && /₹1\.00 Cr/.test(p.messages[0].text) && !/Welcome/.test(p.messages[0].text), 'on: a later question is answered, no welcome again');
  // a new number whose first message is a question: the answer first (headline on line 1), then ONE tip line, no welcome
  p = await w.preview({ phone: '+919800000502', text: 'D2C gross revenue yesterday' });
  ok(p.messages.length === 1 && /^\*D2C gross revenue yesterday was ₹1\.00 Cr\*/.test(p.messages[0].text) && !/Welcome/.test(p.messages[0].text) && /\n\nTip: type help for examples$/.test(p.messages[0].text), `on: first message a question → answer first, tip line last (${p.messages.length} messages): ${p.messages[0]?.text}`);
  ok(answered.length === 2, 'on: both questions reached the answer pipeline');
  // the tip is only on the first answer
  p = await w.preview({ phone: '+919800000502', text: 'D2C gross revenue yesterday' });
  ok(!/Tip: type help/.test(p.messages[0].text), 'on: the second answer has no tip');
  // a first message with no question ("ok", "thanks", an emoji) → the welcome
  for (const [ph, t] of [['+919800000505', 'ok'], ['+919800000506', 'thanks'], ['+919800000507', '👍🏽'], ['+919800000508', 'Namaste']]) {
    p = await w.preview({ phone: ph, text: t });
    ok(p.messages.length === 1 && /^Welcome to NavAI/.test(p.messages[0].text) && p.status === 'welcome', `on: first message "${t}" (no question) → welcome (${p.status})`);
  }
  ok(answered.length === 3, 'on: no-question messages never reach the answer pipeline');
  // help lists a "why" example
  p = await w.preview({ phone: '+919800000502', text: 'help' });
  ok(/\d\. Why did D2C sales change last week\?/.test(p.messages[0].text), 'on: help lists a "why" example');
  ok(sent.length === 0, 'preview never sends through the real client');
}
{
  // flag off: today's menu, unchanged
  const { w } = wa(false);
  let p = await w.preview({ phone: '+919800000503', text: 'hi' });
  ok(p.messages.length === 1 && p.messages[0].type === 'interactive' && p.status === 'menu', `off: "hi" → the quick-question menu as today (${p.status})`);
  ok(p.messages[0].text.startsWith(menuMessage({ pnl: false }).body.text), 'off: the same menu body');
  p = await w.preview({ phone: '+919800000504', text: 'D2C gross revenue yesterday' });
  ok(p.messages.length === 1 && !/Welcome/.test(p.messages[0].text), 'off: a first question gets only its answer');
}
if (fails.length) { console.log(fails.map(f => `FAIL ${f}`).join('\n')); console.log(`test-wa-onboard: ${fails.length} failure(s), ${n} passed`); process.exit(1); }
console.log(`test-wa-onboard: ${n} checks passed`);
