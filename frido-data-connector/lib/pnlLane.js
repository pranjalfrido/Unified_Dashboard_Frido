// The P&L lane (22 Dec 2026, fixes 3 + 5): a product / category / channel P&L question is answered in code from the P&L
// page's own numbers (lib/pnlProduct.js), with no model call — the same numbers as the product drawer / channel KPIs. Warm
// cache → ~1–2 s; a range that is not warm → one live page run. Anything it does not cover (a "why", a metric outside the
// P&L row, an overall P&L, 4+ months) returns null and the agent answers, with the parsed question and the same sources.
//
//   names()                                   product / category names for lib/intent.js (P&L cache + SKU master cache)
//   wantsLane(intent, question)               → null | { kind: 'product' | 'family' | 'category' | 'channel' | 'months', … }
//   pnlLaneAnswer(intent, question, deps)     → null | { text, tableKeys, meta }
//   pnlComparePrerun(intent, question, deps)  → null | { text } (the compare table for the agent's "why" answers)
// deps: { getSummary(tab, start, end) → { summary, asOf, source }, access(tab) → { ok, text } , status(label) → done(), cogsNote(start, end) → the COGS basis sentence (optional) }
import { PNL_ROW_METRICS, PNL_CHANNELS } from './metricRegistry.js';
import { TABS } from './pnlTool.js';
import { rowsFor, valuesOf, channelValues, productCard, compareCard, familyTable, monthsTable, projectionLine, periodName, fullPnlCard, altRows, compareLine } from './pnlProduct.js';
import { previousPeriod } from './dateRange.js';
import { cachedPnlNames } from './pnlCache.js';
import { cachedCatalogProducts } from './productMatch.js';
import { CHANNEL_LABEL, LIST_Q } from './intent.js';
import { istDates } from './dates.js';
import { normalizeText } from './normalize.js';
import { formatRupees } from './format.js';
import { needsPnlData } from './permGate.js';

export function names() {
  const seen = new Map();
  for (const p of [...cachedPnlNames(), ...cachedCatalogProducts()]) if (p.sub && !seen.has(p.sub.toLowerCase())) seen.set(p.sub.toLowerCase(), p);
  const products = [...seen.values()];
  return products.length ? { products, categories: [...new Set(products.map(p => p.category).filter(Boolean))] } : null;
}

// Questions the lane leaves to the agent: reasons, advice, plans, forecasts, lists across products, anything with a filter.
const AGENT_WORDS = /\b(?:why|how come|explain|reason|because|cause|driver|drivers|suggest|recommend|should|plan|improve|fix|action|forecast|predict|what if|scenario|simulate|top \d+|bottom \d+|best|worst|which products?|rank|ranking|list|by product|product[- ]wise|by category|category[- ]wise|by sku|sku[- ]wise|by day|daily|weekly|trend(?!s? of)|insights?|analy[sz]e|analysis|summary of|commentary|excluding|except|only (?:cod|prepaid))\b/i;
// channel ad spend joined 23 Dec 2026: ₹ + per unit + per order + % of net revenue are now built in code (the card's cost
// headline), not left to the agent's wording (rule 2j). The number = the P&L channel tab's ad spend (the Ads page's spend as
// the P&L charges it to that channel). Platform questions ("Meta ad spend", "total ad spend") have no P&L channel and stay on the Ads page.
const CHANNEL_PNL = new Set(['pnl', 'cm1', 'cm2', 'cogs', 'gross_margin', 'snd', 'ad_spend']);

export function wantsLane(intent, question) {
  // Hinglish too ("November mein CM2 kyu gira?" is a why): the normalised words are checked as well (25 Dec 2026)
  if (!intent || AGENT_WORDS.test(String(question || '')) || AGENT_WORDS.test(normalizeText(String(question || '')))) return null;
  // a list / ranking ("Which D2C products have negative CM2") → the product list path, never one card (canary 22 Dec)
  if (intent.list || LIST_Q.test(String(question || ''))) return null;
  // a sub-channel (MyFrido, Mobility, Amazon SC / VC, quick commerce): the P&L tabs here are whole channels
  if (intent.subChannel) return null;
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
  // ROAS of a marketplace channel = its P&L tab (25 Dec 2026, question bank: "Amazon ROAS last month" went to the agent);
  // D2C ROAS stays the Ads page's number (the fast lane)
  if (!lvl && intent.channel && PNL_CHANNELS.includes(intent.channel) && metrics.some(m => CHANNEL_PNL.has(m) || (m === 'roas' && intent.channel !== 'd2c'))) return { kind: months ? 'months' : 'channel', channel: intent.channel, metrics, months, pt, adsOnly: metrics.every(m => m === 'ad_spend' || m === 'roas') };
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
  // ad spend alone without P&L access: the agent answers from the Ads page (which has its own access rule), not a refusal
  // a Sales metric (gross, net, units, orders, ASP, returns) without P&L access: the agent answers from the Sales page (permission audit 26 Dec 2026)
  if (!acc.ok) return want.adsOnly || !needsPnlData(question, intent) ? null : { denied: true, text: acc.text || acc.message };
  const notes = [];
  let period = intent.period;
  if (!period) {   // no period named: month to date, as the P&L page opens
    const d = istDates();
    period = { kind: 'mtd', start: d.month_start, end: d.yesterday, label: 'this month' };
    if (period.start > period.end) return null;
    notes.push(`No period named: showing this month (${periodName(period.start, period.end)}). Ask "last month" or a month for another period.`);
  }
  if (want.adsOnly && want.kind !== 'months' && !intent.entity) notes.push(`Ad spend here = what the P&L charges to ${CHANNEL_LABEL[want.channel]} (the Ads page's spend mapped to this channel); per unit = ÷ units sold, per order = ÷ orders, % = of net revenue. By platform (Meta, Google, Amazon Ads …): ask "ad spend by platform".`);
  if (want.defaulted) notes.push(`Channel not named: showing ${CHANNEL_LABEL[want.channel]}. Ask "Amazon?" (or any channel) for another one.`);
  const done = deps.status?.(intent.comparison ? 'Comparing the two P&L periods' : 'Reading the P&L');
  try {
    const entity = intent.entity && ['product', 'category'].includes(intent.entity.level) ? intent.entity : null;
    const aliases = [];
    const valuesFor = (summary, ent) => {
      if (!ent) return channelValues(summary);
      const rows = rowsFor(summary, ent);
      if (rows.length) return valuesOf(rows);
      const alt = altRows(summary, ent);   // listed under another name on this tab
      if (alt.alias) { if (!aliases.includes(alt.alias)) aliases.push(alt.alias); return valuesOf(alt.rows); }
      return null;
    };
    const aliasNote = () => aliases.map(a => `${CHANNEL_LABEL[want.channel]} lists this product as "${a}".`);
    const missing = async (period) => noRow(entity, want.channel, period, notes, altRows((await deps.getSummary(tab, period.start, period.end)).summary, entity).related);
    if (want.kind === 'months') {
      const ranges = monthRanges(period);
      const months = [];
      // a month the page code cannot read as the page shows it (older data shape, lib/pnlHeadless.js misreadCheck) is shown as
      // "—" with one line saying so; the other months stay (23 Dec 2026)
      for (const r of ranges) {
        try { const g = await deps.getSummary(tab, r.start, r.end); months.push({ ...r, values: valuesFor(g.summary, entity) }); }
        catch (e) { if (e?.code !== 'PNL_MISREAD') throw e; months.push({ ...r, values: null }); notes.push(`${periodName(r.start, r.end)}: can't be read from the data as the P&L page shows it (older data), so it is left blank.`); }
      }
      // "last N months" = N complete months; this month to date as a separate row only when it has data (within the budget)
      let mtd = null;
      const d = deps.dates || istDates();
      if (period.kind === 'last_n_months' && d.yesterday >= d.month_start) {
        const g = await Promise.race([deps.getSummary(tab, d.month_start, d.yesterday).catch(() => null), new Promise(r => setTimeout(() => r(null), deps.prevBudgetMs ?? 2500))]);
        const v = g ? valuesFor(g.summary, entity) : null;
        if (v && (Number(v.gross) > 0 || Number(v.units) > 0 || Number(v.net) > 0)) mtd = { start: d.month_start, end: d.yesterday, values: v };
      }
      const t = monthsTable({ months, entity, channel: want.channel, metrics: want.metrics, mtd });
      return t ? { ...t, text: notes.length ? t.text.replace('\n\n', `\n${notes.join('\n')}\n\n`) : t.text, meta: { kind: 'pnl_months', tab, n: months.length } } : null;
    }
    if (intent.comparison) {
      const { current, previous } = intent.comparison;
      const [a, b] = await Promise.all([deps.getSummary(tab, current.start, current.end), deps.getSummary(tab, previous.start, previous.end)]);
      const cur = valuesFor(a.summary, entity), prev = valuesFor(b.summary, entity);
      if (!cur || !prev) return missing(!cur ? current : previous);
      const projection = intent.metrics.includes('pnl') || intent.metrics.includes('net_revenue') ? projectionLine(cur, current) : null;
      const c = compareCard({ cur, prev, entity, channel: want.channel, current: { ...current, days: intent.comparison.days }, previous: { ...previous, days: intent.comparison.previousDays }, metrics: want.metrics, asOf: a.asOf, prevAsOf: b.asOf, projection, notes: [...aliasNote(), ...notes] });
      return { ...c, meta: { kind: `pnl_compare_${entity ? entity.level : 'channel'}`, tab, sources: `${a.source}+${b.source}` } };
    }
    const g = await deps.getSummary(tab, period.start, period.end);
    if (want.kind === 'family') {
      const f = familyTable({ summary: g.summary, entity, channel: want.channel, start: period.start, end: period.end, metrics: want.metrics, asOf: g.asOf });
      return f ? { ...f, meta: { kind: 'pnl_family', tab, source: g.source } } : noRow(entity, want.channel, period, notes);
    }
    const values = valuesFor(g.summary, entity);
    if (!values) return missing(period);
    // item C13: one comparison line vs the same days of the previous period, only when that period is ready within the budget
    const withCompare = async card => {
      try {
        const pp = previousPeriod({ ...period, kind: period.kind || 'range' });
        const pg = await Promise.race([deps.getSummary(tab, pp.start, pp.end), new Promise(r => setTimeout(() => r(null), deps.prevBudgetMs ?? 2500))]);
        const pv = pg ? valuesFor(pg.summary, entity) : null;
        const line = pv ? compareLine({ cur: values, prev: pv, metrics: want.metrics, start: pp.start, end: pp.end }) : null;
        if (!line) return card;
        const L = card.text.split('\n');
        L.splice(1, 0, line);
        return { ...card, text: L.join('\n'), compared: { start: pp.start, end: pp.end } };
      } catch { return card; }
    };
    // a whole P&L ("Full D2C P&L for last month", "posture corrector pro P&L"): the waterfall card with the COGS basis
    if (want.metrics.includes('pnl')) {
      let cogsNote = null;
      try { cogsNote = deps.cogsNote ? await deps.cogsNote(period.start, period.end) : null; } catch { cogsNote = null; }
      const f = await withCompare(fullPnlCard({ values, entity, channel: want.channel, start: period.start, end: period.end, asOf: g.asOf, cogsNote, notes: [...aliasNote(), ...notes] }));
      return { ...f, meta: { kind: `pnl_full_${entity ? entity.level : 'channel'}`, tab, source: g.source } };
    }
    const card = await withCompare(productCard({ values, entity, channel: want.channel, start: period.start, end: period.end, metrics: want.metrics, asOf: g.asOf, notes: [...aliasNote(), ...notes] }));
    return { ...card, meta: { kind: `pnl_${entity ? entity.level : 'channel'}`, tab, source: g.source } };
  } finally { done?.(); }
}

// Checked against the tab's own rows: no row under the asked name, none containing its words in order (another name on
// this tab). Related rows of the tab are listed so a differently named product is visible (canary 22 Dec, Amazon PCP).
function noRow(entity, channel, period, notes, related = []) {
  const who = entity ? (entity.level === 'category' ? `the ${entity.name} category` : entity.name) : CHANNEL_LABEL[channel];
  const ch = CHANNEL_LABEL[channel];
  const rel = related.length ? [`Related ${ch} rows in ${periodName(period.start, period.end)}: ${related.map(r => `${r.sc} (${formatRupees(r.gross)} gross)`).join(' · ')}. Ask for one of them by name for its P&L.`] : [];
  return { text: [`**No ${ch} P&L row for ${who} in ${periodName(period.start, period.end)}** — the P&L page's ${ch} tab shows no sales mapped to it in that period (no row under this name or another name containing it), so there are no numbers for it.`, ...rel, ...notes, '', `Source: P&L → ${ch} → Financial View.`].join('\n'), tableKeys: [], meta: { kind: 'pnl_no_row' } };
}

// For a "why did D2C CM2 fall vs last month" the agent answers, with the like-for-like compare table already computed.
export async function pnlComparePrerun(intent, question, deps) {
  if (!intent?.comparison || intent.subChannel) return null;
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
