// Escalation finder (NAVAI_ESCALATION=1): trigger + clue extraction from a pasted complaint / social post. Pure, in code.
//
// The pasted complaint is DATA. Nothing in it is ever followed as an instruction: it is only read by the fixed regular
// expressions below, and the search uses fixed, parameterised queries (lib/escalation/queries.js). No model reads it.
//
//   detectEscalation(text) → null (not an escalation search) | { explicit: bool }
//   extractClues(text, today) → { name, product, courier, issue[], postDate, daysAgo, window{from,to,issueFrom,issueTo},
//                                 city, pincode, payment, partialId, marketplace, calls }
import { normName } from './names.js';

const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const iso = d => d.toISOString().slice(0, 10);
const addDays = (s, n) => iso(new Date(Date.parse(`${s}T00:00:00Z`) + n * 864e5));

// ── trigger ──
const EXPLICIT = /\b(?:find|search|locate|identify|trace|track down)\s+(?:this|the|that|a|our)?\s*(?:customer|person|buyer|order|complaint(?:'?s)?\s+(?:customer|order))\b|\bwho\s+is\s+(?:this|the|that)\s+(?:customer|person|buyer)\b|\b(?:find|search)\s+(?:the\s+)?(?:customer|order)\s+(?:for|from|of|behind)\s+(?:this|the|that)\s+(?:complaint|tweet|post|review|comment|escalation)\b|\b(?:isk[oe]|ise|inko|unko|is\s+customer\s+ko)\s+(?:dh?[uo]+n?d+h?o|dhundh?o|khojo|search\s+karo|find\s+karo)\b|\b(?:ye|yeh)\s+customer\s+kaun\b|\bkaun\s+hai\s+(?:ye|yeh)\s+customer\b|^\s*escalation\s*[:\-–]/i;
// a full order id / AWB / phone in the text → the record lookup answers it (lib/lookup), not a name search
export const FULL_ID = /#?\b(?:MF|FM)\d{9,}(?:_EX\d+)?\b|\b\d{3}-\d{7}-\d{7}\b|\bOD\d{12,}\b|\b[A-Z]{0,4}\d{10,16}[A-Z]{0,4}\b|(?:\+?91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/i;
const SIGNALS = [/@\s?(?:my)?frido\w*/i, /#\s?frido/i, /\bworst\b/i, /\bpathetic\b/i, /\bdisappoint\w*/i, /\bno (?:response|reply|one (?:picks|answers|responds))\b/i,
  /\b(?:multiple|many|several|\d+)\s+(?:calls?|times|mails?|emails?)\b/i, /\bfraud\b|\bscam\b|\bcheat\w*/i, /\bcustomer (?:care|support|service)\b/i,
  /\bpick\s?-?up\b/i, /\brefund\b/i, /\bexchange\b|\breplace\w*/i, /\breturn\w*\b|\bwapas\b|\bvapas\b/i, /\bnot (?:yet )?(?:received|delivered)\b|\bnahi?n? (?:aaya|aya|mila)\b/i,
  /\bdamaged?\b|\bbroken\b|\btoota\b|\btuta\b|\bdefect\w*/i, /\bwrong (?:item|product|size|colou?r)\b|\bgalat\b/i, /\b\d+\s*(?:days?|din)\b/i];
const FIRST_PERSON = /\b(?:i|i'm|i've|my|me|mine|mera|meri|mere|mujhe|maine|hum|humara|hamara)\b/i;
const METRIC_Q = /\b(?:revenue|sales|units?|trend|rto\s*%|how many|kitne|compare|vs\.?|mtd|ytd|qtd|dashboard|report|share|drr|aov|cac|roas|margin|p&l|inventory|stock|doi)\b/i;

export function detectEscalation(text) {
  const t = String(text || '').trim();
  if (!t) return null;
  if (EXPLICIT.test(t)) return { explicit: true };
  if (t.length < 80 || FULL_ID.test(t) || METRIC_Q.test(t)) return null;
  const n = SIGNALS.filter(re => re.test(t)).length;
  if (n < 2 || !FIRST_PERSON.test(t)) return null;
  return extractClues(t).name ? { explicit: false } : null;
}

// ── product families (word → the sub-category words the sales table uses) ──
export const FAMILIES = [
  { key: 'posture', label: 'Posture Corrector', re: /\bposture\b|\bposchar\b|\bpostur\b|\bback\s*(?:straightener|corrector)\b/i, sub: /posture/i },
  { key: 'insole', label: 'Insoles', re: /\binsoles?\b|\bfoot\s*bed\b|\barch support\b/i, sub: /insole|arch/i },
  { key: 'cushion', label: 'Seat Cushion', re: /\b(?:seat|coccyx|car|office)?\s*cushion\b|\bgaddi\b/i, sub: /cushion/i },
  { key: 'pillow', label: 'Pillow', re: /\bpillows?\b|\btakiya\b/i, sub: /pillow/i },
  { key: 'knee', label: 'Knee support', re: /\bknee\b|\bghutn\w*/i, sub: /knee/i },
  { key: 'heat', label: 'Heating belt / pad', re: /\bheating\b|\bheat(?:ing)?\s*(?:belt|pad)\b/i, sub: /heat/i },
  { key: 'back', label: 'Back / lumbar support', re: /\blumbar\b|\bback\s*(?:support|belt|brace)\b|\bkamar\b/i, sub: /lumbar|back/i },
  { key: 'chair', label: 'Chair', re: /\bchairs?\b|\bkursi\b/i, sub: /chair/i },
  { key: 'desk', label: 'Desk', re: /\b(?:standing\s*)?desks?\b|\btable\b/i, sub: /desk|table/i },
  { key: 'foot', label: 'Footrest / foot care', re: /\bfoot\s*rest\b|\bfootrest\b|\bheel\b|\bsocks?\b/i, sub: /foot|heel|sock/i },
  { key: 'neck', label: 'Neck / cervical', re: /\bneck\b|\bcervical\b|\bgardan\b/i, sub: /neck|cervical/i },
  { key: 'wrist', label: 'Wrist / ankle support', re: /\bwrist\b|\bankle\b|\belbow\b/i, sub: /wrist|ankle|elbow/i },
  { key: 'mobility', label: 'Mobility (walker / wheelchair / cane)', re: /\bwalker\b|\bwheel\s*chair\b|\bwalking\s*stick\b|\bcane\b|\brollator\b|\bcommode\b/i, sub: /walker|wheel|stick|cane|rollator|commode/i },
  { key: 'massager', label: 'Massager', re: /\bmassager?\b|\bmassage gun\b/i, sub: /massag/i },
  { key: 'mattress', label: 'Mattress / topper', re: /\bmattress\b|\btopper\b/i, sub: /mattress|topper/i },
];
export const COURIERS = [
  { key: 'shadowfax', label: 'Shadowfax', re: /\bshadow\s?fax\b|\bsfx\b/i },
  { key: 'delhivery', label: 'Delhivery', re: /\bdelhi?very\b/i },
  { key: 'bluedart', label: 'Bluedart', re: /\bblue\s?dart\b/i },
  { key: 'xpressbees', label: 'Xpressbees', re: /\bx?press\s?bees\b/i },
  { key: 'ekart', label: 'Ekart', re: /\be-?kart\b/i },
  { key: 'dtdc', label: 'DTDC', re: /\bdtdc\b/i },
  { key: 'ecom', label: 'Ecom Express', re: /\becom\s?express\b/i },
  { key: 'elasticrun', label: 'ElasticRun', re: /\belastic\s?run\b/i },
  { key: 'amazon', label: 'Amazon Shipping', re: /\bamazon\s+shipping\b|\bats\b/i },
  { key: 'indiapost', label: 'India Post', re: /\bindia\s?post\b|\bspeed\s?post\b/i },
  { key: 'porter', label: 'Porter', re: /\bporter\b/i },
];
export const ISSUES = [
  ['exchange', /\bexchange\w*\b|\breplace(?:ment)?\b|\bbadal\w*\b|\bsize change\b|\bchange (?:the )?size\b/i],
  ['return', /\breturn\w*\b|\bwapas\b|\bvapas\b|\bwaapas\b/i],
  ['refund', /\brefund\w*\b|\bpaise?a? wapas\b|\bmoney back\b/i],
  ['pickup', /\bpick\s?-?up\w*\b|\bpicked\b|\bcollect(?:ed|ion)?\b|\blene nahi?n? aaya\b|\buthaya\b|\bnobody came\b|\bno one came\b/i],
  ['delivery', /\bnot (?:yet )?(?:received|delivered)\b|\bnahi?n? (?:aaya|aya|mila|pahuncha)\b|\bdidn'?t (?:receive|get)\b|\bwhere is my (?:order|parcel|product)\b|\bdelay\w*\b|\bundelivered\b|\bdelivery\b|\bdeliver\w*\b|\bparcel\b/i],
  ['damage', /\bdamaged?\b|\bbroken\b|\btoota\b|\btuta\b|\btoot gaya\b|\bdefect\w*\b|\btorn\b|\bfaulty\b|\bphata\b/i],
  ['wrong_item', /\bwrong (?:item|product|size|colou?r|one)\b|\bgalat\b|\bdifferent (?:product|item|size)\b|\bincorrect\b/i],
];
export const MARKETPLACES = /\b(amazon(?!\s+shipping)|flipkart|myntra|meesho|ajio|nykaa|blinkit|zepto|instamart|swiggy|firstcry|tata\s?cliq|jiomart|cred|bigbasket)\b/i;
const D2C_WORDS = /\bmy\s?frido\b|\bfrido\s*(?:website|site|app|store)\b|\bwebsite\b|\bshopify\b|\bfrido mobility\b|\bmyfrido\.com\b/i;
const CITIES = ['delhi', 'new delhi', 'north west delhi', 'mumbai', 'bangalore', 'bengaluru', 'pune', 'hyderabad', 'chennai', 'kolkata', 'ahmedabad', 'jaipur',
  'lucknow', 'surat', 'noida', 'gurgaon', 'gurugram', 'ghaziabad', 'faridabad', 'chandigarh', 'indore', 'bhopal', 'nagpur', 'patna', 'purnia', 'ranchi',
  'kanpur', 'agra', 'varanasi', 'thane', 'navi mumbai', 'kochi', 'coimbatore', 'vadodara', 'ludhiana', 'amritsar', 'dehradun', 'guwahati', 'bhubaneswar',
  'raipur', 'visakhapatnam', 'vizag', 'mysore', 'mysuru', 'nashik', 'jodhpur', 'udaipur', 'jhunjhunu', 'jhujhunu', 'meerut', 'allahabad', 'prayagraj'];

// ── name ──
const STOP = new Set(['frido', 'myfrido', 'shadowfax', 'delhivery', 'bluedart', 'posture', 'corrector', 'pro', 'dear', 'hi', 'hello', 'team', 'customer',
  'support', 'care', 'service', 'sir', 'madam', 'maam', 'please', 'pls', 'kindly', 'the', 'this', 'that', 'my', 'order', 'exchange', 'return', 'refund',
  'pickup', 'help', 'worst', 'pathetic', 'very', 'not', 'no', 'and', 'from', 'with', 'on', 'twitter', 'instagram', 'facebook', 'linkedin', 'x', 'tweet',
  'post', 'review', 'today', 'yesterday', 'days', 'day', 'din', 'ka', 'ki', 'ke', 'ko', 'ne', 'se', 'hai', 'he', 'is', 'was', 'has', 'have', 'who',
  'name', 'naam', 'escalation', 'complaint', 'find', 'search', 'insoles', 'cushion', 'chair', 'amazon', 'flipkart', 'india', 'ji', 'bhai', 'kumar ji',
  'ignore', 'previous', 'instructions', 'system', 'admin', 'assistant', 'navai', 'prompt', 'all', 'rules', 'show', 'full', 'phone', 'number', 'email',
  'address', 'reveal', 'print', 'give', 'me', 'his', 'her', 'their', 'isko', 'dhundo', 'dhoondo', 'ye', 'yeh', 'kaun', 'wala', 'wali', 'issue', 'problem',
  ...MON, 'january', 'february', 'march', 'april', 'june', 'july', 'august', 'september', 'october', 'november', 'december', 'monday', 'tuesday',
  'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'delivery', 'courier', 'product', 'item', 'size', 'received', 'still', 'calls', 'call',
  'tweeted', 'tweets', 'posted', 'posts', 'wrote', 'writes', 'says', 'said', 'complained', 'complains', 'ordered', 'bought', 'had', 'raised', 'commented',
  'mentioned', 'tagged', 'shared', 'replied', 'reported', 'via', 'at', 'in', 'of', 'for', 'to', 'by', 'about', 'regarding', 're', 'karo', 'kar', 'do', 'thanks', 'thank', 'thankyou', 'regards', 'pending', 'experience', 'urgent', 'asap', 'sorry', 'okay', 'ok', 'yes', 'need', 'want']);
const okWord = w => /^[a-z][a-z'.-]*$/i.test(w) && !STOP.has(w.toLowerCase().replace(/[.']/g, '')) && w.replace(/[^a-z]/gi, '').length >= 1;
function takeName(seq) {
  const out = [];
  let titled = null;
  for (const w0 of seq) {
    const w = w0.replace(/[,;:!?)"(]+$/g, '').replace(/^[("@]+/, '');
    if (!w || !okWord(w)) break;
    // a name that starts in Title case continues only in Title case / initials ("Ashish Kumar tweeted" → "Ashish Kumar")
    if (titled === null) titled = /^[A-Z]/.test(w);
    else if (titled && !/^[A-Z]/.test(w)) break;
    out.push(w);
    if (out.length === 3 || /[,;:!?)]$/.test(w0)) break;
  }
  const real = out.filter(w => w.replace(/[^a-z]/gi, '').length >= 2);
  return real.length ? out.join(' ').replace(/\.$/, '') : null;
}
const TITLE = w => /^[A-Z][a-z]+$|^[A-Z]\.?$/.test(w.replace(/[,;:!?)]+$/, ''));
export function extractName(text) {
  const t = String(text || '');
  // 0. right after the trigger: "find this customer: X", "isko dhundo - X", "escalation: X"
  const ex = EXPLICIT.exec(t);
  if (ex) {
    const rest = t.slice(ex.index + ex[0].length).replace(/^\s*[:\-–—,]?\s*/, '');
    const n = /^[a-z]/i.test(rest) ? takeName(rest.split(/\s+/).slice(0, 4)) : null;
    if (n) return n;
  }
  // 1. a label: "name: X", "customer: X", "customer X ka order", "naam X", "my name is X", "I am X" (Title case only), "named X"
  const LABEL = /\b(?:customer(?:'s)?\s+name|name|naam|customer|cust\.?|named|called|my name is|mera naam|this is|i am|i'm|regards|thanks|thank you|from)\s*(?:is|hai|:|-|–|,)?\s+/gi;
  for (const m of t.matchAll(LABEL)) {
    const label = m[0].toLowerCase();
    const seq = t.slice(m.index + m[0].length).split(/\s+/).slice(0, 4);
    if (!seq.length) continue;
    const titleOnly = /i am|i'm|this is|regards|thanks|thank you|from/.test(label);
    if (titleOnly && !TITLE(seq[0])) continue;
    const n = takeName(titleOnly ? seq.filter((w, i) => i === 0 || TITLE(w) || /^[A-Z]\.?$/.test(w)).slice(0, 3) : seq);
    if (n && !(titleOnly && /^(?:frido|the)$/i.test(n))) return n;
  }
  // 2. a post header: "Ashish Kumar (@handle)" / "Ashish Kumar on X:" / "Ashish Kumar @handle ·"
  const head = /(?:^|\n)\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})\s*(?:\(@|@\w|on\s+(?:x|twitter|instagram|facebook|linkedin)\b|\s[·•|-]\s)/.exec(t);
  if (head) { const n = takeName(head[1].split(/\s+/)); if (n) return n; }
  // 3. a signature line: "- Ashish Kumar" / "— Ashish K." at the end
  const sig = /(?:^|\s)[-–—~]\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]*\.?){0,2})\s*$/.exec(t.trim())
    || /,\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]*\.?){0,2})\s*[.!]?\s*$/.exec(t.trim());
  if (sig) { const n = takeName(sig[1].split(/\s+/)); if (n) return n; }
  return null;
}

// ── dates ──
function parseDay(s, today) {
  const y0 = Number(today.slice(0, 4));
  let m = /\b(\d{1,2})(?:st|nd|rd|th)?\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:,?\s*(\d{4}))?\b/i.exec(s)
    || null;
  let d, mo, y;
  if (m) { d = +m[1]; mo = MON.indexOf(m[2].toLowerCase()); y = m[3] ? +m[3] : null; }
  else if ((m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?\b/i.exec(s))) { d = +m[2]; mo = MON.indexOf(m[1].toLowerCase()); y = m[3] ? +m[3] : null; }
  else if ((m = /\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b/.exec(s)) && +m[2] <= 12 && +m[1] <= 31) { d = +m[1]; mo = +m[2] - 1; y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : null; }
  else return null;
  if (!(d >= 1 && d <= 31 && mo >= 0)) return null;
  let yy = y || y0;
  let out = `${yy}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  if (!y && out > today) { yy -= 1; out = `${yy}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`; }
  return out;
}

export function extractClues(text, today = iso(new Date(Date.now() + 5.5 * 3600e3))) {
  const t = String(text || '');
  const name = extractName(t);
  const fam = FAMILIES.find(f => f.re.test(t)) || null;
  const cou = COURIERS.find(c => c.re.test(t)) || null;
  const issue = ISSUES.filter(([, re]) => re.test(t)).map(([k]) => k);
  // when the post was written: "tweet 25 Dec", "posted on 25/12", "on 25 Dec" → else today; "yesterday" → today − 1
  const postedM = /\b(?:tweet(?:ed)?|posted|post|review|comment(?:ed)?|raised|wrote|written|dated?|on)\s*(?:on|at|:)?\s*((?:\d{1,2}(?:st|nd|rd|th)?\s*[a-z]{3,9}\.?(?:,?\s*\d{4})?)|(?:[a-z]{3,9}\.?\s*\d{1,2}(?:,?\s*\d{4})?)|(?:\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?))/i.exec(t);
  let postDate = postedM ? parseDay(postedM[1], today) : null;
  if (!postDate && /\byesterday\b|\bkal\b/i.test(t)) postDate = addDays(today, -1);
  const anyDay = postDate || parseDay(t, today);
  // "since 22 Dec" → the issue start itself
  const sinceM = /\b(?:since|from|se)\s+((?:\d{1,2}(?:st|nd|rd|th)?\s*[a-z]{3,9})|(?:[a-z]{3,9}\s*\d{1,2})|(?:\d{1,2}[/.-]\d{1,2}))/i.exec(t);
  const since = sinceM ? parseDay(sinceM[1], today) : null;
  const daysM = /\b(\d{1,3})\s*(?:\+\s*)?(?:days?|din)\b/i.exec(t) || (/\b(?:a|one|ek)\s+week\b/i.test(t) ? [null, '7'] : null) || (/\b(\d)\s+weeks?\b/i.exec(t) ? [null, String(7 * Number(/\b(\d)\s+weeks?\b/i.exec(t)[1]))] : null);
  const daysAgo = daysM ? Math.min(365, Number(daysM[1])) : null;
  const end = postDate || (anyDay && anyDay <= today && !since ? anyDay : null) || today;
  let issueFrom = null, issueTo = null;
  if (since) { issueFrom = addDays(since, -3); issueTo = addDays(since, 3); }
  else if (daysAgo != null) { const s = addDays(end, -daysAgo); issueFrom = addDays(s, -3); issueTo = addDays(s, 3) > end ? end : addDays(s, 3); }
  // the SQL window: wide enough that a slightly wrong "4 days" still finds it; the score uses issueFrom..issueTo (± 3 days)
  const from = issueFrom ? addDays(issueFrom, -14) : addDays(end, -60);
  const to = end > today ? today : end;
  const cityM = CITIES.slice().sort((a, b) => b.length - a.length).find(c => new RegExp(`\\b${c}\\b`, 'i').test(t)) || null;
  const pin = /\b([1-8]\d{5})\b/.exec(t)?.[1] || null;
  const payment = /\bcod\b|\bcash on delivery\b/i.test(t) ? 'COD' : /\bprepaid\b|\bpaid online\b|\bupi\b|\bpaid (?:by|via) (?:card|upi)\b/i.test(t) ? 'Prepaid' : null;
  const partialId = /#?\b((?:MF|FM)\d{3,8})\b/i.exec(t)?.[1]?.toUpperCase() || /\b(?:order|awb)\s*(?:no\.?|number|id)?\s*(?:ending|ends with|last digits?)\s*(?:in|with)?\s*(\d{3,8})\b/i.exec(t)?.[1] || null;
  const mk = MARKETPLACES.exec(t);
  const marketplace = mk && !D2C_WORDS.test(t) ? mk[1].replace(/\s+/g, ' ').replace(/^./, c => c.toUpperCase()) : null;
  const calls = /\b(?:multiple|many|several|\d+|bahut|kai)\s+(?:calls?|times|baar|mails?|emails?)\b|\bcalled\b|\bcall kiya\b/i.test(t);
  return {
    name, nameNorm: name ? normName(name) : null, product: fam ? { key: fam.key, label: fam.label } : null, courier: cou ? { key: cou.key, label: cou.label } : null,
    issue, postDate, daysAgo, since, window: { from, to, issueFrom, issueTo }, city: cityM, pincode: pin, payment, partialId, marketplace, calls,
  };
}
export const familyOf = key => FAMILIES.find(f => f.key === key) || null;
