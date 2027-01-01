// Product / category / channel P&L answers in code (22 Dec 2026, fixes 2, 3, 5). The numbers are the P&L page's own:
//   product  = its Financial View row (vendor/pnl bundle → summary.fvRows) = the product drawer
//   category = the Financial View's Total-row formula over the category's rows (PnLFinancialTable.jsx `tot`)
//   channel  = the page's kpiSummary (summary + summary.kpi)
// Nothing here re-derives a margin: ratios come from the row; only a category's ratios use the page's Total-row formula
// (sums ÷ covered net), and breakeven ROAS uses the page's breakevenRoas (gross ex GST ÷ CM1, pnlUtils.js).
// Pure: the summaries come in as arguments (lib/pnlTool.js getPnlSummary fetches / caches them).
//
//   rowsFor(summary, entity)            → Financial View rows of the product(s) / category
//   valuesOf(rows | channelSummary)     → { units, asp, gross, excRev, net, returnPct, cogsPct, gmPct, sndPct, cm1, cm1Pct, spend, roas, beRoas, cm2, cm2Pct }
//   productCard({ … })                  → { text, tableKeys, facts }
//   compareCard({ … })                  → { text, tableKeys, facts }
//   familyTable({ … })                  → several matching products in one table
import { formatRupees, indianInt } from './format.js';
import { istTime } from './dates.js';
import { CHANNEL_LABEL } from './intent.js';
import { tokens } from './productMatch.js';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// "Nov 2026" for a whole month, "1–21 Dec 2026" for part of one, else "1 Nov – 15 Dec 2026"
// Whole months: "Oct–Nov 2026", "Nov 2025–Jan 2026"; a last month still in progress ends "(Dec to 29th)"; anything else periodName
export function monthsName(start, end, toDate = false) {
  const s = new Date(`${start}T00:00:00Z`), e = new Date(`${end}T00:00:00Z`);
  const eLast = new Date(Date.UTC(e.getUTCFullYear(), e.getUTCMonth() + 1, 0)).getUTCDate();
  const sameM = s.getUTCFullYear() === e.getUTCFullYear() && s.getUTCMonth() === e.getUTCMonth();
  if (sameM || s.getUTCDate() !== 1 || (e.getUTCDate() !== eLast && !toDate)) return periodName(start, end);
  const sy = s.getUTCFullYear(), ey = e.getUTCFullYear();
  const nth = d => `${d}${[11, 12, 13].includes(d % 100) ? 'th' : ['th', 'st', 'nd', 'rd'][d % 10] || 'th'}`;
  return `${MON[s.getUTCMonth()]}${sy === ey ? '' : ` ${sy}`}–${MON[e.getUTCMonth()]} ${ey}${toDate && e.getUTCDate() !== eLast ? ` (${MON[e.getUTCMonth()]} to ${nth(e.getUTCDate())})` : ''}`;
}
export function periodName(start, end) {
  const s = new Date(`${start}T00:00:00Z`), e = new Date(`${end}T00:00:00Z`);
  const last = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + 1, 0)).getUTCDate();
  const sameM = s.getUTCFullYear() === e.getUTCFullYear() && s.getUTCMonth() === e.getUTCMonth();
  if (sameM && s.getUTCDate() === 1 && e.getUTCDate() === last) return `${MON[s.getUTCMonth()]} ${s.getUTCFullYear()}`;
  if (start === end) return `${s.getUTCDate()} ${MON[s.getUTCMonth()]} ${s.getUTCFullYear()}`;
  if (sameM) return `${s.getUTCDate()}–${e.getUTCDate()} ${MON[s.getUTCMonth()]} ${s.getUTCFullYear()}`;
  return `${s.getUTCDate()} ${MON[s.getUTCMonth()]} – ${e.getUTCDate()} ${MON[e.getUTCMonth()]} ${e.getUTCFullYear()}`;
}

export function rowsFor(summary, entity) {
  const rows = summary?.fvRows || [];
  if (!entity) return [];
  if (entity.level === 'category') return rows.filter(r => r.cat.toLowerCase() === String(entity.name).toLowerCase());
  const want = new Set((entity.names || [entity.name]).map(n => String(n).toLowerCase()));
  return rows.filter(r => want.has(String(r.sc).toLowerCase()));
}

const MIN_REV = 100;   // financialRows.js MIN_REV_FOR_RATIOS
// Implausible ratios (23 Dec 2026, "Why did D2C S&D % increase in Nov" quoted an Oct S&D % of 5.0%): every % is checked against
// its own ₹ amount ÷ net revenue. The page divides by COVERED net (products with a cost / rate), so small gaps are normal; a %
// outside its possible range, or more than 2x away from amount ÷ net (and over 5 points), is recomputed from the amounts, or
// dropped (shown "—") when the amounts can't support one either. Never a number the amounts contradict.
const RATIO = { cogsPct: ['cogs', 0, 100], sndPct: ['snd', 0, 100], spendPct: ['spend', 0, 300], gmPct: ['gm', -300, 100], cm1Pct: ['cm1', -300, 100], cm2Pct: ['cm2', -300, 100] };
export function plausibleRatios(v) {
  if (!v) return v;
  const fixed = [];
  for (const [k, [amt, lo, hi]] of Object.entries(RATIO)) {
    if (!(k in v)) continue;
    const p = v[k], a = v[amt], n = v.net;
    const re = a != null && n > 0 ? a / n * 100 : null;
    const inRange = x => x != null && Number.isFinite(x) && x >= lo && x <= hi;
    if (p == null) continue;
    const far = re != null && Math.abs(p - re) > 5 && (Math.sign(p) !== Math.sign(re) || Math.max(Math.abs(p), Math.abs(re)) / Math.max(1e-9, Math.min(Math.abs(p), Math.abs(re))) > 2);
    if (inRange(p) && !far) continue;
    v[k] = inRange(re) ? re : null;
    fixed.push(k);
  }
  if (fixed.length) v.ratioFixed = fixed;
  return v;
}

// One product row: the drawer's values as they are. Several rows (a category): the page's Total-row formula.
export const valuesOf = rows => withPerUnit(baseValues(rows));
function baseValues(rows) {
  if (!rows?.length) return null;
  if (rows.length === 1) {
    const r = rows[0];
    return plausibleRatios({ units: r.units, asp: r.asp, gross: r.gross, excRev: r.excRev, net: r.net, returnRev: r.totalReturnRev, returnPct: r.returnPct, cogs: r.anyCosted ? r.cogs : null, cogsUnits: r.anyCosted ? r.netUnits : null, cogsPct: r.cogsPct, gm: r.gm, gmPct: r.gmPct, snd: r.anySnd ? r.snd : null, sndUnits: r.anySnd ? r.units : null, sndPct: r.sndPct, cm1Units: r.cm1Covered ? r.units : null, cm1: r.cm1, cm1Pct: r.cm1Pct, spend: r.spend, spendPct: r.spendPct, roas: r.roas, beRoas: r.cm1 > 0 ? r.excRev / r.cm1 : null, cm2: r.cm2, cm2Pct: r.cm2Pct, cogsEstimated: !!r.cogsEstimated });
  }
  const t = rows.reduce((s, r) => ({
    gross: s.gross + r.gross, excRev: s.excRev + r.excRev, net: s.net + r.net, units: s.units + r.units, totalReturnRev: s.totalReturnRev + r.totalReturnRev, spend: s.spend + (r.spend || 0),
    cogs: s.cogs + (r.anyCosted ? r.cogs : 0), cogsUnits: s.cogsUnits + (r.anyCosted ? (r.netUnits || 0) : 0), netCovered: s.netCovered + (r.anyCosted ? r.netCovered : 0), anyCosted: s.anyCosted || r.anyCosted,
    snd: s.snd + (r.anySnd ? r.snd : 0), sndNetCovered: s.sndNetCovered + (r.anySnd ? r.sndNetCovered : 0), sndUnits: s.sndUnits + (r.anySnd ? r.units : 0), anySnd: s.anySnd || r.anySnd,
    cm1: s.cm1 + (r.cm1Covered ? r.cm1 : 0), cm1NetCovered: s.cm1NetCovered + (r.cm1Covered ? r.netCovered : 0), cm1Units: s.cm1Units + (r.cm1Covered ? r.units : 0), cm1Spend: s.cm1Spend + (r.cm1Covered ? (r.spend || 0) : 0), anyCm1: s.anyCm1 || r.cm1Covered,
  }), { gross: 0, excRev: 0, net: 0, units: 0, totalReturnRev: 0, spend: 0, cogs: 0, cogsUnits: 0, netCovered: 0, anyCosted: false, snd: 0, sndNetCovered: 0, sndUnits: 0, anySnd: false, cm1: 0, cm1NetCovered: 0, cm1Units: 0, cm1Spend: 0, anyCm1: false });
  const gm = t.anyCosted ? t.netCovered - t.cogs : null;
  const cm1 = t.anyCm1 ? t.cm1 : null;
  const cm2 = cm1 != null ? cm1 - t.spend : null;
  return plausibleRatios({
    units: t.units, asp: t.units > 0 ? t.gross / t.units : 0, gross: t.gross, excRev: t.excRev, net: t.net, returnRev: t.totalReturnRev, returnPct: t.gross > 0 ? t.totalReturnRev / t.gross * 100 : 0,
    cogs: t.anyCosted ? t.cogs : null, cogsUnits: t.anyCosted ? t.cogsUnits : null, cogsPct: t.netCovered > MIN_REV ? t.cogs / t.netCovered * 100 : null, gm, gmPct: t.netCovered > MIN_REV && gm != null ? gm / t.netCovered * 100 : null,
    snd: t.anySnd ? t.snd : null, sndUnits: t.anySnd ? t.sndUnits : null, sndNetCovered: t.anySnd ? t.sndNetCovered : null, sndPct: t.sndNetCovered > MIN_REV ? t.snd / t.sndNetCovered * 100 : null, cm1, cm1Units: t.anyCm1 ? t.cm1Units : null, cm1Pct: cm1 != null && t.cm1NetCovered > MIN_REV ? cm1 / t.cm1NetCovered * 100 : null,
    spend: t.spend, spendPct: t.net > MIN_REV ? t.spend / t.net * 100 : null, roas: t.spend > 0 ? t.excRev / t.spend : null, beRoas: cm1 > 0 ? t.excRev / cm1 : null, cm2, cm2Pct: cm2 != null && t.cm1NetCovered > MIN_REV ? cm2 / t.cm1NetCovered * 100 : null,
  });
}

// Cost metrics in ₹ per unit (23 Dec 2026, live: "Cogs of slippers" answered only "COGS 37.5%"). Never a % alone:
//   COGS per unit  = COGS ÷ net units of the costed rows (units kept after returns — the units the P&L costs)
//   SnD / ad spend / returns per unit = ₹ ÷ units sold; per order = ₹ ÷ orders (channel level only: product rows have no orders)
const per = (a, b) => (a != null && Number.isFinite(a) && b > 0 ? a / b : null);
export function withPerUnit(v) {
  if (!v) return v;
  v.cogsPerUnit = per(v.cogs, v.cogsUnits);
  // S&D per unit over the units of rows that carry S&D (30 Dec 2026: blended across channels, CRED / Firstcry / Myntra have no S&D
  // on the P&L page — their units are left out, never counted as ₹0 S&D)
  v.sndPerUnit = per(v.snd, v.sndUnits ?? v.units);
  v.cm1PerUnit = per(v.cm1, v.cm1Units ?? v.units);
  v.cm2PerUnit = per(v.cm2, v.cm1Units ?? v.units);
  v.spendPerUnit = per(v.spend, v.units);
  v.returnPerUnit = per(v.returnRev, v.units);
  if (v.orders > 0) { v.sndPerOrder = per(v.snd, v.orders); v.spendPerOrder = per(v.spend, v.orders); }
  return v;
}

// A channel tab's KPIs (the P&L page's own kpiSummary) in the same shape.
export function channelValues(s) {
  if (!s) return null;
  const costed = (s.fvRows || []).filter(r => r.anyCosted);
  return withPerUnit({ ...baseChannel(s), cogsUnits: costed.length ? costed.reduce((a, r) => a + (r.netUnits || 0), 0) : null });
}
function baseChannel(s) {
  const k = s.kpi || {};
  // gross ex GST is not in the channel summary: the page's ROAS × ad spend gives it back (ROAS = gross ex GST ÷ ad spend)
  const roas = k.roas ?? s.roas ?? null;
  const excRev = s.cm1ExcRev ?? k.cm1ExcRev ?? (roas != null && s.spend > 0 ? roas * s.spend : null);
  return plausibleRatios({
    units: s.units, orders: s.orders, asp: s.units > 0 ? s.gross / s.units : null, gross: s.gross, excRev, net: s.net, returnRev: s.returnRev, returnPct: s.returnRev != null && s.gross ? s.returnRev / s.gross * 100 : null,
    cogs: s.cogs, cogsPct: k.cogsPct ?? s.cogsPct, gm: s.gm, gmPct: k.gmPct ?? s.gmPct, snd: s.snd, sndPct: k.sndPct ?? s.sndPct, cm1: s.cm1, cm1Pct: k.cm1Pct ?? s.cm1Pct,
    spend: s.spend, spendPct: k.spendPct ?? s.spendPct, roas, beRoas: excRev != null && s.cm1 > 0 ? excRev / s.cm1 : null, cm2: s.cm2, cm2Pct: k.cm2Pct ?? s.cm2Pct,
  });
}

// ── formatting ──
// No value → "—" (22 Dec 2026 canary: "Breakeven ROAS n/a" in a card). Card lines without a value are left out (has()).
const NA = '—';
const rs = (n, per = false) => (n == null || !Number.isFinite(n) ? NA : formatRupees(n, { perUnit: per }));
const pc = n => (n == null || !Number.isFinite(n) ? NA : `${n.toFixed(1)}%`);
const xx = n => (n == null || !Number.isFinite(n) ? NA : `${n.toFixed(2)}x`);
const ct = n => (n == null || !Number.isFinite(n) ? NA : indianInt(n));
const has = (v, k) => v?.[k] != null && Number.isFinite(v[k]);
// [key, label, formatter, kind]  kind: money | pct | x | count (the change column: % change, or pp for percentages)
export const LINES = [
  ['units', 'Units', ct, 'count'], ['orders', 'Orders', ct, 'count'], ['asp', 'ASP', n => rs(n, true), 'money'], ['gross', 'Gross revenue', rs, 'money'], ['net', 'Net revenue', rs, 'money'],
  ['returnRev', 'Returns (₹)', rs, 'money'], ['returnPerUnit', 'Returns per unit sold', n => rs(n, true), 'money'], ['returnPct', 'Returns %', pc, 'pct'],
  ['cogs', 'COGS', rs, 'money'], ['cogsPerUnit', 'COGS per unit', n => rs(n, true), 'money'], ['cogsPct', 'COGS %', pc, 'pct'], ['gmPct', 'GM %', pc, 'pct'],
  ['snd', 'SnD', rs, 'money'], ['sndPerUnit', 'SnD per unit', n => rs(n, true), 'money'], ['sndPerOrder', 'SnD per order', n => rs(n, true), 'money'], ['sndPct', 'SnD %', pc, 'pct'],
  ['cm1', 'CM1', rs, 'money'], ['cm1PerUnit', 'CM1 per unit', n => rs(n, true), 'money'], ['cm1Pct', 'CM1 %', pc, 'pct'], ['spend', 'Ad spend', rs, 'money'], ['spendPerUnit', 'Ad spend per unit', n => rs(n, true), 'money'], ['spendPerOrder', 'Ad spend per order', n => rs(n, true), 'money'], ['spendPct', 'Ad spend %', pc, 'pct'],
  ['roas', 'ROAS', xx, 'x'], ['beRoas', 'Breakeven ROAS', xx, 'x'],
  ['cm2', 'CM2', rs, 'money'], ['cm2PerUnit', 'CM2 per unit', n => rs(n, true), 'money'], ['cm2Pct', 'CM2 %', pc, 'pct'],
];
// Lines shown only when their metric is asked (the drawer table stays as the page shows it otherwise).
const ASKED_ONLY = new Set(['returnRev', 'returnPerUnit', 'cogs', 'cogsPerUnit', 'snd', 'sndPerUnit', 'sndPerOrder', 'spendPerUnit', 'spendPerOrder', 'spendPct', 'cm1PerUnit', 'cm2PerUnit']);
export const shownLine = (k, keys) => !ASKED_ONLY.has(k) || keys.includes(k);
// Cost metrics: the ₹ amount leads, then ₹ per unit (and per order for a channel), then the % (of net revenue; returns: of gross).
const COST_HEAD = { cogs: ['cogsPerUnit', null, 'cogsPct', 'net revenue'], snd: ['sndPerUnit', 'sndPerOrder', 'sndPct', 'net revenue'], spend: ['spendPerUnit', 'spendPerOrder', 'spendPct', 'net revenue'], returnRev: ['returnPerUnit', null, 'returnPct', 'gross revenue'] };
export function costHead(main, v) {
  const c = COST_HEAD[main];
  if (!c || !has(v, main)) return null;
  const [pu, po, pct, of] = c;
  const parts = [];
  if (has(v, pu)) parts.push(`${rs(v[pu], true).replace(/\/unit$/, '')}${main === 'cogs' ? ' per net unit' : ' per unit'}`);
  if (po && has(v, po)) parts.push(`${rs(v[po], true).replace(/\/unit$/, '')} per order`);
  return { bold: `${LINE[main][1]} ${rs(v[main])}`, rest: [parts.length ? `(${parts.join(', ')})` : null, has(v, pct) ? `${pc(v[pct])} of ${of}` : null].filter(Boolean) };
}
const LINE = Object.fromEntries(LINES.map(l => [l[0], l]));
// registry metric id → the card line(s) that answer it (the first one is the headline value)
export const METRIC_LINES = {
  roas: ['roas', 'beRoas'], breakeven_roas: ['beRoas', 'roas'], ad_spend: ['spend', 'spendPerUnit', 'spendPerOrder', 'spendPct', 'roas'], cm2: ['cm2Pct', 'cm2'], cm1: ['cm1Pct', 'cm1'], gross_margin: ['gmPct'],
  cogs: ['cogs', 'cogsPerUnit', 'cogsPct'], snd: ['snd', 'sndPerUnit', 'sndPerOrder', 'sndPct'], returns_pct: ['returnRev', 'returnPerUnit', 'returnPct'], net_revenue: ['net'], gross_revenue: ['gross'], gross_revenue_ex_gst: ['gross'], units: ['units'], asp: ['asp'], orders: ['orders'], pnl: ['net', 'cm2Pct'],
};
const fmtLine = (key, v) => LINE[key][2](v?.[key]);

function change(key, cur, prev) {
  const a = cur?.[key], b = prev?.[key];
  if (a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b)) return NA;
  const kind = LINE[key][3];
  // pp from the values as shown (9.8% vs 8.0% reads ▲ 1.8 pp, never the unrounded 1.9)
  if (kind === 'pct') { const d = Math.round(a * 10) / 10 - Math.round(b * 10) / 10; return `${d >= 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(1)} pp`; }
  if (!b) return NA;
  const p = (a - b) / Math.abs(b) * 100;
  return `${p >= 0 ? '▲' : '▼'} ${Math.abs(p).toFixed(1)}%`;
}

const whoOf = (entity, channel) => [entity?.level === 'category' ? `${entity.name} (category)` : entity?.name, CHANNEL_LABEL[channel] || channel].filter(Boolean).join(' · ');
const SOURCE = (channel, entity) => `P&L → ${CHANNEL_LABEL[channel] || channel} → ${entity ? (entity.level === 'category' ? 'Financial View, category rows (Total-row formula)' : 'Financial View (product drawer)') : 'channel KPIs'}`;
const asOfLine = asOf => (asOf ? ` · data as of ${istTime(asOf)}` : '');
const headValue = (key, v) => `${LINE[key][1]} ${fmtLine(key, v)}`;

// The asked metric first (bold), the related ones next, then the full drawer table.
export function productCard({ values, entity, channel, start, end, metrics = [], asOf, notes = [] }) {
  const keys = [...new Set(metrics.flatMap(m => METRIC_LINES[m] || []))];
  const main = keys.find(k => has(values, k)) || 'net';
  const cost = costHead(main, values);
  const extra = keys.slice(1, 3).filter(k => k !== main && has(values, k)).map(k => headValue(k, values));
  const head = cost ? `**${cost.bold}** ${cost.rest.join(' · ')} · ${whoOf(entity, channel)} · ${periodName(start, end)}.`
    : `**${headValue(main, values)}** · ${whoOf(entity, channel)} · ${periodName(start, end)}${extra.length ? ` — ${extra.join(', ')}` : ''}.`;
  const show = LINES.filter(([k]) => has(values, k) && !(entity && k === 'orders') && shownLine(k, keys));
  const body = show.map(([k, label]) => `| ${keys.includes(k) ? `**${label}**` : label} | ${keys.includes(k) ? `**${fmtLine(k, values)}**` : fmtLine(k, values)} |`);
  const text = [head, ...attentionLines([{ values, where: CHANNEL_LABEL[channel] || channel }], metrics), ...notes.filter(Boolean), ...[unitsLine(metrics)].filter(Boolean), '', '| Metric | Value |', '| --- | ---: |', ...body, '',
    `${values.cogsEstimated ? 'COGS is partly estimated from ASP for this product (no cost entry). ' : ''}ROAS = gross ex GST ÷ ad spend; breakeven ROAS = gross ex GST ÷ CM1 (CM2 turns negative below it); % columns are of net revenue.`,
    '', `Source: ${SOURCE(channel, entity)}${asOfLine(asOf)}.`].join('\n');
  return { text, tableKeys: ['Value'], facts: show.map(([k, label]) => `${label}\t${fmtLine(k, values)}`) };
}

// One comparison line on a single-period card (item C13, 24 Dec 2026): the asked metric (CM2 % for a whole P&L) previous →
// current with its change and a plain good / bad word, then net revenue's change. "vs 1–23 Nov 2026: CM2 % 8.4% → 7.8%
// (▼ 0.6 pp, worse) · net revenue ▲ 10.2% (better)". Cost lines compare their % of net revenue; ad spend / ASP get no word.
const LOWER_BETTER = new Set(['returnPct', 'cogsPct', 'sndPct', 'spendPct', 'beRoas', 'cogsPerUnit', 'sndPerUnit', 'sndPerOrder', 'returnPerUnit', 'spendPerUnit']);
const NO_WORD = new Set(['spend', 'spendPerUnit', 'spendPerOrder', 'asp']);
export function compareLine({ cur, prev, metrics = [], start, end }) {
  if (!cur || !prev) return null;
  const keys = [...new Set(metrics.flatMap(m => METRIC_LINES[m] || []))].map(k => (COST_HEAD[k] ? COST_HEAD[k][2] : k));
  const whole = !keys.length || (metrics.length === 1 && metrics[0] === 'pnl');
  const both = k => has(cur, k) && has(prev, k);
  const main = (!whole && keys.find(both)) || ['cm2Pct', 'cm1Pct', 'net'].find(both);
  if (!main) return null;
  const second = main !== 'net' && both('net') ? 'net' : null;
  const part = k => {
    const c = change(k, cur, prev);
    if (c === NA) return null;
    const flat = /\s0\.0(?:\s|%|$)/.test(c);
    const word = flat || NO_WORD.has(k) ? '' : (c.startsWith('▲') !== LOWER_BETTER.has(k) ? 'better' : 'worse');
    return k === main ? `${LINE[k][1]} ${fmtLine(k, prev)} → ${fmtLine(k, cur)} (${c}${word ? `, ${word}` : ''})` : `${LINE[k][1].toLowerCase()} ${c}${word ? ` (${word})` : ''}`;
  };
  const parts = [part(main), second && part(second)].filter(Boolean);
  return parts.length ? `vs ${periodName(start, end)}: ${parts.join(' · ')}` : null;
}

// Two like-for-like periods: Metric | current | previous | Change (₹ / counts / x: % change; percentages: pp).
export function compareCard({ cur, prev, entity, channel, current, previous, metrics = [], asOf, prevAsOf, projection = null, notes = [] }) {
  const keys = [...new Set(metrics.flatMap(m => METRIC_LINES[m] || []))];
  const cl = periodName(current.start, current.end), pl = periodName(previous.start, previous.end);
  const show = LINES.filter(([k]) => (has(cur, k) || has(prev, k)) && !(entity && k === 'orders') && shownLine(k, keys));
  // headline: the asked metric; for a whole P&L, the CM2 % change plus net revenue (the most important two)
  const main = keys.length && !(metrics.length === 1 && metrics[0] === 'pnl') ? keys[0] : (cur.cm2Pct != null ? 'cm2Pct' : 'cm1Pct');
  const second = main === 'net' ? (cur.cm2Pct != null ? 'cm2Pct' : null) : 'net';
  // a cost metric: ₹ first, then ₹ per unit and the % (each with both periods), never the % alone
  const cc = COST_HEAD[main];
  const costMore = cc ? [cc[0], cc[2]].filter(k => has(cur, k) || has(prev, k)).map(k => `${LINE[k][1].replace(/ %$/, ' % of ' + cc[3])} ${fmtLine(k, cur)} vs ${fmtLine(k, prev)}, ${change(k, cur, prev)}`) : [];
  const head = cc ? `**${LINE[main][1]} ${fmtLine(main, cur)}** (${cl}) vs ${fmtLine(main, prev)} (${pl}), ${change(main, cur, prev)} · ${costMore.join(' · ')}${costMore.length ? ' · ' : ''}${whoOf(entity, channel)}.`
    : `**${LINE[main][1]} ${fmtLine(main, cur)}** (${cl}) vs ${fmtLine(main, prev)} (${pl}), ${change(main, cur, prev)} · ${whoOf(entity, channel)}${second ? ` · ${LINE[second][1].toLowerCase()} ${fmtLine(second, cur)}, ${change(second, cur, prev)}` : ''}.`;
  const sameDays = current.days && previous.days ? current.days === previous.days : true;
  const rows = show.map(([k, label]) => `| ${keys.includes(k) ? `**${label}**` : label} | ${fmtLine(k, cur)} | ${fmtLine(k, prev)} | ${change(k, cur, prev)} |`);
  const lines = [head, ...notes.filter(Boolean), '', `| Metric | ${cl} | ${pl} | Change |`, '| --- | ---: | ---: | ---: |', ...rows, ''];
  lines.push(sameDays ? `Like for like: the same ${current.days || ''} complete days of each month.`.replace('  ', ' ') : 'The two periods have different lengths.');
  if (projection) lines.push(projection);
  lines.push('', `Source: ${SOURCE(channel, entity)}${asOf ? ` · ${cl} data as of ${istTime(asOf)}` : ''}${prevAsOf && prevAsOf !== asOf ? `, ${pl} as of ${istTime(prevAsOf)}` : ''}.`);
  return { text: lines.join('\n'), tableKeys: [{ key: cl, show: [cl, 'Change'] }], facts: rows };
}

// Several products match the words ("posture corrector"): one row each, the asked metric first; a Total row with the page's
// Total-row formula over exactly these rows (never a channel or company total).
export function familyTable({ summary, entity, channel, start, end, metrics = [], asOf }) {
  const rows = rowsFor(summary, entity);
  if (!rows.length) return null;
  const list = rows.map(r => ({ name: r.sc, v: valuesOf([r]) })).sort((a, b) => (b.v.gross || 0) - (a.v.gross || 0));
  const tot = valuesOf(rows);
  const keys = [...new Set([...metrics.flatMap(m => METRIC_LINES[m] || []), 'gross', 'roas', 'cm2Pct'])].filter(k => has(tot, k)).slice(0, 4);
  const main = keys[0];
  // the asked metric for the whole family (the page's Total-row formula over these rows: ROAS = Σ gross ex GST ÷ Σ ad spend)
  const how = { roas: 'Σ gross ex GST ÷ Σ ad spend', beRoas: 'Σ gross ex GST ÷ Σ CM1', cm2Pct: 'Σ CM2 ÷ Σ net revenue', cm1Pct: 'Σ CM1 ÷ Σ net revenue' }[main];
  const cost = costHead(main, tot);
  const head = cost ? `**${cost.bold}** ${cost.rest.join(' · ')} · ${list.length} products matching "${entity.text || entity.name}" · ${CHANNEL_LABEL[channel] || channel} · ${periodName(start, end)}.`
    : `**${headValue(main, tot)}** · ${list.length} products matching "${entity.text || entity.name}" · ${CHANNEL_LABEL[channel] || channel} · ${periodName(start, end)}${how ? ` (${how})` : ''}.`;
  // every product the words match is accounted for (23 Dec 2026: "slippers" listed 2 products, Inventory shows 4 incl. combos)
  const listed = new Set(list.map(r => r.name.toLowerCase()));
  const absent = (entity.names || []).filter(n => !listed.has(String(n).toLowerCase()));
  const absentLine = absent.length ? `Also matching "${entity.text || entity.name}" but not in this table (no ${CHANNEL_LABEL[channel] || channel} sales, so no P&L row, in ${periodName(start, end)}): ${absent.slice(0, 8).join(', ')}${absent.length > 8 ? ` and ${absent.length - 8} more` : ''}.` : null;
  const t = [`| Product | ${keys.map(k => LINE[k][1]).join(' | ')} |`, `| --- |${keys.map(() => ' ---: |').join('')}`, ...list.slice(0, 10).map(r => `| ${r.name} | ${keys.map(k => fmtLine(k, r.v)).join(' | ')} |`), `| **Total** | ${keys.map(k => `**${fmtLine(k, tot)}**`).join(' | ')} |`];
  const covers = (entity.names || []).length >= 2 && (entity.names || []).length <= 4 ? [`Covers: ${entity.names.join(', ')}`] : [];
  return { text: [head, ...covers, '', ...t, '', ...(absentLine ? [absentLine] : []), 'Ask for one product by name for its full P&L card.', '', `Source: ${SOURCE(channel, entity)}${asOfLine(asOf)}.`].join('\n'), tableKeys: [main ? LINE[main][1] : null] };
}

// Month by month (a "last 3 months" follow-up): Month | asked metric(s) | gross | CM2 %.
// "last N months" (25 Dec 2026, one rule everywhere): the N COMPLETE months; the current month to date is shown as a separate,
// labelled row after them only when it has data (mtd = { start, end, values } | null), never counted in the headline.
export function monthsTable({ months, entity, channel, metrics = [], mtd = null }) {
  const ok = months.filter(m => m.values);
  const keys = [...new Set([...metrics.flatMap(m => METRIC_LINES[m] || []), 'gross', 'cm2Pct'])].filter(k => ok.some(m => has(m.values, k))).slice(0, 4);
  if (!ok.length) return null;
  const main = keys[0];
  const withMain = ok.filter(m => m.values[main] != null && Number.isFinite(m.values[main]));
  const first = withMain[0] || ok[0], last = withMain.at(-1) || ok.at(-1);
  const cc = COST_HEAD[main];
  const costMore = cc ? [cc[0], cc[2]].filter(k => keys.includes(k)).map(k => `${LINE[k][1]} ${fmtLine(k, last.values)} vs ${fmtLine(k, first.values)}`) : [];
  const head = `**${LINE[main][1]} ${fmtLine(main, last.values)}** in ${periodName(last.start, last.end)} vs ${fmtLine(main, first.values)} in ${periodName(first.start, first.end)}${costMore.length ? ` · ${costMore.join(' · ')}` : ''} · ${whoOf(entity, channel)}.`;
  const t = [`| Month | ${keys.map(k => LINE[k][1]).join(' | ')} |`, `| --- |${keys.map(() => ' ---: |').join('')}`, ...months.map(m => `| ${periodName(m.start, m.end)} | ${keys.map(k => (m.values ? fmtLine(k, m.values) : NA)).join(' | ')} |`)];
  const showMtd = mtd?.values && keys.some(k => has(mtd.values, k));
  if (showMtd) t.push(`| ${periodName(mtd.start, mtd.end)} (month to date) | ${keys.map(k => fmtLine(k, mtd.values)).join(' | ')} |`);
  const mtdNote = showMtd ? [`The last ${months.length} complete months; ${periodName(mtd.start, mtd.end)} is month to date, shown separately.`] : [];
  return { text: [head, '', ...t, '', ...mtdNote, `Source: ${SOURCE(channel, entity)}.`].join('\n'), tableKeys: [LINE[main][1]] };
}

// "Dec full-month projection at the current run-rate": MTD × days in month ÷ days elapsed (net revenue only; labelled).
export function projectionLine(cur, current) {
  if (!cur?.net || !current?.start) return null;
  const s = new Date(`${current.start}T00:00:00Z`), e = new Date(`${current.end}T00:00:00Z`);
  const dim = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + 1, 0)).getUTCDate();
  const elapsed = Math.round((e - s) / 864e5) + 1;
  if (s.getUTCDate() !== 1 || elapsed >= dim) return null;
  return `${MON[s.getUTCMonth()]} full-month projection at the current run-rate: net revenue ${formatRupees(cur.net / elapsed * dim)} (${elapsed} of ${dim} days; a straight-line estimate, not a dashboard figure).`;
}

// The pnl tool's product lines (agent path): one tab-separated table the model copies (every value from the drawer row).
export function productToolLines(summary, entity, label) {
  const rows = rowsFor(summary, entity);
  if (!rows.length) return [`product ${JSON.stringify(entity.name)}: NOT FOUND in this P&L tab for this period (no sales). Say so; never use another file's number.`];
  const v = valuesOf(rows);
  return ['', `${entity.level === 'category' ? 'category' : 'product'} P&L (the Financial View row = the product drawer${rows.length > 1 ? `; ${rows.length} products, the page's Total-row formula` : ''}): ${label}`, 'metric\tvalue',
    ...LINES.filter(([k]) => k !== 'orders' && v[k] !== undefined).map(([k, l]) => `${l}\t${fmtLine(k, v)}`)];
}

// "Full D2C P&L for last month" (22 Dec 2026 canary: the lane's metric card lost the waterfall and the COGS note). Headline
// "Net Revenue · CM1 · CM2" (answer rule 17), the waterfall from gross revenue to CM2, the key ratios, the COGS basis.
export function fullPnlCard({ values: v, entity, channel, start, end, asOf, cogsNote = null, notes = [] }) {
  const p = n => (has(v, 'net') && v.net && n != null && Number.isFinite(n) ? `${(n / v.net * 100).toFixed(1)}%` : NA);
  const withPct = (k, pk) => `${rs(v[k])}${has(v, pk) ? ` (${pc(v[pk])})` : ''}`;
  const head = `**Net Revenue ${rs(v.net)} · CM1 ${withPct('cm1', 'cm1Pct')} · CM2 ${withPct('cm2', 'cm2Pct')}** · ${whoOf(entity, channel)} · ${periodName(start, end)}.`;
  const gst = has(v, 'gross') && has(v, 'returnRev') && has(v, 'net') ? v.gross - v.returnRev - v.net : null;
  const rows = [
    ['Gross revenue (incl. GST)', v.gross, NA], ['Returns, RTO & cancellations (−)', v.returnRev, has(v, 'returnPct') ? `${pc(v.returnPct)} of gross` : NA],
    ['GST (−)', gst != null && gst > 0 ? gst : null, NA], ['**Net revenue**', v.net, '100%'],
    ['COGS (−)', v.cogs, has(v, 'cogsPct') ? pc(v.cogsPct) : p(v.cogs)], ['Gross margin', v.gm, has(v, 'gmPct') ? pc(v.gmPct) : p(v.gm)],
    ['SnD (−)', v.snd, has(v, 'sndPct') ? pc(v.sndPct) : p(v.snd)], ['**CM1**', v.cm1, has(v, 'cm1Pct') ? pc(v.cm1Pct) : p(v.cm1)],
    ['Marketing / ad spend (−)', v.spend, has(v, 'spendPct') ? pc(v.spendPct) : p(v.spend)], ['**CM2**', v.cm2, has(v, 'cm2Pct') ? pc(v.cm2Pct) : p(v.cm2)],
  ].filter(([, n]) => n != null && Number.isFinite(n));
  const ratios = [has(v, 'roas') && `ROAS ${xx(v.roas)}`, has(v, 'beRoas') && `breakeven ROAS ${xx(v.beRoas)}`, has(v, 'units') && `${ct(v.units)} units`,
    has(v, 'orders') && !entity && `${ct(v.orders)} orders`, has(v, 'asp') && `ASP ${rs(v.asp, true)}`].filter(Boolean);
  const perUnit = [has(v, 'cogsPerUnit') && `COGS ${rs(v.cogsPerUnit, true)}`, has(v, 'sndPerUnit') && `SnD ${rs(v.sndPerUnit, true)}`, has(v, 'spendPerUnit') && `ad spend ${rs(v.spendPerUnit, true)}`].filter(Boolean);
  const text = [head, ...notes.filter(Boolean), '', '**Waterfall: gross revenue to CM2**', '', '| Line | Amount | % of net revenue |', '| --- | ---: | ---: |',
    ...rows.map(([l, n, q]) => `| ${l} | ${l.startsWith('**') ? `**${rs(n)}**` : rs(n)} | ${q} |`), '',
    ratios.length ? `${ratios.join(' · ')}.` : '', perUnit.length ? `Per unit: ${perUnit.join(' · ')} (COGS per net unit kept after returns; SnD and ad spend per unit sold).` : '', `COGS basis: ${cogsNote ? String(cogsNote).replace(/\.$/, '') : 'per-SKU cost as on the P&L page (month basis not available right now)'}.`,
    'ROAS = gross ex GST ÷ ad spend; breakeven ROAS = gross ex GST ÷ CM1; % of net revenue unless marked.', '',
    `Source: ${SOURCE(channel, entity)}${asOfLine(asOf)}.`].filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');
  return { text, tableKeys: ['Amount'] };
}

// A product the channel tab lists under another name (words of the asked name, in order, inside one row's name), else
// null; and the channel's rows that share words with it, for the "no row" message.
const sig = name => tokens(name).filter(w => w.length > 2);
export function altRows(summary, entity) {
  if (!entity || entity.level !== 'product' || entity.several) return { rows: [], alias: null, related: [] };
  const rows = summary?.fvRows || [];
  const cat = new Set(tokens(entity.category || ''));
  const want = sig(entity.name).filter(w => !cat.has(w));
  if (!want.length) return { rows: [], alias: null, related: [] };
  const phrase = ` ${want.join(' ')} `;
  const inOrder = rows.filter(r => ` ${tokens(r.sc).join(' ')} `.includes(phrase));
  if (inOrder.length === 1) return { rows: inOrder, alias: inOrder[0].sc, related: [] };
  const related = rows.map(r => ({ r, n: sig(r.sc).filter(w => want.includes(w)).length })).filter(x => x.n >= 2)
    .sort((a, b) => b.n - a.n || b.r.gross - a.r.gross).slice(0, 3).map(x => x.r);
  return { rows: [], alias: null, related };
}

// ── Attention line (30 Dec 2026): a cost above 35% of net revenue for a product / channel is called out, with what it does to CM2.
// "⚠️ S&D eats 45.7% of net revenue on D2C (Oct 2026) — loss-making there (CM2 −8.2%)". Shown only when CM2 is known and under
// ATTENTION_CM2 (a big cost with a healthy CM2 is not a warning); 0–10 % = "thin margin left". At most 2 lines, the asked cost first.
export const ATTENTION_PCT = 35;
export const ATTENTION_CM2 = 10;
export const WA_PNL_MAX = 900;   // the whole WhatsApp message; WA_RESERVE is left for the "details" hint and the link toWhatsApp adds
const WA_RESERVE = 140;
const ATT_COSTS = [['snd', 'sndPct', 'S&D'], ['spend', 'spendPct', 'Ad spend'], ['cogs', 'cogsPct', 'COGS']];
const ATT_METRIC = { snd: 'snd', ad_spend: 'spend', cogs: 'cogs' };
// items: [{ values, where: 'D2C' | null, when: 'Oct 2026' | null, lead: true (shown first) }]; the asked cost first, at most `max` lines
export function attentionLines(items, metrics = [], max = 2) {
  const asked = metrics.map(m => ATT_METRIC[m]).filter(Boolean);
  const costs = [...ATT_COSTS].sort((a, b) => (asked.includes(b[0]) ? 1 : 0) - (asked.includes(a[0]) ? 1 : 0));
  const out = [];
  for (const [amt, pk, label] of costs) {
    for (const it of [...items].sort((a, b) => (b.lead ? 1 : 0) - (a.lead ? 1 : 0) || (b.values?.[pk] ?? 0) - (a.values?.[pk] ?? 0))) {
      const v = it.values;
      if (!v || !has(v, pk) || v[pk] <= ATTENTION_PCT || !has(v, amt) || !(v.net > 0)) continue;
      const on = it.where ? ` ${it.lead ? '' : 'on '}${it.where}` : '';
      const cm2 = has(v, 'cm2Pct') ? v.cm2Pct : has(v, 'cm2') && v.net ? v.cm2 / v.net * 100 : null;
      if (cm2 == null || cm2 >= ATTENTION_CM2) continue;
      const sign = n => pc(n).replace(/^-/, '−');
      const tail = cm2 < 0 ? ` — loss-making there (CM2 ${sign(cm2)})` : ` — thin margin left (CM2 ${sign(cm2)})`;
      out.push(`⚠️ **${label} eats ${pc(v[pk])} of net revenue${on}**${it.when ? ` (${it.when.replace(/ \((.+)\)$/, ', $1')})` : ''}${tail}.`);
      if (out.length >= max) return out;
    }
  }
  return out;
}

// Which units a per-unit figure divides by (30 Dec 2026), one line on S&D / COGS answers (and any per-unit P&L answer):
// SnD / ad spend / CM1 / CM2 per unit ÷ the P&L's units sold (the Units column); COGS per unit ÷ net units (the P&L page's
// netUnits: units sold minus cancelled, RTO and returned units; an exchanged unit stays with the customer and counts as kept).
const UNIT_WORD = { snd: 'SnD', ad_spend: 'ad spend', cm1: 'CM1', cm2: 'CM2' };
export function unitsLine(metrics = [], perUnit = false, short = false) {
  if (!metrics.includes('snd') && !metrics.includes('cogs') && !perUnit) return null;
  const pnl = metrics.filter(m => UNIT_WORD[m]).map(m => UNIT_WORD[m]);
  const parts = [];
  if (pnl.length) parts.push(short ? `${pnl.join(' / ')} ÷ P&L units sold (before cancels / returns)` : `${pnl.join(' / ')} per unit = ÷ units sold on the P&L (every unit ordered in the period, before cancellations and returns)`);
  if (metrics.includes('cogs')) parts.push(short ? 'COGS ÷ net units (after cancels, RTO, returns)' : 'COGS per unit = ÷ net units (units sold minus cancelled, RTO and returned units; exchanges count as kept)');
  return parts.length ? `Units: ${parts.join('; ')}.` : null;
}

// Several channels' KPI values summed into one (a blended channel-level answer): ₹ and counts add up; % and per unit are
// recomputed from the sums (each % over the net revenue of the channels that carry that line).
export function sumValues(list) {
  const vs = list.filter(Boolean);
  if (!vs.length) return null;
  const add = (k, only) => { const xs = vs.filter(v => has(v, k) && (!only || has(v, only))); return xs.length ? xs.reduce((a, v) => a + v[k], 0) : null; };
  const netOf = k => add('net', k);
  const t = { units: add('units'), orders: add('orders'), gross: add('gross'), excRev: add('excRev'), net: add('net'), returnRev: add('returnRev'), cogs: add('cogs'), cogsUnits: add('cogsUnits'), gm: add('gm'), snd: add('snd'), cm1: add('cm1'), spend: add('spend'), cm2: add('cm2') };
  t.sndUnits = vs.filter(v => has(v, 'snd')).reduce((a, v) => a + (v.sndUnits ?? v.units ?? 0), 0) || null;
  t.cm1Units = vs.filter(v => has(v, 'cm1')).reduce((a, v) => a + (v.cm1Units ?? v.units ?? 0), 0) || null;
  const pct = (k, n) => (t[k] != null && n > MIN_REV ? t[k] / n * 100 : null);
  Object.assign(t, {
    asp: t.units > 0 ? t.gross / t.units : null, returnPct: t.gross > 0 && t.returnRev != null ? t.returnRev / t.gross * 100 : null,
    cogsPct: pct('cogs', netOf('cogs')), gmPct: pct('gm', netOf('gm')), sndPct: pct('snd', netOf('snd')), cm1Pct: pct('cm1', netOf('cm1')), spendPct: pct('spend', t.net), cm2Pct: pct('cm2', netOf('cm2')),
    roas: t.spend > 0 && t.excRev != null ? t.excRev / t.spend : null, beRoas: t.cm1 > 0 && t.excRev != null ? t.excRev / t.cm1 : null,
  });
  return withPerUnit(t);
}

// The line keys a blended / months table shows for the asked metrics: per unit first when asked "per unit" (or for a cost), then ₹, then %.
const PER_UNIT_KEY = { snd: 'sndPerUnit', cogs: 'cogsPerUnit', ad_spend: 'spendPerUnit', cm1: 'cm1PerUnit', cm2: 'cm2PerUnit', returns_pct: 'returnPerUnit' };
export function blendKeys(metrics = [], perUnit = false) {
  const keys = [];
  for (const m of metrics) {
    const lines = METRIC_LINES[m] || [];
    const pu = PER_UNIT_KEY[m];
    if (pu && (perUnit || COST_HEAD[lines[0]])) keys.push(pu);
    for (const k of lines) if (!keys.includes(k) && !/PerOrder$/.test(k) && (k !== 'roas' || m === 'roas')) keys.push(k);
  }
  return [...new Set(keys)].slice(0, 4);
}
const chg = (k, a, b) => change(k, a, b);
// "SnD per unit ₹459 · SnD ₹4.6 L · SnD % 41.0%": the given lines of one value set, for a one-line mention
export const valueLine = (v, keys) => keys.filter(k => has(v, k)).map(k => `${LINE[k][1]} ${fmtLine(k, v)}`).join(' · ');
const wordOf = (k, c) => (c === NA || /\s0\.0(?:\s|%|$)/.test(c) || NO_WORD.has(k) ? '' : (c.startsWith('▲') !== LOWER_BETTER.has(k) ? 'better' : 'worse'));

// One answer for a product / category / company across all channels ("blended": Σ ÷ Σ, i.e. weighted by units) and / or
// across several months (each month, then the combined period, with the change). Every number is from the P&L page's rows.
//   months: [{ start, end, byChannel: [{ channel, values }], values }]   (values = the blended or single-channel value)
//   combined: { start, end, byChannel, values } | null (null for one month)
//   channel: null when blended, else the one channel
// mtd: { start, end, values } — "last N months" shows this month to date as its own labelled row, never in the combined figure
export function blendedAnswer({ entity, metrics = [], perUnit = false, channel = null, months, combined = null, compare = false, mtd = null, notes = [], excluded = [], asOf = null }) {
  const keys = blendKeys(metrics, perUnit);
  const main = keys[0];
  if (!main || !months?.length) return null;
  // a comparison (two periods): the later one leads, both rows shown with the change, no combined figure
  const whole = combined || (compare ? months[months.length - 1] : months[0]);
  if (!whole.values || !has(whole.values, main)) return null;
  const period = monthsName(whole.start, whole.end, !!whole.toDate || !!months[months.length - 1]?.toDate);
  const multi = months.length > 1;
  const joined = multi && !compare;
  const blended = !channel;
  const who = entity ? (entity.level === 'category' ? `${entity.name} (category)` : entity.several ? `${(entity.names || []).length} products matching "${entity.text || entity.name}"` : entity.name) : 'all products';
  const scope = blended ? 'all channels, weighted by units' : (CHANNEL_LABEL[channel] || channel);
  const lbl = LINE[main][1];
  const headParts = [`**${blended ? 'Blended ' : ''}${lbl} ${fmtLine(main, whole.values)}**`, who, scope, `${period}${joined ? ' combined' : ''}`];
  const lines = [headParts.join(' · ') + '.'];
  // the change across the months, first → last, for the asked value and its % of net revenue
  if (multi) {
    const a = months[0], b = months[months.length - 1];
    const parts = [];
    for (const k of [main, keys.find(k => /Pct$/.test(k) && k !== main)].filter(Boolean)) {
      if (!has(a.values, k) || !has(b.values, k)) continue;
      const c = chg(k, b.values, a.values), w = wordOf(k, c);
      parts.push(`${LINE[k][1]} ${periodName(a.start, a.end)} ${fmtLine(k, a.values)} → ${periodName(b.start, b.end)} ${fmtLine(k, b.values)} (${c}${w ? `, ${w}` : ''})`);
    }
    if (parts.length) lines.push(parts.join(' · ') + '.');
  }
  const att = attentionLines([
    ...(blended ? [{ values: whole.values, where: 'across all channels', when: multi ? period : null, lead: true }] : []),
    ...(whole.byChannel || []).map(c => ({ values: c.values, where: CHANNEL_LABEL[c.channel] || c.channel, when: multi ? period : null })),
  ], metrics, 2);
  const units = unitsLine(metrics, perUnit);
  lines.push(...att, ...notes.filter(Boolean), ...(units ? [units] : []));
  const headLines = lines.slice();
  const cols = ['units', ...keys.filter(k => k !== 'units')].slice(0, 5);
  if (multi) {
    lines.push('', `| Month | ${cols.map(k => LINE[k][1]).join(' | ')} |`, `| --- |${cols.map(() => ' ---: |').join('')}`);
    for (const m of months) lines.push(`| ${periodName(m.start, m.end)}${m.toDate ? ' (to date)' : ''} | ${cols.map(k => (m.values ? fmtLine(k, m.values) : NA)).join(' | ')} |`);
    if (joined) lines.push(`| **${period} combined** | ${cols.map(k => `**${fmtLine(k, whole.values)}**`).join(' | ')} |`);
    if (mtd?.values && cols.some(k => k !== 'units' && has(mtd.values, k))) lines.push(`| ${periodName(mtd.start, mtd.end)} (month to date) | ${cols.map(k => fmtLine(k, mtd.values)).join(' | ')} |`, '', `The last ${months.length} complete months; ${periodName(mtd.start, mtd.end)} is month to date, shown separately (not in the combined figure).`);
  }
  const rows = blended && whole.byChannel?.length ? [...whole.byChannel].sort((a, b) => (b.values?.units || 0) - (a.values?.units || 0)) : [];
  if (rows.length) {
    lines.push('', `**By channel${multi ? ` (${period}${joined ? ' combined' : ''})` : ''}**`, '', `| Channel | ${cols.map(k => LINE[k][1]).join(' | ')} |`, `| --- |${cols.map(() => ' ---: |').join('')}`);
    for (const c of rows) lines.push(`| ${CHANNEL_LABEL[c.channel] || c.channel} | ${cols.map(k => fmtLine(k, c.values)).join(' | ')} |`);
    lines.push(`| **Blended** | ${cols.map(k => `**${fmtLine(k, whole.values)}**`).join(' | ')} |`);
    const noCost = { sndPerUnit: 'snd', snd: 'snd', sndPct: 'snd', cogsPerUnit: 'cogs', cogs: 'cogs', cogsPct: 'cogs', cm1PerUnit: 'cm1', cm2PerUnit: 'cm1' }[main];
    const without = noCost ? rows.filter(c => c.values && !has(c.values, noCost) && (c.values.units || 0) > 0) : [];
    lines.push('', `Blended = all channels combined: total ÷ total (so each channel counts by its units)${without.length ? `; ${without.map(c => CHANNEL_LABEL[c.channel] || c.channel).join(', ')} ${without.length === 1 ? 'has' : 'have'} no ${LINE[noCost][1]} on the P&L page, so ${without.length === 1 ? 'its' : 'their'} ${indianInt(without.reduce((a, c) => a + (c.values.units || 0), 0))} units are left out of the per-unit and % figures` : ''}.`);
  }
  if (excluded.length) lines.push(...excluded);
  const source = `Source: P&L → ${blended ? 'every channel tab' : (CHANNEL_LABEL[channel] || channel)} → ${entity ? (entity.level === 'category' ? 'Financial View, category rows' : 'Financial View (product drawer)') : 'channel KPIs'}${asOfLine(asOf)}.`;
  lines.push('', source);
  const tidy = a => a.filter((l, i, x) => !(l === '' && x[i - 1] === '')).join('\n');
  // WhatsApp short form (≤ WA_PNL_MAX): headline, month change, top 2 warnings, units line, the top 3 channels (blended) or the
  // months (one channel), source. The full answer stays for "details" (lib/whatsapp.js sends waText and adds the hint).
  const shown = rows.length ? rows.filter(c => has(c.values, main)).map(c => ({ name: CHANNEL_LABEL[c.channel] || c.channel, v: c.values }))
    : multi ? months.filter(m => m.values && has(m.values, main)).map(m => ({ name: periodName(m.start, m.end) + (m.toDate ? ' (to date)' : ''), v: m.values })) : [];
  const rowLine = r => `• ${r.name}: ${cols.filter(k => k !== 'units' && has(r.v, k)).slice(0, 2).map(k => `${LINE[k][1]} ${fmtLine(k, r.v)}`).join(' · ')} (${fmtLine('units', r.v)} units)`;
  const waBuild = (nAtt, withUnits, nRows) => {
    const head = headLines.filter(l => !att.includes(l)).map(l => (l === units ? (withUnits ? unitsLine(metrics, perUnit, true) : null) : l)).filter(x => x != null);
    const top = shown.slice(0, nRows);
    const more = shown.length - top.length;
    return tidy([...head.slice(0, 1 + (multi ? 1 : 0)), ...att.slice(0, nAtt), ...head.slice(1 + (multi ? 1 : 0)),
      ...(top.length ? ['', rows.length ? '*Top channels*' : '*By month*', ...top.map(rowLine)] : []),
      ...(more > 0 ? [`${more} more ${rows.length ? 'channels' : 'months'} in the details.`] : []), '', source]);
  };
  let waText = waBuild(2, true, 3);
  for (const [a, u, n] of [[2, false, 3], [2, false, 2], [1, false, 2], [1, false, 1]]) if (waText.length > WA_PNL_MAX - WA_RESERVE) waText = waBuild(a, u, n);
  return { text: tidy(lines), waText, tableKeys: [lbl] };
}
