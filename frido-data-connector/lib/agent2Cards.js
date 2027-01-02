// Cause 2, NAVAI_AGENT2: a bare channel question with no context ("Amazon?", "flipkart", "myntra ka data") gets a code card —
// yesterday, this month so far and the last complete month, with gross revenue, orders and units, labelled, and what to reply
// to change it. From the hourly snapshot (the Sales page's own numbers), else the daily sales grid; never the model.
// Only the first message of a chat: later, the chat gives the context and the normal paths answer.
import { CHANNEL_WORDS, channelLabel, ORDER_SCOPES } from './channels.js';
import { normalizeText } from './normalize.js';
import { resolveDateRange, rangeLabel } from './dateRange.js';
import { entryKey, maxAgeHours, METRICS } from './snapshot.js';
import { sumRange } from './salesGrid.js';
import { formatRupees, indianInt } from './format.js';
import { istTime } from './dates.js';

const FILL = new Set(['and', 'aur', 'what', 'about', 'how', 'channel', 'numbers', 'number', 'figures', 'figure', 'update', 'updates', 'data', 'stats', 'ka', 'ki', 'ke', 'the', 'on', 'for', 'of', 'please', 'pls', 'batao', 'bata', 'status']);

// → channel id for a bare channel question, else null
export function bareChannelOf(text) {
  const raw = String(text || '');
  if (raw.length > 60 || /\d/.test(raw)) return null;
  let t = ` ${normalizeText(raw).toLowerCase().replace(/[?!.,:;'"()]/g, ' ')} `;
  const hits = CHANNEL_WORDS.filter(([, re]) => re.test(t));
  if (hits.length !== 1) return null;
  const [id, re] = hits[0];
  t = t.replace(new RegExp(re.source, 'g'), ' ');
  const left = t.split(/\s+/).filter(Boolean);
  return left.every(w => FILL.has(w)) ? id : null;
}

// one value: the snapshot entry while its file is within its limit, else the grid; null when neither has it
function valueOf(snap, grid, now, metric, ch, s, e) {
  const x = snap?.entries?.[entryKey(metric, ch, s, e)];
  if (x && !x.carried && Number.isFinite(+x.v)) {
    const asOf = snap.sources?.[x.source]?.asOf || x.asOf;
    if ((now.getTime() - new Date(asOf).getTime()) / 3600e3 <= maxAgeHours(x.source)) return { v: +x.v, asOf, from: 'snapshot' };
  }
  if (grid?.days && s >= grid.start && e <= grid.end) {
    const r = sumRange(grid, ch, s, e);
    const v = metric === 'gross_revenue' ? r.rev : metric === 'orders' ? r.orders : r.units;
    return { v, asOf: grid.builtAt, from: 'grid' };
  }
  return null;
}

// → { ok, text, waText, channel, ranges } | { ok: false, reason }
// canSee(what): 'sales' (required), 'cm2', 'roas' — the person's access (lib/fastPath.js)
export function bareChannelCard(snap, ch, { now = new Date(), grid = null, canSee = () => true } = {}) {
  if (!canSee('sales')) return { ok: false, reason: 'no page access' };
  const y = resolveDateRange('yesterday', now), mtd = resolveDateRange('this month', now), lm = resolveDateRange('last month', now);
  const cols = [
    { head: `Yesterday (${rangeLabel(y.start, y.end)})`, s: y.start, e: y.end },
    ...(mtd && !mtd.empty ? [{ head: `This month (${rangeLabel(mtd.start, mtd.end)})`, s: mtd.start, e: mtd.end }] : []),
    { head: `Last month (${rangeLabel(lm.start, lm.end).replace(/ \(1–\d+\)$/, '')})`, s: lm.start, e: lm.end },
  ];
  const name = channelLabel(ch);
  const metrics = [['gross_revenue', METRICS.gross_revenue.label, v => formatRupees(v)], ...(ORDER_SCOPES.has(ch) ? [['orders', 'Orders', v => indianInt(Math.round(v))]] : []), ['units', 'Units', v => indianInt(Math.round(v))]];
  const asOfs = [];
  const rows = metrics.map(([m, label, fmt]) => [label, ...cols.map(c => {
    const x = valueOf(snap, grid, now, m, ch, c.s, c.e);
    if (x?.asOf) asOfs.push(x.asOf);
    return x == null ? '—' : fmt(x.v);
  })]);
  if (rows[0].slice(1).every(v => v === '—')) return { ok: false, reason: `no ${name} sales in the snapshot or the grid` };
  const opts = ['"units"', ...(canSee('cm2') ? ['"CM2"'] : []), ...(canSee('roas') ? ['"ROAS"'] : [])];
  const asOf = asOfs.sort().pop();
  const notes = [];
  if (mtd?.empty) notes.push('This month has no complete day yet.');
  if (!ORDER_SCOPES.has(ch)) notes.push(`${name}: the Sales page counts units, not customer orders, so orders are not shown.`);
  const text = [
    `**${name} · sales at a glance**`,
    '_No period or metric named: yesterday, this month so far and the last complete month._',
    '',
    `| Metric | ${cols.map(c => c.head).join(' | ')} |`,
    `|---|${cols.map(() => '---:|').join('')}`,
    ...rows.map(r => `| ${r.join(' | ')} |`),
    ...(notes.length ? ['', ...notes] : []),
    '',
    `Reply ${opts.join(', ').replace(/, ([^,]*)$/, ' or $1')} to change what is shown, or name a period ("${name} last week").`,
    '',
    `_Source: Overview / Sales (daily sales)${asOf ? ` · data as of ${istTime(asOf)}` : ''}_`,
  ].join('\n');
  const waText = [`*${name} · sales at a glance*`, ...cols.map((c, i) => `• ${c.head}: ${rows.map(r => `${r[0].replace(/ \(incl\. GST\)/, '')} ${r[i + 1]}`).join(' · ')}`),
    `Reply ${opts.join(' / ')} to change.`].join('\n');
  return { ok: true, text, waText, channel: ch, ranges: cols.map(c => ({ start: c.s, end: c.e })) };
}
