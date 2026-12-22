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

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// "Nov 2026" for a whole month, "1–21 Dec 2026" for part of one, else "1 Nov – 15 Dec 2026"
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
// One product row: the drawer's values as they are. Several rows (a category): the page's Total-row formula.
export function valuesOf(rows) {
  if (!rows?.length) return null;
  if (rows.length === 1) {
    const r = rows[0];
    return { units: r.units, asp: r.asp, gross: r.gross, excRev: r.excRev, net: r.net, returnPct: r.returnPct, cogs: r.anyCosted ? r.cogs : null, cogsPct: r.cogsPct, gm: r.gm, gmPct: r.gmPct, snd: r.anySnd ? r.snd : null, sndPct: r.sndPct, cm1: r.cm1, cm1Pct: r.cm1Pct, spend: r.spend, roas: r.roas, beRoas: r.cm1 > 0 ? r.excRev / r.cm1 : null, cm2: r.cm2, cm2Pct: r.cm2Pct, cogsEstimated: !!r.cogsEstimated };
  }
  const t = rows.reduce((s, r) => ({
    gross: s.gross + r.gross, excRev: s.excRev + r.excRev, net: s.net + r.net, units: s.units + r.units, totalReturnRev: s.totalReturnRev + r.totalReturnRev, spend: s.spend + (r.spend || 0),
    cogs: s.cogs + (r.anyCosted ? r.cogs : 0), netCovered: s.netCovered + (r.anyCosted ? r.netCovered : 0), anyCosted: s.anyCosted || r.anyCosted,
    snd: s.snd + (r.anySnd ? r.snd : 0), sndNetCovered: s.sndNetCovered + (r.anySnd ? r.sndNetCovered : 0), anySnd: s.anySnd || r.anySnd,
    cm1: s.cm1 + (r.cm1Covered ? r.cm1 : 0), cm1NetCovered: s.cm1NetCovered + (r.cm1Covered ? r.netCovered : 0), anyCm1: s.anyCm1 || r.cm1Covered,
  }), { gross: 0, excRev: 0, net: 0, units: 0, totalReturnRev: 0, spend: 0, cogs: 0, netCovered: 0, anyCosted: false, snd: 0, sndNetCovered: 0, anySnd: false, cm1: 0, cm1NetCovered: 0, anyCm1: false });
  const gm = t.anyCosted ? t.netCovered - t.cogs : null;
  const cm1 = t.anyCm1 ? t.cm1 : null;
  const cm2 = cm1 != null ? cm1 - t.spend : null;
  return {
    units: t.units, asp: t.units > 0 ? t.gross / t.units : 0, gross: t.gross, excRev: t.excRev, net: t.net, returnPct: t.gross > 0 ? t.totalReturnRev / t.gross * 100 : 0,
    cogs: t.anyCosted ? t.cogs : null, cogsPct: t.netCovered > MIN_REV ? t.cogs / t.netCovered * 100 : null, gm, gmPct: t.netCovered > MIN_REV && gm != null ? gm / t.netCovered * 100 : null,
    snd: t.anySnd ? t.snd : null, sndPct: t.sndNetCovered > MIN_REV ? t.snd / t.sndNetCovered * 100 : null, cm1, cm1Pct: cm1 != null && t.cm1NetCovered > MIN_REV ? cm1 / t.cm1NetCovered * 100 : null,
    spend: t.spend, roas: t.spend > 0 ? t.excRev / t.spend : null, beRoas: cm1 > 0 ? t.excRev / cm1 : null, cm2, cm2Pct: cm2 != null && t.cm1NetCovered > MIN_REV ? cm2 / t.cm1NetCovered * 100 : null,
  };
}

// A channel tab's KPIs (the P&L page's own kpiSummary) in the same shape.
export function channelValues(s) {
  if (!s) return null;
  const k = s.kpi || {};
  const excRev = s.cm1ExcRev ?? k.cm1ExcRev ?? null;
  return {
    units: s.units, orders: s.orders, asp: s.units > 0 ? s.gross / s.units : null, gross: s.gross, net: s.net, returnPct: s.returnRev != null && s.gross ? s.returnRev / s.gross * 100 : null,
    cogs: s.cogs, cogsPct: k.cogsPct ?? s.cogsPct, gm: s.gm, gmPct: k.gmPct ?? s.gmPct, snd: s.snd, sndPct: k.sndPct ?? s.sndPct, cm1: s.cm1, cm1Pct: k.cm1Pct ?? s.cm1Pct,
    spend: s.spend, spendPct: k.spendPct ?? s.spendPct, roas: k.roas ?? s.roas ?? null, beRoas: excRev != null && s.cm1 > 0 ? excRev / s.cm1 : null, cm2: s.cm2, cm2Pct: k.cm2Pct ?? s.cm2Pct,
  };
}

// ── formatting ──
const rs = (n, per = false) => (n == null || !Number.isFinite(n) ? 'n/a' : formatRupees(n, { perUnit: per }));
const pc = n => (n == null || !Number.isFinite(n) ? 'n/a' : `${n.toFixed(1)}%`);
const xx = n => (n == null || !Number.isFinite(n) ? 'n/a' : `${n.toFixed(2)}x`);
const ct = n => (n == null || !Number.isFinite(n) ? 'n/a' : indianInt(n));
// [key, label, formatter, kind]  kind: money | pct | x | count (the change column: % change, or pp for percentages)
export const LINES = [
  ['units', 'Units', ct, 'count'], ['orders', 'Orders', ct, 'count'], ['asp', 'ASP', n => rs(n, true), 'money'], ['gross', 'Gross revenue', rs, 'money'], ['net', 'Net revenue', rs, 'money'],
  ['returnPct', 'Returns %', pc, 'pct'], ['cogsPct', 'COGS %', pc, 'pct'], ['gmPct', 'GM %', pc, 'pct'], ['sndPct', 'SnD %', pc, 'pct'],
  ['cm1', 'CM1', rs, 'money'], ['cm1Pct', 'CM1 %', pc, 'pct'], ['spend', 'Ad spend', rs, 'money'], ['roas', 'ROAS', xx, 'x'], ['beRoas', 'Breakeven ROAS', xx, 'x'],
  ['cm2', 'CM2', rs, 'money'], ['cm2Pct', 'CM2 %', pc, 'pct'],
];
const LINE = Object.fromEntries(LINES.map(l => [l[0], l]));
// registry metric id → the card line(s) that answer it (the first one is the headline value)
export const METRIC_LINES = {
  roas: ['roas', 'beRoas'], breakeven_roas: ['beRoas', 'roas'], ad_spend: ['spend', 'roas'], cm2: ['cm2Pct', 'cm2'], cm1: ['cm1Pct', 'cm1'], gross_margin: ['gmPct'],
  cogs: ['cogsPct'], snd: ['sndPct'], returns_pct: ['returnPct'], net_revenue: ['net'], gross_revenue: ['gross'], gross_revenue_ex_gst: ['gross'], units: ['units'], asp: ['asp'], orders: ['orders'], pnl: ['net', 'cm2Pct'],
};
const fmtLine = (key, v) => LINE[key][2](v?.[key]);

function change(key, cur, prev) {
  const a = cur?.[key], b = prev?.[key];
  if (a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b)) return 'n/a';
  const kind = LINE[key][3];
  // pp from the values as shown (9.8% vs 8.0% reads ▲ 1.8 pp, never the unrounded 1.9)
  if (kind === 'pct') { const d = Math.round(a * 10) / 10 - Math.round(b * 10) / 10; return `${d >= 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(1)} pp`; }
  if (!b) return 'n/a';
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
  const main = keys[0] || 'net';
  const extra = keys.slice(1, 3).filter(k => k !== main).map(k => headValue(k, values));
  const head = `**${headValue(main, values)}** · ${whoOf(entity, channel)} · ${periodName(start, end)}${extra.length ? ` — ${extra.join(', ')}` : ''}.`;
  const show = LINES.filter(([k]) => values[k] !== undefined && !(entity && k === 'orders'));
  const body = show.map(([k, label]) => `| ${keys.includes(k) ? `**${label}**` : label} | ${keys.includes(k) ? `**${fmtLine(k, values)}**` : fmtLine(k, values)} |`);
  const text = [head, ...notes.filter(Boolean), '', '| Metric | Value |', '| --- | ---: |', ...body, '',
    `${values.cogsEstimated ? 'COGS is partly estimated from ASP for this product (no cost entry). ' : ''}ROAS = gross ex GST ÷ ad spend; breakeven ROAS = gross ex GST ÷ CM1 (CM2 turns negative below it); % columns are of net revenue.`,
    '', `Source: ${SOURCE(channel, entity)}${asOfLine(asOf)}.`].join('\n');
  return { text, tableKeys: ['Value'], facts: show.map(([k, label]) => `${label}\t${fmtLine(k, values)}`) };
}

// Two like-for-like periods: Metric | current | previous | Change (₹ / counts / x: % change; percentages: pp).
export function compareCard({ cur, prev, entity, channel, current, previous, metrics = [], asOf, prevAsOf, projection = null, notes = [] }) {
  const keys = [...new Set(metrics.flatMap(m => METRIC_LINES[m] || []))];
  const cl = periodName(current.start, current.end), pl = periodName(previous.start, previous.end);
  const show = LINES.filter(([k]) => cur[k] !== undefined && cur[k] !== null && !(entity && k === 'orders'));
  // headline: the asked metric; for a whole P&L, the CM2 % change plus net revenue (the most important two)
  const main = keys.length && !(metrics.length === 1 && metrics[0] === 'pnl') ? keys[0] : (cur.cm2Pct != null ? 'cm2Pct' : 'cm1Pct');
  const second = main === 'net' ? (cur.cm2Pct != null ? 'cm2Pct' : null) : 'net';
  const head = `**${LINE[main][1]} ${fmtLine(main, cur)}** (${cl}) vs ${fmtLine(main, prev)} (${pl}), ${change(main, cur, prev)} · ${whoOf(entity, channel)}${second ? ` · ${LINE[second][1].toLowerCase()} ${fmtLine(second, cur)}, ${change(second, cur, prev)}` : ''}.`;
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
  const keys = [...new Set([...metrics.flatMap(m => METRIC_LINES[m] || []), 'gross', 'roas', 'cm2Pct'])].slice(0, 4);
  const list = rows.map(r => ({ name: r.sc, v: valuesOf([r]) })).sort((a, b) => (b.v.gross || 0) - (a.v.gross || 0));
  const tot = valuesOf(rows);
  const main = keys[0];
  const head = `**${list[0].name}: ${headValue(main, list[0].v)}** · ${CHANNEL_LABEL[channel] || channel} · ${periodName(start, end)} — ${list.length} products match "${entity.text || entity.name}".`;
  const t = [`| Product | ${keys.map(k => LINE[k][1]).join(' | ')} |`, `| --- |${keys.map(() => ' ---: |').join('')}`, ...list.slice(0, 10).map(r => `| ${r.name} | ${keys.map(k => fmtLine(k, r.v)).join(' | ')} |`), `| **Total** | ${keys.map(k => `**${fmtLine(k, tot)}**`).join(' | ')} |`];
  return { text: [head, '', ...t, '', 'Ask for one product by name for its full P&L card.', '', `Source: ${SOURCE(channel, entity)}${asOfLine(asOf)}.`].join('\n'), tableKeys: [main ? LINE[main][1] : null] };
}

// Month by month (a "last 3 months" follow-up): Month | asked metric(s) | gross | CM2 %.
export function monthsTable({ months, entity, channel, metrics = [] }) {
  const keys = [...new Set([...metrics.flatMap(m => METRIC_LINES[m] || []), 'gross', 'cm2Pct'])].slice(0, 4);
  const ok = months.filter(m => m.values);
  if (!ok.length) return null;
  const main = keys[0];
  const has = ok.filter(m => m.values[main] != null && Number.isFinite(m.values[main]));
  const first = has[0] || ok[0], last = has.at(-1) || ok.at(-1);
  const head = `**${LINE[main][1]} ${fmtLine(main, last.values)}** in ${periodName(last.start, last.end)} vs ${fmtLine(main, first.values)} in ${periodName(first.start, first.end)} · ${whoOf(entity, channel)}.`;
  const t = [`| Month | ${keys.map(k => LINE[k][1]).join(' | ')} |`, `| --- |${keys.map(() => ' ---: |').join('')}`, ...months.map(m => `| ${periodName(m.start, m.end)} | ${keys.map(k => (m.values ? fmtLine(k, m.values) : 'n/a')).join(' | ')} |`)];
  return { text: [head, '', ...t, '', `Source: ${SOURCE(channel, entity)}.`].join('\n'), tableKeys: [LINE[main][1]] };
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
