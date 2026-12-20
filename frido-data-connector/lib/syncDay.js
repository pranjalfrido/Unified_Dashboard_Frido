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
  return { sync, syncLabel: dayMon(sync.date), syncWd: wdOf(sync.date), channel, cur: { ...c, ...rangeOf(curRows) }, prev: { ...p, ...rangeOf(prevRows) }, pct };
}

const pctText = p => (p == null ? '' : ` (${p >= 0 ? '+' : '−'}${Math.abs(p).toFixed(1)}%)`);

export function compareNote(cmp) {
  if (!cmp) return '';
  const { cur, prev } = cmp;
  return [`INCOMPLETE DAY (computed by the connector): ${cmp.syncLabel} is still syncing (${indianInt(cmp.sync.orders)} orders vs a median of ${indianInt(Math.round(cmp.sync.median))} on the other days). Exclude it: never name it as a driver, never compare it.`,
    `Compare complete days and the same weekdays only (computed here, quote as is):`,
    `${cmp.channel} gross revenue ${formatRupees(cur.rev)} (${cur.dates}, ${cur.days}) vs ${formatRupees(prev.rev)} (${prev.dates}, ${prev.days})${pctText(cmp.pct)}; orders ${indianInt(cur.orders)} vs ${indianInt(prev.orders)}; units ${indianInt(cur.units)} vs ${indianInt(prev.units)}.`,
    `Start the answer with that line and say "${cmp.syncLabel} data still syncing — excluded".`].join('\n');
}

export function syncFix(text, cmp) {
  const t = String(text || '');
  if (!cmp || !t) return t;
  const { cur, prev } = cmp;
  const head = `**${cmp.channel} gross revenue ${formatRupees(cur.rev)} (${cur.dates}, ${cur.days}) vs ${formatRupees(prev.rev)} (${prev.dates}, ${prev.days})${pctText(cmp.pct)}** — ${cmp.syncLabel} data still syncing — excluded; same weekdays compared.`;
  const d = dObj(cmp.sync.date), dd = d.getUTCDate(), mm = MON[d.getUTCMonth()];
  // a date range that ends on the day ("14–20 Dec") is the period, not the day: not matched
  const names = new RegExp(`\\b(?:(?:${WD[cmp.syncWd]}|${WD_FULL[cmp.syncWd]}),?\\s+)?(?<![–-]\\s?)${dd}(?:st|nd|rd|th)?\\s+${mm}[a-z]*\\b|\\b${mm}[a-z]*\\s+${dd}\\b|\\b(?:${WD[cmp.syncWd]}|${WD_FULL[cmp.syncWd]})\\s+${dd}\\b`, 'i');
  const isRow = l => /^\s*\|.*\|\s*$/.test(l);
  const lines = t.split('\n');
  const first = lines.findIndex(l => l.trim());
  const out = [];
  lines.forEach((l, i) => {
    if (i === first && !isRow(l)) return;                     // the model's headline: replaced by the complete-day one
    if (isRow(l) || !(names.test(l) || /\bthe rest of (?:the|last|this) week\b/i.test(l)) || /still syncing/i.test(l) || /^\W*source\b/i.test(l)) { out.push(l); return; }
    const prefix = (/^\s*(?:[-*•>]+\s+|\d+[.)]\s+)/.exec(l) || [''])[0];
    // a sentence naming the day goes, and so does one right after it that only points back at it ("That single-day gap …"),
    // and one setting "the rest of the week" against it
    let dropped = false;
    const kept = l.slice(prefix.length).split(/(?<=[.!?])\s+(?=[A-Z*"'(])/).filter(s => {
      const drop = names.test(s) || (dropped && /^\W*(?:that|this|it|these|those)\b/i.test(s)) || /\bthe rest of (?:the|last|this) week\b/i.test(s);
      dropped = drop;
      return !drop;
    });
    let x = kept.length ? prefix + kept.join(' ') : '';
    if ((x.match(/\*\*/g) || []).length % 2) x = x.replace(/\*\*(?!.*\*\*)/, '');
    if (x.trim() && !/^[\s*_>•:-]*$/.test(x.replace(prefix, ''))) out.push(x);
  });
  return [head, '', ...out].join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
