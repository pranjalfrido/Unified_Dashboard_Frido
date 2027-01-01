// Trend chart for the dashboard Ask page (31 Dec 2026; NAVAI_CHARTS=1 only — off: no `chart` field, replies unchanged).
// An answer whose table is a time series (first column = dates / days / weeks / months, ≥ 4 rows) gets
//   chart: { type: 'line', title, x: [labels], series: [{ name, unit, values }] }   (at most 2 series, same unit)
// built from the answer's own table (no new data). WhatsApp never shows it (chatInProcess passes named fields only).
import { cellValue, tablesFromMarkdown } from './excelLink.js';

export const chartsOn = (env = process.env) => env.NAVAI_CHARTS === '1';
const MONTHS = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec';
const DATE_HEAD = /^(?:date|day|days|week|weeks|month|months|period|dates?|on)$/i;
const DATE_CELL = new RegExp(`^(?:(?:mon|tue|wed|thu|fri|sat|sun)\\w*,?\\s+)?(?:\\d{1,2}(?:\\s*[–-]\\s*\\d{1,2})?\\s+(?:${MONTHS})\\w*(?:\\s+\\d{2,4})?|(?:${MONTHS})\\w*(?:\\s+\\d{2,4})?|\\d{4}-\\d{2}(?:-\\d{2})?|w(?:ee)?k\\s*\\d+.*|\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?)$`, 'i');
const unitOf = fmt => fmt === '₹#,##0' ? '₹' : fmt === '0.0%' ? '%' : fmt === '0.00"x"' ? 'x' : '';

export function trendChart(markdown) {
  for (const t of tablesFromMarkdown(markdown)) {
    const rows = t.rows.filter(r => !/^(?:total|combined|overall|avg|average)\b/i.test(String(r[0] || '')));
    if (rows.length < 4 || rows.length > 120) continue;
    const firstIsDate = DATE_HEAD.test(t.header[0] || '') || rows.filter(r => DATE_CELL.test(String(r[0]).trim())).length >= rows.length * 0.8;
    if (!firstIsDate || !rows.every(r => DATE_CELL.test(String(r[0]).trim()) || DATE_HEAD.test(t.header[0] || ''))) continue;
    // numeric columns: every row a number, the same unit down the column; change / "vs" columns left out
    const cols = [];
    for (let c = 1; c < t.header.length; c++) {
      if (/change|chg|vs\b|δ|diff|share|rank|#/i.test(t.header[c])) continue;
      const vals = rows.map(r => cellValue(r[c]));
      if (!vals.every(v => typeof v.v === 'number' && Number.isFinite(v.v))) continue;
      const units = new Set(vals.map(v => unitOf(v.fmt)));
      if (units.size !== 1) continue;
      cols.push({ name: t.header[c], unit: [...units][0], values: vals.map(v => (unitOf(v.fmt) === '%' ? Math.round(v.v * 10000) / 100 : v.v)) });   // % as 12.5, not 0.125
    }
    if (!cols.length) continue;
    const series = cols.filter(c => c.unit === cols[0].unit).slice(0, 2);
    // time order: an answer that lists the newest first is drawn oldest → newest when its labels are ISO dates
    const x = rows.map(r => String(r[0]).trim());
    const iso = x.every(l => /^\d{4}-\d{2}/.test(l));
    if (iso && x[0] > x.at(-1)) { x.reverse(); series.forEach(s => s.values.reverse()); }
    return { type: 'line', title: t.title || series.map(s => s.name).join(' · '), x, series };
  }
  return null;
}
// for lib/progress.js send(): adds `chart` to a 200 answer when on and the answer has a time-series table
export function withChart(httpStatus, obj, env = process.env) {
  if (!chartsOn(env) || httpStatus !== 200 || !obj || typeof obj.text !== 'string' || obj.chart || obj.denied) return obj;
  let chart = null;
  try { chart = trendChart(obj.text); } catch { chart = null; }
  return chart ? { ...obj, chart } : obj;
}
