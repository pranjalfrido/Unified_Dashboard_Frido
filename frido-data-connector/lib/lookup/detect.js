// Record-level lookups (24 Dec 2026): which record a message asks about. Pure: text in, { type, ids, candidates } out.
// An ID is recognised by its own format (the formats seen in the data, docs/NAVAI_LOOKUPS.md), with or without words around it
// ("is order ka status kya hai #MF2612345678", "AWB 12345678901", a pasted id alone). A bare number with no telling format and
// no telling word is tried in every system it could belong to; matches in more than one become numbered options.
// Never hijacks an analytics question: a number counts as an id only when it has an id format, an id word next to it, or the
// message is short (an id pasted with a few words), and never after ₹ / rs / above / below / top / last / than.
import { normalizeText } from '../normalize.js';

// type words (English + Hinglish), checked on the lower-cased text
const WORDS = {
  order: /\b(?:orders?|ordr|order ?id|order ?no|order ?number|ord)\b/,
  awb: /\b(?:awb|tracking(?: (?:no|number|id))?|docket|consignment|waybill|shipment(?: (?:no|id))?)\b/,
  ticket: /\b(?:tickets?|complaint|freshdesk|case(?: no| id)?)\b/,
  customer: /\b(?:customers?|phone|mobile|contact|email|e-mail|buyer|grahak|number wala|uska number)\b/,
  grn: /\bgrns?\b/,
  po: /\b(?:po|purchase order)(?: ?no| ?number)?\b/,
  invoice: /\b(?:invoice|bill)(?: ?no| ?number)?\b/,
  cn: /\b(?:cn|credit note)(?: ?no| ?number)?\b/,
};
// formats seen in the data (order ids per channel, AWBs per courier, GRN codes)
const ORDER_FORMATS = [
  [/#?\bMF\d{10}(?:_EX\d{1,4}){0,3}\b/i, 'Shopify', m => `#${m.replace(/^#/, '').toUpperCase()}`],
  [/#FM\d{5}\b/i, 'Shopify', m => m.toUpperCase()],
  [/#?\bFRUSA\d{3,6}\b/i, 'International', m => `#${m.replace(/^#/, '').toUpperCase()}`],
  [/\b\d{3}-\d{7}-\d{7}\b/, 'Amazon', m => m],
  [/\bAVCR?\d{5,8}\b/i, 'Amazon', m => m.toUpperCase()],
  [/\bOD\d{15,21}\b/i, 'Flipkart', m => m.toUpperCase()],
  [/\bBLI\d{5,8}\b/i, 'Blinkit', m => m.toUpperCase()],
  [/\bINS\d{5,8}\b/i, 'Instamart', m => m.toUpperCase()],
  [/\bZEP\d{5,8}\b/i, 'Zepto', m => m.toUpperCase()],
];
const AWB_FORMATS = [/\b(?:SF|R)\d{9,11}MFR\b/i];
const GRN_FORMAT = /\bG\d{4,6}\b/;
const PO_FORMAT = /\b(?:PORTD\d{4,6}|POOPS\d{3,6}|PO\d{3,6}|POAM[\d/-]{6,20}|RTDMHN-\d{4}N\d{3,5})\b/i;
const SKU_FORMAT = /\b(fr-[a-z0-9]+(?:-[a-z0-9]+)+)\b/i;
const EMAIL = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/i;
const PHONE = /(?:\+?91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/;
const NOT_ID_BEFORE = /(?:₹|rs\.?|inr|above|below|over|under|than|top|last|first|next|>|<|=)\s*$/i;

const words = t => t.split(/\s+/).filter(Boolean).length;

function bareNumbers(t) {
  const out = [];
  const re = /(?<![\w#/.-])(\d{5,20})(?![\w/.,-]*\d)/g;
  let m;
  while ((m = re.exec(t))) {
    if (NOT_ID_BEFORE.test(t.slice(Math.max(0, m.index - 12), m.index))) continue;
    out.push({ raw: m[1], at: m.index });
  }
  return out;
}
const near = (t, at, re) => re.test(t.slice(Math.max(0, at - 28), at + 40));

// text → null (not a lookup) | { type, id, channel?, candidates: [{type,id,channel?}], n? }
export function detectLookup(text0) {
  const raw = String(text0 || '').trim();
  if (!raw || raw.length > 400) return null;
  const text = normalizeText(raw);
  const t = text.toLowerCase();
  const short = words(t) <= 14;
  const say = Object.fromEntries(Object.entries(WORDS).map(([k, re]) => [k, re.test(t)]));

  // "last 10 orders of FR-OPPC-L1" / "FR-OPPC-L1 recent orders"
  const sku = SKU_FORMAT.exec(text);
  if (sku && say.order && /\b(?:last|latest|recent|pichle|aakhri)\b/.test(t)) {
    const n = Number((/\b(?:last|latest|recent|pichle)\s+(\d{1,2})\b/.exec(t) || [])[1] || 10);
    return { type: 'sku_orders', id: sku[1].toUpperCase(), n: Math.min(Math.max(n, 1), 20), candidates: [{ type: 'sku_orders', id: sku[1].toUpperCase() }] };
  }
  for (const [re, channel, norm] of ORDER_FORMATS) {
    const m = re.exec(text);
    if (m) return one('order', norm(m[0]), channel);
  }
  for (const re of AWB_FORMATS) { const m = re.exec(text); if (m) return one('awb', m[0].toUpperCase()); }
  const em = EMAIL.exec(text);
  if (em) return one('customer', em[0].toLowerCase(), null, 'email');
  if (say.grn && GRN_FORMAT.test(text)) return one('grn', GRN_FORMAT.exec(text)[0].toUpperCase());
  if (PO_FORMAT.test(text) && (say.po || short)) return one('po', PO_FORMAT.exec(text)[0].toUpperCase());
  if (GRN_FORMAT.test(text) && short && words(t) <= 4) return one('grn', GRN_FORMAT.exec(text)[0].toUpperCase());

  // an AWB typed in groups ("awb 9077 5455 993", "tracking no 1234-5678-901") → one id without the separators
  if (say.awb) {
    const m = /\b(?:awb|tracking|docket|waybill|consignment)\b[^\d\n]{0,24}(\d{2,8}(?:[ -]\d{2,8}){1,5})(?![\d])/i.exec(text);
    if (m && m[1].replace(/\D/g, '').length >= 8 && m[1].replace(/\D/g, '').length <= 22) return one('awb', m[1].replace(/\D/g, ''));
  }
  // an id word followed by a code with letters ("invoice INSOPS123456", "cn CN/BD/1234", "po DEL1234/2025-26")
  for (const k of ['invoice', 'cn', 'po', 'awb', 'ticket']) {
    if (!say[k]) continue;
    const m = new RegExp(`${WORDS[k].source}\\s*(?:no\\.?|number|id|#|:)?\\s*([A-Za-z0-9][A-Za-z0-9/_-]{3,30})`, 'i').exec(text);
    if (m && /\d/.test(m[1]) && !/^(?:status|kya|kab|hai)$/i.test(m[1])) return one(k, m[1].toUpperCase());
  }

  const ph = PHONE.exec(text);
  const nums = bareNumbers(text);
  if (!nums.length && !ph) return null;
  const idish = nums.filter(n => short || Object.keys(WORDS).some(k => say[k] && near(t, n.at, WORDS[k])));
  if (!idish.length && !(ph && (say.customer || short))) return null;
  const n = (idish[0]?.raw) || ph[0].replace(/\D/g, '').slice(-10);
  const d = n.length;

  // a telling word decides the type
  if (say.awb) return one('awb', n);
  if (say.ticket) return one('ticket', n);
  if (say.invoice) return one('invoice', n);
  if (say.cn) return one('cn', n);
  if (say.grn) return one('grn', n);
  if (say.po) return one('po', n);
  if (say.order && !(say.customer && d === 10)) return { type: 'order', id: n, channel: null, candidates: orderForms(n).map(id => ({ type: 'order', id })) };
  if (say.customer || (ph && /^[6-9]\d{9}$/.test(n))) {
    if (/^[6-9]\d{9}$/.test(n)) return say.customer ? one('customer', n, null, 'phone') : { type: 'ambiguous', id: n, candidates: [{ type: 'customer', id: n, by: 'phone' }, { type: 'order', id: `#MF${n}` }] };
  }
  // no word: every system the number's shape fits
  const cands = [];
  if (d === 11 || d === 12 || d === 14 || d === 13) cands.push({ type: 'awb', id: n });
  if (d === 10) cands.push({ type: 'order', id: `#MF${n}` }, { type: 'awb', id: n });
  if (d === 6) cands.push({ type: 'ticket', id: n });
  if (!cands.length) cands.push(...orderForms(n).map(id => ({ type: 'order', id })), { type: 'awb', id: n });
  return cands.length === 1 ? { ...cands[0], candidates: cands } : { type: 'ambiguous', id: n, candidates: cands };
}
function one(type, id, channel = null, by = null) { return { type, id, channel, ...(by ? { by } : {}), candidates: [{ type, id, ...(channel ? { channel } : {}), ...(by ? { by } : {}) }] }; }
// a number typed as an order: as typed, with "#", and as a Shopify order name
function orderForms(n) { return [...new Set([n, `#${n}`, ...(/^\d{10}$/.test(n) ? [`#MF${n}`] : [])])]; }

// the order journey view (lib/lookup/journey.js): "journey / timeline / track / kahan hai / where is <order or AWB>".
// "tracking no / number / id" names the AWB, it is not a journey request.
const JOURNEY = /\b(?:journey|timeline|time ?line|track(?!ing\s*(?:no|number|id)\b)(?:ing)?|kaha+n?\s*(?:hai|h|tak|pahunch\w*|pohoch\w*)|kidhar|where(?:'s| is)|scan history|status history|history of)\b/i;
export const wantsJourney = text => JOURNEY.test(String(text || '')) || JOURNEY.test(normalizeText(String(text || '')));

// "2" after a numbered options answer
export const optionPick = text => { const m = /^\s*(?:option\s*)?([1-9])\s*[.)]?\s*$/i.exec(String(text || '')); return m ? Number(m[1]) : null; };

// A short follow-up about the order / AWB just looked up ("where is it now?", "kahan hai?", "refund hua?", "track it") has no
// id of its own: it is the same lookup with the earlier id (25 Dec 2026, question bank — it went to the agent, which has no
// order data). Only the person's previous message is read, and only a short question with order words; anything else → null.
const FOLLOW_ORDER = /\b(?:where|kaha+n?|kidhar|track|status|timeline|journey|scans?|details?|refund\w*|return\w*|rto|deliver\w*|dispatch\w*|shipped|awb|courier|ticket\w*|cancel\w*|reason|why|kyu|kyun|it|this|that|ye|yeh|uska|iska|order)\b/i;
export function lookupFollowUp(text, priorUserText) {
  const t = String(text || '').trim();
  if (!t || !priorUserText || words(t.toLowerCase()) > 8 || detectLookup(t) || optionPick(t)) return null;
  if (!FOLLOW_ORDER.test(t) && !FOLLOW_ORDER.test(normalizeText(t))) return null;
  const prev = detectLookup(priorUserText);
  if (!prev?.id || prev.type === 'sku_orders') return null;
  return `${t.replace(/[?.!\s]+$/, '')} ${prev.id}`;
}
