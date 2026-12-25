// Answer feedback (NavAI analyst framework D5, 25 Dec 2026): 👍 / 👎 on the dashboard Ask page (api/pulse.js action
// "feedback" → POST /feedback) and WhatsApp reactions on an answer. One log line per rating (target "navai_feedback"):
// rating, channel, role, the path that answered, the question and the answer — both SCRUBBED of personal data (emails,
// phone numbers, ids → [email] / [phone] / [id], lib/lookup/mask.js) and cut short. No user email, no phone digits.
// scripts/navai-feedback-review.mjs turns a week of these lines (+ navai_missed + slow chat_timing) into a review list
// grouped by theme.
import { scrub } from './lookup/mask.js';

export const Q_MAX = 300, A_MAX = 1200, NOTE_MAX = 300;
const UP = /^(?:👍|❤️|❤|♥️|✅|👌|🙏|💯|🔥|😍|👏)/u;
const DOWN = /^(?:👎|❌|😡|😠|🤦|😞|😕|🙁|☹️|⚠️)/u;
// a WhatsApp reaction emoji (skin tones stripped) → 'up' | 'down' | null (an emoji that says neither, or a removed reaction)
export function ratingOf(emoji) {
  const e = String(emoji || '').replace(/[\u{1F3FB}-\u{1F3FF}\uFE0F]/gu, '').trim();
  if (!e) return null;
  return UP.test(e) ? 'up' : DOWN.test(e) ? 'down' : null;
}
export function normRating(r) { const s = String(r || '').toLowerCase(); return s === 'up' || s === 'down' ? s : null; }

// An answer keeps its numbers (scrub() would turn "12087 units" into [id] and stops at 300 chars): only emails, phone
// numbers and order / AWB ids are masked.
export function scrubAnswer(text) {
  return String(text || '')
    .replace(/[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi, '[email]')
    .replace(/(?:\+?91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/g, '[phone]')
    .replace(/#?\bMF\d{6,}\b|\b\d{3}-\d{7}-\d{7}\b|\bOD\d{10,}\b|\b[A-Z]{0,4}\d{10,}[A-Z]{0,4}\b/gi, '[id]');
}

// → the log entry (or null when the rating is not up / down)
export function feedbackEntry({ rating, question, answer, note = null, channel = 'dashboard', role = null, path = null, ms = null }) {
  const r = normRating(rating);
  if (!r) return null;
  const cut = (t, n) => { t = String(t || '').replace(/\s+\n/g, '\n').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
  return { target: 'navai_feedback', allowed: true, rating: r, channel, role, path, ...(Number.isFinite(ms) ? { ms } : {}), q: cut(scrub(question), Q_MAX), answer: cut(scrubAnswer(answer), A_MAX), ...(note ? { note: cut(scrub(note), NOTE_MAX) } : {}) };
}

// themes for the weekly review: the first that matches the question
export const THEMES = [
  ['lookup', /#?MF\d{6,}|\b\d{3}-\d{7}-\d{7}\b|\bOD\d{10,}|\bawb\b|\border (?:id|no|status)|\btrack|\bkahan\b|\bwhere is\b|\[id\]/i],
  ['p&l', /\bp&l\b|\bpnl\b|\bcm[123]\b|\bcogs\b|\bgross margin\b|\bs&d\b|\bebitda\b|\bprofit\b/i],
  ['ads / marketing', /\broas\b|\bad ?spend\b|\bads?\b|\bcampaign|\bmeta\b|\bgoogle\b|\bcac\b|\bkharcha\b/i],
  ['logistics', /\brto\b|\bndr\b|\bdeliver|\bcourier|\bbluedart|\bdelhivery|\bxpressbees|\bshadowfax|\bs2d\b|\bshipment|\bfasr\b|\bpincode|\bzone\b/i],
  ['returns / support', /\breturns?\b|\bcir\b|\brefund|\bexchange|\bticket|\bcomplain|\bqc\b/i],
  ['inventory', /\bstock\b|\binventory\b|\bdoi\b|\bsku|\bwarehouse|\btransfer|\binward|\bdead stock|\bcritical\b/i],
  ['cost', /\bpurchase|\bvendor|\bunit cost|\blanded|\bprice\b|\brate\b/i],
  ['customers', /\bcustomers?\b|\brepeat\b|\bltv\b|\bcohort/i],
  ['sales', /\bsales?\b|\brevenue\b|\borders?\b|\bunits?\b|\baov\b|\basp\b|\bdrr\b|\bgmv\b|\bbikri\b/i],
];
export const themeOf = q => (THEMES.find(([, re]) => re.test(String(q || ''))) || ['other'])[0];
