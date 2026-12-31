// WhatsApp onboarding (Track B item 32, 31 Dec 2026; flag NAVAI_ONBOARD=1, default OFF = today's menu / behaviour unchanged).
// The first message from a number this instance has not seen → a welcome with 5 example questions picked from the person's
// own tabs; "help" / "hi" / "menu" show the same list. A question for a tab the person lacks is never suggested: every example
// must pass its tab's check AND the permission gate (lib/permGate.js gateQuestion) for that person.
//
//   onboardOn(env)                 → true only when NAVAI_ONBOARD=1
//   examplesFor(access, n = 5)     → up to n example questions for this person's access ({ isAdmin, tabs })
//   welcomeText({ name, access, first }) → the message (first = the welcome line; else the "help" heading)
//   noQuestion(text) / TIP / withTip(text) → first-message rule: welcome only for a greeting / help / no question; a question
//                                   is answered first and gets "Tip: type help for examples" as its last line
// Pure: no I/O.
import { checkEndpoint, checkSalesChannel, checkProductCost, mayReadAds, checkOos, normaliseAccess } from './pageAccess.js';
import { gateQuestion } from './permGate.js';

export const onboardOn = (env = process.env) => env.NAVAI_ONBOARD === '1';

// the first Sales channel this person can open (D2C first), as the questions name it
const CHANNELS = [['d2c', 'D2C'], ['amazon', 'Amazon'], ['flipkart', 'Flipkart'], ['myntra', 'Myntra'], ['blinkit', 'Blinkit'], ['zepto', 'Zepto'], ['instamart', 'Instamart'], ['ebo', 'EBO']];

// [area, check(user), question(ch)] in the order they are offered; one per area first, then the second ones
const POOL = [
  ['sales', u => !!u.ch, ch => `${ch} gross revenue yesterday`],
  ['inventory', u => checkEndpoint(u, 'inv-data-7d').ok, () => 'Stock of posture corrector'],
  ['allocation', u => checkEndpoint(u, 'sales-alloc-data').ok, () => 'Sales allocation for BLR'],
  ['pnl', u => checkEndpoint(u, 'pnl-data').ok, () => 'Full D2C P&L this month'],
  ['ads', u => mayReadAds(u), () => 'Ad spend last 7 days'],
  ['logistics', u => checkEndpoint(u, 'logistics').ok, () => 'RTO % this month'],
  ['customers', u => checkEndpoint(u, 'customer').ok, () => 'Repeat rate last month'],
  ['unit_cost', u => checkProductCost(u).ok, () => 'Unit cost of FR-OPC-L1'],
  ['inward', u => checkEndpoint(u, 'inward').ok, () => 'GRNs received this week'],
  ['sales', u => !!u.ch, ch => `Top 5 ${ch} products by units last 7 days`],
  ['inventory', u => checkEndpoint(u, 'inv-data-7d').ok, () => 'Critical and low SKUs'],
  ['oos', u => checkOos(u).ok, () => 'OOS loss this month'],
  ['pnl', u => checkEndpoint(u, 'pnl-data').ok, () => 'Which D2C products are loss making this month?'],
  ['ads', u => mayReadAds(u), () => 'D2C ROAS this month'],
  ['logistics', u => checkEndpoint(u, 'logistics').ok, () => 'NDR % last week'],
  ['sales', u => !!u.ch, ch => `${ch} return % last month`],
  ['sales', u => !!u.ch, ch => `Why did ${ch} sales change last week?`],
  ['allocation', u => checkEndpoint(u, 'sales-alloc-data').ok, () => 'Allocation for PCP'],
];

export function examplesFor(access, n = 5) {
  const u = { email: 'onboard@navai', access: normaliseAccess(access) };
  const c = CHANNELS.find(([scope]) => checkSalesChannel(u, scope).ok && checkEndpoint(u, 'bq').ok);
  u.ch = c ? c[1] : null;
  // a "why" example is always added for a Sales user (the why engine answers it), after the n examples
  const why = u.ch ? `Why did ${u.ch} sales change last week?` : null;
  const out = [];
  for (const [, ok, q] of POOL) {
    if (out.length >= n) break;
    let text;
    try { if (!ok(u)) continue; text = q(u.ch); } catch { continue; }
    if (out.includes(text) || gateQuestion(u, text, null)) continue;
    out.push(text);
  }
  if (why && !out.includes(why) && !gateQuestion(u, why, null)) out.push(why);
  return out;
}

// The first message decides the welcome: a greeting / "help" / a message with no question in it gets the welcome list;
// a real question is answered first, with TIP as one line after the answer.
export const TIP = 'Tip: type help for examples';
const NO_QUESTION = /^\s*(?:ok(?:ay)?|k|thanks?|thank you|thx|ty|yes|yeah|no|hmm+|namaste|namaskar|hii+|good (?:morning|afternoon|evening|night)|gm)\s*[!.]*\s*$/i;
export const noQuestion = q => { const t = String(q ?? '').trim(); return !t || NO_QUESTION.test(t) || !/[\p{L}\p{N}]/u.test(t); };
export const withTip = text => (String(text ?? '').includes(TIP) ? text : `${text}\n\n${TIP}`);

export function welcomeText({ name = '', access, first = true } = {}) {
  const ex = examplesFor(access);
  const who = String(name || '').trim().split(/\s+/)[0];
  const head = first
    ? `Welcome to NavAI${who ? `, ${who}` : ''}! Ask me about your dashboard in plain words, in English or Hinglish. I answer only from the tabs you can open.`
    : 'Ask me about your dashboard in plain words, in English or Hinglish. Some questions you can try:';
  if (!ex.length) return `${head}\n\nYou don't have any dashboard tabs NavAI can read yet. Ask your admin for access.`;
  return `${head}${first ? '\n\nTry one of these:' : ''}\n${ex.map((q, i) => `${i + 1}. ${q}`).join('\n')}\n\nReply "help" any time to see this list again, or "reset" to start a new chat.`;
}
