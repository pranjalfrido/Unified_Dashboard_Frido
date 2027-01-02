// Cause 3, NAVAI_AGENT2: "why?" on a total (ad spend, revenue, orders, units) — a follow-up with no metric or period of its
// own ("why?", "why so low?", "kyu?") after a totals question. The total's metric, scope and range come from the previous
// question; it is compared with the equal previous window (lib/dateRange.js previousPeriod: month → previous month, MTD →
// same days of the previous month, week → week before, any other range → the same number of days right before).
//   sales totals → period_compare (lib/periodCompare.js), computed in code
//   ad spend     → the why engine's ads node (lib/why, 'ads.spend': platform split, clicks × CPC, category spend), even when
//                  NAVAI_WHY is off
import { isWhy } from './why/index.js';
import { laneMetricOf, parseQuestion } from './fastLane.js';
import { resolveDateRange, previousPeriod } from './dateRange.js';
import { CHANNEL_WORDS } from './channels.js';
import { normalizeText } from './normalize.js';

const SALES = new Set(['gross_revenue', 'gross_revenue_ex_gst', 'net_revenue', 'orders', 'units', 'aov', 'asp', 'drr']);
const ADS = new Set(['total_ad_spend']);
const OWN_SUBJECT = /\b(?:rto|returns?|cancel\w*|ndr|courier|cm1|cm2|margin|cogs|roas|cac|stock|inventory|doi|customers?)\b/i;

// → null | { kind: 'sales', plan: { scope, current, previous }, metric } | { kind: 'ads', intent, question, metric }
export function whyTotalsPlan(latestQ, priorUserTexts = [], { now = new Date() } = {}) {
  const q = String(latestQ || '');
  if (!q.trim() || q.length > 80 || !isWhy(q, null)) return null;
  if (laneMetricOf(q) || resolveDateRange(q, now) || OWN_SUBJECT.test(q)) return null;   // it names its own subject: the normal paths
  const prev = String([...priorUserTexts].reverse().find(t => String(t || '').trim()) || '');
  if (!prev) return null;
  let metric = null, scope = 'all', range = null;
  const p = parseQuestion(prev, now);
  if (!p.decline && p.range) ({ metric, scope, range } = p);
  else {
    metric = laneMetricOf(prev);
    range = resolveDateRange(prev, now);
    const ch = CHANNEL_WORDS.filter(([, re]) => re.test(normalizeText(prev).toLowerCase()));
    if (ch.length > 1) return null;
    if (ch.length) scope = ch[0][0];
  }
  if (!metric || !range || range.empty || !range.start || range.kind === 'compare' || range.kind === 'today') return null;
  const previous = range.compare || previousPeriod(range);
  if (!previous?.start) return null;
  const current = { start: range.start, end: range.end };
  if (SALES.has(metric)) return { kind: 'sales', metric, plan: { scope, current, previous: { start: previous.start, end: previous.end } } };
  if (ADS.has(metric) && scope === 'all') {
    const comparison = { current: { ...current, label: range.label }, previous: { start: previous.start, end: previous.end, label: previous.label }, implied: true, likeForLike: true };
    return { kind: 'ads', metric, intent: { metrics: ['ad_spend'], channel: null, entity: null, period: range, comparison, whyChange: true }, question: 'why did ad spend across all platforms change' };
  }
  return null;
}
