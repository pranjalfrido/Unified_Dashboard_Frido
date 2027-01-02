// List follow-ups (31 Dec 2026, live WhatsApp "top 20 loss products" chat): after a list answer, "give me all 20 list.. asp, gm%,
// cm1%, cm2%" / "give me list of those top 20 products with mentioned details" / "same list with ASP" / "add GM % column" / "more"
// went to the agent, which forgot the list (channel totals, half the rows, "ASP not available"). Rule: such a turn re-runs the
// ROOT list question of the conversation — the same items, period, channel, filter and sort — with the columns / rows asked; a
// new period or channel named in the follow-up replaces the old one. Only list lanes that read the P&L rows take it
// (lib/lossList.js, lib/topList.js); anything that names data the list does not have (stock, why, courier …) is a new question.
import { DETAIL_RE, explicitCount } from './listShared.js';

// words that point back at the earlier list
export const REFER = /\b(?:those|these|that|same|above|previous|earlier|this|the)\s+(?:\d{1,3}\s+)?(?:top\s+\d{1,3}\s+)?(?:list|products?|items?|rows?|ones|categor(?:y|ies))\b|\bmentioned (?:details|columns|fields|metrics)\b|\b(?:same|that|this|the|full|whole|complete|entire) list\b|\ball\s+\d{1,3}\b(?!\s*(?:days?|weeks?|months?))|\bgive me (?:the )?list\b|\badd (?:the )?(?:columns?|fields?)\b|\b(?:add|include|also show)\b[^.?\n]{0,30}\b(?:asp|gm\s?%?|cm\s?-?[12]\s?%?|units|net revenue)\b|\bsame (?:for|with|but)\b/i;
export const STRONG = /\b(?:those|these|same|above|previous|earlier|mentioned)\b|\b(?:that|this) list\b/i;
// a page of more rows
export const MORE_RE = /^\s*(?:(?:show|give|send)\s+(?:me\s+)?)?(?:more|next(?:\s+\d{1,3})?(?:\s+(?:rows|products|items))?|the rest|rest|remaining|baaki(?: dikhao)?|aur(?: dikhao)?|aage)\s*(?:please|pls)?\s*[.!?]*\s*$/i;
// data the P&L list does not hold → a new question, not this list again
export const NOT_LIST = /\b(?:stock|inventory|doi|oos|why|reason|kyu|kyon|explain|rto|ndr|courier|delivery|trend|forecast|predict|campaign|returns? reasons?|sku[- ]?wise|by sku|state|city|pincode|customers?)\b/i;

const rowsShown = t => String(t || '').split('\n').map(l => /^\|\s*(\d{1,3})\s*\|/.exec(l)).filter(Boolean).map(m => Number(m[1]));

// question = the latest user message; prior = the earlier user messages (oldest → newest); prevAssistant = the last answer;
// isList(q) = is q a list-lane question on its own. → null | { question (root), n, offset, detail, explicit, via }
export function listFollowUp({ question, prior = [], prevAssistant = '', isList }) {
  const q = String(question || '').trim();
  if (!q || !prior.length || typeof isList !== 'function') return null;
  const more = MORE_RE.test(q);
  // a bare column list ("asp, gm%, cm1%") counts only with 2+ column names: one word ("units yesterday") is a question of its own
  const cols = (q.match(new RegExp(DETAIL_RE.source, 'gi')) || []).length;
  const refers = REFER.test(q) || (cols >= 2 && !isList(q) && q.split(/\s+/).length <= 14);
  if (!more && !refers) return null;
  // a full list question of its own ("top 10 products by CM2") is new unless it clearly points back ("those top 20 …")
  if (!more && isList(q) && !STRONG.test(q)) return null;
  if (NOT_LIST.test(q)) return null;
  // the root list question: the newest earlier question that is a list on its own and is not itself a follow-up
  let root = -1;
  for (let i = prior.length - 1; i >= 0; i--) {
    const p = String(prior[i] || '');
    if (isList(p) && !REFER.test(p) && !MORE_RE.test(p)) { root = i; break; }
  }
  if (root < 0) return null;
  // a "more" needs the previous answer to be that list (its numbered rows)
  const shownRows = rowsShown(prevAssistant);
  if (more && !shownRows.length) return null;
  const between = prior.slice(root + 1);
  const turns = [...between, q];
  const detail = turns.some(t => DETAIL_RE.test(t)) || /\bmentioned (?:details|columns|fields|metrics)\b/i.test(q);
  const counts = turns.map(t => explicitCount(t)).filter(Boolean);
  const rootN = explicitCount(prior[root]);
  if (more) {
    const last = Math.max(...shownRows), size = shownRows.length;
    const m = /\bnext\s+(\d{1,3})\b/i.exec(q);
    return { question: prior[root], n: m ? Number(m[1]) : size, offset: last, detail: detail || /\|\s*ASP\s*\|/.test(prevAssistant), explicit: true, via: 'more' };
  }
  const n = counts.length ? counts[counts.length - 1] : rootN || 0;
  return { question: prior[root], n: n || null, offset: 0, detail, explicit: !!(counts.length || rootN || /\b(?:full|whole|complete|entire) list\b/i.test(q)), via: 'refer' };
}
