// Loose phrasing → the words the shared parsers know (lib/dateRange.js, lib/intent.js, lib/fastLane.js). Used by the
// dashboard chat and WhatsApp alike; the model still sees the person's own words. Only whole words are replaced, and only
// words with one meaning in Frido questions.
//   normalizeText(text) → text
//
// Hinglish time words: "pichle mahine" = last month, "is mahine" = this month, "kal" = yesterday (a data question is always
// about the past), "aaj" = today, "pichle hafte" = last week, "parso" = day before yesterday.
// Hinglish question words: "kitna/kitne/kitni" = how much/many, "kyu/kyun/kyon" = why, "badha/badhi" = increased,
// "gira/giri/kam hua" = fell, "ka/ki/ke/mein/me/hai/tha" are dropped where they only join words.
// Short forms: PCP = posture corrector pro, DRR = daily run rate, CIR = customer-initiated returns, NDR, DOI, AOV stay.
// Typos: a short list of the ones seen in questions (invetory, revnue, sles …).
const HINGLISH = [
  [/\b(?:pichle|pichhle|pichla|pichhla|pichli|pichhli|last)\s+(?:mahine|mahina|mahiney|maheene)\b/g, 'last month'],
  [/\b(?:is|iss|ye|yeh|is wale)\s+(?:mahine|mahina|mahiney|maheene)\b/g, 'this month'],
  [/\b(?:pichle|pichhle|pichla|pichhla)\s+(?:hafte|hafta|week)\b/g, 'last week'],
  [/\b(?:pichle|pichhle|pichla|pichhla|last)\s+(\d{1,3})\s+(?:din|dino|dinon|days)\b/g, 'last $1 days'],
  [/\b(?:pichle|pichhle|pichla|pichhla)\s+(\d{1,2})\s+(?:mahine|mahino|mahinon|months)\b/g, 'last $1 months'],
  [/\b(?:is|iss|ye|yeh)\s+(?:hafte|hafta)\b/g, 'this week'],
  [/\b(?:pichle|pichhle|pichla|pichhla)\s+(?:saal|sal|varsh)\b/g, 'last year'],
  [/\bparso\b/g, 'day before yesterday'],
  [/\bkal\b/g, 'yesterday'],
  [/\baaj\b/g, 'today'],
  [/\bkitn[aie]\b/g, 'how much'],
  [/\bky(?:u|un|on|o)\b/g, 'why'],
  [/\b(?:badha|badhi|badhe|badh gaya|badh gayi|bada)\b/g, 'increased'],
  [/\b(?:gira|giri|gire|ghata|ghati|kam hua|kam hui|kam ho gaya)\b/g, 'fell'],
  [/\bsabse (?:zyada|jyada|jada|zada)\b/g, 'highest'],
  [/\bsabse kam\b/g, 'lowest'],
  [/\b(?:kaunse|kaun se|konse|kon se|kaunsa|kaun sa|konsa)\b/g, 'which'],
  [/\bstock hai\b/g, 'stock'],
  [/\b(?:batao|bataiye|bata do|dikhao|dikhado)\b/g, ''],
  [/\b(?:ka|ki|ke|mein|me|hai|tha|thi|kya|kaisa|kaisi)\b/g, ' '],
];
const SHORT = [
  [/\bpcp\b/g, 'posture corrector pro'],
  [/\bdrr\b/g, 'daily run rate'],
  // WhatsApp shorthand (25 Dec 2026, question bank): yday, net rev, new cust, repeat %, ltv cac, be roas, "vs lm / lw"
  [/\b(?:yday|ystd|ystrdy|yest)\b/g, 'yesterday'],
  [/\bnet rev\b/g, 'net revenue'],
  [/\bnew cust(?:s|omer)?\b/g, 'new customers'],
  [/\brepeat ?%/g, 'repeat rate'],
  [/\bltv ?(?:\/|:|to)? ?cac\b/g, 'ltv to cac'],
  [/\bbe roas\b/g, 'breakeven roas'],
  [/\b(vs\.?|versus) lm\b/g, '$1 last month'],
  [/\b(vs\.?|versus) lw\b/g, '$1 last week'],
  [/\blm\b/g, 'last month'],
  [/\blw\b/g, 'last week'],
  // bare "cir" right before a period word or at the end = CIR % ("d2c cir last month"); never inside a longer phrase
  [/\bcir\b(?=\s*(?:\?|$)|\s+(?:last|this|mtd|wtd|ytd|yesterday|today|in|for|from|during|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b)/g, 'cir %'],
];
const TYPO = [
  [/\binv[ei]n?tory\b|\binventroy\b|\binventry\b/g, 'inventory'],
  [/\brev(?:e|i)?nue?\b|\brevenu\b|\brevneue\b/g, 'revenue'],
  [/\bsles\b|\bsalse\b|\bslaes\b/g, 'sales'],
  [/\bmagin\b|\bmargn\b/g, 'margin'],
  [/\bretun(s)?\b|\bretrun(s)?\b/g, 'return$1'],
  [/\bstok\b|\bstcok\b/g, 'stock'],
  [/\bwarehose\b|\bwarehoue\b/g, 'warehouse'],
  [/\byesterdy\b|\byestarday\b|\byesturday\b/g, 'yesterday'],
  [/\boders\b|\bodrers\b|\borderes\b/g, 'orders'],
  [/\buntis\b|\buints\b/g, 'units'],
  [/\bkharcha\b|\bkharch\b/g, 'spend'],
  [/\boder\b|\bodrer\b/g, 'order'],
  [/\bcompair\b|\bcomapre\b/g, 'compare'],
];
// Frido glossary (knowledge/glossary.json, Batch B item 6): product nicknames, metric and channel synonyms → the words the
// parser knows. Longest alias first; whole words only. A missing or broken file means no glossary, never an error.
import { readFileSync } from 'fs';
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const GLOSSARY = (() => {
  try {
    const j = JSON.parse(readFileSync(new URL('../knowledge/glossary.json', import.meta.url), 'utf8'));
    const rows = [];
    for (const t of j.terms || []) if (['product', 'metric', 'channel'].includes(t.kind)) for (const a of t.alias || []) if (a && a.toLowerCase() !== String(t.means).toLowerCase()) rows.push([a.toLowerCase(), t.means]);
    return rows.sort((a, b) => b[0].length - a[0].length).map(([a, m]) => [new RegExp(`(?<![\\w&-])${esc(a)}(?![\\w&-])`, 'g'), m]);
  } catch { return []; }
})();
// A correction ("no, Amazon", "nahi, last month") is a follow-up that replaces part of the last question (Batch B item 2).
const CORRECTION = /^\s*(?:(?:no|nope|na)\s*[,.!:-]+|nahi\b[,.!:-]*|not that\b[,.!:-]*|galat\b[,.!:-]*)\s*(?=\S)/i;
export const isCorrection = t => CORRECTION.test(String(t || ''));
export function normalizeText(text) {
  // case-insensitive replacements on the person's own text: words that are not replaced keep their case (SKU codes, names)
  let out = String(text || '').replace(CORRECTION, '');
  // codes (SKUs like FR-PCP-01, AWBs, order ids with a digit and a hyphen) are never rewritten: masked, then put back
  const codes = [];
  out = out.replace(/\b(?=[A-Za-z0-9-]*\d)[A-Za-z0-9]+(?:-[A-Za-z0-9]+)+\b/g, c => `\u0000${codes.push(c) - 1}\u0000`);
  // "X aur Y ka comparison" = X vs Y (25 Dec 2026)
  if (/\b(?:comparison|compare|tulna|muqabla|muqabala)\b/i.test(out)) out = out.replace(/\s+aur\s+/gi, ' vs ').replace(/\s+(?:ka|ki|ke)\s+(?:comparison|tulna|muqabla|muqabala)\b/gi, '').replace(/\s+comparison\b/gi, '');
  for (const [re, to] of [...TYPO, ...SHORT, ...HINGLISH]) out = out.replace(new RegExp(re.source, 'gi'), to);
  // a glossary alias inside the full name already written ("… cervical pillow") is not expanded again
  for (const [re, to] of GLOSSARY) if (!out.toLowerCase().includes(to.toLowerCase())) out = out.replace(new RegExp(re.source, 'gi'), to);
  if (codes.length) out = out.replace(/\u0000(\d+)\u0000/g, (_, i) => codes[Number(i)]);
  return out === String(text || '') ? out : out.replace(/\s{2,}/g, ' ').trim();
}
