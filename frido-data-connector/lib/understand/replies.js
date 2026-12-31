// Understanding layer, replies to messages that are not data questions (phase 1, 31 Dec 2026): greetings, thanks, "what can
// you do" / help (a menu built from the tabs this person can open, so it never advertises data they cannot see), unclear and
// abusive messages. Pure: no I/O, no numbers. Definitions and "how is X calculated" stay with the existing knowledge path.
import { AREAS } from '../permGate.js';

// area → one example question (only shown when the person can open that area)
const EXAMPLES = [
  ['sales', 'Amazon sales last 7 days vs the 7 days before'],
  ['sales', 'Best 7-day sales window for Nasal Strip in the last 180 days'],
  ['sales', 'Returns % by channel this month'],
  ['inventory', 'Which products have less than 15 days of stock?'],
  ['oos', 'Out-of-stock loss this month'],
  ['allocation', 'Sales allocation for Orthotics Posture Corrector Pro'],
  ['inward', 'What came in (GRN) last week?'],
  ['pnl', 'CM2 by channel last month'],
  ['unit_cost', 'Cost per unit of Lapdesk Pillow'],
  ['ads', 'Ad spend and ROAS on Meta last 30 days'],
  ['customers', 'Repeat rate last quarter'],
  ['logistics', 'RTO % by courier last month'],
  ['courier_cost', 'Courier cost per order by courier this month'],
];

const allowed = (user, area) => !user || user.access === undefined || user.access?.isAdmin || AREAS[area]?.ok(user);

// a "why" question is always added for anyone with Sales (the why engine answers it), after the n examples
const WHY_EXAMPLE = 'Why did Amazon sales change last week?';

export function examplesFor(user, n = 5) {
  const why = allowed(user, 'sales');
  const seen = new Set(), out = [];
  for (const [area, q] of EXAMPLES) {
    if (out.length >= n) break;
    if (!allowed(user, area) || seen.has(area)) continue;
    seen.add(area); out.push(q);
  }
  // fill with more questions from areas already allowed
  for (const [area, q] of EXAMPLES) { if (out.length >= n) break; if (allowed(user, area) && !out.includes(q)) out.push(q); }
  if (why) out.push(WHY_EXAMPLE);
  return out;
}

export function tabsFor(user) {
  const labels = [];
  for (const a of ['sales', 'inventory', 'allocation', 'inward', 'pnl', 'ads', 'customers', 'logistics']) if (allowed(user, a)) labels.push(AREAS[a].label.split(' (')[0].split(' → ')[0]);
  return [...new Set(labels)];
}

const firstName = user => String(user?.name || '').trim().split(/\s+/)[0] || '';

// kind: greeting | thanks | help | unclear | abuse(ive) | empty → { text, waText }
export function nonDataReply(kind, user, { language = 'en' } = {}) {
  const hi = language === 'en' ? 'Hi' : 'Namaste';
  const name = firstName(user);
  const ex = examplesFor(user).map((q, i) => `${i + 1}. ${q}`).join('\n');
  const tabs = tabsFor(user);
  let text;
  if (kind === 'greeting') text = `${hi}${name ? ` ${name}` : ''}! Ask me anything about ${tabs.length ? tabs.join(', ') : 'the dashboard'}. For example:\n${ex}`;
  else if (kind === 'thanks') text = language === 'en' ? 'Happy to help. Ask anytime.' : 'Koi baat nahi. Kabhi bhi puchiye.';
  else if (kind === 'help') text = `I can answer questions from the dashboard tabs you can open${tabs.length ? ` (${tabs.join(', ')})` : ''}, in English or Hinglish. Try:\n${ex}\nYou can also ask "how did you calculate this?" after an answer.`;
  else if (kind === 'abuse' || kind === 'abusive') text = "Let's keep it professional. Ask me a question about the dashboard and I'll help.";
  else text = `I didn't catch that. Ask me about a number, product, channel or period. For example:\n${ex}`;
  return { text, waText: text };
}
