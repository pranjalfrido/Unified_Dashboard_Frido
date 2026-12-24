// Sales totals for ANY range from the daily sales grid (Batch A items 1, 3, 6; 24 Dec 2026). Pure, no I/O.
// A day, a week, a quarter, FY26, YTD or "last 45 days" is a sum of its days (lib/salesGrid.js sumRange), so long ranges
// never fetch /api/bq (a full-year /api/bq payload is 500 MB+: "D2C gross revenue FY26" → 503 after 51 s on 00154).
//   gridAnswer({ metric, scope, range, grid }) → { ok: true, text, … } | { ok: false, reason }
// DRR (daily run rate) = the range's ₹ and units ÷ its elapsed calendar days (days without a sale count as days: a run rate
// is per calendar day, the way the Sales page divides MTD by days elapsed). drrText() is shared with the snapshot path.
import { sumRange, byScope, LATE_POSTING, GRID_START } from './salesGrid.js';
import { channelLabel } from './channels.js';
import { formatRupees } from './format.js';
import { rangeLabel } from './dateRange.js';
import { CHANNEL_LABEL } from './snapshot.js';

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
