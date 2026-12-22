// Tables in an answer, for the phone view (and an empty Total row):
//   keyColumns(question, answer)      -> one entry per markdown table: the header of its KEY column (the metric the question asks
//                                        for: value for "value", units for "inward / stock", revenue for "sales"), or null.
//   fillTotals(answer, toolTexts, q)  -> a Total row is never left empty: its empty cells get the connector's own TOTAL from the
//                                        tool result (same column), or the sum of the table's rows when nothing else exists.
//                                        Averages, prices, rates, DOI, shares and % are never totalled.
// Pure functions, no network.
import { indianInt, formatRupees } from './format.js';

const NOT_TOTALLED = /(asp|aov|price|mrp|avg|average|per[ _]|[ _]per|rate|ratio|doi|share|%|margin|days|cover|vs\b|growth|change)/i;
const isTotalCell = c => /^\**\s*(grand\s+)?total\b/i.test(plain(c));
export const plain = s => String(s ?? '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim();
const norm = s => plain(s).toLowerCase().replace(/[^a-z0-9]+/g, '');

// What the question asks for -> header patterns in priority order.
const METRICS = [
  { when: /\b(value|worth|valuation|valued|cogs|at cost|cost)\b|₹|rupee/i, keys: [/value|worth|₹|cost/i, /revenue|amount/i, /units|qty/i] },
  { when: /\b(sales|sold|sale|revenue|gmv|orders?|aov|net revenue|gross)\b/i, keys: [/revenue|gmv|gross|net|sales|amount|₹/i, /units|orders?/i] },
  { when: /\b(inward|grn|received|receiving|stock|inventory|units?|qty|quantity|pcs|doi|dispatch)\b/i, keys: [/units|qty|quantity|pcs/i, /inward|received/i, /value|₹/i] },
];
const parseRow = l => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
const isSep = cells => cells.length > 0 && cells.every(c => /^:?-{2,}:?$/.test(c));
const isRowLine = l => /^\s*\|.*\|\s*$/.test(l);

// Markdown tables of an answer with the position of each line: [{ start, end, headers, rows }]
export function findTables(answer) {
  const lines = String(answer).split('\n');
  const out = [];
  for (let i = 0; i < lines.length;) {
    if (!isRowLine(lines[i])) { i++; continue; }
    let j = i;
    while (j < lines.length && isRowLine(lines[j])) j++;
    const cells = lines.slice(i, j).map(parseRow);
    if (cells.length >= 2 && isSep(cells[1])) out.push({ start: i, end: j, headers: cells[0], rows: cells.slice(2) });
    i = j;
  }
  return { lines, tables: out };
}

// A comparison table (Metric | Nov 2026 | Dec MTD | Change …): on the phone, Metric · current · Change (22 Dec 2026, fix 7);
// the rest is behind "View full table". → { key, show } for PulseTable (src/ask/phoneColumns.js) or null.
const CHANGE_HEAD = /^(?:change|chg|variance|var\.?|δ|delta|diff(?:erence)?|growth|mom|wow|% change|change %|change \(%\)|vs\.?.*|▲\s?\/\s?▼)$|\bchange\b|\bvariance\b/i;
const MON3 = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const CURRENT_HEAD = /\b(?:current|this|mtd|latest|now|to date)\b/i;
const PREVIOUS_HEAD = /\b(?:previous|prev|last|prior|earlier|before)\b/i;
function periodRank(h) {
  const t = plain(h).toLowerCase();
  const y = /\b(20\d\d)\b/.exec(t);
  const m = MON3.findIndex(x => new RegExp(`\\b${x}`).test(t));
  const d = /\b(\d{1,2})\s*[–-]\s*(\d{1,2})\b/.exec(t);
  if (m < 0 && !y) return null;
  return (y ? Number(y[1]) : 0) * 400 + (m >= 0 ? m : 0) * 32 + (d ? Number(d[2]) : 31);
}
export function compareHint(headers) {
  if (headers.length < 4) return null;
  const hs = headers.map(plain);
  const chg = hs.findIndex((h, j) => j > 1 && CHANGE_HEAD.test(h));
  if (chg < 0) return null;
  const vals = hs.map((h, j) => j).filter(j => j > 0 && j !== chg && !CHANGE_HEAD.test(hs[j]));
  if (vals.length < 2) return null;
  let cur = vals.find(j => CURRENT_HEAD.test(hs[j]) && !PREVIOUS_HEAD.test(hs[j]));
  if (cur === undefined) {
    const ranked = vals.map(j => ({ j, r: periodRank(hs[j]) })).filter(x => x.r != null);
    if (ranked.length >= 2) cur = ranked.sort((a, b) => b.r - a.r)[0].j;
  }
  if (cur === undefined) { const notPrev = vals.filter(j => !PREVIOUS_HEAD.test(hs[j])); cur = notPrev[0] ?? vals[0]; }
  return { key: hs[cur], show: [hs[cur], hs[chg]] };
}

export function keyColumns(question, answer) {
  const q = String(question || '');
  const metric = METRICS.find(m => m.when.test(q));
  return findTables(answer).tables.map(t => {
    const cmp = compareHint(t.headers);
    if (cmp) return cmp;
    const cand = t.headers.map((h, j) => ({ h: plain(h), j })).filter(x => x.j > 0 && x.h);
    const order = metric ? metric.keys : [];
    for (const re of order) { const hit = cand.find(x => re.test(x.h)); if (hit) return hit.h; }
    return null; // the phone view then falls back to its own order
  });
}

// ── totals ──
const UNIT = { cr: 1e7, l: 1e5, k: 1e3, m: 1e6 };
function parseNum(raw) {
  const t = plain(raw).replace(/^[▲▼]\s?/, '');
  const m = /^(₹)?\s?(-?[\d,]+(?:\.\d+)?)\s?(Cr|L|K|M)?$/i.exec(t);
  if (!m) return null;
  const n = parseFloat(m[2].replace(/,/g, ''));
  return Number.isFinite(n) ? { n: n * (m[3] ? UNIT[m[3].toLowerCase()] : 1), money: !!m[1] || !!m[3], unit: m[3] ? m[3].toLowerCase() : '' } : null;
}

// Tab-separated tables inside tool results: [{ headers, total: [cells] | null }]
function toolTables(toolTexts) {
  const out = [];
  for (const text of toolTexts) {
    const lines = String(text).split('\n');
    for (let i = 0; i < lines.length;) {
      if (!lines[i].includes('\t')) { i++; continue; }
      let j = i;
      while (j < lines.length && lines[j].includes('\t')) j++;
      const rows = lines.slice(i, j).map(l => l.split('\t'));
      const total = rows.slice(1).find(r => /^\s*(grand\s+)?total\b/i.test(r[0]));
      if (rows.length >= 2 && total) out.push({ headers: rows[0], total });
      i = j;
    }
  }
  return out;
}
const clean = c => String(c).replace(/ \(raw [-\d.]+\)/g, '').trim();
const sameHeader = (a, b) => { const x = norm(a), y = norm(b); return x && y && (x === y || (Math.min(x.length, y.length) >= 4 && (x.includes(y) || y.includes(x)))); };

// opts.entityLevel 'product' | 'category' | 'sku': the table is about products, so a Total cell is only ever the sum of its own
// rows (never the connector's channel / company TOTAL: 22 Dec 2026, a product ad-spend table showed company spend ₹9.01 Cr).
export function fillTotals(answer, toolTexts = [], question = '', opts = {}) {
  const { lines, tables } = findTables(answer);
  if (!tables.length) return answer;
  const tools = toolTables(toolTexts);
  const topN = /\btop\s*\d+|\bbest\b|\bworst\b|\bfirst\s*\d+/i.test(question);
  let changed = false;
  for (const t of tables) {
    const ti = t.rows.findIndex(r => isTotalCell(r[0]));
    if (ti < 0) continue;
    const body = t.rows.filter((r, i) => i !== ti && !isTotalCell(r[0]));
    const hasOther = body.some(r => /^\**\s*(other|others)\b/i.test(plain(r[0])));
    const row = t.rows[ti].slice();
    while (row.length < t.headers.length) row.push('');
    let touched = false;
    for (let j = 1; j < t.headers.length; j++) {
      if (plain(row[j]) !== '' && plain(row[j]) !== '-' && plain(row[j]) !== '—') continue;
      const h = plain(t.headers[j]);
      if (NOT_TOTALLED.test(h)) continue;
      // 1. the connector's own TOTAL for this column
      let val = null;
      for (const tt of (['product', 'category', 'sku'].includes(opts.entityLevel) ? [] : tools)) {
        const k = tt.headers.findIndex(x => sameHeader(x, h));
        if (k > 0 && tt.total[k] && clean(tt.total[k])) { val = clean(tt.total[k]); break; }
      }
      // 2. else the sum of the rows, only when every row is a number of the same kind and the table is not a top-N cut
      if (val === null && !topN && !hasOther) {
        const parsed = body.map(r => parseNum(r[j]));
        if (parsed.length >= 2 && parsed.every(Boolean) && new Set(parsed.map(p => p.money)).size === 1) {
          const sum = parsed.reduce((a, p) => a + p.n, 0);
          val = parsed[0].money ? formatRupees(sum) : indianInt(Math.round(sum * 100) / 100);
        }
      }
      if (val !== null) { row[j] = `**${val.replace(/\*/g, '')}**`; touched = true; }
    }
    if (touched) { lines[t.start + 2 + ti] = `| ${row.join(' | ')} |`; changed = true; }
  }
  return changed ? lines.join('\n') : answer;
}
