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
import { formatRupees, indianInt } from './format.js';
import { listsOn, DETAIL_RE, explicitCount, listCells, detailCols, anomalyOf, ANOMALY_NOTE, listWorkbook } from './listShared.js';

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
  // several margins named ("loss … asp, gm%, cm1%, cm2%") are COLUMNS, not the ranking: rank by CM2 when it is among them (or the
  // loss default), else the first one named (31 Dec 2026, top-20 loss chat)
  const v2 = listsOn();
  const hits = v2 ? METRIC_WORDS.filter(([, re]) => re.test(q0)).map(h => h[0]) : [];   // the person's own words only (the glossary adds "negative cm2")
  // "sorted by CM1" names the ranking outright; margins written as "X%" next to other columns (asp, units …) are columns only
  const sortBy = v2 && /\b(?:sort(?:ed)?|rank(?:ed)?|order(?:ed)?)\s+(?:by|on|based on)\s+(?:the\s+)?(cm\s?-?[123]|gm|gross margin|ebitda)\b/i.exec(q0);
  const sortHit = sortBy && METRIC_WORDS.find(([, re]) => re.test(sortBy[1]));
  const colsOnly = v2 && hits.length && /(?<![a-z])(?:asp|units?|net revenue|details?)(?![a-z])/i.test(q0) && hits.every(h => new RegExp(`(?:${METRIC_WORDS.find(m => m[0] === h)[1].source})\\s?%`, 'i').test(q0));
  const hit = sortHit ? sortHit : colsOnly ? null : hits.length > 1 ? [hits.includes('cm2') ? 'cm2' : hits[0]] : (METRIC_WORDS.find(([, re]) => re.test(q0)) || METRIC_WORDS.find(([, re]) => re.test(qn)));
  const metric = hit ? hit[0] : 'cm2';
  // extra columns asked: fields beyond the ranked margin itself ("negative CM2 %" is the compact table's own column)
  const own = (METRIC_WORDS.find(m => m[0] === metric) || [])[1];
  const detail = v2 && (hits.length > 1 || !!colsOnly || DETAIL_RE.test(own ? q0.replace(new RegExp(`(?:${own.source})\\s?%?`, 'gi'), ' ') : q0));
  const level = /\bcategor(?:y|ies)\b/i.test(q) && !/\bsub-?categor/i.test(q) ? 'category' : 'product';
  const n = Math.min(Math.max(Number((/\b(?:top|bottom|worst|first)\s+(\d{1,3})\b/i.exec(q) || /\b(\d{1,3})\s+(?:loss|negative|worst|losing)/i.exec(q) || [])[1]) || 10, 1), 50);
  const channel = intent?.channel || 'd2c';
  if (!PNL_CHANNELS.includes(channel)) return null;
  const inCategory = intent?.entity?.level === 'category' && level === 'product' ? intent.entity.name : null;
  return { metric, level, n, channel, defaultedChannel: !intent?.channel, defaultedMetric: !hit, inCategory, detail, explicit: v2 ? explicitCount(q0) : 0, v2 };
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
    items = [...byCat].map(([cat, rs]) => { const v = valuesOf(rs); return { name: cat, cat: null, v: v?.[M.v], p: v?.[M.p], net: v?.net, vals: v, rows: rs }; });
  } else items = rows.map(r => ({ name: r.sc, cat: r.cat, v: r[M.v], p: r[M.p], net: r.net, vals: valuesOf([r]) || {}, row: r }));
  const valued = items.filter(x => x.v != null && Number.isFinite(x.v));
  const neg = valued.filter(x => x.v < 0).sort((a, b) => a.v - b.v);
  const scope = `${ch}${want.inCategory ? ` · ${want.inCategory}` : ''}`;
  const head = [];
  // QA fix F5 (NAVAI_QA_FIXES=1): no product carries the metric on this channel's tab → say the tab does not compute it
  if (!valued.length && items.length && process.env.NAVAI_QA_FIXES === '1') return { text: [`**${M.label} is not on the P&L page for ${scope} ${what} in ${when}** — the ${ch} tab does not compute it per ${want.level === 'category' ? 'category' : 'product'}, so there is no loss list on it.`, `${items.length} ${what} have sales there; ask for ${ch} ${what} by net revenue or GM % instead.`, ...notes, '', src].join('\n'), tableKeys: [], facts: [] };
  if (!neg.length) {
    const low = [...valued].sort((a, b) => a.v - b.v)[0];
    head.push(`**No ${scope} ${what} with negative ${M.label} in ${when}.**`);
    if (low) head.push(`Lowest ${M.label}: ${low.name} ${signed(low.v)} (${pctText(low.p)} of net revenue).`);
    return { text: [...head, ...notes, '', src].join('\n'), tableKeys: [], facts: [] };
  }
  const total = neg.reduce((s, x) => s + x.v, 0);
  const off = Math.max(0, want.offset || 0);
  const shown = neg.slice(off, off + want.n);
  if (!shown.length) return { text: [`**All ${neg.length} ${scope} ${what} with negative ${M.label} in ${when} are already shown.**`, '', src].join('\n'), tableKeys: [], facts: [] };
  // the business point (31 Dec 2026): total loss, count, the category carrying most of it (its share of the loss)
  const byCat = new Map();
  if (want.level === 'product') for (const x of neg) { const c = byCat.get(x.cat) || byCat.set(x.cat, { cat: x.cat, v: 0, n: 0, rows: [] }).get(x.cat); c.v += x.v; c.n++; c.rows.push(x.row); }
  const topCat = [...byCat.values()].sort((a, b) => a.v - b.v)[0];
  const catPart = want.v2 && topCat && total < 0 && byCat.size > 1 ? ` · ${topCat.cat} ${signed(topCat.v)} (${Math.round(topCat.v / total * 100)}% of it, ${topCat.n} ${topCat.n === 1 ? 'product' : 'products'})` : '';
  head.push(`**${neg.length} ${scope} ${what} with negative ${M.label} in ${when}** — most negative ${M.label} first · together ${signed(total)} ${M.label}${catPart}`);
  if (off) head.push(`Rows ${off + 1}–${off + shown.length} of ${neg.length} (same list, same order).`);
  if (want.defaultedMetric) head.push(`Loss = negative ${M.label} (the last margin the P&L page computes per ${want.level}). Ask for CM1 or gross margin for another one.`);
  // one insight (which cost drives the loss in that category) + one action line, from the page's own rows
  const why = !want.v2 ? [] : driverLines(want.level === 'product' ? topCat : { cat: shown[0].name, rows: shown[0].rows }, want.metric);
  const flagged = [];
  let lines;
  if (want.detail) {
    const cols = detailCols(want.level);
    lines = ['', `| ${cols.map(c => c[0]).join(' | ')} |`, `| ${cols.map(c => (c[2] ? '---:' : '---')).join(' | ')} |`];
    shown.forEach((x, i) => { const a = anomalyOf(x.vals); if (a) flagged.push(x.name); lines.push(`| ${listCells(cols, { ...x, i: off + i + 1 }, a).join(' | ')} |`); });
  } else {
    const cols = want.level === 'category' ? ['#', 'Category', `${M.label} (₹)`, `${M.label} %`, 'Net revenue'] : ['#', 'Product', 'Category', `${M.label} (₹)`, `${M.label} %`, 'Net revenue'];
    lines = ['', `| ${cols.join(' | ')} |`, `| ${cols.map((c, i) => (i >= cols.length - 3 ? '---:' : '---')).join(' | ')} |`];
    shown.forEach((x, i) => { const a = want.v2 && anomalyOf({ net: x.net, [M.p]: x.p }); if (a) flagged.push(x.name); lines.push(`| ${[off + i + 1, x.name, ...(want.level === 'category' ? [] : [x.cat || '—']), signed(x.v), a ? 'n/m' : pctText(x.p), formatRupees(x.net || 0)].join(' | ')} |`); });
  }
  const left = neg.length - off - shown.length;
  if (left > 0) lines.push('', `${left} more with negative ${M.label} — ask for the full list.`);
  if (flagged.length) lines.push('', `${ANOMALY_NOTE}: ${flagged.join(', ')}.`);
  const facts = shown.map(x => ({ name: x.name, metric: want.metric, value: x.v, pct: x.p }));
  const basis = want.detail ? 'GM %, CM1 %, CM2 % = ÷ net revenue (the P&L page\'s own % columns).' : `${M.label} % = ${M.label} ÷ net revenue (the page's own % column).`;
  const xlsx = want.detail && (want.explicit || shown.length > 10) ? { title: `${ch} ${what} with negative ${M.label} · ${when}`, level: want.level, items: shown.map((x, i) => ({ ...x, i: off + i + 1 })) } : null;
  return { text: [...head, ...why, ...notes, ...lines, '', basis, src].join('\n'), tableKeys: [], facts, ...(xlsx ? { xlsx } : {}), ...(want.v2 && want.explicit ? { waAll: true } : {}) };
}

// Which cost takes the category below zero, as shares of its net revenue (COGS = net − GM, S&D = GM − CM1, ads = CM1 − CM2), and
// the one action that goes with the biggest one. Only the costs inside the asked margin are named (GM: COGS; CM1: + S&D; CM2: + ads).
function driverLines(group, metric) {
  if (!group?.rows?.length) return [];
  const v = valuesOf(group.rows);
  if (!v || !(v.net > 0) || v.gm == null) return [];
  const costs = [['COGS', v.net - v.gm]];
  if (metric !== 'gm' && v.cm1 != null) costs.push(['S&D', v.gm - v.cm1]);
  if (metric === 'cm2' && v.cm1 != null && v.cm2 != null) costs.push(['ad spend', v.cm1 - v.cm2]);
  const pos = costs.filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]);
  if (!pos.length) return [];
  const pct = c => Math.round(c / v.net * 100);
  const sum = pos.reduce((s, [, c]) => s + c, 0);
  const parts = pos.slice(0, 3).map(([k, c]) => `${k} ${pct(c)}%`).join(' + ');
  const insight = `Why: in ${group.cat}, ${parts} of net revenue${sum > v.net ? ` — costs above net revenue (${pct(sum)}%)` : ''}.`;
  const big = pos[0][0];
  const action = big === 'ad spend' ? `Action: cut or re-target ad spend on the ${group.cat} products below (ROAS ${v.roas != null ? v.roas.toFixed(2) + 'x' : '—'} vs breakeven ${v.beRoas != null ? v.beRoas.toFixed(2) + 'x' : '—'}).`
    : big === 'COGS' ? `Action: check price vs purchase cost on the ${group.cat} products below (COGS ${pct(pos[0][1])}% of net revenue).`
      : `Action: check shipping / fulfilment cost per unit on the ${group.cat} products below (S&D ${pct(pos[0][1])}% of net revenue).`;
  return [insight, action];
}

// → null (not a loss list) | { text, tableKeys, meta } | { denied, text }
export async function lossListAnswer(intent, question, deps, opts = {}) {
  const want0 = wantsLossList(intent, question);
  if (!want0) return null;
  // a list follow-up (lib/listFollowUp.js): the same list with more columns / rows / the next page
  const want = { ...want0, ...(opts.n ? { n: Math.min(Math.max(opts.n, 1), 100) } : {}), ...(opts.offset ? { offset: opts.offset } : {}), detail: want0.detail || !!opts.detail, explicit: want0.explicit || !!opts.explicit };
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
    const file = r.xlsx ? await listWorkbook(r.xlsx).catch(() => null) : null;
    const { xlsx, ...rest } = r;
    return { ...rest, ...(file ? { files: [file], text: r.text.replace(/\nSource: /, '\nExcel attached with these rows.\nSource: '), waText: r.text.replace(/\nSource: /, "\nReply 'excel' for the full table.\nSource: ") } : {}), meta: { kind: `pnl_loss_${want.level}`, metric: want.metric, tab, source: g.source } };
  } finally { done?.(); }
}
