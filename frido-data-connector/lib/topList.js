// Ranked product / category lists in code (item D17, 24 Dec 2026). "Top 10 D2C products by gross revenue last month" took
// 41.7 s on the agent and came back "sorted by CM1, not gross revenue" (canary 00160). It is a sort of the P&L page's own
// Financial View rows (summary.fvRows, lib/pnlProduct.js), so it is answered here from the warm P&L cache with no model call.
// Rules, for every metric and channel:
//   · the list is ranked by THE ASKED metric (top / best / highest = largest first; bottom / lowest / least = smallest first)
//   · the column shown is that metric; the headline names that metric and the together-total / share
//   · ratio metrics (ROAS, %s) leave out rows too small to rank (under ₹1 L net revenue) and say so
//   · no channel named: D2C, said in one line; sales-volume lists with no channel stay with the Sales page (agent)
// Loss / negative lists stay in lib/lossList.js (it runs first). Growth / movers / "vs" lists need two periods: agent.
import { TABS } from './pnlTool.js';
import { valuesOf, periodName } from './pnlProduct.js';
import { CHANNEL_LABEL } from './intent.js';
import { normalizeText } from './normalize.js';
import { PNL_CHANNELS } from './metricRegistry.js';
import { istDates, istTime } from './dates.js';
import { formatRupees, indianInt } from './format.js';
import { LOSS_RE } from './lossList.js';
import { needsPnlData } from './permGate.js';

const LIST_OF = /\b(?:products?|items?|sub-?categor(?:y|ies)|categor(?:y|ies))\b/i;
const OTHER_LIST = /\b(?:states?|cities|city|couriers?|channels?|campaigns?|vendors?|pincodes?|customers?|warehouses?|zones?|platforms?|skus?)\b/i;
const RANK = /\b(?:top|bottom|best|worst|highest|lowest|biggest|smallest|leading|most|least|rank(?:ed|ing)?|sorted by|order(?:ed)? by)\b/i;
const NOT_HERE = /\b(?:why|grew|grow(?:th|ing)?|fell|fall(?:ing)?|declin\w*|drop(?:ped)?|rose|rising|movers?|change[sd]?|vs\.?|versus|compared?|trend|stock|inventory|doi|oos|out of stock|returns? reasons?|sku[- ]?wise|by sku|skus)\b/i;
// metric words → field on the Financial View row (lib/pnlProduct.js valuesOf); first match wins, most specific first
export const TOP_METRICS = [
  ['cm2Pct', /\bcm\s?-?2\s*(?:%|percent|margin %)/i, 'CM2 %', 'pct'],
  ['cm1Pct', /\bcm\s?-?1\s*(?:%|percent|margin %)/i, 'CM1 %', 'pct'],
  ['gmPct', /\b(?:gross margin|gm)\s*(?:%|percent)/i, 'Gross margin %', 'pct'],
  ['cm2', /\bcm\s?-?2\b|\bcontribution margin 2\b/i, 'CM2', 'inr'],
  ['cm1', /\bcm\s?-?1\b|\bcontribution margin 1\b/i, 'CM1', 'inr'],
  ['gm', /\bgross margin\b|\bgm\b|\bgross profit\b/i, 'Gross margin', 'inr'],
  ['roas', /\broas\b/i, 'ROAS', 'x'],
  ['spend', /\b(?:ad spend|ads? spend|marketing spend|spend)\b/i, 'Ad spend', 'inr'],
  ['returnPct', /\breturn(?:s)?\s*(?:%|rate|percent)|\b(?:highest|most|lowest|least|worst)\s+returns?\b/i, 'Returns %', 'pct'],
  ['net', /\bnet (?:revenue|sales)\b/i, 'Net revenue', 'inr'],
  ['units', /\b(?:units?|quantity|qty|volume)\b/i, 'Units', 'count'],
  ['gross', /\b(?:gross (?:revenue|sales)|revenue|sales|selling|sellers?|gmv)\b/i, 'Gross revenue', 'inr'],
];
const SALES_FIELDS = new Set(['gross', 'units']);
const RATIO = new Set(['roas', 'returnPct', 'cm2Pct', 'cm1Pct', 'gmPct']);
const MIN_NET = 1e5;

// → null | { field, label, unit, dir, n, level, channel, defaultedChannel, defaultedMetric, inCategory }
export function wantsTopList(intent, question) {
  // the person's words and the normalised ones (Hinglish "sabse zyada" = highest, "kaunse" = which) — 25 Dec 2026
  const q0 = String(question || ''), qn = normalizeText(q0);
  const q = qn === q0 ? q0 : `${q0} | ${qn}`;
  // "top 5 amazon roas mtd": a top-N with no other list noun is a product list (25 Dec 2026, question bank)
  const listOf = LIST_OF.test(q) || (/\b(?:top|bottom)\s+\d{1,3}\b/i.test(q) && !OTHER_LIST.test(q));
  if (!RANK.test(q) || !listOf || NOT_HERE.test(q) || LOSS_RE.test(q)) return null;
  if (intent?.entity && ['product', 'sku'].includes(intent.entity.level) && !intent.entity.several) return null;
  if (intent?.subChannel || intent?.channels?.length > 1 || intent?.comparison) return null;
  const hit = TOP_METRICS.find(([, re]) => re.test(q0)) || TOP_METRICS.find(([, re]) => re.test(qn));
  const [field, , label, unit] = hit || TOP_METRICS.find(m => m[0] === 'gross');
  // a sales list with no channel = every channel (the Sales page's product table): not a P&L tab, the agent answers
  if (!intent?.channel && SALES_FIELDS.has(field)) return null;
  const channel = intent?.channel || 'd2c';
  if (!PNL_CHANNELS.includes(channel) || !TABS[channel]) return null;
  const low = /\b(?:bottom|lowest|least|smallest|fewest)\b/i.test(q) || (/\bworst\b/i.test(q) && !['returnPct', 'spend'].includes(field));
  const n = Math.min(Math.max(Number((/\b(?:top|bottom|best|worst|first|highest|lowest)\s+(\d{1,3})\b/i.exec(q) || /\b(\d{1,3})\s+(?:products?|items?|categor|sub-?categor)/i.exec(q) || [])[1]) || 10, 1), 50);
  const level = /\bcategor(?:y|ies)\b/i.test(q) && !/\bsub-?categor/i.test(q) ? 'category' : 'product';
  const inCategory = intent?.entity?.level === 'category' && level === 'product' ? intent.entity.name : null;
  return { field, label, unit, dir: low ? 'asc' : 'desc', n, level, channel, defaultedChannel: !intent?.channel, defaultedMetric: !hit, inCategory };
}

const fmt = (v, unit) => v == null || !Number.isFinite(v) ? '—'
  : unit === 'inr' ? (v < 0 ? `−${formatRupees(-v)}` : formatRupees(v))
    : unit === 'pct' ? `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`
      : unit === 'x' ? `${v.toFixed(2)}x` : indianInt(Math.round(v));

// Pure: summary → the answer. Exported for tests.
export function topListText({ summary, want, start, end, asOf, notes = [] }) {
  const ch = CHANNEL_LABEL[want.channel] || want.channel;
  const what = want.level === 'category' ? 'categories' : 'products';
  const src = `Source: P&L → ${ch} → Financial View (${want.level === 'category' ? 'category totals' : 'product rows'}) · data as of ${istTime(asOf)}.`;
  let rows = (summary?.fvRows || []).filter(r => r.sc && (!want.inCategory || String(r.cat).toLowerCase() === String(want.inCategory).toLowerCase()));
  let items;
  if (want.level === 'category') {
    const byCat = new Map();
    for (const r of rows) (byCat.get(r.cat) || byCat.set(r.cat, []).get(r.cat)).push(r);
    items = [...byCat].map(([cat, rs]) => ({ name: cat, cat: null, v: valuesOf(rs) }));
  } else items = rows.map(r => ({ name: r.sc, cat: r.cat, v: valuesOf([r]) }));
  items = items.filter(x => x.v);
  const all = items.reduce((s, x) => s + (Number(x.v[want.field]) || 0), 0);
  let pool = items.filter(x => x.v[want.field] != null && Number.isFinite(x.v[want.field]));
  let small = 0;
  if (RATIO.has(want.field)) { const k = pool.length; pool = pool.filter(x => (x.v.net || 0) >= MIN_NET && (want.field !== 'roas' || x.v.spend > 0)); small = k - pool.length; }
  pool.sort((a, b) => (want.dir === 'asc' ? a.v[want.field] - b.v[want.field] : b.v[want.field] - a.v[want.field]));
  const scope = `${ch}${want.inCategory ? ` · ${want.inCategory}` : ''}`;
  const when = periodName(start, end);
  if (!pool.length) return { text: [`**No ${scope} ${what} with ${want.label} in ${when}.**`, ...notes, '', src].join('\n'), tableKeys: [], facts: [] };
  const shown = pool.slice(0, want.n);
  const word = want.dir === 'asc' ? 'Bottom' : 'Top';
  const additive = !RATIO.has(want.field);
  const together = additive ? shown.reduce((s, x) => s + (x.v[want.field] || 0), 0) : null;
  const share = additive && all > 0 && want.field !== 'cm2' && want.field !== 'cm1' && want.field !== 'gm' ? ` (${(together / all * 100).toFixed(1)}% of all ${scope} ${what})` : '';
  const inLine = /^[A-Z][a-z]/.test(want.label) ? want.label[0].toLowerCase() + want.label.slice(1) : want.label;
  const head = [`**${word} ${shown.length} ${scope} ${what} by ${inLine} · ${when}**${additive ? ` — together ${fmt(together, want.unit)}${share}` : ''}`];
  if (want.defaultedMetric) head.push(`Ranked by gross revenue (no metric named). Ask "by CM2" or "by units" for another ranking.`);
  // the asked metric first, then net revenue and CM2 % for reading (each only when it is not the asked one)
  const extra = [['net', 'Net revenue', 'inr'], ['cm2Pct', 'CM2 %', 'pct']].filter(([f]) => f !== want.field);
  const cols = ['#', want.level === 'category' ? 'Category' : 'Product', ...(want.level === 'category' ? [] : ['Category']), want.label, ...extra.map(e => e[1])];
  const lines = ['', `| ${cols.join(' | ')} |`, `| ${cols.map((c, i) => (i >= (want.level === 'category' ? 2 : 3) ? '---:' : '---')).join(' | ')} |`];
  shown.forEach((x, i) => lines.push(`| ${[i + 1, x.name, ...(want.level === 'category' ? [] : [x.cat || '—']), fmt(x.v[want.field], want.unit), ...extra.map(([f, , u]) => fmt(x.v[f], u))].join(' | ')} |`));
  if (pool.length > shown.length) lines.push('', `${pool.length - shown.length} more ${what} — ask for the full list or "top ${Math.min(pool.length, 50)}".`);
  const tail = [];
  if (small) tail.push(`${small} ${what} with under ${formatRupees(MIN_NET)} net revenue${want.field === 'roas' ? ' or no ad spend' : ''} are left out of a ${want.label} ranking.`);
  const facts = shown.map(x => ({ name: x.name, metric: want.field, value: x.v[want.field] }));
  return { text: [...head, ...notes, ...lines, ...(tail.length ? ['', ...tail] : []), '', src].join('\n'), tableKeys: [], facts };
}

// → null (not a ranked list) | { text, tableKeys, meta } | { denied, text }
export async function topListAnswer(intent, question, deps) {
  const want = wantsTopList(intent, question);
  if (!want) return null;
  const tab = TABS[want.channel];
  const acc = deps.access(tab);
  // no P&L access: a ranking by a Sales metric ("top D2C products by sales") goes to the agent, which reads the Sales page (its own
  // access check); only a ranking that needs P&L data (margin, COGS, ROAS, ad spend) is refused (permission audit 26 Dec 2026)
  if (!acc.ok) return needsPnlData(question, intent) ? { denied: true, text: acc.text || acc.message } : null;
  const notes = [];
  let period = intent?.period;
  if (!period || period.empty) {
    const d = istDates();
    period = { start: d.month_start, end: d.yesterday };
    if (period.start > period.end) return null;
    notes.push(`No period named: showing this month (${periodName(period.start, period.end)}).`);
  }
  if (want.defaultedChannel) notes.push(`Channel not named: showing ${CHANNEL_LABEL[want.channel]}. Ask "Amazon?" (or any channel) for another one.`);
  const done = deps.status?.('Ranking the P&L rows');
  try {
    const g = await deps.getSummary(tab, period.start, period.end);
    const r = topListText({ summary: g.summary, want, start: period.start, end: period.end, asOf: g.asOf, notes });
    return { ...r, meta: { kind: `pnl_top_${want.level}`, metric: want.field, tab, source: g.source } };
  } finally { done?.(); }
}
