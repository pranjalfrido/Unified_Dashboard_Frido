// Understanding layer, time (phase 1, 31 Dec 2026). The period of a question = lib/dateRange.js resolveDateRange (unchanged:
// aaj / kal / parso, last N days = N complete days, MTD / QTD / YTD, Q1–Q4 and FY (Apr–Mar), named months and ranges, "26th",
// "vs last month", "same days last month"), read on the normalised text. Added here only for what it does not read:
//   * weekdays: "last Monday", "pichhle somvar" (the most recent past one)
//   * named events from the editable business calendar knowledge/business_calendar.json ("Diwali week", "Prime Day", "BBD")
//   * LY: "vs LY", "same period last year" → the same dates one year earlier as the comparison
// → { period: { kind, start, end, label, source }, comparison, confidence: 'high' | 'medium', event }
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { resolveDateRange } from '../dateRange.js';
import { istDates } from '../dates.js';

const here = dirname(fileURLToPath(import.meta.url));
let CAL = null;
export function calendar() {
  if (CAL) return CAL;
  try { CAL = JSON.parse(readFileSync(join(here, '..', '..', 'knowledge', 'business_calendar.json'), 'utf8')).events || []; } catch { CAL = []; }
  return CAL;
}
export function _setCalendar(events) { CAL = events; }

const DAY = 864e5;
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const WEEKDAYS = [
  [1, /\b(?:monday|mon|somvar|somwar)\b/], [2, /\b(?:tuesday|tue|tues|mangalvar|mangalwar)\b/], [3, /\b(?:wednesday|wed|budhvar|budhwar)\b/],
  [4, /\b(?:thursday|thu|thurs|guruvar|guruwar|brihaspativar)\b/], [5, /\b(?:friday|fri|shukravar|shukrawar)\b/], [6, /\b(?:saturday|sat|shanivar|shaniwar)\b/],
  [0, /\b(?:sunday|sun|ravivar|raviwar|itvaar|itwar)\b/],
];
const LY = /\b(?:vs\.?|versus|compared? (?:to|with)|against)\s+(?:ly|last year|same (?:period|days|time) last year|pichhle saal)\b|\bsame (?:period|days|time) (?:last|previous) year\b|\b(?:yoy|y-o-y|year on year)\b/;

function eventIn(text, today) {
  const t = ` ${text} `;
  const hits = calendar().filter(e => (e.aliases || []).some(a => t.includes(` ${a} `)) || t.includes(` ${String(e.name).toLowerCase()} `));
  if (!hits.length) return null;
  const yr = text.match(/\b(20\d{2})\b/)?.[1];
  const pool = yr ? hits.filter(e => e.start.startsWith(yr) || e.name.includes(yr)) : hits.filter(e => e.start <= today);
  const pick = (pool.length ? pool : hits).sort((a, b) => b.start.localeCompare(a.start))[0];
  return pick;
}

export function readTime(normText, { now } = {}) {
  const today = istDates(now).today;
  const yest = addDays(today, -1);
  const r = resolveDateRange(normText, now);
  let period = null, comparison = null, event = null, confidence = 'high';
  if (r) {
    period = { kind: r.kind, start: r.start, end: r.end, label: r.label || r.phrase || null, source: 'dateRange' };
    if (r.compare) comparison = { start: r.compare.start, end: r.compare.end, source: 'dateRange' };
  } else {
    event = eventIn(normText, today);
    if (event) { period = { kind: 'event', start: event.start, end: event.end > yest ? yest : event.end, label: event.name, source: 'calendar' }; if (event.start > yest) period = null; }
    if (!period) {
      for (const [dow, re] of WEEKDAYS) {
        if (!re.test(normText)) continue;
        if (!/\b(?:last|pichhle|pichhla|pichhli|previous|on|this past)\b/.test(normText) && !/\b(?:ko|wale din)\b/.test(normText)) continue;
        const cur = new Date(`${today}T00:00:00Z`).getUTCDay();
        let back = (cur - dow + 7) % 7; if (back === 0) back = 7;
        const d = addDays(today, -back);
        period = { kind: 'day', start: d, end: d, label: `last ${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][dow]}`, source: 'weekday' };
        break;
      }
    }
  }
  if (period && LY.test(normText) && !comparison) {
    const back = d => `${Number(d.slice(0, 4)) - 1}${d.slice(4)}`.replace(/-02-29$/, '-02-28');
    comparison = { start: back(period.start), end: back(period.end), source: 'ly' };
  }
  if (!period && LY.test(normText)) confidence = 'medium';
  return { period, comparison, confidence: period ? confidence : null, event: event ? event.name : null };
}
