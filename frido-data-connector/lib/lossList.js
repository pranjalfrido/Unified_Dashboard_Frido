// Loss / negative-margin lists in code (23 Dec 2026, canary 00154: "Top 10 loss products d2c" came back titled "most negative CM2"
// but listed CM1 values, some positive, not ranked by CM2). Rule, for every margin and every channel / category:
//   · the list is ranked by THAT metric, ascending (most negative first)
//   · only rows where that metric is below zero are listed
//   · every line shows that metric in ₹ and % (of net revenue, the P&L page's own % column), plus net revenue
//   · the headline names the same metric the column shows
// "Loss" with no margin named = CM2, the last margin the P&L page computes per product. CM3 / EBITDA are not computed per product
// or category on the P&L page (EBITDA exists only on the EBO store P&L): the answer says so and never shows another metric instead.
// Numbers are the P&L page's Financial View rows (summary.fvRows, lib/pnlProduct.js); a category is the page's Total-row formula.
import { TABS } from './pnlTool.js';
import { valuesOf, periodName } from './pnlProduct.js';
import { CHANNEL_LABEL } from './intent.js';
import { normalizeText } from './normalize.js';
import { PNL_CHANNELS } from './metricRegistry.js';
import { istDates, istTime } from './dates.js';
import { formatRupees } from './format.js';

export const LOSS_RE = /\b(?:loss(?:es)?|loss[- ]?making|losing(?: money)?|negative|unprofitable|in (?:the )?red|below (?:zero|0|break[- ]?even)|less than (?:zero|0)|bleeding|burning(?: cash)?|not profitable|minus)\b/i;
// "OOS loss", "lost sales", "revenue loss" are the out-of-stock page, not a margin
const NOT_MARGIN = /\b(?:oos|out[- ]of[- ]stock|stock[- ]?outs?|lost sales|sales loss|revenue loss|loss of sales|transit loss|lost in transit|lost shipments?|weight loss)\b/i;
const LIST_OF = /\b(?:products?|items?|skus?|sub-?categor(?:y|ies)|categor(?:y|ies)|lines?|portfolio)\b/i;
// margin named in the question → [id, label, row field, % field]
const METRIC_WORDS = [
  ['ebitda', /\bebitda\b/i], ['cm3', /\bcm\s?-?3\b|\bcontribution margin 3\b/i], ['cm2', /\bcm\s?-?2\b|\bcontribution margin 2\b/i],
  ['cm1', /\bcm\s?-?1\b|\bcontribution margin 1\b/i], ['gm', /\bgross margin\b|\bgm\b|\bgross profit\b/i],
];
export const LOSS_METRICS = {
  cm1: { label: 'CM1', v: 'cm1', p: 'cm1Pct' },
  cm2: { label: 'CM2', v: 'cm2', p: 'cm2Pct' },
  gm: { label: 'Gross margin', v: 'gm', p: 'gmPct' },
  cm3: { label: 'CM3', v: 'cm3', p: 'cm3Pct', perRow: false },
  ebitda: { label: 'EBITDA', v: 'ebitda', p: 'ebitdaPct', perRow: false },
};

// → null | { metric, level: 'product' | 'category', n, channel, defaultedChannel, defaultedMetric }
export function wantsLossList(intent, question) {
  // the person's words and the normalised ones (Hinglish "sabse zyada" = highest, "kaunse" = which) — 25 Dec 2026
  const q0 = String(question || ''), qn = normalizeText(q0);
  const q = qn === q0 ? q0 : `${q0} | ${qn}`;
  if (!LOSS_RE.test(q) || NOT_MARGIN.test(q)) return null;
  const listy = LIST_OF.test(q) || /\b(?:top|bottom|worst|which|list|rank)\b/i.test(q);
  if (!listy) return null;
  // one named product / sku is a card, not a list
  if (intent?.entity && ['product', 'sku'].includes(intent.entity.level) && !intent.entity.several && !/\b(?:products|skus|items)\b/i.test(q)) return null;
  if (intent?.subChannel || (intent?.channels?.length > 1)) return null;
  // the margin the person named wins over one the glossary added ("loss making" → "negative cm2" must not beat "on CM1")
  const hit = METRIC_WORDS.find(([, re]) => re.test(q0)) || METRIC_WORDS.find(([, re]) => re.test(qn));
  const metric = hit ? hit[0] : 'cm2';
  const level = /\bcategor(?:y|ies)\b/i.test(q) && !/\bsub-?categor/i.test(q) ? 'category' : 'product';
  const n = Math.min(Math.max(Number((/\b(?:top|bottom|worst|first)\s+(\d{1,3})\b/i.exec(q) || /\b(\d{1,3})\s+(?:loss|negative|worst|losing)/i.exec(q) || [])[1]) || 10, 1), 50);
  const channel = intent?.channel || 'd2c';
  if (!PNL_CHANNELS.includes(channel)) return null;
  const inCategory = intent?.entity?.level === 'category' && level === 'product' ? intent.entity.name : null;
  return { metric, level, n, channel, defaultedChannel: !intent?.channel, defaultedMetric: !hit, inCategory };
}

const pctText = p => (p == null || !Number.isFinite(p) ? '—' : `${p < 0 ? '−' : ''}${Math.abs(p).toFixed(1)}%`);
const signed = v => (v < 0 ? `−${formatRupees(Math.abs(v))}` : formatRupees(v));

// Pure: summary → the answer. Exported for tests.
export function lossListText({ summary, want, start, end, asOf, notes = [] }) {
  const M = LOSS_METRICS[want.metric];
  const ch = CHANNEL_LABEL[want.channel] || want.channel;
  const when = periodName(start, end);
  const what = want.level === 'category' ? 'categories' : 'products';
  const src = `Source: P&L → ${ch} → Financial View (${want.level === 'category' ? 'category totals' : 'product rows'}) · data as of ${istTime(asOf)}.`;
  if (M.perRow === false) {
    return { text: [`**${M.label} is not computed per ${want.level} on the P&L page**, so there is no ${M.label} loss list for ${ch} ${what}.`,
      `The P&L page goes down to CM2 per product and category${want.metric === 'ebitda' ? ' (EBITDA is only on the EBO store P&L)' : ''}. Ask "${ch} ${what} with negative CM2" for the loss list on the last margin it computes.`, '', src].join('\n'), tableKeys: [], facts: [] };
  }
  let rows = (summary?.fvRows || []).filter(r => !want.inCategory || String(r.cat).toLowerCase() === String(want.inCategory).toLowerCase());
  let items;
  if (want.level === 'category') {
    const byCat = new Map();
    for (const r of rows) (byCat.get(r.cat) || byCat.set(r.cat, []).get(r.cat)).push(r);
    items = [...byCat].map(([cat, rs]) => { const v = valuesOf(rs); return { name: cat, cat: null, v: v?.[M.v], p: v?.[M.p], net: v?.net }; });
  } else items = rows.map(r => ({ name: r.sc, cat: r.cat, v: r[M.v], p: r[M.p], net: r.net }));
  const valued = items.filter(x => x.v != null && Number.isFinite(x.v));
  const neg = valued.filter(x => x.v < 0).sort((a, b) => a.v - b.v);
  const scope = `${ch}${want.inCategory ? ` · ${want.inCategory}` : ''}`;
  const head = [];
  if (!neg.length) {
    const low = [...valued].sort((a, b) => a.v - b.v)[0];
    head.push(`**No ${scope} ${what} with negative ${M.label} in ${when}.**`);
    if (low) head.push(`Lowest ${M.label}: ${low.name} ${signed(low.v)} (${pctText(low.p)} of net revenue).`);
    return { text: [...head, ...notes, '', src].join('\n'), tableKeys: [], facts: [] };
  }
  const total = neg.reduce((s, x) => s + x.v, 0);
  const shown = neg.slice(0, want.n);
  head.push(`**${neg.length} ${scope} ${what} with negative ${M.label} in ${when}** — most negative ${M.label} first · together ${signed(total)} ${M.label}`);
  if (want.defaultedMetric) head.push(`Loss = negative ${M.label} (the last margin the P&L page computes per ${want.level}). Ask for CM1 or gross margin for another one.`);
  const cols = want.level === 'category' ? ['#', 'Category', `${M.label} (₹)`, `${M.label} %`, 'Net revenue'] : ['#', 'Product', 'Category', `${M.label} (₹)`, `${M.label} %`, 'Net revenue'];
  const lines = ['', `| ${cols.join(' | ')} |`, `| ${cols.map((c, i) => (i >= cols.length - 3 ? '---:' : '---')).join(' | ')} |`];
  shown.forEach((x, i) => lines.push(`| ${[i + 1, x.name, ...(want.level === 'category' ? [] : [x.cat || '—']), signed(x.v), pctText(x.p), formatRupees(x.net || 0)].join(' | ')} |`));
  if (neg.length > shown.length) lines.push('', `${neg.length - shown.length} more with negative ${M.label} — ask for the full list.`);
  const facts = shown.map(x => ({ name: x.name, metric: want.metric, value: x.v, pct: x.p }));
  return { text: [...head, ...notes, ...lines, '', `${M.label} % = ${M.label} ÷ net revenue (the page's own % column).`, src].join('\n'), tableKeys: [], facts };
}

// → null (not a loss list) | { text, tableKeys, meta } | { denied, text }
export async function lossListAnswer(intent, question, deps) {
  const want = wantsLossList(intent, question);
  if (!want) return null;
  const tab = TABS[want.channel];
  if (!tab) return null;
  const acc = deps.access(tab);
  if (!acc.ok) return { denied: true, text: acc.text || acc.message };
  const notes = [];
  let period = intent?.period;
  if (!period || period.empty) {
    const d = istDates();
    period = { start: d.month_start, end: d.yesterday };
    if (period.start > period.end) return null;
    notes.push(`No period named: showing this month (${periodName(period.start, period.end)}).`);
  }
  if (want.defaultedChannel) notes.push(`Channel not named: showing ${CHANNEL_LABEL[want.channel]}.`);
  const done = deps.status?.('Ranking the P&L rows');
  try {
    const g = await deps.getSummary(tab, period.start, period.end);
    const r = lossListText({ summary: g.summary, want, start: period.start, end: period.end, asOf: g.asOf, notes });
    return { ...r, meta: { kind: `pnl_loss_${want.level}`, metric: want.metric, tab, source: g.source } };
  } finally { done?.(); }
}
