// The P&L lane (22 Dec 2026, fixes 3 + 5): a product / category / channel P&L question is answered in code from the P&L
// page's own numbers (lib/pnlProduct.js), with no model call — the same numbers as the product drawer / channel KPIs. Warm
// cache → ~1–2 s; a range that is not warm → one live page run. Anything it does not cover (a "why", a metric outside the
// P&L row, an overall P&L, 4+ months) returns null and the agent answers, with the parsed question and the same sources.
//
//   names()                                   product / category names for lib/intent.js (P&L cache + SKU master cache)
//   wantsLane(intent, question)               → null | { kind: 'product' | 'family' | 'category' | 'channel' | 'months', … }
//   pnlLaneAnswer(intent, question, deps)     → null | { text, tableKeys, meta }
//   pnlComparePrerun(intent, question, deps)  → null | { text } (the compare table for the agent's "why" answers)
// deps: { getSummary(tab, start, end) → { summary, asOf, source }, access(tab) → { ok, text } , status(label) → done() }
import { PNL_ROW_METRICS, PNL_CHANNELS } from './metricRegistry.js';
import { TABS } from './pnlTool.js';
import { rowsFor, valuesOf, channelValues, productCard, compareCard, familyTable, monthsTable, projectionLine, periodName } from './pnlProduct.js';
import { cachedPnlNames } from './pnlCache.js';
import { cachedCatalogProducts } from './productMatch.js';
import { CHANNEL_LABEL } from './intent.js';
import { istDates } from './dates.js';

export function names() {
  const seen = new Map();
  for (const p of [...cachedPnlNames(), ...cachedCatalogProducts()]) if (p.sub && !seen.has(p.sub.toLowerCase())) seen.set(p.sub.toLowerCase(), p);
  const products = [...seen.values()];
  return products.length ? { products, categories: [...new Set(products.map(p => p.category).filter(Boolean))] } : null;
}

// Questions the lane leaves to the agent: reasons, advice, plans, forecasts, lists across products, anything with a filter.
const AGENT_WORDS = /\b(?:why|how come|explain|reason|because|cause|driver|drivers|suggest|recommend|should|plan|improve|fix|action|forecast|predict|what if|scenario|simulate|top \d+|bottom \d+|best|worst|which products?|rank|ranking|list|by product|product[- ]wise|by category|category[- ]wise|by sku|sku[- ]wise|by day|daily|weekly|trend(?!s? of)|insights?|analy[sz]e|analysis|summary of|commentary|excluding|except|only (?:cod|prepaid))\b/i;
const CHANNEL_PNL = new Set(['pnl', 'cm1', 'cm2', 'cogs', 'gross_margin', 'snd']);

export function wantsLane(intent, question) {
  if (!intent || AGENT_WORDS.test(String(question || ''))) return null;
  if (intent.breakdown && intent.breakdown !== 'month') return null;
  const metrics = intent.metrics.length ? intent.metrics : (intent.entity && ['product', 'category'].includes(intent.entity.level) && intent.followUp ? ['pnl'] : []);
  if (!metrics.length || !metrics.every(m => PNL_ROW_METRICS.includes(m))) return null;
  if (intent.channels?.length > 1) return null;
  const pt = intent.periodType;
  if (intent.period?.empty) return null;
  const months = intent.period?.kind === 'last_n_months' ? intent.period.months : 0;
  if (months > 3) return null;
  const lvl = intent.entity?.level;
  if (lvl === 'product' || lvl === 'category') {
    // product sales volume with no channel named = all channels (the Sales page's sub-category table, lib/productMetric.js)
    if (!intent.channel && metrics.every(m => ['gross_revenue', 'gross_revenue_ex_gst', 'units', 'orders'].includes(m))) return null;
    const channel = intent.channel || 'd2c';
    if (!PNL_CHANNELS.includes(channel)) return null;
    const several = lvl === 'product' && intent.entity.several;
    if (several && intent.entity.names.length >= 10) return null;   // true ambiguity: the agent asks which product
    return { kind: months ? 'months' : several ? 'family' : lvl, channel, defaulted: !intent.channel, metrics, months, pt };
  }
  if (!lvl && intent.channel && PNL_CHANNELS.includes(intent.channel) && metrics.some(m => CHANNEL_PNL.has(m))) return { kind: months ? 'months' : 'channel', channel: intent.channel, metrics, months, pt };
  return null;
}

const iso = d => d.toISOString().slice(0, 10);
function monthRanges(period) {
  const out = [];
  const s = new Date(`${period.start}T00:00:00Z`), e = new Date(`${period.end}T00:00:00Z`);
  for (let d = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), 1)); d <= e; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) {
    const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
    out.push({ start: iso(d), end: iso(end > e ? e : end) });
  }
  return out;
}

export async function pnlLaneAnswer(intent, question, deps) {
  const want = wantsLane(intent, question);
  if (!want) return null;
  const tab = TABS[want.channel];
  if (!tab) return null;
  const acc = deps.access(tab);
  if (!acc.ok) return { denied: true, text: acc.text || acc.message };
  const notes = [];
  let period = intent.period;
  if (!period) {   // no period named: month to date, as the P&L page opens
    const d = istDates();
    period = { kind: 'mtd', start: d.month_start, end: d.yesterday, label: 'this month' };
    if (period.start > period.end) return null;
    notes.push(`No period named: showing this month (${periodName(period.start, period.end)}). Ask "last month" or a month for another period.`);
  }
  if (want.defaulted) notes.push(`Channel not named: showing ${CHANNEL_LABEL[want.channel]}. Ask "Amazon?" (or any channel) for another one.`);
  const done = deps.status?.(intent.comparison ? 'Comparing the two P&L periods' : 'Reading the P&L');
  try {
    const entity = intent.entity && ['product', 'category'].includes(intent.entity.level) ? intent.entity : null;
    const valuesFor = (summary, ent) => (ent ? valuesOf(rowsFor(summary, ent)) : channelValues(summary));
    if (want.kind === 'months') {
      const ranges = monthRanges(period);
      const months = [];
      for (const r of ranges) { const g = await deps.getSummary(tab, r.start, r.end); months.push({ ...r, values: valuesFor(g.summary, entity) }); }
      const t = monthsTable({ months, entity, channel: want.channel, metrics: want.metrics });
      return t ? { ...t, text: notes.length ? t.text.replace('\n\n', `\n${notes.join('\n')}\n\n`) : t.text, meta: { kind: 'pnl_months', tab, n: months.length } } : null;
    }
    if (intent.comparison) {
      const { current, previous } = intent.comparison;
      const [a, b] = await Promise.all([deps.getSummary(tab, current.start, current.end), deps.getSummary(tab, previous.start, previous.end)]);
      const cur = valuesFor(a.summary, entity), prev = valuesFor(b.summary, entity);
      if (!cur || !prev) return noRow(entity, want.channel, !cur ? current : previous, notes);
      const projection = intent.metrics.includes('pnl') || intent.metrics.includes('net_revenue') ? projectionLine(cur, current) : null;
      const c = compareCard({ cur, prev, entity, channel: want.channel, current: { ...current, days: intent.comparison.days }, previous: { ...previous, days: intent.comparison.previousDays }, metrics: want.metrics, asOf: a.asOf, prevAsOf: b.asOf, projection, notes });
      return { ...c, meta: { kind: `pnl_compare_${entity ? entity.level : 'channel'}`, tab, sources: `${a.source}+${b.source}` } };
    }
    const g = await deps.getSummary(tab, period.start, period.end);
    if (want.kind === 'family') {
      const f = familyTable({ summary: g.summary, entity, channel: want.channel, start: period.start, end: period.end, metrics: want.metrics, asOf: g.asOf });
      return f ? { ...f, meta: { kind: 'pnl_family', tab, source: g.source } } : noRow(entity, want.channel, period, notes);
    }
    const values = valuesFor(g.summary, entity);
    if (!values) return noRow(entity, want.channel, period, notes);
    const card = productCard({ values, entity, channel: want.channel, start: period.start, end: period.end, metrics: want.metrics, asOf: g.asOf, notes });
    return { ...card, meta: { kind: `pnl_${entity ? entity.level : 'channel'}`, tab, source: g.source } };
  } finally { done?.(); }
}

function noRow(entity, channel, period, notes) {
  const who = entity ? (entity.level === 'category' ? `the ${entity.name} category` : entity.name) : CHANNEL_LABEL[channel];
  return { text: [`**No ${CHANNEL_LABEL[channel]} P&L row for ${who} in ${periodName(period.start, period.end)}** — it had no ${CHANNEL_LABEL[channel]} sales in that period, so the P&L page shows no numbers for it.`, ...notes, '', `Source: P&L → ${CHANNEL_LABEL[channel]} → Financial View.`].join('\n'), tableKeys: [], meta: { kind: 'pnl_no_row' } };
}

// For a "why did D2C CM2 fall vs last month" the agent answers, with the like-for-like compare table already computed.
export async function pnlComparePrerun(intent, question, deps) {
  if (!intent?.comparison) return null;
  const metrics = intent.metrics.filter(m => PNL_ROW_METRICS.includes(m));
  if (!metrics.length) return null;
  const channel = intent.channel || (intent.entity && ['product', 'category'].includes(intent.entity.level) ? 'd2c' : null);
  const tab = channel && TABS[channel];
  if (!tab || !PNL_CHANNELS.includes(channel) || !deps.access(tab).ok) return null;
  if (!intent.entity && !metrics.some(m => CHANNEL_PNL.has(m))) return null;
  const entity = intent.entity && ['product', 'category'].includes(intent.entity.level) && !intent.entity.several ? intent.entity : null;
  const { current, previous } = intent.comparison;
  const [a, b] = await Promise.all([deps.getSummary(tab, current.start, current.end), deps.getSummary(tab, previous.start, previous.end)]);
  const f = (s) => (entity ? valuesOf(rowsFor(s, entity)) : channelValues(s));
  const cur = f(a.summary), prev = f(b.summary);
  if (!cur || !prev) return null;
  const c = compareCard({ cur, prev, entity, channel, current: { ...current, days: intent.comparison.days }, previous: { ...previous, days: intent.comparison.previousDays }, metrics, asOf: a.asOf, prevAsOf: b.asOf });
  return { text: c.text };
}
