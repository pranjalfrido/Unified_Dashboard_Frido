// Missed questions (24 Dec 2026): every answer that failed, said it can't find / doesn't have the data, or hedged, is logged as
// one line (target "navai_missed") with the question SCRUBBED of PII (emails, phone numbers, ids → [email] / [phone] / [id]), the
// reason, the path that answered and the channel. No user email, no answer text. scripts/missed-questions.mjs turns a week of
// these lines into a review list (grouped by reason, repeated questions counted once).
import { scrub } from './lookup/mask.js';

// a refusal for access / limits is a correct answer, not a miss
const NOT_A_MISS = /you don'?t have access|not authori[sz]ed|lookup limit|ask your admin|which one did you mean|reply with the number/i;
const CANT = /\b(?:can(?:no|')?t (?:find|answer|tell|see|get|locate)|couldn'?t (?:find|get|read|locate)|could not (?:find|get|read)|no record found|not found|no (?:data|results?|matching)\b|don'?t have (?:that|the|this|any)? ?(?:data|information|numbers?|figures?)|(?:is|are)n'?t available|not available|unable to|isn'?t (?:tracked|in the data|covered)|not (?:tracked|covered|supported)|doesn'?t (?:track|hold|have) (?:that|this|the)|no (?:[a-z&]+ )?(?:p&l )?row\b)/i;
const LOW = /\b(?:i'?m not (?:sure|certain)|not certain|may not be accurate|might not be|rough(?:ly)? estimate|i assume|assuming that|best guess|i think it(?:'s| is))\b/i;

// → null | 'error' | 'timeout' | 'not_found' | 'cant_answer' | 'low_confidence'
export function missReason({ status = 200, text = '', meta = null } = {}) {
  if (status === 504 || /timed? ?out/i.test(String(meta?.error || ''))) return 'timeout';
  if (status >= 400) return 'error';
  const t = String(text || '');
  if (!t.trim()) return 'error';
  if (NOT_A_MISS.test(t)) return null;
  if (meta?.found === false) return 'not_found';
  const head = t.split('\n').slice(0, 4).join('\n');   // the answer's own statement, not a footnote
  if (CANT.test(head)) return 'cant_answer';
  if (LOW.test(t)) return 'low_confidence';
  return null;
}

// log: lib/logger.js log(); one line, no PII
export function noteMissed(log, { user, question, status, text, path, meta }) {
  const reason = missReason({ status, text, meta });
  if (!reason) return null;
  log({ target: 'navai_missed', allowed: true, role: user?.role || null, channel: user?.channel || 'dashboard', reason, path: path || null, q: scrub(question) });
  return reason;
}
