// Final-answer guard for NavAI agent answers (rules in docs/NAVAI_ANSWER_FORMAT.md, "Answer quality rules", 20 Dec 2026).
// Pure functions, no I/O, unit-tested in scripts/test-answer-guard.mjs.
//
//   sanitizeAnswer(text, opts)   strips what code can remove for certain: raw-rupee parentheticals, rupee amounts that are not
//                                Cr / L / K, internal names, "---" separators, filler openers, the "Unverified" prefix on page data,
//                                a stray product-match opener, extra heading levels; and corrects weekday names next to dates.
//   auditAnswer(question, text)  lists which of the 8 rules an answer breaks (used by the test harness and the review script).
//   lengthLimit(question)        ~900 characters for simple / comparison questions, ~1,800 for why / P&L / planning, null = no limit.
//
// Weekday names come from code only (weekdayOf), never from the model.
import { formatRupees } from './format.js';
import { nowInstant } from './dates.js';

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WD_RE = '(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)(?:day|sday|nesday|rsday|urday)?';
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MON_RE = '(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*';

export const weekdayOf = iso => WD[new Date(`${String(iso).slice(0, 10)}T00:00:00Z`).getUTCDay()];

// The year of a "30 Nov" written without one: the current year, or the previous one when that date would be more than 45 days ahead.
function wdFor(day, monName, explicitYear, now) {
  const mon = MON.indexOf(monName.slice(0, 3).toLowerCase());
  if (mon < 0 || day < 1 || day > 31) return null;
  let y = explicitYear ? Number(explicitYear) : now.getUTCFullYear();
  if (!explicitYear && Date.UTC(y, mon, day) > now.getTime() + 45 * 86400000) y -= 1;
  const dt = new Date(Date.UTC(y, mon, day));
  return dt.getUTCMonth() === mon ? WD[dt.getUTCDay()] : null;
}

// "30 Nov (Sun)" / "Sun, 30 Nov" / "Monday 1 Dec 2026": the weekday is replaced by the one the calendar gives.
// A date range with a weekday pair: "7–13 Dec, Sun–Sun", "30 Nov – 6 Dec 2026 (Sun–Sat)" → the calendar's first and last day.
const RANGE_WD = new RegExp(`(\\d{1,2})(?:\\s+${MON_RE})?(?:\\s+(\\d{4}))?\\s*[–-]\\s*(\\d{1,2})\\s+${MON_RE}(?:\\s+(\\d{4}))?(\\**\\s*[,(]\\s*)(${WD_RE})(\\s*[–-]\\s*)(${WD_RE})(?![A-Za-z])`, 'gi');
function rangeDays(d1, mon1, y1, d2, mon2, y2, now) {
  const m1 = mon1 || mon2;
  let yy1 = y1 || null;
  if (!yy1 && y2) yy1 = MON.indexOf(m1.slice(0, 3).toLowerCase()) > MON.indexOf(mon2.slice(0, 3).toLowerCase()) ? String(Number(y2) - 1) : y2;
  return [wdFor(Number(d1), m1, yy1, now), wdFor(Number(d2), mon2, y2, now)];
}
export function fixWeekdays(text, now = nowInstant()) {
  let out = String(text);
  out = out.replace(RANGE_WD, (m, d1, mon1, y1, d2, mon2, y2, glue, w1, dash, w2) => {
    const [a, b] = rangeDays(d1, mon1, y1, d2, mon2, y2, now);
    if (!a || !b) return m;
    const head = m.slice(0, m.length - (glue.length + w1.length + dash.length + w2.length));
    return `${head}${glue}${fullLike(w1, a)}${dash}${fullLike(w2, b)}`;
  });
  out = out.replace(new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\s+${MON_RE}(?:\\s+(\\d{4}))?(\\**\\s*[(,]\\s*)(${WD_RE})(?![A-Za-z])(?!\\s*[–-]\\s*${WD_RE})`, 'gi'), (m, d, mon, yr, glue, wd) => {
    const w = wdFor(Number(d), mon, yr, now);
    return w ? m.slice(0, m.length - wd.length) + w : m;
  });
  out = out.replace(new RegExp(`\\b(${WD_RE})(,?\\s+)(\\d{1,2})(?:st|nd|rd|th)?\\s+${MON_RE}(?:\\s+(\\d{4}))?`, 'gi'), (m, wd, sep, d, mon, yr) => {
    const w = wdFor(Number(d), mon, yr, now);
    return w ? w + m.slice(wd.length) : m;
  });
  // "Sunday (7 Dec)", "previous week's Sunday (7 Dec 2026)" (item 16, 20 Dec 2026)
  out = out.replace(new RegExp(`\\b(${WD_RE})(\\s*\\(\\s*)(\\d{1,2})(?:st|nd|rd|th)?\\s+${MON_RE}(?:\\s+(\\d{4}))?`, 'gi'), (m, wd, sep, d, mon, yr) => {
    const w = wdFor(Number(d), mon, yr, now);
    return w ? fullLike(wd, w) + m.slice(wd.length) : m;
  });
  return out;
}
// keep the form the model used: "Sunday" → "Monday", "Sun" → "Mon"
const FULL = { Sun: 'Sunday', Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday' };
const fullLike = (had, w) => (had.length > 3 ? FULL[w] : w);
export const wrongWeekdays = (text, now = nowInstant()) => {
  const a = String(text), b = fixWeekdays(a, now);
  if (a === b) return [];
  const bad = [];
  const re = new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\s+${MON_RE}(?:\\s+\\d{4})?\\**\\s*[(,]\\s*${WD_RE}`, 'gi');
  for (const m of a.matchAll(re)) if (fixWeekdays(m[0], now) !== m[0]) bad.push(m[0].replace(/\*/g, ''));
  const re2 = new RegExp(`\\b${WD_RE},?\\s+\\d{1,2}(?:st|nd|rd|th)?\\s+${MON_RE}`, 'gi');
  for (const m of a.matchAll(re2)) if (fixWeekdays(m[0], now) !== m[0]) bad.push(m[0]);
  const re3 = new RegExp(`\\b${WD_RE}\\s*\\(\\s*\\d{1,2}(?:st|nd|rd|th)?\\s+${MON_RE}(?:\\s+\\d{4})?`, 'gi');
  for (const m of a.matchAll(re3)) if (fixWeekdays(m[0], now) !== m[0]) bad.push(m[0]);
  for (const m of a.matchAll(RANGE_WD)) if (fixWeekdays(m[0], now) !== m[0]) bad.push(m[0].replace(/\*/g, ''));
  return bad;
};

// ── patterns ────────────────────────────────────────────────────────────────
const RAW_PAREN = /\s*\(\s*raw\s+[-−]?[\d,]+(?:\.\d+)?\s*\)/gi;
// ₹ amounts not written as Cr / L / K (₹37,553, ₹1,517.81, ₹21365735)
const RUPEE_PLAIN = /([-−]?)₹\s?([\d,]+(?:\.\d+)?)(?!\d)(?!\s?(?:Cr|L|K)(?![A-Za-z]))/g;
// Per-order / per-unit / per-customer amounts (AOV ₹1,694, CAC ₹641, ASP, price, cost per order or shipment, ₹/day) stay
// whole rupees below ₹1 L (Suraj, 20 Dec 2026). Known from the words just before the amount (same line or table cell), the
// words just after it ("₹420 per order", "₹1,200/day"), or the table column header.
const PER_UNIT_BEFORE = /(?:\b(?:AOV|ASP|CAC|CPO|CPC|CPM|CPA|MRP|price|prices|priced|average order value|avg|average|per (?:order|unit|customer|shipment|day|item|piece|sku|pair)|cost per \w+|each|a day|daily)\b)(?:[^₹|\n]{0,30}|[^|\n]{0,45}?(?:\b(?:from|to|vs\.?|and|versus)\s+|(?:→|->|⟶|=>)\s*))$/i;
const PER_UNIT_ROW = /^\W*(?:AOV|ASP|CAC|CPO|CPC|CPM|CPA|MRP|avg\.?\s+(?:order|selling)\s+(?:value|price)|average\s+(?:order\s+value|selling\s+price)|price|cost\s+per\s+\w+)\b/i;
const PER_UNIT_AFTER = /^(?:\s*(?:\/|per|a|an)\s?(?:order|unit|customer|shipment|day|item|piece|sku|pair)\b|\**\s*·\s*(?:D2C\s+|Amazon\s+)?(?:AOV|ASP|CAC|CPO|MRP|price)\b)/i;
const PER_UNIT_HEADER = /\b(?:AOV|ASP|CAC|CPO|CPC|CPM|CPA|MRP|price|avg|average|per\b|\/\s?(?:order|unit|day|shipment|customer)|daily)/i;
const AGGREGATE = /\b(?:gross|net|revenue|spend|sales|total|value|gmv|loss|profit|inventory|stock)\b/i;
const isRow = l => /^\s*\|.*\|\s*$/.test(l);
const isSepRow = l => /^\s*\|[\s:|-]+\|\s*$/.test(l);
// Calls fn(match, sign, num, perUnit) for every plain ₹ amount, line by line, knowing the table header of each cell.
function mapRupees(text, fn) {
  const lines = String(text).split('\n');
  let header = null;
  return lines.map((line, i) => {
    if (isRow(line) && isSepRow(lines[i + 1] || '')) header = line.split('|');
    else if (!isRow(line)) header = null;
    return line.replace(RUPEE_PLAIN, (m, sign, num, off) => {
      const before = line.slice(0, off), after = line.slice(off + m.length);
      const cell = before.slice(before.lastIndexOf('|') + 1), pm = PER_UNIT_BEFORE.exec(cell);
      // the per-unit word must not be followed by a total word ("AOV was flat while gross ₹37,553" is a total)
      let per = (!!pm && !AGGREGATE.test(cell.slice(pm.index + pm[0].search(/\s|$/)))) || PER_UNIT_AFTER.test(after);
      if (!per && header && isRow(line) && !isSepRow(line)) {
        const col = (before.match(/\|/g) || []).length;
        per = PER_UNIT_HEADER.test(header[col] || '') || (col > 1 && PER_UNIT_ROW.test(line.split('|')[1] || ''));   // row label "AOV"
      }
      return fn(m, sign, num, per);
    });
  }).join('\n');
}
export const perUnitRupees = text => { const out = []; mapRupees(text, (m, s, n, per) => { if (per) out.push(m.trim()); return m; }); return out; };

// A per-order value written as K ("AOV ₹1.69 K"): the dashboard tiles show whole rupees.
const PER_UNIT_KCR = /\b(?:AOV|ASP|CAC|CPO|MRP|price|avg selling price|average order value|cost per \w+)\b[^₹|\n]{0,30}₹\s?\d+(?:\.\d+)?\s?K\b/gi;
const BARE_BIG = /(?<![\d,.₹A-Za-z-])(\d{7,})(?![\d,]*\.\d)(?!\s?(?:Cr|L|K)\b)/;

// Internal names: field paths, camelCase / snake_case identifiers, file and endpoint names, tool talk, SQL talk.
// Case-sensitive part (identifiers) and case-insensitive part (phrases) are kept apart.
const ID_CS = new RegExp([
  String.raw`\b(?:shopify|amazon|flipkart|ads|pnl|bq|data|rows|kpi|totals|daily|returns|summary|meta|result|payload|response)(?:\.[A-Za-z][A-Za-z0-9]*)+\b`,
  String.raw`\b[a-z][A-Za-z0-9]*(?:\.[a-z][A-Za-z0-9]*)*\.[a-z]+[A-Z][A-Za-z0-9]*\b`,
  String.raw`\b[a-z]{2,}[A-Z][A-Za-z0-9]*\b`,
  String.raw`\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b`,
  String.raw`\b(?:inv|pnl|logistics|sales|ads|cogs|returns|customer)-data(?:-[a-z0-9]+)+\b`,
  String.raw`\bcogs-monthly\b`,
].join('|'), 'g');
const PHRASE_CI = new RegExp([
  String.raw`\b(?:bq|inventory|returns|customer|logistics|pnl|sales)\s+(?:endpoint|api)\b`,
  String.raw`\bPAGE\s+METRICS\b`,
  String.raw`\bconnector(?:'s)?\s+(?:results?|output|data|tool)\b`,
  String.raw`\b(?:tool|query|SQL)\s+(?:results?|output|returns?|returned)\b`,
  String.raw`\b(?:returned|provided|computed|given)\s+by\s+the\s+(?:\w+\s+)?tool\b`,
  String.raw`\bthe\s+(?:P&L\s+|pnl\s+|dashboard[_ ]api\s+)?tool\b`,
  String.raw`\b(?:SQL|BigQuery|Supabase|dbt|MCP)\b`,
  String.raw`\bdashboard\s+file\b`,
].join('|'), 'gi');
const internalHits = s => [...String(s).matchAll(ID_CS), ...String(s).matchAll(PHRASE_CI)].map(m => m[0]);
const hasInternal = s => internalHits(s).length > 0;
const stripTokens = s => String(s).replace(/`([^`\n]*)`/g, (m, x) => (hasInternal(x) ? '' : x)).replace(ID_CS, '').replace(PHRASE_CI, '').replace(/\(\s*\)/g, '').replace(/\s{2,}/g, ' ').replace(/\s+([,.;:)])/g, '$1');

// Two figures for one metric explained with an internal reason ("both figures come from the connector result").
const DOUBLE_FIGURE = /\b(?:both|two)\s+figures\b|\bper the sub-channel map\b|\bsub-channel\s+net\s+is\b|\ball[-\s]channel\s+blended\s+AOV\b/i;
// Causes the data does not show.
const CAUSE_CLAIM = /\b(cyber\s*monday|black\s*friday|bfcm|big\s*billion|end\s+of\s+(?:the\s+)?(?:\w+\s+)?sale|sale\s+event|sale\/promotional|promotional\s+period|post[-\s]?sale|festive\s+season|diwali|christmas\s+sale|republic\s+day\s+sale|sale\s+hangover)\b/i;
const FILLER_OPEN = /^\s*(?:(?:great|good|excellent|interesting|nice|fair|that'?s a (?:great|good))\s+(?:question|point|catch)|sure|certainly|of course|absolutely|okay|ok|got it|happy to help|great)\b\s*[.!,—–:-]*\s*/i;
// A first line about the work instead of the answer (item 21): "The full definitions are loaded.", "Let me pull ...", "Based on the data, ..."
const PROCESS_LINE = /^\s*(?:(?:the\s+)?(?:full\s+)?(?:definitions?|knowledge|data|rules?|files?)\s+(?:are|is|have been|has been)\s+(?:now\s+)?loaded\b|let me\b|i(?:'ll| will| have|'ve)\s+(?:now\s+)?(?:check|look|pull|fetch|load|loaded|run|query|gather)|(?:i\s+)?(?:now\s+)?(?:have|got)\s+(?:all\s+)?(?:the\s+)?data\b|(?:now\s+)?i\s+have\s+(?:everything|what)\b)[^\n]*$/i;
const HERE_PREFIX = /^\s*(?:here(?:'s| is| are)|below (?:is|are))\s+(?:the\s+|your\s+)?/i;
const BASED_ON = /^\s*(?:based on|according to|looking at|from)\s+(?:the\s+)?(?:data|numbers|results?|page|figures)[^,\n]{0,40},\s*/i;
const LEAD_IN = /^\s*(?:here(?:'s| is| are)|below (?:is|are)|the following)\b[^\n|]{0,140}:\s*$/i;
const PRODUCT_OPENER = /^(\s*)\*{0,2}[^\n*|]{2,120}?,\s*\d+\s+SKUs?\*{0,2}\s*[—–-]\s*/;
const UNVERIFIED = /^\s*Unverified, please cross-check[^\n:]*:\s*/i;
const SEPARATOR = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;

const splitSentences = s => s.split(/(?<=[^\d][.!?])\s+(?=[A-Z*"'(])/);
const causeOf = s => (CAUSE_CLAIM.exec(s) || [])[1]?.toLowerCase().replace(/\s+/g, ' ');

function cleanLine(line, evidence) {
  if (/^\s*\|.*\|\s*$/.test(line)) {                       // table row: clean the cells, never drop the row
    if (/^\s*\|[\s:|-]+\|\s*$/.test(line)) return line;
    return line.split('|').map((c, i, a) => {
      if (i === 0 || i === a.length - 1 || !hasInternal(c)) return c;
      const x = stripTokens(c.replace(/\s*\([^()]*\)/g, m => (hasInternal(m) ? '' : m))).trim();
      return x ? ` ${x} ` : ' — ';
    }).join('|');
  }
  if (/^\W*Source\b/i.test(line)) return stripTokens(line).replace(/(·\s*){2,}/g, '· ').replace(/\s*·\s*(?=\W*$)/, '');
  const l = line.replace(/\s*\([^()\n]*\)/g, m => (hasInternal(m) || DOUBLE_FIGURE.test(m) ? '' : m));
  if (!hasInternal(l) && !DOUBLE_FIGURE.test(l) && !CAUSE_CLAIM.test(l)) return l;
  const prefix = (/^\s*(?:[-*•>]+\s+|(?:\*\*)?\d+[.)]\s+|#{1,6}\s+)/.exec(l) || [''])[0];
  const keep = splitSentences(l.slice(prefix.length)).filter(s => {
    if (hasInternal(s) || DOUBLE_FIGURE.test(s)) return false;
    const c = causeOf(s);
    return !c || evidence.includes(c);                     // a cause stays only when the data or the question names it
  });
  if (!keep.length) return null;
  let r = prefix + keep.join(' ');
  if ((r.match(/\*\*/g) || []).length % 2) r = r.endsWith('**') ? r.slice(0, -2) : r + '**';   // keep bold balanced
  return r;
}

// text -> cleaned text. opts: { now, productNamed (false: drop a product-match opener), pageData (default true: drop the Unverified
// prefix), evidence (tool results + question text: a cause is kept only when named there) }
export function sanitizeAnswer(text, opts = {}) {
  const now = opts.now || nowInstant();
  const evidence = String(opts.evidence || '').toLowerCase().replace(/\s+/g, ' ');
  let t = String(text ?? '').replace(/\r\n/g, '\n').replace(RAW_PAREN, '');
  t = mapRupees(t, (m, sign, num, per) => {
    const n = Number(num.replace(/,/g, ''));
    if (!Number.isFinite(n) || n < 1000 || (per && n < 1e5)) return m;     // per-order values below ₹1 L stay whole rupees
    return `${sign ? '-' : ''}${formatRupees(n)}`;
  });
  t = fixWeekdays(t, now);
  const out = [];
  let first = true;
  for (let line of t.split('\n')) {
    if (SEPARATOR.test(line)) continue;
    if (first && line.trim()) {
      if (opts.pageData !== false) line = line.replace(UNVERIFIED, '');
      line = line.replace(FILLER_OPEN, '').replace(BASED_ON, '');
      if (PROCESS_LINE.test(line)) continue;
      if (HERE_PREFIX.test(line) && /\d/.test(line)) { const r = line.replace(HERE_PREFIX, ''); line = r.charAt(0).toUpperCase() + r.slice(1); }
      if (opts.productNamed === false) line = line.replace(PRODUCT_OPENER, '$1');
      if (!line.trim()) continue;
    }
    if (line.trim()) first = false;
    if (LEAD_IN.test(line) && !/\d/.test(line.replace(/\*\*[^*]*\*\*/g, ''))) continue;
    if (opts.productNamed === false && /^>?\s*Note:\s*["“][^"”]+["”]\s+did not appear/i.test(line)) continue;
    const c = cleanLine(line, evidence);
    if (c === null) continue;
    out.push(c.replace(/^(\s*)#{1,6}(\s)/, '$1###$2'));      // one heading level
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// ── length ───────────────────────────────────────────────────────────────────
const WANTS_DETAIL = /\b(?:in\s+detail|detailed|full\s+breakdown|deep[\s-]?dive|walk\s+me\s+through|elaborate|step[\s-]by[\s-]step|all\s+the\s+(?:numbers|figures))\b/i;
const LONG_KIND = /\b(?:why|p&l|pnl|profit\s+and\s+loss|plan|planning|forecast|how\s+much\b.*\b(?:send|transfer|order|reorder)|should\s+we|reason|explain)\b/i;
export const SHORT_LIMIT = 900, LONG_LIMIT = 1800;
export function lengthLimit(question) {
  const q = String(question || '');
  if (WANTS_DETAIL.test(q)) return null;
  return LONG_KIND.test(q) ? LONG_LIMIT : SHORT_LIMIT;
}

// ── audit ────────────────────────────────────────────────────────────────────
// Which of the 8 rules a finished answer breaks. opts: { now, productNamed, pageData, evidence }
export function auditAnswer(question, answer, opts = {}) {
  const now = opts.now || nowInstant();
  const a = String(answer || '');
  const v = {};
  const add = (n, why) => { (v[n] ||= []).push(why); };
  if (opts.productNamed === false && (PRODUCT_OPENER.test(a) || /did not appear in either/i.test(a))) add(1, 'product match mentioned without a named product');
  if (/\(\s*raw\s+[-−]?[\d,]+(?:\.\d+)?\s*\)/i.test(a)) add(2, '"(raw N)" value shown');
  let plain = null;
  mapRupees(a, (m, sign, num, per) => { const n = Number(num.replace(/,/g, '')); if (!plain && n >= 1000 && !(per && n < 1e5)) plain = m; return m; });
  if (plain) add(2, `rupee amount not in Cr/L/K: ${plain}`);
  for (const m of a.matchAll(PER_UNIT_KCR)) { add(2, `per-order value in K/L instead of whole rupees: ${m[0]}`); break; }
  const internal = [...new Set(internalHits(a))];
  if (internal.length) add(3, `internal names: ${internal.slice(0, 5).join(', ')}`);
  if (/browser[- ]computed|not returned by the tool|negative CM2 products/i.test(a)) add(4, 'product CM2 not computed / CM1 shown as CM2');
  const wd = wrongWeekdays(a, now);
  if (wd.length) add(5, `wrong weekday: ${wd.slice(0, 3).join('; ')}`);
  for (const l of a.split('\n')) { const c = causeOf(l); if (c && !String(opts.evidence || '').toLowerCase().includes(c)) { add(5, `cause not in the data: "${c}"`); break; } }
  const limit = lengthLimit(question);
  if (limit && a.length > limit) add(6, `${a.length} chars, limit ${limit}`);
  if (a.split('\n').some(l => SEPARATOR.test(l))) add(6, '"---" separator');
  if (FILLER_OPEN.test(a)) add(6, 'filler opener');
  { const f = a.split('\n').find(l => l.trim()) || ''; if (PROCESS_LINE.test(f) || HERE_PREFIX.test(f) || BASED_ON.test(f)) add(6, `opener: ${f.slice(0, 40)}`); }
  if (new Set(a.match(/^#{1,6}(?=\s)/gm) || []).size > 1) add(6, 'more than one heading level');
  if (UNVERIFIED.test(a) && opts.pageData !== false) add(7, '"Unverified, please cross-check" on page data');
  if (DOUBLE_FIGURE.test(a)) add(8, 'two figures for one metric, explained');
  return v;
}
