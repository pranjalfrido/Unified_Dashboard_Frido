// Cause 4, NAVAI_AGENT2: COGS headline ≠ table.
//   productCogsToPnl(text, ids) — "actual / real / true / exact / product / SKU COGS of <product>" is the COGS the P&L booked
//     (amount, per unit, % of net revenue: the P&L COGS path), not the Product Cost rate card. The rate card keeps the per-unit
//     words: "cost per unit", "unit cost", "COGS per unit", "cost price", "COGS rate card".
//   headlineTotalFix(text) — when an answer has a table with a Total row, the headline figure must be that Total: a headline
//     about the whole (total / average / blended … or a label that names a Total-row column) that differs is set to the Total
//     row's value; when no column can be told, the headline line is dropped and the table speaks. Pure; no I/O.
import { agent2On } from './agent2.js';

const PNL_COGS = /\b(?:actual|exact|real|true|booked|product|sku|item)\s+cogs\b/i;
const PER_UNIT = /\bper[- ]?(?:unit|piece|pc)\b|\bunit[- ]?(?:wise|cost|cogs)\b|\bcost price\b|\brate card\b|\bcogs rate\b/i;
export function productCogsToPnl(text, ids, env = process.env) {
  if (!agent2On(env) || !ids.includes('unit_cost')) return ids;
  const t = String(text || '');
  if (!PNL_COGS.test(t) || PER_UNIT.test(t)) return ids;
  return [...new Set(ids.map(id => (id === 'unit_cost' ? 'cogs' : id)))];
}

// ── headline = Total row ──
const RS = /([−-])?\s?₹\s?(\d(?:[\d,]*\d)?(?:\.\d+)?)\s?(Cr|L|K)?(?![A-Za-z0-9])/g;
const SCALE = { Cr: 1e7, L: 1e5, K: 1e3 };
const rupees = s => [...String(s).matchAll(RS)].map(m => ({ raw: m[0].trim(), v: Number(m[2].replace(/,/g, '')) * (SCALE[m[3]] || 1) * (m[1] ? -1 : 1) }));
const isRow = l => /^\s*\|.*\|\s*$/.test(l);
const isSep = l => /^\s*\|(?:\s*:?-{3,}:?\s*\|)+\s*$/.test(l);
const cells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
const plain = c => c.replace(/[*_`]/g, '').trim();
const AGG = /\b(?:total|overall|all|average|avg|weighted|blended|sum|together|combined|across)\b/i;
const TOP = /\b(?:top|largest|highest|biggest|best|worst|lowest|smallest|most|least|leader|#\s?1|rank(?:ed)?)\b/i;
const STOP = new Set(['the', 'and', 'for', 'per', 'all', 'with', 'from', 'this', 'that', 'total', 'rates', 'rate', 'products', 'product', 'matching']);
const words = s => new Set(plain(s).toLowerCase().replace(/₹[\d.,]+\s?(?:cr|l|k)?/g, ' ').split(/[^a-z0-9%&]+/).filter(w => w.length >= 3 && !STOP.has(w)));
const close = (a, b) => Math.abs(a - b) <= Math.max(1, Math.abs(b) * 0.006);

// → { text, fix: null | 'fixed' | 'dropped' }
export function headlineTotalFix(text) {
  const t = String(text || '');
  const lines = t.split('\n');
  const hi = lines.findIndex(l => l.trim());
  if (hi < 0 || isRow(lines[hi])) return { text: t, fix: null };
  const head = lines[hi];
  const bold = /\*\*([^*]+)\*\*/.exec(head);
  if (!bold) return { text: t, fix: null };
  const hv = rupees(bold[1])[0];
  if (!hv || TOP.test(head)) return { text: t, fix: null };
  // the first table with a Total row
  let table = null;
  for (let i = hi + 1; i < lines.length; i++) {
    if (!isRow(lines[i]) || !isSep(lines[i + 1] || '')) continue;
    const header = cells(lines[i]);
    let j = i + 2;
    for (; j < lines.length && isRow(lines[j]); j++) {
      const c = cells(lines[j]);
      if (/^(?:grand\s+)?total\b/i.test(plain(c[0]))) { table = { header, total: c }; break; }
    }
    if (table) break;
    i = j;
  }
  if (!table) return { text: t, fix: null };
  const totals = table.total.map(c => rupees(c));
  if (totals.some(vs => vs.some(x => close(hv.v, x.v)))) return { text: t, fix: null };
  // which column the headline names
  const hw = words(bold[1].replace(hv.raw, ' ') + ' ' + head.replace(bold[0], ' '));
  let best = -1, bestScore = 0;
  table.header.forEach((h, j) => {
    if (j === 0 || !totals[j]?.length) return;
    const score = [...words(h)].filter(w => hw.has(w)).length;
    if (score > bestScore) { best = j; bestScore = score; }
  });
  if (best > 0) {
    const want = totals[best][0].raw;
    lines[hi] = head.replace(bold[0], `**${bold[1].replace(hv.raw, want)}**`);
    return { text: lines.join('\n'), fix: 'fixed' };
  }
  if (!AGG.test(head)) return { text: t, fix: null };
  lines.splice(hi, lines[hi + 1]?.trim() === '' ? 2 : 1);
  return { text: lines.join('\n'), fix: 'dropped' };
}

// Routed to the P&L only when the person can open it: without P&L access but with Product Cost, the rate card stays (today's answer).
export const isRoutedPnlCogs = text => PNL_COGS.test(String(text || '')) && !PER_UNIT.test(String(text || ''));
export function cogsRouteFor(intent, text, { pnl, productCost }) {
  if (!intent?.metrics?.includes('cogs') || !isRoutedPnlCogs(text) || pnl || !productCost) return intent;
  return { ...intent, metrics: intent.metrics.map(m => (m === 'cogs' ? 'unit_cost' : m)) };
}
