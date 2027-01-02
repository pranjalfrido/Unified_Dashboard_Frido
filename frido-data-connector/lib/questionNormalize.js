// Question normaliser for the code lanes (Batch A items 5 + 6, 24 Dec 2026). Pure, no I/O.
//   normalizeForLane(text) → { text, changed, hinglish, fixes: [[from, to]] }
// 1. Hinglish → English for the words the lanes parse: dates (kal, parso, pichle hafte, is mahine …), "per day" (roz, per din),
//    and Hindi filler (ki, ka, kitni, kya, hai, batao …) which is dropped. lib/dateRange.js already reads the Hinglish dates;
//    this only lets the strict fast-lane parser see "yesterday sales" instead of declining on "kal ki".
// 2. Typos: a word the lane does not know, within 1 edit (2 for words of 7+ letters) of exactly ONE word it does know, is
//    replaced ("revnue" → revenue, "yesterdy" → yesterday, "flipkrat" → flipkart). Only lane vocabulary is a target, so a
//    product name never becomes a metric by accident; anything still unknown makes the lane decline as before.
//    The fast lane parses WITHOUT typo fixes first and uses them only when that parse declines on unknown words, so a long
//    metric phrase ("RTO mark to RTO delivered time") is never "corrected".
// The agent always gets the user's original text; only the code lanes use the normalised copy.

const HINGLISH_PHRASES = [
  [/\b(?:pichle|pichhle|pichla|pichhla|picchle|last wale?) (?:hafte|hafta|haftey|week)\b/g, 'last week'],
  [/\b(?:is|iss|ye|yeh) (?:hafte|hafta|haftey)\b/g, 'this week'],
  [/\b(?:pichle|pichhle|pichla|pichhla|picchle) (\d{1,3}) (?:din|dino|dinon)\b/g, 'last $1 days'],
  [/\b(?:yday|ystd|ystrdy|yest)\b/g, 'yesterday'],
  [/\bnet rev\b/g, 'net revenue'],
  [/\bnew cust(?:s|omer)?\b/g, 'new customers'],
  [/\brepeat ?%/g, 'repeat rate'],
  [/\bltv ?(?:\/|:|to)? ?cac\b/g, 'ltv to cac'],
  [/\bbe roas\b/g, 'breakeven roas'],
  [/\bcir\b(?=\s*(?:\?|$)|\s+(?:last|this|mtd|wtd|ytd|yesterday|today|in|for|from|during|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b)/g, 'cir %'],
  [/\buntis\b/g, 'units'],
  [/\bcritical (?:ya|aur) low\b/g, 'critical and low'],
  [/\b(?:kaunse|kaun se|konse|kon se|kaunsa|kaun sa|konsa)\b/g, 'which'],
  [/\b(?:pichle|pichhle|pichla|pichhla|picchle) (?:mahine|mahina|mahiney|month)\b/g, 'last month'],
  [/\b(?:is|iss|ye|yeh) (?:mahine|mahina|mahiney)\b/g, 'this month'],
  [/\b(?:pichle|pichhle) (?:saal|sal|varsh)\b/g, 'last year'],
  [/\b(?:is|iss) (?:saal|sal)\b/g, 'this year'],
  [/\b(?:ab tak|abhi tak|aaj tak)\b/g, 'so far'],
  [/\b(?:parso|parson|parsoo)\b/g, 'day before yesterday'],
  [/\b(?:kal|kel)\b(?! (?:tak|se|ko|subah)\b)/g, 'yesterday'],
  [/\b(?:aaj|aj)\b/g, 'today'],
  [/\b(?:roz|rozana|roj|har din|per din|prati din|din ka|din ki|daily ka|daily ki)\b/g, 'per day'],
  [/\b(?:bikri|bikkri|sale)\b/g, 'sales'],
  [/\b(?:kamai|kamaai)\b/g, 'revenue'],
];
// Hindi / Hinglish filler: no meaning for a metric question
const HINGLISH_FILLER = /\b(?:ki|ka|ke|ko|kitni|kitna|kitne|kya|kyaa|hai|hain|he|thi|tha|thay|hui|hua|huye|hue|batao|bata|btao|bolo|dikhao|dikha|mein|mai|me|se|wala|wali|wale|yaar|bhai|ji|zara|jara|na|toh|to batao|kuch|sab|saari|sari|total kitna)\b/g;
const HINGLISH_HINT = /\b(?:kal|parso|aaj|pichle|pichhle|mahine|hafte|kitni|kitna|kya|batao|ki|ka|hai|thi|tha|hui|bikri|roz)\b/;

// Words the lanes understand (metric phrases, ranges, channels, couriers, filler they already accept).
const VOCAB = new Set(`
revenue sales gross net orders order units unit aov asp roas cac ltv repeat customers customer returns return rto cir cancel
cancellation cancellations shipments shipment delivered delivery ndr fasr rasr breach doi dead stock critical critically low skus sku
spend advertising ad ads drr daily average run rate per day days today yesterday week weekly month monthly quarter year ytd mtd qtd
last this previous current till until since from to for of in on during fy so far total overall all channels channel what was is
were how much many show tell give me the our d2c website shopify amazon flipkart myntra blinkit zepto instamart ebo cred firstcry nykaa scapia offline
international bluedart delhivery shadowfax xpressbees ekart dtdc january february march april may june july august september october
november december jan feb mar apr jun jul aug sep sept oct nov dec value percentage rate share excluding gst ex inclusive including
list full which top show complete entire status urgent rank ranked names wise why versus compare comparison breakdown split trend
change changed drop dropped growth grew fell rise rose increase decrease product products category categories subcategory city cities
state states zone courier couriers warehouse warehouses facility stock best worst highest lowest and with without each explain reason
plan forecast predict should only except prepaid reverse forward pincode myfrido mobility margin profit cogs ebitda transfer send
need needed cover where when who also please kindly vs
`.trim().split(/\s+/));

function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j), prev2 = null;
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);   // swap
      cur.push(v); if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev; prev = cur;
  }
  return prev[b.length];
}

// places and names that sit one edit from a lane word ("Pune" ~ june, "Noida" ~ nov…): never "corrected" (25 Dec 2026)
const NEVER_FIX = new Set('pune mumbai delhi noida gurgaon gurugram kolkata chennai hyderabad bangalore bengaluru jaipur lucknow surat indore nagpur thane patna bhiwandi vadgaon rest best'.split(' '));
export function fixTypo(word) {
  const w = word.toLowerCase();
  if (w.length < 4 || VOCAB.has(w) || NEVER_FIX.has(w) || /\d/.test(w)) return null;
  const max = w.length >= 7 ? 2 : 1;
  let best = null, bestD = max + 1, tie = false;
  for (const v of VOCAB) {
    if (v.length < 3) continue;
    const d = editDistance(w, v, max);
    if (d < bestD) { best = v; bestD = d; tie = false; } else if (d === bestD && d <= max) tie = true;
  }
  // a short word keeps its first letter ("mnth" → month, but "pune" is not june)
  if (best && w.length < 6 && best[0] !== w[0]) return null;
  return best && bestD <= max && !tie ? best : null;
}

export const hasDevanagari = s => /[\u0900-\u097F]/.test(String(s || ''));
export const looksHinglish = s => HINGLISH_HINT.test(String(s || '').toLowerCase());

export function normalizeForLane(text, { typos = true } = {}) {
  const raw = String(text || '');
  let t = ' ' + raw.toLowerCase().replace(/[’']/g, "'") + ' ';
  const hinglish = looksHinglish(t);
  for (const [re, to] of HINGLISH_PHRASES) t = t.replace(re, to);
  // hotfix 2 Jan 2027 (NAVAI_HOTFIX_LISTS=1): "abhi ka / abhi ki / abhi" = "current" ("abhi ka drr" = "current drr", the 7-day rate), so the
  // lane answers it instead of the agent (QA 2 Jan: the agent once wrote a return-% table for it)
  if (process.env.NAVAI_HOTFIX_LISTS === '1' && /\babhi\b/.test(t)) {
    const u = t.replace(/\babhi(?: (?:ka|ki|ke))?\b/g, ' ');
    t = (/\b(?:drr|run ?rate)\b/.test(u) ? u.replace(/\b(drr|run ?rate)\b/, 'current $1') : `current ${u}`).replace(/\s+/g, ' ').trim();
  }
  if (hinglish) t = t.replace(HINGLISH_FILLER, ' ');
  const fixes = [];
  if (typos) t = t.replace(/[a-z][a-z-]*[a-z]/g, w => { const f = fixTypo(w); if (f) { fixes.push([w, f]); return f; } return w; });
  t = t.replace(/\s+/g, ' ').trim();
  return { text: t, changed: t !== raw.toLowerCase().replace(/\s+/g, ' ').trim(), hinglish, fixes };
}
