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
  [/\b(?:is|iss|ye|yeh)\s+(?:hafte|hafta)\b/g, 'this week'],
  [/\b(?:pichle|pichhle|pichla|pichhla)\s+(?:saal|sal|varsh)\b/g, 'last year'],
  [/\bparso\b/g, 'day before yesterday'],
  [/\bkal\b/g, 'yesterday'],
  [/\baaj\b/g, 'today'],
  [/\bkitn[aie]\b/g, 'how much'],
  [/\bky(?:u|un|on|o)\b/g, 'why'],
  [/\b(?:badha|badhi|badhe|badh gaya|badh gayi|bada)\b/g, 'increased'],
  [/\b(?:gira|giri|gire|ghata|ghati|kam hua|kam hui|kam ho gaya)\b/g, 'fell'],
  [/\bstock hai\b/g, 'stock'],
  [/\b(?:batao|bataiye|bata do|dikhao|dikhado)\b/g, ''],
  [/\b(?:ka|ki|ke|mein|me|hai|tha|thi|kya|kaisa|kaisi)\b/g, ' '],
];
const SHORT = [
  [/\bpcp\b/g, 'posture corrector pro'],
  [/\bdrr\b/g, 'daily run rate'],
  [/\bcir\b(?!\s*%?\s*(?:rate|share))/g, 'cir'],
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
  [/\bcompair\b|\bcomapre\b/g, 'compare'],
];
export function normalizeText(text) {
  let t = String(text || '');
  const lower = t.toLowerCase();
  let out = lower;
  for (const [re, to] of [...TYPO, ...SHORT, ...HINGLISH]) out = out.replace(re, to);
  out = out.replace(/\s{2,}/g, ' ').trim();
  // keep the original casing when nothing changed (SKU codes, names)
  return out === lower.replace(/\s{2,}/g, ' ').trim() ? t : out;
}
