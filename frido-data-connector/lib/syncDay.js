// Incomplete (still syncing) last day in a period comparison (Suraj, 21 Dec 2026, canary 00112: "Why did D2C revenue drop
// last week?" named Sun 20 Dec — 653 orders while it was still syncing — as the driver).
//
//   dailySeries(toolTexts)        the daily rows (date, rev, excRev, orders, units) of every dashboard_api result with a
//                                 "*.daily" path, with the call's params and path.
//   syncingDay(rows)              the period's last day, when its orders are far below the other days (< 40% of their
//                                 median, at least 3 other days): the data for that day is still arriving.
//   completeDayCompare(toolTexts) two daily series of the same kind (current = the later one): the current period without
//                                 the syncing day vs the previous period's SAME weekdays (Mon–Sat vs Mon–Sat), summed here.
//   compareNote(cmp)              the block the model gets with the tool results ("exclude it; compare these").
//   syncFix(text, cmp, question)  the answer: headline from the complete-day compare, "20 Dec data still syncing — excluded",
//                                 and no sentence that names the syncing day (it is never a driver).
// Pure functions, no I/O, unit-tested in scripts/test-sync-day.mjs.
import { formatRupees, indianInt } from './format.js';
import { amount } from './derivedCheck.js';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WD_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const dObj = iso => new Date(`${iso}T00:00:00Z`);
const wdOf = iso => dObj(iso).getUTCDay();
const dayMon = iso => { const d = dObj(iso); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`; };
const num = c => { const r = /\(raw (-?[\d.]+)\)/.exec(String(c)); if (r) return Number(r[1]); const x = String(c).trim().replace(/,/g, ''); return /^-?\d+(?:\.\d+)?$/.test(x) ? Number(x) : NaN; };

export function dailySeries(toolTexts = []) {
  const out = [];
  for (const text of toolTexts) {
    const t = String(text);
    const pm = /^dashboard_api (\S+) .*?· params (\{.*?\})(?: ·|\n|$)/m.exec(t);
    let params = {};
    try { params = pm ? JSON.parse(pm[2]) : {}; } catch { params = {}; }
    const lines = t.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const sec = /^== (\S*daily)\s*$/i.exec(lines[i]);
      if (!sec) continue;
      let j = i + 1;
      while (j < lines.length && !lines[j].includes('\t') && !/^==/.test(lines[j])) j++;
      if (j >= lines.length || /^==/.test(lines[j])) continue;
      const head = lines[j].split('\t').map(h => h.trim());
      const col = n => head.findIndex(h => h.toLowerCase() === n.toLowerCase());
      const [cd, cr, ce, co, cu] = ['date', 'rev', 'excRev', 'orders', 'units'].map(col);
      if (cd < 0 || co < 0) continue;
      const rows = [];
      for (let k = j + 1; k < lines.length && lines[k].includes('\t'); k++) {
        const c = lines[k].split('\t');
        const date = (/(\d{4}-\d{2}-\d{2})/.exec(c[cd] || '') || [])[1];
        if (!date) continue;
        rows.push({ date, rev: cr >= 0 ? num(c[cr]) : NaN, excRev: ce >= 0 ? num(c[ce]) : NaN, orders: num(c[co]), units: cu >= 0 ? num(c[cu]) : NaN });
      }
      rows.sort((a, b) => a.date.localeCompare(b.date));
      if (rows.length) out.push({ endpoint: pm?.[1] || '', path: sec[1], params, rows, start: params.start || rows[0].date, end: params.end || rows.at(-1).date });
    }
  }
  return out;
}

export function syncingDay(rows = []) {
  if (rows.length < 4) return null;
  const last = rows.at(-1);
  const others = rows.slice(0, -1).map(r => r.orders).filter(n => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (others.length < 3 || !Number.isFinite(last.orders)) return null;
  const median = others.length % 2 ? others[(others.length - 1) / 2] : (others[others.length / 2 - 1] + others[others.length / 2]) / 2;
  return last.orders < 0.4 * median ? { date: last.date, orders: last.orders, median } : null;
}

const sum = (rows, k) => rows.reduce((a, r) => a + (Number.isFinite(r[k]) ? r[k] : 0), 0);
const rangeOf = rows => {
  const a = rows[0].date, b = rows.at(-1).date;
  const da = dObj(a), db = dObj(b);
  const dates = da.getUTCMonth() === db.getUTCMonth() ? `${da.getUTCDate()}–${db.getUTCDate()} ${MON[db.getUTCMonth()]}` : `${dayMon(a)} – ${dayMon(b)}`;
  return { dates, days: `${WD[wdOf(a)]}–${WD[wdOf(b)]}` };
};
const CHANNEL = { shopify: 'D2C', amazon: 'Amazon', flipkart: 'Flipkart', myntra: 'Myntra', ebo: 'EBO', blinkit: 'Blinkit', zepto: 'Zepto', instamart: 'Instamart' };

export function completeDayCompare(toolTexts = []) {
  const series = dailySeries(toolTexts);
  if (series.length < 2) return null;
  // the latest series is the current period; the previous one is the latest earlier series of the same path and filters
  const key = s => `${s.endpoint}|${s.path}|${JSON.stringify({ ...s.params, start: undefined, end: undefined })}`;
  const byEnd = [...series].sort((a, b) => b.end.localeCompare(a.end));
  const cur = byEnd[0];
  const prev = byEnd.find(s => s !== cur && key(s) === key(cur) && s.end < cur.start);
  if (!prev) return null;
  const sync = syncingDay(cur.rows);
  if (!sync) return null;
  const curRows = cur.rows.filter(r => r.date !== sync.date);
  const wds = new Set(curRows.map(r => wdOf(r.date)));
  const prevRows = prev.rows.filter(r => wds.has(wdOf(r.date)));
  if (!curRows.length || !prevRows.length) return null;
  const c = { rev: sum(curRows, 'rev'), excRev: sum(curRows, 'excRev'), orders: sum(curRows, 'orders'), units: sum(curRows, 'units') };
  const p = { rev: sum(prevRows, 'rev'), excRev: sum(prevRows, 'excRev'), orders: sum(prevRows, 'orders'), units: sum(prevRows, 'units') };
  const pct = p.rev ? ((c.rev - p.rev) / p.rev) * 100 : null;
  const sub = cur.params?.subChannel;
  const channel = sub && !/^ShopifyIndia$/i.test(sub) ? sub : CHANNEL[String(cur.path).split('.')[0]] || String(cur.path).split('.')[0];
  return { sync, syncLabel: dayMon(sync.date), syncWd: wdOf(sync.date), channel, cur: { ...c, ...rangeOf(curRows) }, prev: { ...p, ...rangeOf(prevRows) }, pct,
    curRows, prevRows, allRows: [...prev.rows, ...cur.rows], fullRev: [sum(cur.rows, 'rev'), sum(prev.rows, 'rev'), sum(cur.rows, 'excRev'), sum(prev.rows, 'excRev')] };
}

const pctText = p => (p == null ? '' : ` (${p >= 0 ? '+' : '−'}${Math.abs(p).toFixed(1)}%)`);

export function compareNote(cmp) {
  if (!cmp) return '';
  const { cur, prev } = cmp;
  return [`INCOMPLETE DAY (computed by the connector): ${cmp.syncLabel} is still syncing (${indianInt(cmp.sync.orders)} orders vs a median of ${indianInt(Math.round(cmp.sync.median))} on the other days). Exclude it: never name it as a driver, never compare it.`,
    `Compare complete days and the same weekdays only (computed here, quote as is):`,
    `${cmp.channel} gross revenue ${formatRupees(cur.rev)} (${cur.dates}, ${cur.days}) vs ${formatRupees(prev.rev)} (${prev.dates}, ${prev.days})${pctText(cmp.pct)}; orders ${indianInt(cur.orders)} vs ${indianInt(prev.orders)}; units ${indianInt(cur.units)} vs ${indianInt(prev.units)}.`,
    `Start the answer with that line and say "${cmp.syncLabel} data still syncing — excluded".`,
    `Drivers use these same complete-day ranges: no totals that include ${cmp.syncLabel} or a day outside them, no "without <a day inside the range>"; name any outlier / highest day with its date and weekday from the daily rows.`].join('\n');
}

// ── driver sentences (Suraj, 21 Dec 2026, canary 00114: "Without 7 Dec the Mon–Sat base is ₹4.95 Cr" — 7 Dec is inside
// 7–12 Dec, and ₹5.67 Cr was the full 7–13 Dec week). Every sentence after the headline must use the complete-day ranges:
//   - a number that only the full periods give (a week total with the excluded day, a category total over 14–20 Dec) → dropped;
//   - "without / excluding <a compared day | it>" → dropped (the compared ranges already say which days count);
//   - a day outside the compared ranges (Sun 13 Dec when Mon–Sat is compared) → dropped;
//   - "highest / strongest / peak / lowest / weakest" and "outlier / spike" days are checked against the daily rows (the
//     period of the day, or both periods for "either / both / across") and the date is corrected, or the sentence dropped
//     when no day qualifies (an outlier is ≥ 25% off the period's median day);
//   - the weekday named with a day and the day's ₹ value are corrected from the data.
const MON_RE = 'Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec';
const DATE_TOKEN = () => new RegExp(`(?<![–\\-\\d]\\s?)(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MON_RE})[a-z]*\\b(?!\\s?[–-]\\s?\\d)`, 'g');
const AMT_TOKEN = () => /(₹\s?\d(?:[\d,]*\d)?(?:\.\d+)?\s?(?:Cr|L|K)?|\b\d{1,3}(?:,\d{2})*,\d{3}\b)(?![A-Za-z0-9])/g;
const HIGH = /\b(?:highest|strongest|biggest|best|peak|high point|top day|record)\b/i;
const LOW = /\b(?:lowest|weakest|smallest|worst|slowest|low point)\b/i;
const OUTLIER = /\b(?:outliers?|spikes?d?|unusual|stood out|stands out|one-off)\b/i;
const BOTH = /\b(?:either|both|across|any)\s+(?:week|period|day)s?\b|\bevery other day in either\b/i;
const WITHOUT = new RegExp(`\\b(?:without|excluding|excl\\.?|leaving out|minus|stripping out|strip out|take out|taking out)\\s+(?:it\\b|that (?:single )?day|this day|the outlier|(?:${WD_FULL.join('|')}|${WD.join('|')}),?\\s+\\d|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MON_RE}))`, 'i');
const median = xs => { const a = [...xs].sort((x, y) => x - y); const n = a.length; return n ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : 0; };
const fitsVal = (a, v) => Number.isFinite(v) && a.hi >= v - 1e-6 && a.lo <= v + 1e-6;

function dayKit(cmp, toolTexts) {
  const byDayMon = new Map();
  for (const r of cmp.allRows || []) byDayMon.set(dayMon(r.date).toLowerCase(), r);
  const compared = new Set([...(cmp.curRows || []), ...(cmp.prevRows || [])].map(r => r.date));
  const complete = [cmp.cur.rev, cmp.prev.rev, cmp.cur.excRev, cmp.prev.excRev, cmp.cur.orders, cmp.prev.orders, cmp.cur.units, cmp.prev.units];
  for (const r of [...(cmp.curRows || []), ...(cmp.prevRows || [])]) complete.push(r.rev, r.excRev, r.orders, r.units);
  const full = [...(cmp.fullRev || [])];
  for (const t of toolTexts || []) {
    if (/^INCOMPLETE DAY/.test(String(t))) continue;
    for (const m of String(t).matchAll(/\(raw (-?[\d.]+)\)|"[A-Za-z_]\w*":\s*(-?\d+(?:\.\d+)?)/g)) full.push(Number(m[1] ?? m[2]));
  }
  return { byDayMon, compared, complete, full };
}

function fixDriver(sentence, cmp, kit) {
  let s = sentence;
  if (WITHOUT.test(s)) return null;
  // numbers only the full periods give
  for (const m of s.matchAll(AMT_TOKEN())) {
    const a = amount(m[1]);
    if (!a || a.v < 1000) continue;
    if (kit.complete.some(v => fitsVal(a, v))) continue;
    if (kit.full.some(v => fitsVal(a, v))) return null;
  }
  const dates = [...s.matchAll(DATE_TOKEN())].map(m => ({ m, row: kit.byDayMon.get(`${Number(m[1])} ${m[2]}`.toLowerCase()) })).filter(d => d.row);
  if (!dates.length) return s;
  for (const d of dates) if (!kit.compared.has(d.row.date)) return null;
  if (dates.length !== 1) return s;
  let { m, row } = dates[0];
  // superlative / outlier day
  const inCur = cmp.curRows.some(r => r.date === row.date);
  const scope = BOTH.test(s) ? [...cmp.curRows, ...cmp.prevRows] : inCur ? cmp.curRows : cmp.prevRows;
  let target = row;
  if (HIGH.test(s) || LOW.test(s)) {
    const hi = HIGH.test(s);
    target = scope.reduce((b, r) => (hi ? r.rev > b.rev : r.rev < b.rev) ? r : b, scope[0]);
  } else if (OUTLIER.test(s)) {
    const own = inCur ? cmp.curRows : cmp.prevRows;
    const med = median(own.map(r => r.rev));
    const dev = r => (med ? Math.abs(r.rev - med) / med : 0);
    if (dev(row) < 0.25) {
      const best = own.reduce((b, r) => (dev(r) > dev(b) ? r : b), own[0]);
      if (dev(best) < 0.25) return null;
      target = best;
    }
  }
  // a day of the other period is never put in its place ("last week's high point" stays about last week): the sentence goes
  if (target !== row && cmp.curRows.some(r => r.date === target.date) !== inCur) return null;
  if (target !== row) {
    const label = dayMon(target.date);
    s = s.slice(0, m.index) + label + s.slice(m.index + m[0].length);
    m = { index: m.index, 0: label };
    row = target;
  }
  // weekday named in the sentence (not a range like Mon–Sat)
  const wd = wdOf(row.date);
  s = s.replace(new RegExp(`(?<![–-]\\s?)\\b(${WD_FULL.join('|')}|${WD.join('|')})\\b(?!\\s?[–-])`, 'g'), w => {
    const full = WD_FULL.includes(w);
    return full ? WD_FULL[wd] : WD[wd];
  });
  // the day's ₹ value: the first ₹ amount after the date in the sentence
  const after = s.slice(m.index + m[0].length);
  const vm = /₹\s?\d(?:[\d,]*\d)?(?:\.\d+)?\s?(?:Cr|L|K)?(?![A-Za-z0-9])/.exec(after);
  if (vm) {
    const a = amount(vm[0]);
    if (a && !fitsVal(a, row.rev) && !fitsVal(a, row.excRev) && ![cmp.cur.rev, cmp.prev.rev, cmp.cur.excRev, cmp.prev.excRev].some(v => fitsVal(a, v))) {
      const at = m.index + m[0].length + vm.index;
      s = s.slice(0, at) + formatRupees(row.rev) + s.slice(at + vm[0].length);
    }
  }
  return s;
}

export function syncFix(text, cmp, toolTexts = []) {
  const t = String(text || '');
  if (!cmp || !t) return t;
  const { cur, prev } = cmp;
  const head = `**${cmp.channel} gross revenue ${formatRupees(cur.rev)} (${cur.dates}, ${cur.days}) vs ${formatRupees(prev.rev)} (${prev.dates}, ${prev.days})${pctText(cmp.pct)}** — ${cmp.syncLabel} data still syncing — excluded; same weekdays compared.`;
  const d = dObj(cmp.sync.date), dd = d.getUTCDate(), mm = MON[d.getUTCMonth()];
  // a date range that ends on the day ("14–20 Dec") is the period, not the day: not matched
  const names = new RegExp(`\\b(?:(?:${WD[cmp.syncWd]}|${WD_FULL[cmp.syncWd]}),?\\s+)?(?<![–-]\\s?)${dd}(?:st|nd|rd|th)?\\s+${mm}[a-z]*\\b|\\b${mm}[a-z]*\\s+${dd}\\b|\\b(?:${WD[cmp.syncWd]}|${WD_FULL[cmp.syncWd]})\\s+${dd}\\b`, 'i');
  const isRow = l => /^\s*\|.*\|\s*$/.test(l);
  const kit = cmp.curRows ? dayKit(cmp, toolTexts) : null;
  const lines = t.split('\n');
  const first = lines.findIndex(l => l.trim());
  const out = [];
  lines.forEach((l, i) => {
    if (i === first && !isRow(l)) return;                     // the model's headline: replaced by the complete-day one
    if (isRow(l) || !l.trim() || /still syncing/i.test(l) || /^\W*source\b/i.test(l)) { out.push(l); return; }
    const prefix = (/^\s*(?:[-*•>]+\s+|\d+[.)]\s+)/.exec(l) || [''])[0];
    // a sentence naming the day goes, and so does one right after it that only points back at it ("That single-day gap …"),
    // and one setting "the rest of the week" against it
    let dropped = false;
    const kept = [];
    for (const s of l.slice(prefix.length).split(/(?<=[.!?])\s+(?=[A-Z*"'(])/)) {
      let drop = names.test(s) || (dropped && /^\W*(?:that|this|it|these|those)\b/i.test(s)) || /\bthe rest of (?:the|last|this) week\b/i.test(s);
      let x = s;
      if (!drop && cmp.curRows) { const f = fixDriver(s, cmp, kit); if (f == null) drop = true; else x = f; }
      dropped = drop;
      if (!drop) kept.push(x);
    }
    let x = kept.length ? prefix + kept.join(' ') : '';
    if ((x.match(/\*\*/g) || []).length % 2) x = x.replace(/\*\*(?!.*\*\*)/, '');
    if (x.trim() && !/^[\s*_>•:-]*$/.test(x.replace(prefix, ''))) out.push(x);
  });
  // "Three things to note:" over the bullets that are left
  const WORDS = ['zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'];
  for (let i = 0; i < out.length; i++) {
    const m = /\b(Two|Three|Four|Five|Six|[2-6])\s+(things?|factors?|drivers?|reasons?|points?|observations?)\b/i.exec(out[i]);
    if (!m || isRow(out[i])) continue;
    let k = i + 1, n = 0;
    while (k < out.length && !out[k].trim()) k++;
    for (; k < out.length && /^\s*(?:[-*•]|\d+[.)])\s+/.test(out[k]); k++) n++;
    const was = /^\d$/.test(m[1]) ? Number(m[1]) : WORDS.findIndex(w => w.toLowerCase() === m[1].toLowerCase());
    if (!n || n === was) continue;
    const noun = n === 1 ? m[2].replace(/s$/, '') : /s$/.test(m[2]) ? m[2] : `${m[2]}s`;
    const word = /^\d$/.test(m[1]) ? String(n) : m[1][0] === m[1][0].toUpperCase() ? WORDS[n] : WORDS[n].toLowerCase();
    out[i] = out[i].slice(0, m.index) + `${word} ${noun}` + out[i].slice(m.index + m[0].length);
  }
  return [head, '', ...out].join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
