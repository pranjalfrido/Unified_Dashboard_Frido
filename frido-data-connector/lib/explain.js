// "How did you calculate this?" / "kaise nikala?" (item 20, 31 Dec 2026; with NAVAI_UNDERSTAND=1). The last answer each person
// got (per channel) is remembered in memory for 2 hours: the question, which path answered (lane / analyst / agent), the
// method, filters, period and source — never the answer's numbers. The reply is built only from that record, so it can never
// show data from a tab the person lacks (the record exists only for answers this same person was allowed to get).
const TTL = 2 * 60 * 60 * 1000;
const last = new Map();
export function _clearExplain() { last.clear(); }
import { createHash } from 'node:crypto';
// one record per CONVERSATION: person + channel + the chat's user messages up to and including the answered question
// (fix 31 Dec 2026: keyed by person only, a second chat's answer was explained instead of this chat's)
const norm = s => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
export const convKey = (user, userTexts = []) => createHash('sha256').update([String(user?.email || 'anon').toLowerCase(), user?.channel || 'dashboard', ...userTexts.map(norm)].join('\u0001')).digest('hex').slice(0, 32);

const PATH_WORDS = {
  fast_lane: { how: 'read straight from the dashboard snapshot (refreshed hourly), no AI', src: 'the Sales / Overview pages' },
  product_sales: { how: 'summed the product\'s order rows for the period in code', src: 'Sales fact table (the Sales page\'s data)' },
  product_windows: { how: 'built the day-by-day series for the product and slid an N-day window over it in code', src: 'Sales fact table (the Sales page\'s data)' },
  analyst: { how: 'computed in code from daily series', src: '' },
  lookup: { how: 'looked up the record by its id', src: 'the order / shipment / ticket tables' },
  allocation: { how: 'used the Sales Allocation page\'s own file and formulas', src: 'Inventory → Sales Allocation' },
  pnl_lane: { how: 'used the P&L page\'s formulas for the channel and month', src: 'P&L → Channel-wise P&L' },
  agent: { how: 'the AI analyst read the dashboard pages / tools listed below and wrote the answer; every number was checked against what the tools returned', src: '' },
};

// conv = the chat's user messages up to and including rec.question
export function remember(user, rec, now = Date.now(), conv = [rec?.question]) {
  if (!rec || !rec.question) return;
  last.set(convKey(user, conv), { ...rec, at: now });
  if (last.size > 5000) last.delete(last.keys().next().value);
}
// conv = the chat's user messages BEFORE "how did you calculate this?" (so the last one is the answered question)
export function recall(user, now = Date.now(), conv = []) {
  if (!conv.length) return null;
  const r = last.get(convKey(user, conv));
  return r && now - r.at < TTL ? r : null;
}

export function explainText(rec) {
  if (!rec) return "I don't have the details of an earlier answer in this chat. Ask your question again here, then ask \"how did you calculate this?\".";
  const p = PATH_WORDS[rec.path] || PATH_WORDS.agent;
  const lines = [`For "${String(rec.question).slice(0, 140)}":`];
  lines.push(`• How: ${rec.method || p.how}.`);
  if (rec.period) lines.push(`• Period: ${rec.period}.`);
  if (rec.filters?.length) lines.push(`• Filters: ${rec.filters.join(', ')}.`);
  const src = rec.source || p.src || (rec.tools?.length ? rec.tools.join(', ') : '');
  if (src) lines.push(`• Source: ${src}.`);
  lines.push('• Definitions follow the dashboard (gross sales include GST; net revenue is after returns and cancellations).');
  return lines.join('\n');
}

// only the "this / that / it" form (a named metric — "how is CM2 calculated" — stays a definition question)
export const EXPLAIN_LAST = /^(?:ok(?:ay)?,?\s*)?(?:how (?:did|do) you (?:calculate|get|work out|compute|arrive at)(?: (?:this|that|it|these|those|the (?:answer|number|numbers|figure)))?|how (?:is|was) (?:this|that|it) (?:calculated|computed)|(?:ye|yeh|ye number|yeh number|isko|ise)? ?kaise (?:nikala|calculate kiya|nikaala)(?: gaya)?|explain (?:the )?(?:calculation|method))\s*\??$/i;
