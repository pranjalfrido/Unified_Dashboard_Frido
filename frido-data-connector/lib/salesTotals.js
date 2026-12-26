// Sales totals for ANY range from the daily sales grid (Batch A items 1, 3, 6; 24 Dec 2026). Pure, no I/O.
// A day, a week, a quarter, FY26, YTD or "last 45 days" is a sum of its days (lib/salesGrid.js sumRange), so long ranges
// never fetch /api/bq (a full-year /api/bq payload is 500 MB+: "D2C gross revenue FY26" → 503 after 51 s on 00154).
//   gridAnswer({ metric, scope, range, grid }) → { ok: true, text, … } | { ok: false, reason }
// DRR (daily run rate) = the range's ₹ and units ÷ its elapsed calendar days (days without a sale count as days: a run rate
// is per calendar day, the way the Sales page divides MTD by days elapsed). drrText() is shared with the snapshot path.
import { sumRange, byScope, LATE_POSTING, GRID_START } from './salesGrid.js';
import { channelLabel } from './channels.js';
import { formatRupees } from './format.js';
import { rangeLabel, previousPeriod } from './dateRange.js';
import { CHANNEL_LABEL } from './snapshot.js';

// One comparison line for a multi-day sales total (item C14, 24 Dec 2026), from the daily grid: the same days of the previous
// period (MTD → same days last month, a whole month → the previous month, other ranges → the same number of days before),
// with better / worse, and for all channels the channel that moved the total most in ₹. null when the grid does not cover
// both periods. "vs 1–23 Nov 2026: ₹22.00 Cr → ₹24.26 Cr (▲ 10.3%, better) · biggest drop: Amazon ▼ ₹1.20 Cr (▼ 12.0%)".
const CMP_IDX = { gross_revenue: 0, gross_revenue_ex_gst: 1, units: 3 };
export function salesCompareLine({ grid, metric = 'gross_revenue', scope = 'all', start, end }) {
  const k = CMP_IDX[metric];
  if (k == null || !grid?.days || !start || !end || start === end || end > grid.end) return null;
  const [y, m] = start.split('-').map(Number);
  const monthEnd = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const kind = start.endsWith('-01') ? (end === monthEnd ? 'month' : end.slice(0, 7) === start.slice(0, 7) ? 'mtd' : 'range') : 'range';
  const p = previousPeriod({ start, end, kind });
  if (p.start < grid.start) return null;
  const val = (s, a, b) => { const r = sumRange(grid, s, a, b); return [r.rev, r.exc, r.orders, r.units][k]; };
  const cur = val(scope, start, end), prev = val(scope, p.start, p.end);
  if (!(prev > 0) || !(cur > 0)) return null;
  const fmt = v => (k === 3 ? indian(v) : formatRupees(v));
  const pct = (cur - prev) / prev * 100;
  const chg = `${pct >= 0 ? '▲' : '▼'} ${Math.abs(pct).toFixed(1)}%`;
  const word = Math.abs(pct) < 0.05 ? '' : pct > 0 ? ', better' : ', worse';
  const parts = [`${fmt(prev)} → ${fmt(cur)} (${chg}${word})`];
  if (scope === 'all') {
    const a = new Map(byScope(grid, start, end).map(([s, x]) => [s, x[k]])), b = new Map(byScope(grid, p.start, p.end).map(([s, x]) => [s, x[k]]));
    const moves = [...new Set([...a.keys(), ...b.keys()])].map(s => ({ s, d: (a.get(s) || 0) - (b.get(s) || 0), p: b.get(s) || 0 }))
      .filter(x => x.p > 0 && Math.abs(x.d) >= 0.05 * x.p).sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
    const top = moves[0];
    if (top) parts.push(`biggest ${top.d < 0 ? 'drop' : 'rise'}: ${channelLabel(top.s)} ${top.d < 0 ? '▼' : '▲'} ${fmt(Math.abs(top.d))} (${top.d < 0 ? '▼' : '▲'} ${Math.abs(top.d / top.p * 100).toFixed(1)}%)`);
  }
  return `vs ${rangeLabel(p.start, p.end)}: ${parts.join(' · ')}`;
}

export const GRID_METRICS = new Set(['gross_revenue', 'gross_revenue_ex_gst', 'units', 'orders', 'drr']);
// Orders: Amazon Vendor Central and quick commerce have no customer orders (their ids are per line), and the Sales page
// counts units as orders there; the grid's distinct-id count would not match, so those scopes are not answered from it.
import { ORDER_SCOPES } from './channels.js';
const LABEL = { gross_revenue: 'Gross revenue (incl. GST)', gross_revenue_ex_gst: 'Gross revenue ex GST', units: 'Units sold', orders: 'Orders', drr: 'Daily run rate (DRR)' };
const indian = n => Math.round(n).toLocaleString('en-IN');
const dayDiff = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5) + 1;
const addDay = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

export function drrText({ rev, units, days, scope, start, end, source, notes = [] }) {
  const perDay = rev / days, unitsPerDay = units / days;
  const out = [`**${formatRupees(perDay)} / day · ${indian(unitsPerDay)} units / day** · Daily run rate (DRR) · ${CHANNEL_LABEL[scope] || scope} · ${rangeLabel(start, end)}`,
    '', `= ${formatRupees(rev)} gross (incl. GST) and ${indian(units)} units over ${days} day${days === 1 ? '' : 's'} (calendar days elapsed, ${start} to ${end}).`];
  for (const n of notes) out.push(n);
  out.push('', `Source: ${source}.`);
  return out.join('\n');
}

export function gridAnswer({ metric, scope, range, grid }) {
  if (!GRID_METRICS.has(metric)) return { ok: false, reason: `${metric} is not in the daily sales grid` };
  if (!grid?.days || !grid.end) return { ok: false, reason: 'sales grid not ready' };
  if (metric === 'orders' && !ORDER_SCOPES.has(scope)) return { ok: false, reason: `orders for ${scope} need the page (units count as orders there)` };
  if (!range?.start || !range?.end) return { ok: false, reason: 'no date range' };
  const notes = [];
  const end = range.end > grid.end ? grid.end : range.end;
  if (range.end > grid.end) notes.push(`Counted to ${rangeLabel(end, end)} (yesterday): today's sales are not in the daily data until tomorrow.`);
  const start = range.start < GRID_START ? GRID_START : range.start;
  if (range.start < GRID_START) notes.push(`The daily data starts ${rangeLabel(GRID_START, GRID_START)}; earlier days are not included.`);
  if (start > end) return { ok: false, reason: 'range is after the latest day in the grid' };
  const s = sumRange(grid, scope, start, end);
  const where = CHANNEL_LABEL[scope] || scope;
  // the same page label as the snapshot path (lib/fastLane.js): one question, one source, whichever path answers it
  const source = `Overview / Sales · data to ${rangeLabel(grid.end, grid.end)}`;
  if (!s.daysWithData) {
    return { ok: true, empty: true, text: `**No sales recorded** for ${where} in ${rangeLabel(start, end)}.\n\nThe daily sales data has no ${where} rows in that range (it covers ${rangeLabel(GRID_START, grid.end)}).\n\nSource: ${source}.` };
  }
  // late posting: Flipkart / Myntra post their latest days late; the page adds an estimate for those days, the grid does not
  const lateFrom = addDay(grid.end, -2);
  if (end >= lateFrom && (LATE_POSTING.has(scope) || scope === 'all')) notes.push(`${scope === 'all' ? 'Flipkart and Myntra post' : `${where} posts`} the latest 2–3 days late: those days may still rise (the Sales page shows an estimate for them).`);
  const days = dayDiff(start, end);
  if (metric === 'drr') return { ok: true, text: drrText({ rev: s.rev, units: s.units, days, scope, start, end, source, notes }), value: s.rev / days, units: s.units / days, days, start, end };
  const v = metric === 'gross_revenue' ? s.rev : metric === 'gross_revenue_ex_gst' ? s.exc : metric === 'units' ? s.units : s.orders;
  const shown = metric === 'units' || metric === 'orders' ? indian(v) : formatRupees(v);
  const ctx = [`Units ${indian(s.units)}`, ORDER_SCOPES.has(scope) ? `orders ${indian(s.orders)}` : null, `DRR ${formatRupees(s.rev / days)} / day over ${days} day${days === 1 ? '' : 's'}`].filter(Boolean).join(' · ');
  const out = [`**${shown}** · ${LABEL[metric]} · ${where} · ${rangeLabel(start, end)}`];
  if (metric !== 'units') out.push('', ctx + (metric === 'orders' ? '' : ` · gross ${metric === 'gross_revenue_ex_gst' ? 'ex GST' : 'incl. GST'}`) + '.');
  else out.push('', `Gross ${formatRupees(s.rev)} (incl. GST) · ${ctx.replace(/^Units [^·]+· /, '')}.`);
  if (metric === 'orders') notes.push('An order is counted on its order date (a sum of daily counts; the page\'s count over the whole range can be ~0.2% lower).');
  for (const n of notes) out.push(n);
  // all channels, gross: the same by-channel table as the snapshot path (every channel the data has, Nykaa / Scapia included)
  if (scope === 'all' && (metric === 'gross_revenue' || metric === 'gross_revenue_ex_gst')) {
    const k = metric === 'gross_revenue' ? 0 : 1;
    const rows = byScope(grid, start, end).filter(([, a]) => a[k]).sort((a, b) => b[1][k] - a[1][k]);
    // top 10 + "N more", the same shape as the snapshot path
    if (rows.length > 1) out.push('', `| Channel | ${metric === 'gross_revenue' ? 'Gross revenue' : 'Gross revenue ex GST'} |`, '| --- | --- |', ...rows.slice(0, 10).map(([sc, a]) => `| ${channelLabel(sc)} | ${formatRupees(a[k])} |`), ...(rows.length > 10 ? ['', `${rows.length - 10} more — ask for the full list.`] : []));
  }
  out.push('', `Source: ${source}.`);
  return { ok: true, text: out.join('\n'), value: v, start, end };
}

// ── item B9: yesterday / today — name the channels whose data has not posted yet (24 Dec 2026) ──
// A channel that sells most days (≥ 5 of the 7 days before, ≥ ₹10 K a day on average) but shows nothing — or under 15% of
// its usual level — on one of the latest 2 days has not posted that day yet (15–60% on a completed day: partly posted, E3) (marketplace feeds post late). Instead of a
// silently low total, the answer names it. valueOf(scope, date) → ₹ for that channel and day (snapshot or grid).
import { CHANNEL_IDS } from './channels.js';
const MIN_AVG = 10000, LOW_SHARE = 0.15;
// item E3 (24 Dec 2026): a completed day under PARTLY_SHARE (60%) of the usual level is "partly posted" (Amazon ₹16.99 L
// against a usual ~₹35 L on 23 Dec was not flagged). Not for today: a day in progress is always below its usual level.
export const PARTLY_SHARE = 0.6;
export function notPostedChannels({ day, valueOf, scopes = CHANNEL_IDS, partly = true }) {
  const out = [];
  for (const sc of scopes) {
    const hist = [];
    for (let i = 1; i <= 7; i++) hist.push(Number(valueOf(sc, addDay(day, -i))) || 0);
    const selling = hist.filter(v => v > 0);
    if (selling.length < 5) continue;
    const avg = selling.reduce((a, v) => a + v, 0) / selling.length;
    if (avg < MIN_AVG) continue;
    const v = Number(valueOf(sc, day)) || 0;
    if (v < avg * LOW_SHARE) out.push({ scope: sc, value: v, usual: avg, partly: false });
    else if (partly && v < avg * PARTLY_SHARE) out.push({ scope: sc, value: v, usual: avg, partly: true });
  }
  return out.sort((a, b) => a.partly - b.partly || b.usual - a.usual);
}
export function notPostedNote(list, { scope = 'all', day }) {
  if (!list.length) return null;
  const usual = x => `usually ~${formatRupees(x.usual)} a day`;
  const none = list.filter(x => !x.partly), part = list.filter(x => x.partly);
  if (scope !== 'all') {
    const x = list[0];
    return x.partly
      ? `${channelLabel(scope)}'s data for ${rangeLabel(day, day)} looks partly posted (${formatRupees(x.value)} so far, ${usual(x)}), so this may not be a real drop — ask again later today.`
      : `${channelLabel(scope)}'s data for ${rangeLabel(day, day)} has not fully posted yet (${usual(x)}), so this is not a real drop — ask again later today.`;
  }
  const parts = [];
  if (none.length) parts.push(`Not posted yet for ${rangeLabel(day, day)}: ${none.map(x => `${channelLabel(x.scope)} (${usual(x)})`).join(', ')}`);
  if (part.length) parts.push(`${none.length ? 'Partly posted' : `Partly posted for ${rangeLabel(day, day)}`}: ${part.map(x => `${channelLabel(x.scope)} (${formatRupees(x.value)} so far, ${usual(x)})`).join(', ')}`);
  return `${parts.join('. ')} — the total will rise when ${list.length === 1 ? 'it posts' : 'they post'}.`;
}
// the latest 2 days (IST) are the ones that can still be missing
export function isRecentDay(day, now = new Date()) {
  const todayIst = new Date(now.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);
  return day >= addDay(todayIst, -2) && day <= todayIst;
}
