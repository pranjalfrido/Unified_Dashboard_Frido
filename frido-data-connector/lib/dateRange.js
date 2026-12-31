// One deterministic date-range resolver for NavAI questions (IST). Same conventions as the
// dashboard's date picker (src/App.jsx DateRangePicker PRESETS):
//   MTD / "this month" = 1st → yesterday (the dashboard's MTD; empty on the 1st)
//   last 7 / 15 / 30 days = the last 7 / 15 / 30 COMPLETE days: today−N → yesterday (31 Dec 2026: today is still posting, so
//   "last 15 days" never includes it; the picker's presets include today, NavAI does not)
//   quarters = Indian FY quarters (Q1 Apr–Jun … Q4 Jan–Mar); YTD = 1 Apr → today
//   last week = Mon–Sun before this week
// resolveDateRange(text, now?) → null when the text names no range, else
//   { kind, label, start, end, phrase, compare?: { kind, label, start, end }, empty?: true }
// Pure: no I/O. PULSE_NOW (via nowInstant) fixes the clock in tests.
import { nowInstant, weekdayName, istDates } from './dates.js';
import { normalizeText } from './normalize.js';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY = 86400000;
const iso = d => d.toISOString().slice(0, 10);
const addDays = (d, n) => new Date(d.getTime() + n * DAY);
const ymd = (y, m, d) => new Date(Date.UTC(y, m, d)); // m 0-based; overflow allowed
const monthEnd = (y, m) => ymd(y, m + 1, 0);

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_RE = '(?<![a-z])(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?![a-z])';
const monthIdx = s => MONTHS.indexOf(s.slice(0, 3).toLowerCase());
const MON_LABEL = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function todayIst(now = nowInstant()) {
  const w = new Date(now.getTime() + IST_OFFSET_MS);
  return ymd(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate());
}

function fmtDay(d) { return `${d.getUTCDate()} ${MON_LABEL[d.getUTCMonth()]} ${d.getUTCFullYear()}`; }
export function rangeLabel(start, end) {
  const s = new Date(start + 'T00:00:00Z'), e = new Date(end + 'T00:00:00Z');
  if (start === end) return fmtDay(s);
  const sameMonth = s.getUTCFullYear() === e.getUTCFullYear() && s.getUTCMonth() === e.getUTCMonth();
  if (sameMonth && s.getUTCDate() === 1 && iso(monthEnd(s.getUTCFullYear(), s.getUTCMonth())) === end) {
    return `${MON_LABEL[s.getUTCMonth()]} ${s.getUTCFullYear()} (1–${e.getUTCDate()})`;
  }
  if (sameMonth) return `${s.getUTCDate()}–${e.getUTCDate()} ${MON_LABEL[s.getUTCMonth()]} ${s.getUTCFullYear()}`;
  if (s.getUTCFullYear() === e.getUTCFullYear()) return `${s.getUTCDate()} ${MON_LABEL[s.getUTCMonth()]} – ${fmtDay(e)}`;
  return `${fmtDay(s)} – ${fmtDay(e)}`;
}

function mk(kind, s, e, phrase, extra = {}) {
  const start = iso(s), end = iso(e);
  const out = { kind, start, end, label: rangeLabel(start, end), phrase, ...extra };
  if (start > end) { out.empty = true; out.label = 'no completed days yet'; }
  return out;
}

// Previous period of the same length, ending the day before start (the dashboard's "vs previous period").
export function previousPeriod(r) {
  const s = new Date(r.start + 'T00:00:00Z'), e = new Date(r.end + 'T00:00:00Z');
  // Whole calendar month → whole previous month; MTD → same days of the previous month.
  if (r.kind === 'month' || r.kind === 'last_month') {
    const y = s.getUTCFullYear(), m = s.getUTCMonth() - 1;
    return mk('month', ymd(y, m, 1), monthEnd(y, m), 'previous month');
  }
  // This week (Mon..today) → the same weekdays of last week (item 17: never a partial week vs a full one).
  if (r.kind === 'wtd') {
    const len = Math.round((e - s) / DAY) + 1;
    return mk('range', addDays(s, -7), addDays(s, -8 + len), 'same days last week');
  }
  // Last week (a full Mon–Sun) → the full Mon–Sun before it.
  if (r.kind === 'last_week') return mk('range', addDays(s, -7), addDays(s, -1), 'the week before');
  if (r.kind === 'mtd') {
    const y = s.getUTCFullYear(), m = s.getUTCMonth() - 1;
    const endDay = Math.min(e.getUTCDate(), monthEnd(y, m).getUTCDate());
    return mk('range', ymd(y, m, 1), ymd(y, m, endDay), 'same days last month');
  }
  const len = Math.round((e - s) / DAY) + 1;
  return mk('range', addDays(s, -len), addDays(s, -1), 'previous period');
}

// The same days of another month as a month-to-date range: 1–21 Dec → 1–21 Nov (capped at that month's last day).
function sameDaysOf(month, mtd) {
  const s = new Date(month.start + 'T00:00:00Z'), e = new Date(mtd.end + 'T00:00:00Z');
  const y = s.getUTCFullYear(), m = s.getUTCMonth();
  return mk('range', ymd(y, m, 1), ymd(y, m, Math.min(e.getUTCDate(), monthEnd(y, m).getUTCDate())), 'same days');
}

function fyStartYear(d) { return d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1; }
function fyQuarterStart(d) {
  const m = d.getUTCMonth();
  const qm = m >= 3 ? 3 + Math.floor((m - 3) / 3) * 3 : 0;
  return ymd(d.getUTCFullYear(), qm, 1);
}

// A named month: "Oct", "October 2026", "Oct'26". Without a year → the latest one not in the future.
function namedMonth(mi, yearStr, today) {
  let y;
  if (yearStr) { y = Number(yearStr.length === 2 ? '20' + yearStr : yearStr); }
  else { y = today.getUTCFullYear(); if (ymd(y, mi, 1) > today) y -= 1; }
  return { y, m: mi };
}
function monthRange(y, m, today, phrase) {
  const s = ymd(y, m, 1);
  const curMonth = y === today.getUTCFullYear() && m === today.getUTCMonth();
  // The current month by name means month-to-date (till yesterday), like "this month".
  if (curMonth) return mk('mtd', s, addDays(today, -1), phrase);
  return mk('month', s, monthEnd(y, m), phrase);
}

function parseDay(dStr, mStr, yStr, today) {
  const mi = monthIdx(mStr);
  const { y } = yStr ? { y: Number(yStr.length === 2 ? '20' + yStr : yStr) } : namedMonth(mi, null, today);
  const dt = ymd(y, mi, Number(dStr));
  if (dt.getUTCMonth() !== mi) return null; // 31 Nov
  return dt;
}

// "nov 26", "Nov 2026" written short: a month followed by a 2-digit number with no ordinal, between 20 and this year's two
// digits, is that month of 20xx (24 Dec 2026 rule: "nov 26" = Nov 2026; "26 nov" / "nov 26th" / "on 26th" are days).
function monthTwoDigitYear(t, today) {
  const m = t.match(new RegExp(`${MONTH_RE}\\s*'?\\s*(\\d{2})(?![\\d/:.]|st|nd|rd|th|\\s*(?:to|-|till|until)\\s*\\d)`));
  if (!m) return null;
  const yy = Number(m[2]);
  return yy >= 20 && yy <= today.getUTCFullYear() % 100 ? m : null;
}

// Rule 3b: a run of month names joined by separators only. "to / - / till / until / through" between two months is a range;
// spaces, commas, "&", "+", "/" and "and" make a list, which must be consecutive months. Years: a 4-digit year (or 'YY) on a
// month is kept; otherwise the last month is the latest one not in the future and each earlier month comes before it.
const MON_ALT = MONTH_RE.replace('(jan', '(?:jan');
const MM_YEAR = "(?:\\s*(?:'\\d{2}|\\d{4})(?![\\d/:.]))?";
const MM_SEP = '(?:\\s*(?:,|&|\\+|/|-|\\band\\b|\\bto\\b|\\btill\\b|\\buntil\\b|\\bthrough\\b|\\bthru\\b)\\s*(?:and\\s+)?|\\s+)';
const MM_RUN = new RegExp(`(?:\\bfrom\\s+)?${MON_ALT}${MM_YEAR}(?:${MM_SEP}${MON_ALT}${MM_YEAR})+`, 'g');
const MM_TOKEN = new RegExp(`${MONTH_RE}(?:\\s*('\\d{2}|\\d{4})(?![\\d/:.]))?|(\\bto\\b|\\btill\\b|\\buntil\\b|\\bthrough\\b|\\bthru\\b|-)`, 'g');
function multiMonth(t, today) {
  MM_RUN.lastIndex = 0;
  let run;
  while ((run = MM_RUN.exec(t))) {
    const toks = [];
    let rangeSep = false;
    MM_TOKEN.lastIndex = 0;
    let k;
    while ((k = MM_TOKEN.exec(run[0]))) {
      if (k[3]) { if (toks.length) rangeSep = true; continue; }
      const yr = k[2] ? Number(k[2].startsWith("'") ? '20' + k[2].slice(1) : k[2]) : null;
      toks.push({ m: monthIdx(k[1]), y: yr, range: rangeSep });
      rangeSep = false;
    }
    if (toks.length < 2) continue;
    // "may" is also a verb: "may" at either end of the run, with no year, counts only after "in / for / of / during / from"
    const mayEnd = (toks[0].m === 4 || toks[toks.length - 1].m === 4) && !toks.some(x => x.y);
    if (mayEnd && !/\b(?:in|for|of|during|from)\s+[a-z]+\s*(?:,|&|and|to|-)?\s*may\b|\b(?:in|for|of|during|from)\s+may\b/.test(t)) continue;
    // years from the last month back
    const last = toks[toks.length - 1];
    let y = last.y ?? (ymd(today.getUTCFullYear(), last.m, 1) > today ? today.getUTCFullYear() - 1 : today.getUTCFullYear());
    const months = [{ y, m: last.m }];
    let ok = true;
    for (let i = toks.length - 2; i >= 0; i--) {
      const a = toks[i], b = toks[i + 1], next = months[0];
      const ay = a.y ?? (a.m < next.m ? next.y : a.m === next.m ? null : next.y - 1);
      if (ay == null) { ok = false; break; }
      const gap = (next.y * 12 + next.m) - (ay * 12 + a.m);
      if (b.range) { if (gap < 1 || gap > 11) { ok = false; break; } for (let g = gap - 1; g >= 1; g--) { const v = ay * 12 + a.m + g; months.unshift({ y: Math.floor(v / 12), m: v % 12 }); } }
      else if (gap !== 1) { ok = false; break; }
      months.unshift({ y: ay, m: a.m });
    }
    if (!ok || months.length < 2 || months.length > 12) continue;
    const first = months[0], end = months[months.length - 1];
    const s = ymd(first.y, first.m, 1);
    if (s > today) continue;
    const cur = end.y === today.getUTCFullYear() && end.m === today.getUTCMonth();
    const e = cur ? addDays(today, -1) : monthEnd(end.y, end.m);
    if (end.y * 12 + end.m > today.getUTCFullYear() * 12 + today.getUTCMonth()) continue;
    return mk('months', s, e, run[0].trim(), { months: months.length, ...(cur ? { toDate: true } : {}) });
  }
  return null;
}

// Item B12 (24 Dec 2026), broad wrapper over the resolver below:
//  (a) "A vs B" with two explicit periods the rules below do not pair ("1 to 11 Dec 2026 vs 20 to 30 Nov" kept only the first
//      range, test row 313): each side is resolved on its own and the later one is the current period.
//  (b) a definition / explanation question names "today" as a thing, not as its period ("Why is today left out of 'best day'?",
//      "how is DOI calculated today", row 360): no period, so no answer is pinned to today's partial numbers.
const VS_SPLIT = /\s(?:vs\.?|versus|v\/s|compared (?:to|with)|against)\s/i;
// A run-rate word with "current / abhi / right now": the last 7 complete days, never today's partial day.
export const CURRENT_RATE = /\b(?:current|currently|present|abhi(?: ka| ki| wala| wali)?|aaj ?kal(?: ka| ki)?)\s+(?:drr|daily run ?rate|run ?rate|sales? rate|rate of sales?|selling rate|daily sales?|per day sales?|bikri)\b|\b(?:drr|run ?rate|sales? rate|daily sales?)\s+(?:right now|currently|abhi|as of now|now)\b/;
const RELATIVE_KINDS = new Set(['mtd', 'last_month', 'wtd', 'last_week', 'today', 'yesterday', 'last_n_days', 'compare']);
export const DEFINITION_Q = /^\s*(?:why (?:is|are|does|do|was) today\b|(?:is|does|do) today(?:'s)? (?:count|get|show|appear|includ|exclud|left)|how (?:is|are|do(?:es)?|do we|does navai|does the (?:page|dashboard)) [^?]*\b(?:calculated|computed|defined|measured|worked out|counted|derived|calculate|compute|define|measure|work)\b|what (?:does|do) [^?]*\bmean\b|what(?:'s| is) the (?:definition|formula|meaning|logic)\b|(?:define|explain|meaning of|definition of)\b)/i;
const TODAY_AS_THING = /\btoday(?:'s)?\s+(?:is|isn't|was|gets?|left out|excluded|faded|partial|counted|shown|drawn)\b|\bwhy (?:is|are|was) today\b|\bis today (?:counted|included|excluded|left)\b/i;
export function resolveDateRange(text, now = nowInstant()) {
  const r = resolveCore(text, now);
  if (!text) return r;
  const raw = String(text);
  if (r && (r.kind === 'today' || /^(?:today|now|right now)$/i.test(r.phrase || '')) && (DEFINITION_Q.test(raw) || TODAY_AS_THING.test(raw))) return null;
  if (r && !r.compare && !r.empty && VS_SPLIT.test(raw)) {
    const parts = raw.split(VS_SPLIT);
    if (parts.length === 2) {
      const a = resolveCore(parts[0], now), b = resolveCore(parts[1], now);
      if (a && b && a.start && b.start && !a.empty && !b.empty && !a.compare && !b.compare && !(RELATIVE_KINDS.has(a.kind) && RELATIVE_KINDS.has(b.kind)) && (a.start !== b.start || a.end !== b.end)) {
        const [cur, prev] = a.start >= b.start ? [a, b] : [b, a];
        return { ...cur, kind: 'compare', base_kind: cur.kind, phrase: `${a.phrase || ''} vs ${b.phrase || ''}`.trim(), compare: { kind: prev.kind, start: prev.start, end: prev.end, label: prev.label } };
      }
    }
  }
  return r;
}
function resolveCore(text, now = nowInstant()) {
  if (!text) return null;
  const t = ' ' + normalizeText(String(text)).toLowerCase().replace(/[’']/g, "'").replace(/[–—]/g, '-').replace(/\s+/g, ' ') + ' ';
  const today = todayIst(now);
  const yest = addDays(today, -1);
  const N = '(?<![\\w.])';
  let m;

  // 1. ISO dates: "2026-11-01 to 2026-11-15" or a single ISO date.
  if ((m = t.match(/(\d{4}-\d{2}-\d{2})\s*(?:to|-|till|until|through)\s*(\d{4}-\d{2}-\d{2})/))) {
    return mk('range', new Date(m[1] + 'T00:00:00Z'), new Date(m[2] + 'T00:00:00Z'), m[0].trim());
  }

  // 1b. "26/11", "26/11/2026", "26-11-26": day/month[/year] (Indian order)
  if ((m = t.match(/(?<![\d/.-])(\d{1,2})[/](\d{1,2})(?:[/](\d{4}|\d{2}))?(?![\d/])/))) {
    const mi = Number(m[2]) - 1, dd = Number(m[1]);
    if (mi >= 0 && mi < 12 && dd >= 1 && dd <= 31) {
      const yy = m[3] ? Number(m[3].length === 2 ? '20' + m[3] : m[3]) : (ymd(today.getUTCFullYear(), mi, dd) > today ? today.getUTCFullYear() - 1 : today.getUTCFullYear());
      const d = ymd(yy, mi, dd);
      if (d.getUTCMonth() === mi) return mk('day', d, d, m[0].trim());
    }
  }

  // 2. "1 to 28 Oct 2026", "21-27 Oct", "from 1 to 28 October".
  if ((m = t.match(new RegExp(`${N}(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:to|-|till|until)\\s*(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH_RE}(?:,?\\s*'?(\\d{4}|\\d{2})(?!\\d))?`)))) {
    const a = parseDay(m[1], m[3], m[4], today), b = parseDay(m[2], m[3], m[4], today);
    if (a && b) return mk('range', a, b, m[0].trim());
  }
  // 3. "1 Oct to 15 Nov 2026", "25 Nov - 3 Dec".
  if ((m = t.match(new RegExp(`${N}(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH_RE}(?:\\s+(\\d{4}))?\\s*(?:to|-|till|until)\\s*(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH_RE}(?:,?\\s*(\\d{4}))?`)))) {
    const yB = m[6] || m[3];
    const b = parseDay(m[4], m[5], yB, today);
    let a = parseDay(m[1], m[2], m[3] || (yB ? String(b.getUTCFullYear()) : null), today);
    if (a && b && a > b && !m[3]) a = parseDay(m[1], m[2], String(b.getUTCFullYear() - 1), today);
    if (a && b) return mk('range', a, b, m[0].trim());
  }

  // 3a. "Oct 1 to Nov 15", "Nov 25 - Dec 3, 2026": month-first days on both sides (30 Dec 2026: it gave 1 Oct only).
  if ((m = t.match(new RegExp(`${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:to|-|till|until|through)\\s*${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?(?!\\d)`)))) {
    const b = parseDay(m[4], m[3], m[5], today);
    let a = b ? parseDay(m[2], m[1], m[5] || String(b.getUTCFullYear()), today) : null;
    if (a && b && a > b && !m[5]) a = parseDay(m[2], m[1], String(b.getUTCFullYear() - 1), today);
    if (a && b && a <= b) return mk('range', a, b, m[0].trim());
  }
  // 3b. Several named months (30 Dec 2026, live WhatsApp: "… for oct nov" answered October only): a range ("oct to dec",
  // "oct-dec", "from Oct till Dec 2026") or a list of consecutive months ("oct nov", "oct and nov", "sep, oct & nov") is ONE
  // period of whole months, kind 'months' with months = N. The current month as the last one runs to yesterday, as "this month"
  // does. Not a comparison: "oct vs nov" stays rule 4. A list with a gap ("aug and oct") is left to the rules below.
  { const mm = multiMonth(t, today); if (mm) return mm; }

  // 4. Comparisons of named months: "Nov vs Oct", "October vs September 2026", "Nov 2026 compared to Oct".
  if ((m = t.match(new RegExp(`${MONTH_RE}(?:\\s+'?(\\d{4}|\\d{2}))?\\s*(?:vs\\.?|versus|v/s|compared (?:to|with)|against)\\s*${MONTH_RE}(?:\\s+'?(\\d{4}|\\d{2}))?`)))) {
    const yearA = m[2] || m[4] || null;
    const a = namedMonth(monthIdx(m[1]), yearA, today);
    let b = namedMonth(monthIdx(m[3]), m[4] || null, today);
    if (!m[4]) {
      // the second month as the latest one not after the first ("Jan vs Dec" = Jan 2026 vs Dec 2025) …
      const before = { y: a.y - (monthIdx(m[3]) > a.m ? 1 : 0), m: monthIdx(m[3]) };
      // … unless, with no year at all, the two latest months are closer ("Nov vs Dec" in Dec 2026 = Nov 2026 vs Dec 2026)
      const gap = x => Math.abs((a.y * 12 + a.m) - (x.y * 12 + x.m));
      b = !m[2] && gap(b) < gap(before) ? b : before;
    }
    let ra = monthRange(a.y, a.m, today, m[0].trim());
    let rb = monthRange(b.y, b.m, today, m[0].trim());
    // The current period is the later month, whichever order the question names them in ("Nov vs Dec" = Dec vs Nov).
    if (ra.start < rb.start) [ra, rb] = [rb, ra];
    // A month still in progress (MTD) is compared with the SAME days of the other month (22 Dec 2026: never a full month
    // against a partial one). Two closed months compare whole months.
    const cmp = ra.kind === 'mtd' ? sameDaysOf(rb, ra) : rb;
    return { ...ra, kind: 'compare', base_kind: ra.kind, compare: { kind: cmp.kind, start: cmp.start, end: cmp.end, label: cmp.label } };
  }

  // 5. Relative phrases.
  const rel = [
    [/\bmtd\b|\bmonth to date\b|\bthis month\b|\bcurrent month\b|\bmonth so far\b/, () => mk('mtd', ymd(today.getUTCFullYear(), today.getUTCMonth(), 1), yest, 'this month till yesterday')],
    // "Current DRR" / "current sales rate" / "abhi ka DRR" = the last 7 complete days (31 Dec 2026), compared with the 7 days before;
    // the phrase says so in the answer. Before "right now" (= today) so "DRR right now" is a rate, not today's partial day.
    [CURRENT_RATE, () => mk('last_n_days', addDays(today, -7), yest, 'current rate (last 7 complete days)', { days: 7, current: true })],
    [/\btoday\b|\bright now\b|\bso far today\b/, () => mk('today', today, today, 'today')],
    [/\bday before yesterday\b/, () => mk('day', addDays(today, -2), addDays(today, -2), 'day before yesterday')],
    [/\byesterday(?:'s)?\b/, () => mk('yesterday', yest, yest, 'yesterday')],
    [/\blast (\d{1,3}) days\b|\bpast (\d{1,3}) days\b|\bprevious (\d{1,3}) days\b/, mm => { const n = Number(mm[1] || mm[2] || mm[3]); return mk('last_n_days', addDays(today, -n), yest, `last ${n} days`, { days: n }); }],
    // "last 3 months" = the 3 whole calendar months before this one (22 Dec 2026: product P&L trend follow-ups)
    [/\b(?:last|past|previous) (\d{1,2}|two|three|four|five|six) months\b/, mm => { const w = { two: 2, three: 3, four: 4, five: 5, six: 6 }; const n = Number(w[mm[1]] || mm[1]); const y = today.getUTCFullYear(), mo = today.getUTCMonth(); return mk('last_n_months', ymd(y, mo - n, 1), monthEnd(y, mo - 1), `last ${n} months`, { months: n }); }],
    // Item 17: "last week" = the last full Mon–Sun; "week on week" alone = last week vs the week before.
    [/\blast (?:one |1 )?week\b|\bprevious week\b|\blast wk\b|\bweek (?:on|over) week\b|\bwow\b/, () => { const dow = (today.getUTCDay() + 6) % 7; const ws = addDays(today, -dow); return mk('last_week', addDays(ws, -7), addDays(ws, -1), 'last week'); }],
    // "This week" = Monday till yesterday (complete days, like MTD); compared with the same weekdays of last week.
    [/\bthis week\b|\bwtd\b|\bweek to date\b/, () => { const dow = (today.getUTCDay() + 6) % 7; return mk('wtd', addDays(today, -dow), yest, 'this week till yesterday'); }],
    [/\blast fortnight\b|\blast two weeks\b|\blast 2 weeks\b/, () => mk('last_n_days', addDays(today, -14), yest, 'last 14 days', { days: 14 })],
    // "last 12 weeks" / "pichhle 8 hafte" = the last N×7 complete days (product windows / trend questions, 31 Dec 2026)
    [/\b(?:last|past|previous|pichhle|pichle|pichhli|pichli) (\d{1,2}) (?:weeks|wks|hafte|hafton|hafta)\b/, mm => { const n = Number(mm[1]) * 7; return mk('last_n_days', addDays(today, -n), yest, `last ${n} days`, { days: n }); }],
    [/\blast month(?:'s)?\b|\bprevious month\b|\bpast month\b/, () => { const y = today.getUTCFullYear(), mo = today.getUTCMonth() - 1; return mk('last_month', ymd(y, mo, 1), monthEnd(y, mo), 'last month'); }],
    [/\bmonth before last\b/, () => { const y = today.getUTCFullYear(), mo = today.getUTCMonth() - 2; return mk('month', ymd(y, mo, 1), monthEnd(y, mo), 'month before last'); }],
    [/\blast quarter\b|\bprevious quarter\b/, () => { const qs = fyQuarterStart(today); const ps = ymd(qs.getUTCFullYear(), qs.getUTCMonth() - 3, 1); return mk('last_quarter', ps, addDays(qs, -1), 'last quarter (FY)'); }],
    [/\bqtd\b|\bquarter to date\b|\bthis quarter\b|\bcurrent quarter\b/, () => mk('qtd', fyQuarterStart(today), yest, 'this quarter till yesterday (FY)')],
    [/\blast (?:fy|financial year|fiscal year|fiscal)\b|\bprevious (?:fy|financial year)\b/, () => { const fy = fyStartYear(today) - 1; return mk('last_fy', ymd(fy, 3, 1), ymd(fy + 1, 2, 31), `FY ${fy}-${String(fy + 1).slice(2)}`); }],
    [/\bytd\b|\byear to date\b|\bthis (?:fy|financial year|fiscal year|year)\b|\bcurrent (?:fy|financial year)\b/, () => { const fy = fyStartYear(today); return mk('ytd', ymd(fy, 3, 1), today, `FY ${fy}-${String(fy + 1).slice(2)} to date`); }],
    [/\blast year\b|\bprevious year\b/, () => { const y = today.getUTCFullYear() - 1; return mk('year', ymd(y, 0, 1), ymd(y, 11, 31), `calendar ${y}`); }],
  ];
  // An explicit day or month WITH a year beats a relative phrase: "last month (Sep 2026)".
  if (!/\b(?:vs\.?|versus|compared?)\b/.test(t)) {
    const dy = t.match(new RegExp(`${N}(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE},?\\s*(\\d{4})(?!\\d)`));
    if (dy) { const d = parseDay(dy[1], dy[2], dy[3], today); if (d) return mk('day', d, d, dy[0].trim()); }
    const my = t.match(new RegExp(`${MONTH_RE}\\s*'?(\\d{4})(?!\\d)`)) || monthTwoDigitYear(t, today);
    if (my) { const { y, m: mi } = namedMonth(monthIdx(my[1]), my[2], today); return monthRange(y, mi, today, my[0].trim()); }
  }
  // A named FY: "FY26" / "FY 2025-26" = Apr 2025 – Mar 2026 (Indian FY); the FY in progress runs to yesterday.
  if (!/\bq[1-4]\b/.test(t) && (m = t.match(/\bfy\s*'?(\d{2})(?!\d)|\bfy\s*(\d{4})\s*-\s*(\d{2})\b/))) {
    const endY = m[1] ? 2000 + Number(m[1]) : Number(m[2]) + 1;
    const s0 = ymd(endY - 1, 3, 1), e0 = ymd(endY, 2, 31);
    if (s0 <= today) return mk(e0 >= today ? 'ytd' : 'fy', s0, e0 >= today ? yest : e0, `FY${String(endY).slice(2)} (Apr ${endY - 1} – Mar ${endY})`);
  }
  // Explicit FY quarter: "Q3", "Q3 FY26", "Q2 2026-27".
  if ((m = t.match(/\bq([1-4])(?:\s*(?:fy\s*'?|fy)?(\d{2,4})(?:-(\d{2}))?)?\b/))) {
    const q = Number(m[1]);
    let fy;
    if (m[2]) { const n = Number(m[2].length === 2 ? '20' + m[2] : m[2]); fy = /fy/.test(m[0]) && m[2].length === 2 && !m[3] ? n - 1 : n; }
    else {
      fy = fyStartYear(today);
      const qStartM = [3, 6, 9, 0][q - 1];
      if (ymd(q === 4 ? fy + 1 : fy, qStartM, 1) > today) fy -= 1;
    }
    const sm = [3, 6, 9, 0][q - 1], sy = q === 4 ? fy + 1 : fy;
    const s = ymd(sy, sm, 1), e = monthEnd(sy, sm + 2);
    const curQ = s <= today && today <= e;
    return mk(curQ ? 'qtd' : 'quarter', s, curQ ? yest : e, `Q${q} FY${String(fy + 1).slice(2)}`);
  }
  // Same-month comparisons phrased relatively: "this month vs last month", "vs previous period".
  const bothMonths = /\b(?:last|previous|past) month\b/.test(t) && /\b(?:this|current) month\b|\bmtd\b|\bmonth to date\b/.test(t);
  const wantsPrev = bothMonths || /\b(?:vs\.?|versus|compared? (?:to|with)|change|growth|against|than|variance|difference|diff|delta)\b[^.?]*\b(?:previous period|last period|prior period|last month|previous month|same period|(?:the )?week before|previous week|prior week|last week|week earlier)\b|\bvs\.? (?:pp|previous)\b|\bmom\b|\bm-o-m\b|\bmonth (?:on|over) month\b|\bwow\b|\bweek (?:on|over) week\b/.test(t);
  for (const [re, fn] of rel) {
    const mm = t.match(re);
    if (!mm) continue;
    const r = fn(mm);
    if (r.kind === 'last_week' && /\bthis week\b|\bwtd\b|\bweek to date\b/.test(t)) continue;  // "this week vs last week" handled by wtd
    if (wantsPrev && r.kind !== 'last_month') {
      const p = previousPeriod(r);
      return { ...r, kind: 'compare', base_kind: r.kind, compare: { kind: p.kind, start: p.start, end: p.end, label: p.label } };
    }
    if (wantsPrev && r.kind === 'last_month' && (bothMonths || /\bthis month\b|\bcurrent month\b|\bmtd\b/.test(t))) continue; // "this month vs last month" handled by mtd
    // "… vs last month" with no current period named: this month (complete days) vs the same days of last month
    if (wantsPrev && r.kind === 'last_month' && /\b(?:vs\.?|versus|compared? (?:to|with)|against|than|over|from)\s+(?:the\s+)?(?:last|previous|past) month\b/.test(t)) {
      const cur = mk('mtd', ymd(today.getUTCFullYear(), today.getUTCMonth(), 1), yest, 'this month till yesterday');
      if (!cur.empty) { const p = previousPeriod(cur); return { ...cur, kind: 'compare', base_kind: 'mtd', compare: { kind: p.kind, start: p.start, end: p.end, label: p.label } }; }
    }
    return r;
  }
  // "MoM" / "month on month" with no period named: this month (complete days) vs the same days of last month.
  if (wantsPrev && /\bmom\b|\bm-o-m\b|\bmonth (?:on|over) month\b/.test(t)) {
    const r = mk('mtd', ymd(today.getUTCFullYear(), today.getUTCMonth(), 1), yest, 'this month till yesterday');
    if (!r.empty) { const p = previousPeriod(r); return { ...r, kind: 'compare', base_kind: 'mtd', compare: { kind: p.kind, start: p.start, end: p.end, label: p.label } }; }
  }

  // 6. A single day: "27 Oct 2026", "on 1 Nov", "Nov 27", "1 March 2023".
  if ((m = t.match(new RegExp(`${N}(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE}(?:,?\\s*'?(\\d{4}|\\d{2})(?!\\d))?`)))) {
    const d = parseDay(m[1], m[2], m[3], today);
    if (d) return mk('day', d, d, m[0].trim());
    if (Number(m[1]) >= 1 && Number(m[1]) <= 31) return null; // "31 Nov": no such day, don't guess the month
  }
  { const my2 = monthTwoDigitYear(t, today); if (my2) { const { y, m: mi } = namedMonth(monthIdx(my2[1]), my2[2], today); return monthRange(y, mi, today, my2[0].trim()); } }
  if ((m = t.match(new RegExp(`${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?(?!\\d)`)))) {
    const d = parseDay(m[2], m[1], m[3], today);
    if (d && !(Number(m[2]) > 31)) return mk('day', d, d, m[0].trim());
  }

  // 6b. A day of the month without a month: "on 26th", "on the 3rd", "26th" → the latest such day not in the future
  if ((m = t.match(/\b(?:on\s+(?:the\s+)?)?(\d{1,2})(st|nd|rd|th)\b/)) && !/\b\d{1,2}(?:st|nd|rd|th)\s+(?:week|day|month|quarter|time|largest|biggest|highest|lowest)\b/.test(t)) {
    const dd = Number(m[1]);
    if (dd >= 1 && dd <= 31) {
      let y = today.getUTCFullYear(), mi = today.getUTCMonth();
      if (dd >= today.getUTCDate()) { mi -= 1; if (mi < 0) { mi = 11; y -= 1; } }
      const d = ymd(y, mi, dd);
      if (d.getUTCMonth() === ((mi % 12) + 12) % 12) return mk('day', d, d, m[0].trim());
    }
  }
  // 7. A named month alone: "Sep 2026", "October", "in Oct'26".
  if ((m = t.match(new RegExp(`(?<![a-z])${MONTH_RE}(?![a-z])(?:\\s*'?(\\d{4}|\\d{2})(?!\\d))?`)))) {
    // "may" is also a verb: only take it with a year or after "in/for/of".
    if (/^may$/.test(m[1]) && !m[2] && !new RegExp(`\\b(?:in|for|of|during)\\s+may\\b`).test(t)) return null;
    const { y, m: mi } = namedMonth(monthIdx(m[1]), m[2] || null, today);
    return monthRange(y, mi, today, m[0].trim());
  }
  // 8. A bare year: "in 2025" → calendar year (FY wording handled above).
  if ((m = t.match(/\b(?:in|for|during)\s+(20\d{2})\b/))) {
    const y = Number(m[1]);
    return mk('year', ymd(y, 0, 1), y === today.getUTCFullYear() ? today : ymd(y, 11, 31), `calendar ${y}`);
  }
  if (/\ball months\b|\ball time\b|\bsince (?:the )?(?:start|beginning)\b|\bever\b/.test(t)) return { kind: 'all', start: null, end: null, label: 'all months', phrase: 'all months' };
  return null;
}

// Items 16/17 (20 Dec 2026): the period the connector resolved for this question, put in front of the question for the model,
// so it never works out weeks or weekdays itself. Weekday names come from code. Returns '' when no period is named.
const dayName = d => ({ Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' })[weekdayName(d)];
const days = (s, e) => Math.round((Date.parse(e) - Date.parse(s)) / 864e5) + 1;
// Weekdays only for spans up to 2 weeks (a day, a week, this week); months and longer show just the dates.
const span = (s, e) => `${rangeLabel(s, e)} (${days(s, e) <= 14 ? `${s === e ? dayName(s) : `${dayName(s)}–${dayName(e)}`}; ` : ''}start=${s} end=${e})`;
// Item 20: outcome metrics (returns, RTO, delivery, NDR, FASR, CIR, net revenue) keep moving for about 15 days after a period
// ends while statuses arrive (the 15-day "young period" rule agreed on 20 Dec, as in lib/snapshot.js). A comparison whose
// current period ended less than 15 days ago is "not comparable yet".
export const SETTLE_DAYS = 15;
export const OUTCOME_Q = /\b(?:rto|returns?|returned|return\s*%|delivered|delivery|deliveries|undelivered|ndr|fasr|rasr|cir|first[- ]attempt|net revenue|net sales)\b/i;
export function periodInfo(text, now = nowInstant()) {
  const r = resolveDateRange(text, now);
  if (!r) return { note: '', unsettled: null };
  if (r.empty) return { note: `[Period resolved by NavAI: ${r.label || 'no completed days yet'} for "${r.phrase || 'this period'}" — say so and offer the last complete period; do not compare a partial period with a full one.]`, unsettled: null };
  const base = span(r.start, r.end);
  if (!r.compare) return { note: `[Period resolved by NavAI for this question — use exactly: ${base}.]`, unsettled: null };
  const cmp = span(r.compare.start, r.compare.end);
  const same = days(r.start, r.end) === days(r.compare.start, r.compare.end);
  let note = `[Periods resolved by NavAI for this question — use exactly: ${base} compared with ${cmp}.${same ? ' Both have the same number of days.' : ''} Quote these dates${days(r.start, r.end) <= 14 ? ' and weekdays' : ''} as given.]`;
  let unsettled = null;
  const ago = days(r.end, istDates(now).today) - 1; // days since the current period ended
  if (OUTCOME_Q.test(String(text)) && ago < SETTLE_DAYS) {
    unsettled = { label: rangeLabel(r.start, r.end), ago };
    note += `\n[Not comparable yet: ${unsettled.label} ended ${ago === 0 ? 'today' : ago === 1 ? '1 day ago' : `${ago} days ago`}; returns / RTO / delivery outcomes keep arriving for about ${SETTLE_DAYS} days, while ${rangeLabel(r.compare.start, r.compare.end)} is further along. Start with "Not comparable yet", do not call the change better or worse, and give a settled-only comparison (same order age in both periods) only if a tool result has one.]`;
  }
  return { note, unsettled };
}
export const periodBlock = (text, now = nowInstant()) => periodInfo(text, now).note;
