// Code fixes for a finished NavAI agent answer, replacing the extra model calls (Suraj, 20 Dec 2026, items 7–10).
// Pure functions, no I/O, unit-tested in scripts/test-answer-fix.mjs.
//
//   fixFormats(text)              bare counts ≥ 1,00,000 written without Indian commas (210091, 1,234,567) → 2,10,091 / 12,34,567.
//                                 ₹ amounts are fixed by sanitizeAnswer (lib/answerGuard.js); this replaces the "format_fix" call.
//   capTables(text, {full})       only a RANKED LIST (top-N of products / SKUs / ...) with more than 12 data rows is cut, to the
//                                 top 10 (or the N the question asks for), with "N more — ask for the full list" and the text's
//                                 count fixed ("top 25 below" → "top 10 below"). P&L / waterfall / metric tables, totals rows,
//                                 time series and tables of 12 rows or fewer are never cut; columns are never dropped (21 Dec).
//   bucketShares(text)            TAT-style bucket counts (0–2 d, 2–4 d, 5+ d) get each row's share in code: "14,516 (13%)".
//   dropHedges(text)              "(+18% is not available from the page)", "Per-courier shares are not pre-computed": the
//                                 number is computed in code when the sentence gives both values, otherwise the hedge is removed.
//   headlineFirst(text)           the answer starts with the headline number line: a leading table or heading gets the first
//                                 prose line with a number moved above it, or a headline built from the table.
//   claimCheck(text, {totals})    "majority / most / more than half / half / doubled / tripled / halved" must match the numbers;
//                                 a claim the numbers contradict is replaced by the computed share or change.
//   derivedFix(text)              ASP / AOV / % change / share in the answer recomputed from the numbers they come from
//                                 (lib/derivedCheck.js, 21 Dec); wrong → replaced.
//   changeHeadline(q, text)       a change / comparison question gets the % change (pp for % metrics) in the first line.
//   cogsNoteFix(text, note)       one COGS note, copied from the pnl tool's "COGS month used:" line; reworded notes removed.
//   pnlHeadline(text, facts)      a one-channel P&L answer with a waterfall starts "Net Revenue · CM1 · CM2" from the tool.
//   tableTitles(text)             two or more tables: each gets a one-line title above it (21 Dec).
//   trimToLimit(text, limit)      over the length limit: trailing prose paragraphs are dropped; table rows never (21 Dec).
//   finishAnswer(text, opts)      all of the above in order; returns { text, fixes: [names] }.
import { indianInt, cogsSentence } from './format.js';
import { derivedFix } from './derivedCheck.js';
import { LIST_TOP, CAP_MIN } from './fastLane.js';

const isRow = l => /^\s*\|.*\|\s*$/.test(l);
const isSep = l => /^\s*\|[\s:|-]+\|\s*$/.test(l);
const isTotalCell = c => /^\W*(?:grand\s+)?total\b/i.test(String(c).replace(/\*/g, '').trim());
const cellsOf = l => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
const plainCell = c => String(c).replace(/\*\*/g, '').replace(/`/g, '').trim();

// ── 1. bare big counts ───────────────────────────────────────────────────────
export function fixFormats(text) {
  let t = String(text);
  // western grouping 1,234,567 → 12,34,567 (not inside ₹ amounts, which sanitizeAnswer handles; not decimals)
  t = t.replace(/(?<![\d,.₹#A-Za-z/-])(\d{1,3}(?:,\d{3}){2,})(?![\d,]*\.\d)(?!\d)/g, (m, g) => indianInt(Number(g.replace(/,/g, ''))));
  // bare 6–9 digit counts (not years, not order ids / codes: no letter, # or - next to them)
  t = t.replace(/(?<![\d,.₹#A-Za-z/_-])(\d{6,9})(?![\d,]*\.\d)(?![\d\w/-])(?!\s?(?:Cr|L|K)\b)/g, (m, g) => indianInt(Number(g)));
  return t;
}

// ── 2. tables: top 10 ────────────────────────────────────────────────────────
export const WANTS_FULL = /\b(?:full\s+list|complete\s+list|all\s+(?:the\s+)?(?:skus?|products?|rows?|items?|couriers?|channels?|warehouses?|categories|sub[- ]?categories|facilities)|every\s+(?:sku|product|row|item)|entire\s+list|list\s+all|show\s+all|full\s+table)\b/i;
function tableBlocks(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (isRow(lines[i]) && isSep(lines[i + 1] || '')) {
      let j = i + 2;
      while (j < lines.length && isRow(lines[j])) j++;
      out.push({ start: i, end: j });               // [start, end)
      i = j - 1;
    }
  }
  return out;
}
// A ranked list: entity rows (products, SKUs, categories, states, campaigns, couriers ...) ordered by a metric. Never a P&L /
// waterfall (most first cells are P&L lines), a metric comparison ("Metric" column), a time series or a bucket table.
const PNL_LINE = /\b(?:revenue|cogs|margin|cm\s?[123]|ebitda|gross|net|returns?|cancell\w*|discounts?|marketing|ads?|s\s?&\s?d|snd|logistics|packaging|commissions?|fees?|gst|profit|contribution|expenses?|costs?|orders?|units|aov|roas)\b/i;
const NOT_RANKED_HEAD = /^(?:metrics?|line(?:\s+item)?|particulars|kpis?|components?|months?|dates?|weeks?|days?|periods?|buckets?|stages?|steps?|p\s?&\s?l(?:\s+line)?|head|item\s+head)$/i;
export function isRankedList(head, data) {
  if (data.length <= CAP_MIN) return false;
  if (NOT_RANKED_HEAD.test(plainCell(head[0] || ''))) return false;
  if (data.filter(r => PNL_LINE.test(plainCell(r[0] || ''))).length >= data.length * 0.4) return false;
  if (data.every(r => /^\W*(?:\d{1,2}\s+[A-Z][a-z]{2}|[A-Z][a-z]{2}\s+\d{4}|\d{4}-\d{2}|w\/?c|week)/i.test(plainCell(r[0] || '')))) return false;
  return true;
}
const MORE_LINE = /\bmore\b[^\n]*\b(?:full\s+list|show\s+all|ask\b)/i;
export function capTables(text, opts = {}) {
  const top = Math.max(opts.top ?? LIST_TOP, 1);
  if (opts.full) return String(text);
  const lines = String(text).split('\n');
  const blocks = tableBlocks(lines);
  if (!blocks.length) return String(text);
  const out = [];
  const counts = [];                          // [shown, total] of every table that was cut
  let k = 0;
  for (const b of blocks) {
    out.push(...lines.slice(k, b.start + 2));
    const body = lines.slice(b.start + 2, b.end);
    const data = body.filter(l => !isTotalCell(cellsOf(l)[0]));
    const totals = body.filter(l => isTotalCell(cellsOf(l)[0]));
    k = b.end;
    if (!isRankedList(cellsOf(lines[b.start]), data.map(cellsOf)) || data.length <= top) { out.push(...body); continue; }
    out.push(...data.slice(0, top), ...totals);
    // the model's own "N more …" line after the table is replaced by the right count
    for (let j = k; j < Math.min(k + 3, lines.length); j++) if (MORE_LINE.test(lines[j])) { lines[j] = ''; }
    out.push('', `${data.length - top} more — ask for the full list.`);
    counts.push([top, data.length]);
  }
  out.push(...lines.slice(k));
  let t = out.join('\n').replace(/\n{3,}/g, '\n\n');
  // prose that names a count the table no longer shows ("the top 25 below", "here are the top 50") says what is shown
  // and a "27 more have …" count in that sentence grows by the rows cut, as does the "N more" line under the table
  for (const [shown, total] of counts) {
    let extra = null;
    t = t.split('\n').map(l => {
      if (isRow(l)) return l;
      let hit = false;
      let x = l.replace(/\b(top|first|these)\s+(\d+)\b/gi, (m, w, n) => (Number(n) > shown && Number(n) <= Math.max(total, 50) ? ((hit = true), `${w} ${shown}`) : m));
      if (hit) x = x.replace(/\b(\d+)(\s+more)\b(?!\s+—\s+ask)/i, (m, n, rest) => { extra = Number(n); return `${Number(n) + total - shown}${rest}`; });
      return x;
    }).join('\n');
    if (extra != null) t = t.replace(`${total - shown} more — ask for the full list.`, `${extra + total - shown} more — ask for the full list.`);
  }
  return t;
}

// ── 2b. bucket shares (TAT buckets) ──────────────────────────────────────────
const BUCKET_HEAD = /^(?:[<>≤≥]\s*)?\d+(?:\.\d+)?\s*(?:[–-]\s*\d+(?:\.\d+)?)?\s*\+?\s*(?:d|days?|h|hrs?|hours?)\s*\+?$/i;
const TOTAL_HEAD = /^(?:delivered|shipments?|total|orders?|count|volume)$/i;
const numIn = c => { const m = /^-?[\d,]+(?:\.\d+)?$/.exec(plainCell(c)); return m ? Number(m[0].replace(/,/g, '')) : null; };
export function bucketShares(text) {
  const lines = String(text).split('\n');
  for (const b of tableBlocks(lines)) {
    const head = cellsOf(lines[b.start]).map(plainCell);
    const bcols = head.map((h, j) => (j > 0 && BUCKET_HEAD.test(h) ? j : -1)).filter(j => j > 0);
    if (bcols.length < 2) continue;
    const tcol = head.findIndex((h, j) => j > 0 && TOTAL_HEAD.test(h));
    for (let i = b.start + 2; i < b.end; i++) {
      const c = cellsOf(lines[i]);
      const vals = bcols.map(j => numIn(c[j] || ''));
      if (vals.some(v => v == null)) continue;                 // a cell with % already, or text: leave the row
      const sum = vals.reduce((x, y) => x + y, 0);
      const tot = tcol > 0 ? numIn(c[tcol] || '') : sum;
      if (!tot || Math.abs(sum - tot) > tot * 0.01) continue;   // buckets must add up to the total: never guess
      bcols.forEach((j, n) => { const p = (vals[n] / tot) * 100; c[j] = `${plainCell(c[j])} (${p < 1 && p > 0 ? p.toFixed(1) : Math.round(p)}%)`; });
      lines[i] = `| ${c.join(' | ')} |`;
    }
  }
  return lines.join('\n');
}

// ── 2c. hedges ───────────────────────────────────────────────────────────────
const HEDGE = /\bnot\s+(?:directly\s+)?(?:available|shown|given|provided|computed)\s+(?:from|on|in|by)\s+the\s+(?:page|dashboard|data|tool)s?\b|\bnot\s+pre-?computed\b|\bthe\s+page\s+does(?:n't|\s+not)\s+(?:show|give|provide|compute)\b|\bthe\s+precise\s+\w+\s+is\s+not\s+available\b/i;
const VAL2 = '(₹\\s?)?(-?\\d(?:[\\d,]*\\d)?(?:\\.\\d+)?)\\s?(%|Cr|L|K)?(?![A-Za-z0-9])';
function changeIn(sentence) {
  const m = new RegExp(`${VAL2}(?:\\s+[A-Za-z]+){0,3}\\s+(?:vs\\.?|versus|against|compared (?:to|with))\\s+\\**${VAL2}`, 'i').exec(sentence);
  if (!m) return null;
  const a = valOf(m[4], m[5], m[6]), b = valOf(m[1], m[2], m[3]);     // a = before (after "vs"), b = now
  if (a.kind !== b.kind || !a.v || !Number.isFinite(b.v)) return null;
  if (a.kind === 'pct') { const d = b.v - a.v; return `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(1)} pp`; }
  const p = ((b.v - a.v) / Math.abs(a.v)) * 100;
  return `${p >= 0 ? '+' : '−'}${Math.abs(p).toFixed(1)}%`;
}
export function dropHedges(text) {
  const out = [];
  for (const line of String(text).split('\n')) {
    if (isRow(line) || !HEDGE.test(line)) { out.push(line); continue; }
    // a hedge in brackets: the change computed from the sentence's own two values, or nothing
    let l = line.replace(/\s*\(([^()\n]*)\)/g, (m, inner) => {
      if (!HEDGE.test(inner)) return m;
      const sentence = line.slice(0, line.indexOf(m));
      const c = changeIn(sentence.split(/(?<=[.!?])\s+/).pop() || sentence);
      return c ? ` (${c})` : '';
    });
    if (HEDGE.test(l)) {
      const prefix = (/^\s*(?:[-*•>]+\s+|\d+[.)]\s+)/.exec(l) || [''])[0];
      const keep = l.slice(prefix.length).split(/(?<=[.!?])\s+(?=[A-Z*"'(])/).filter(x => !HEDGE.test(x));
      l = keep.length ? prefix + keep.join(' ') : '';
      if ((l.match(/\*\*/g) || []).length % 2) l = l.endsWith('**') ? l.slice(0, -2) : `${l}**`;
    }
    if (l.trim()) out.push(l);
    else if (out.length && out.at(-1).trim()) out.push('');
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// ── 3. headline first ────────────────────────────────────────────────────────
export const NO_DATA_HEAD = /\b(?:no|zero|0)\s+(?:forward\s+|reverse\s+)?(?:shipments?|orders?|sales|data|purchases?|deliveries|units)\b|\b(?:does|did)\s*(?:not|n't)\s+appear\b|\bcan(?:not|'t)\s+be\s+(?:calculated|computed)\b|\bnot\s+(?:available|in the data)\b|\bkoi bhi shipment\b/i;
const NOT_HEADLINE = l => !l.trim() || isRow(l) || /^\s*#{1,6}\s/.test(l) || /^\s*(?:_?source\b|_?data\s+as\s+of\b|as\s+of\b|\d+\s+more\b)/i.test(l.replace(/[*_>]/g, ''));
// A headline carries a value: ₹ amount, %, a count with a unit or Indian commas. Not a title: dates and date ranges, years,
// "Top 5", list numbers ("1. Channel scope") and digits inside names (D2C, CM1) do not count (21 Dec 2026).
const MON_W = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*';
const hasNumber = l => {
  const x = String(l).replace(/\*\*/g, '')
    .replace(new RegExp(`\\b\\d{1,2}(?:\\s+${MON_W})?\\s*[–-]\\s*\\d{1,2}\\s+${MON_W}\\b(?:\\s+\\d{4})?`, 'gi'), ' ')
    .replace(new RegExp(`\\b\\d{1,2}\\s+${MON_W}\\b(?:\\s+\\d{4})?|\\b${MON_W}\\s+\\d{4}\\b`, 'gi'), ' ')
    .replace(/\b(?:19|20)\d{2}\b/g, ' ').replace(/\b(?:top|first|last|bottom)\s+\d+\b/gi, ' ')
    .replace(/^\s*(?:[-*•]\s+)?\d+[.)]\s+/, ' ').replace(/\b[A-Za-z]+\d[A-Za-z\d]*\b/g, ' ');
  return /₹\s?\d|\d\s?%|\d(?:[\d,]*\d)?(?:\.\d+)?\s?(?:Cr|L|K|pp|x|×|days?|d|hrs?|units?|orders?|shipments?|SKUs?|products?|customers?)\b|\d{1,3}(?:,\d{2,3})+|\b\d{3,}\b|\b\d+\.\d+\b/i.test(x);
};
const pctOf = c => { const m = /(-?\d+(?:\.\d+)?)\s?%/.exec(c); return m ? Number(m[1]) : null; };
export function headlineFirst(text) {
  const lines = String(text).split('\n');
  const first = lines.findIndex(l => l.trim());
  if (first < 0) return String(text);
  const L = lines[first];
  if (!NOT_HEADLINE(L) && hasNumber(L)) return String(text);
  // a first line that says the asked thing has no data ("Xpressbees had no shipments …") IS the headline: never put another
  // row's number above it (26 Dec 2026: "4.0% — ElasticRun, the largest of 8" over a 0-shipment courier answer)
  if (!NOT_HEADLINE(L) && NO_DATA_HEAD.test(L)) return String(text);
  // a later prose line with a number becomes the headline (moved up, not duplicated)
  const idx = lines.findIndex((l, i) => i > first && !NOT_HEADLINE(l) && hasNumber(l) && !/^\s*[-*•]\s/.test(l));
  if (idx > 0) {
    const line = lines[idx].trim();
    // a title / lead-in line with no value ("Full D2C P&L for November 2026:") is dropped when the headline moves above it
    const rest = lines.filter((_, i) => i !== idx && !(i === first && /:\s*$/.test(L.trim()) && !isRow(L)));
    return [line, '', ...rest].join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  // otherwise a headline from the first table
  const blocks = tableBlocks(lines);
  if (!blocks.length) return String(text);
  const b = blocks[0];
  const head = cellsOf(lines[b.start]).map(plainCell);
  const body = lines.slice(b.start + 2, b.end).map(cellsOf);
  const data = body.filter(r => !isTotalCell(r[0]));
  const total = body.find(r => isTotalCell(r[0]));
  let headline = null;
  // a metric-row table (P&L lines, KPI vs KPI) is never ranked: each row is a different metric, and a Change / Variance column
  // is not a share (22 Dec 2026: "▼ 13% — Returns, the largest of 13").
  const metricRows = /^(?:metric|metrics|kpi|kpis|line|line item|particulars?|measure)$/i.test(head[0] || '');
  const changeCol = h => /^(?:change|variance|var|diff|difference|delta|Δ|growth|mom|yoy|wow|vs\b.*|% ?change|change ?%)$/i.test(h);
  // a margin / rate column (GM %, CM1 %, CM2 %, ASP …) is not a share: its highest row is not the business point (31 Dec 2026: "76.3% —
  // 5, the largest of 10" over a top-20 loss list); a numbered list's name is the column after "#" (never the row number)
  const v2 = process.env.NAVAI_LISTS === '1';   // off: the rule as before
  const marginCol = h => v2 && /\b(?:gm|gross margin|cm\s?-?[123]|margin|ebitda|asp|roas|returns?|rto|ndr|conversion|growth|cogs|s\s?&\s?d|snd)\b/i.test(h);
  const nameAt = !v2 ? 0 : /^(?:#|rank|no\.?|s\.?\s?no\.?|sr\.?)$/i.test(head[0] || '') || (data.length && data.every(r => /^\d{1,3}$/.test(plainCell(r[0] || '')))) ? 1 : 0;
  // QA fix F2 (31 Dec 2026, NAVAI_QA_FIXES=1): "the largest of N" only for a SHARE column (header says share / of total / mix /
  // split, or the rows add up to ~100%) — never a rate (S&D % of net, return %, CM1 %), and never a cell that is not a number
  // ("**21.9%** — Flipkart, the largest of 8" over an S&D table; "**not available** — 1, the largest of 10")
  const qa = process.env.NAVAI_QA_FIXES === '1';
  const sumsTo100 = j => { const v = data.map(r => pctOf(r[j] || '')); return v.every(x => x !== null) && Math.abs(v.reduce((a, x) => a + x, 0) - 100) <= 2; };
  const shareCol = (h, j) => !qa || /share|of total|% of all|\bmix\b|split|contribution/i.test(h) || sumsTo100(j);
  const pcol = metricRows ? -1 : head.findIndex((h, j) => j > nameAt && !changeCol(h) && !marginCol(h) && (/%|share|pct|percent/i.test(h) || data.every(r => pctOf(r[j] || '') !== null)) && shareCol(h, j));
  const bestOk = pcol > 0 && data.length && (!qa || data.some(r => pctOf(r[pcol] || '') !== null));
  if (bestOk) {
    const best = data.reduce((a, r) => ((pctOf(r[pcol]) ?? -Infinity) > (pctOf(a[pcol]) ?? -Infinity) ? r : a), data[0]);
    headline = `**${plainCell(best[pcol])}** — ${plainCell(best[nameAt])}, the largest of ${data.length}.`;
  } else if (total) {
    const j = total.findIndex((c, i) => i > 0 && /\d/.test(c));
    if (j > 0) headline = `**${plainCell(total[j])}** total ${head[j] ? head[j].toLowerCase() : ''} across ${data.length} rows.`.replace(/\s+across/, ' across');
  } else if (data.length) {
    // QA fix F2: in a numbered list the name is the column after "#" (never the row number), and the value a number
    const nm = qa && /^(?:#|rank|no\.?|s\.?\s?no\.?|sr\.?)$/i.test(head[0] || '') ? 1 : 0;
    const j = data[0].findIndex((c, i) => i > nm && /\d/.test(c));
    // "top of N" only on a ranked list; a P&L / metric table's first row is not "the top" of anything (22 Dec 2026). The
    // column name keeps its case (month names: "Gross Revenue (Nov 2026)", never "(nov 2026)").
    const col = head[j] ? head[j].replace(/^[A-Z][a-z]+(?=\s|$)/, w => (/^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*$/i.test(w) ? w : w.toLowerCase())) : 'top row';
    if (j > 0) headline = !metricRows && isRankedList(head, data) ? `**${plainCell(data[0][j])}** — ${plainCell(data[0][nm])} (${col}), top of ${data.length}.` : `**${plainCell(data[0][j])}** — ${plainCell(data[0][nm])} (${col}).`;
  }
  if (!headline) return String(text);
  return [headline, '', ...lines.slice(first)].join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// ── 4. claims ────────────────────────────────────────────────────────────────
const SHARE_CLAIM = /\b(?:the\s+)?(?:(?:vast\s+|large\s+|clear\s+)?majority|most|bulk|lion'?s\s+share|more\s+than\s+half|over\s+half|over\s+50\s?%)(?=\s+of\b)/i;
const HALF_CLAIM = /\b(?:about|roughly|nearly|almost|around|close\s+to)?\s*half(?=\s+of\b)/i;
const MULT_CLAIM = /\b(doubled|tripled|halved|twice\s+as\s+(?:much|many|high)|three\s+times)\b/i;
const NUMV = /(₹\s?)?(-?\d(?:[\d,]*\d)?(?:\.\d+)?)\s?(%|Cr|L|K)?(?![A-Za-z0-9])/g;
const SCALE = { Cr: 1e7, L: 1e5, K: 1e3 };
const numsIn = s => [...String(s).replace(/\b\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\b(?:\s+\d{4})?/gi, '').matchAll(NUMV)]
  .map(m => ({ v: Number(m[2].replace(/,/g, '')) * (SCALE[m[3]] || 1), pct: m[3] === '%', rs: !!m[1] }))
  .filter(n => Number.isFinite(n.v) && !(n.v >= 1900 && n.v <= 2100 && !n.rs && !n.pct));
function tablesOf(text) {
  const lines = String(text).split('\n');
  return tableBlocks(lines).map(b => {
    const head = cellsOf(lines[b.start]).map(plainCell);
    const body = lines.slice(b.start + 2, b.end).map(cellsOf);
    return { head, data: body.filter(r => !isTotalCell(r[0])), total: body.find(r => isTotalCell(r[0])) };
  });
}
// The kind of a value column / of a tool total, so a share is taken of the right whole (gross with gross, not ex GST).
export function valueClass(name) {
  const h = String(name || '').toLowerCase().replace(/[_*]/g, ' ');
  if (/\b(?:ex|exc|excl)\.?\s*gst\b|\bexc\s*rev\b|excrev|ex\s+gst|exc\b/.test(h)) return 'gross_ex';
  if (/\bnet\b/.test(h)) return 'net';
  if (/\bunits?\b|\bqty\b|quantity/.test(h)) return 'units';
  if (/\borders?\b/.test(h)) return 'orders';
  if (/\bgross\b|\brev(?:enue)?\b|inc\.?\s*gst|\bsales\b|totalrev/.test(h)) return 'gross';
  return null;
}
// "These two", "both", "the top 3": the rows the claim is about when the sentence names none.
const WORDN = { two: 2, three: 3, four: 4, five: 5, both: 2 };
const REFERENT = /\b(?:these|those|the|top|first)\s+(two|three|four|five|\d)\b|\bboth\b/i;
// The share of the whole held by the table rows the sentence names, or null. `prev` = the sentence before (for "these two").
// `totals`: numbers (unlabelled wholes) or { v, cls } (a tool total of a known kind, e.g. the period's gross revenue).
function namedShare(sentence, tables, firstLine, totals, prev = '') {
  const s = sentence.toLowerCase();
  for (const t of tables) {
    const byName = txt => t.data.filter(r => { const lab = plainCell(r[0]).toLowerCase(); return lab.length >= 3 && txt.toLowerCase().includes(lab); });
    let named = byName(s);
    if (!named.length) {
      const rm = REFERENT.exec(sentence);
      const n = rm ? WORDN[(rm[1] || 'both').toLowerCase()] ?? Number(rm[1]) : 0;
      if (n > 0 && n < t.data.length) { const p = byName(prev); named = p.length === n ? p : t.data.slice(0, n); }
    }
    if (!named.length) continue;
    const pcol = t.head.findIndex((h, j) => j > 0 && /%|share|pct|percent/i.test(h));
    if (pcol > 0) {
      const ps = named.map(r => pctOf(r[pcol]));
      if (ps.every(p => p !== null)) return ps.reduce((a, b) => a + b, 0);
    }
    const col = t.head.findIndex((h, j) => j > 0 && t.data.every(r => numsIn(r[j] || '').length));
    if (col < 0) continue;
    const val = r => numsIn(r[col])[0];
    const part = named.reduce((a, r) => a + val(r).v, 0);
    const rs = val(t.data[0]).rs;
    let whole = t.total && numsIn(t.total[col] || '')[0] ? numsIn(t.total[col])[0].v : null;
    if (whole === null) {
      const colSum = t.data.reduce((a, r) => a + val(r).v, 0);
      // a tool total of the column's own kind (the period's gross revenue for a gross column) wins, printed or not (21 Dec)
      const cls = valueClass(t.head[col]);
      const typed = totals.filter(x => typeof x === 'object' && x && cls && x.cls === cls && x.v >= colSum * 0.999).map(x => x.v);
      const plain = totals.filter(x => typeof x === 'number');
      const cands = typed.length ? typed : [...numsIn(firstLine).filter(n => n.rs === rs && !n.pct).map(n => n.v), ...plain].filter(v => v >= colSum * 0.999);
      whole = cands.length ? Math.min(...cands) : null;
    }
    if (whole) return (100 * part) / whole;
  }
  return null;
}
export function claimCheck(text, opts = {}) {
  const fixes = [];
  const tables = tablesOf(text);
  const lines = String(text).split('\n');
  const firstLine = lines.find(l => l.trim()) || '';
  const out = lines.map(line => {
    if (isRow(line)) return line;
    let prev = '';
    return line.split(/(?<=[^\d][.!?])\s+(?=[A-Z*"'(])/).map(sent => {
      let s = sent;
      const before = prev;
      prev = sent;
      const sm = SHARE_CLAIM.exec(s) || HALF_CLAIM.exec(s);
      if (sm) {
        const isHalf = !SHARE_CLAIM.test(s);
        const pcts = numsIn(s).filter(n => n.pct).map(n => n.v);
        const share = pcts.length === 1 ? pcts[0] : namedShare(s, tables, firstLine, opts.totals || [], before);
        if (share !== null && Number.isFinite(share)) {
          const ok = isHalf ? share >= 40 && share <= 60 : share > 50;
          if (!ok) {
            const phrase = sm[0].trim();
            const cap = w => (/^[A-Z]/.test(phrase) ? w[0].toUpperCase() + w.slice(1) : w);
            s = pcts.length === 1 ? s.replace(phrase, cap(isHalf ? 'part' : 'a large part')) : s.replace(phrase, `${share.toFixed(1)}%`);
            fixes.push(`${phrase} → ${share.toFixed(1)}%`);
          }
        }
      }
      const mm = MULT_CLAIM.exec(s);
      if (mm) {
        // only the claim's own clause counts (31 Dec 2026, canary 00194: "Orders nearly doubled (+91.2%), but AOV fell ₹1,765 →
        // ₹1,421" was judged on the AOV pair and became "grew 24%"); a % right after the claim is its own evidence
        const B = /,\s|;\s|\s(?:but|while|whereas|with|as|and)\s|\s[—–]\s/gi;
        let from = 0, to = s.length;
        for (const m of s.matchAll(B)) { if (m.index + m[0].length <= mm.index) from = m.index + m[0].length; else if (m.index >= mm.index + mm[0].length) { to = m.index; break; } }
        const clause = s.slice(from, to);
        const after = /^\s*\(\s*([+−-])?\s?(\d+(?:\.\d+)?)\s?%/.exec(s.slice(mm.index + mm[0].length));
        const ns = numsIn(clause).filter(n => !n.pct && n.v > 0);
        const w0 = mm[1].toLowerCase();
        const rOwn = after ? (/halved/.test(w0) ? 1 / Math.max(0.01, 1 - Number(after[2]) / 100) : 1 + (after[1] === '−' || after[1] === '-' ? -1 : 1) * Number(after[2]) / 100) : null;
        if (rOwn != null || ns.length >= 2) {
          const [a, b] = ns, hi = rOwn != null ? rOwn : Math.max(a.v, b.v), lo = rOwn != null ? 1 : Math.min(a.v, b.v), r = hi / lo;
          const w = w0;
          const want = /tripled|three/.test(w) ? 3 : 2;
          if (Math.abs(r - want) / want > 0.1) {
            const rep = /halved/.test(w) ? `fell ${Math.round((1 - lo / hi) * 100)}%` : /twice|three/.test(w) ? `${r.toFixed(1)}× as ${w.split(/\s+/).at(-1)}` : `grew ${Math.round((r - 1) * 100)}%`;
            s = s.replace(mm[0], rep);
            fixes.push(`${mm[0]} → ${rep}`);
          }
        }
      }
      return s;
    }).join(' ');
  });
  return { text: out.join('\n'), fixes };
}

// ── 4b. counts add up (item 18) ──────────────────────────────────────────────
// "52 products … top 10 … remaining 25" → remaining 42. The whole M comes from "N of M" or the first "M products/SKUs/…";
// the part shown K from "top K", "N of M", or the rows of the first table; the rest R must be M − K.
const NOUN = '(?:products?|skus?|items?|rows?|couriers?|categories|category|sub-?categories|warehouses?|facilities|facility|channels?|customers?|states?|cities|campaigns?)';
const nint = x => Number(String(x).replace(/,/g, ''));
export function fixCounts(text) {
  const t = String(text);
  const prose = t.split('\n').filter(l => !isRow(l)).join('\n');
  let M = null, K = null;
  const of = new RegExp(`\\b(?:top|showing|first)\\s+(\\d{1,3})\\s+(?:of|out of)\\s+(\\d[\\d,]*)\\b`, 'i').exec(prose);
  if (of) { K = nint(of[1]); M = nint(of[2]); }
  // "52 of 234 D2C products had negative CM2": the list is the 52 (the part), not the 234 (21 Dec 2026, canary 00112)
  if (M === null) { const p = new RegExp(`\\b(\\d[\\d,]*)\\s+(?:of|out of)\\s+\\d[\\d,]*(?:\\s+[A-Za-z0-9&-]+){0,3}?\\s+${NOUN}\\b`, 'i').exec(prose); if (p) M = nint(p[1]); }
  if (M === null) { const m = new RegExp(`\\b(\\d[\\d,]*)\\s+${NOUN}\\b`, 'i').exec(prose); if (m) M = nint(m[1]); }
  if (K === null) { const k = /\btop\s+(\d{1,3})\b/i.exec(prose); if (k) K = nint(k[1]); }
  if (K === null) { const b = tableBlocks(t.split('\n'))[0]; if (b) K = t.split('\n').slice(b.start + 2, b.end).filter(l => !isTotalCell(cellsOf(l)[0])).length; }
  if (!(M > 0 && K > 0 && K < M)) return t;
  const want = M - K;
  return t.replace(new RegExp(`\\b(remaining|other|the rest of the|the other)\\s+(\\d[\\d,]*)(?=\\s+${NOUN}\\b)|\\b(\\d[\\d,]*)(\\s+(?:more|others?|remaining)\\b)(?=\\s*(?:${NOUN}\\b|[—–(.,;-]|$))`, 'gim'), (m, w1, n1, n2, w2) => {
    const n = nint(n1 ?? n2);
    if (n === want || n === M) return m;
    return n1 !== undefined ? `${w1} ${indianInt(want)}` : `${indianInt(want)}${w2}`;
  });
}

// ── 4c. one COGS note, copied from the P&L result (item 19) ──────────────────
// The pnl tool prints "COGS month used: Nov 2026 uses its own per-SKU cost (actual)". An answer that mentions COGS keeps exactly
// one note, that line as given; every reworded COGS-basis sentence (carried forward / actual / uses … cost / estimated) is
// removed. Sentences with a ₹ or % value are figures, not notes, and stay. No P&L result → the answer is left as it is.
const COGS_WORD = /\b(?:cogs|cost of goods(?: sold)?|per-sku cost|product cost)\b/i;
const COGS_NOTE = /\b(?:carried(?:\s+forward)?|own per-sku cost|its own|actual(?:s)?|uses|used|based on|basis|estimated|provisional|month used|not yet (?:final|available))\b/i;
export function cogsNoteFix(text, note) {
  const t = String(text);
  if (!note || /^not available$/i.test(note.trim()) || !COGS_WORD.test(t)) return t;
  const canon = `COGS basis: ${cogsSentence(note).replace(/\.$/, '')}.`;
  const out = [];
  for (const line of t.split('\n')) {
    if (isRow(line) || !COGS_WORD.test(line)) { out.push(line); continue; }
    const kept = line.split(/(?<=[.!?])\s+/).filter(s => !(COGS_WORD.test(s) && COGS_NOTE.test(s) && !/₹|%/.test(s)));
    const joined = kept.join(' ').trim();
    if (joined && !/^[\s*_>•-]*$/.test(joined)) out.push(kept.join(' '));
  }
  const lines = out.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\s+$/, '').split('\n');
  const src = lines.findIndex(l => /^\W*source\b/i.test(l.replace(/[*_>]/g, '')));
  if (src >= 0) lines.splice(src, 0, canon, '');
  else lines.push('', canon);
  return lines.join('\n').replace(/\n{3,}/g, '\n\n');
}

// ── 4d. a change question gets the % change in the headline (item 22) ───────
// "How did MyFrido revenue change …" → the first line carries the change: "₹1.2 Cr vs ₹1.41 Cr (−14.9%)". Taken from the two
// values the headline already gives ("from A to B", "B vs A", "B, down from A"); % metrics get a pp difference. A headline
// that already states a change, or gives fewer than two values of one kind, is left as it is.
export const CHANGE_Q = /\b(?:change[ds]?|vs\.?|versus|compared?|comparison|growth|grew|drop(?:ped)?|declined?|fell|fall(?:en)?|increased?|decreased?|rise|rose|mom|wow|week on week|month on month|previous period|last period)\b/i;
const VAL = '(₹\\s?)?(-?\\d(?:[\\d,]*\\d)?(?:\\.\\d+)?)\\s?(%|Cr|L|K)?(?![A-Za-z0-9])';
const HAS_CHANGE = /[+−-]\s?\d+(?:\.\d+)?\s?(?:%|pp)|\b(?:up|down|higher|lower|rose|fell|grew|dropped|declined|increased|decreased|gained|lost)\s+(?:by\s+)?\**[+−-]?\d+(?:\.\d+)?\s?(?:%|pp)|\(\s*[+−-]?\d+(?:\.\d+)?\s?(?:%|pp)\s*\)/i;
const valOf = (rs, n, u) => ({ v: Number(n.replace(/,/g, '')) * (SCALE[u] || 1), kind: u === '%' ? 'pct' : rs ? 'rs' : 'n' });
export function changeHeadline(question, text) {
  const t = String(text);
  if (!CHANGE_Q.test(String(question || ''))) return t;
  const lines = t.split('\n');
  const i = lines.findIndex(l => l.trim());
  if (i < 0 || isRow(lines[i]) || HAS_CHANGE.test(lines[i])) return t;
  const h = lines[i];
  const pats = [
    { re: new RegExp(`\\bfrom\\s+\\**${VAL}\\**\\s+to\\s+\\**${VAL}`, 'i'), prev: 1, cur: 4 },
    // the bracket after the current value may carry the period and counts ("6.7% (1–22 Dec 2026, 6,844 RTOs of 1,01,469
    // shipments), vs 12.3%", canary8 row 210), so it is allowed up to 80 characters
    { re: new RegExp(`${VAL}\\**(?:\\s*\\([^()\\n]{1,80}\\))?\\s*[,(—–-]?\\s*(?:vs\\.?|versus|against|compared (?:to|with)|(?:down|up) from|from)\\s+\\**${VAL}`, 'i'), prev: 4, cur: 1 },
  ];
  for (const { re, prev, cur } of pats) {
    const m = re.exec(h);
    if (!m) continue;
    const a = valOf(m[prev], m[prev + 1], m[prev + 2]), b = valOf(m[cur], m[cur + 1], m[cur + 2]);
    if (a.kind !== b.kind || !Number.isFinite(a.v) || !Number.isFinite(b.v)) continue;
    let add;
    if (a.kind === 'pct') { const d = b.v - a.v; add = ` (${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(1)} pp)`; }
    else { if (!a.v) continue; const p = ((b.v - a.v) / Math.abs(a.v)) * 100; add = ` (${p >= 0 ? '+' : '−'}${Math.abs(p).toFixed(1)}%)`; }
    let end = m.index + m[0].length;
    while (h[end] === '*') end++; // keep "**…**" bold intact: insert after the closing marks
    lines[i] = h.slice(0, end) + add + h.slice(end);
    return lines.join('\n');
  }
  return t;
}

// ── 4e. unsettled period (item 20) ───────────────────────────────────────────
// periodInfo() (lib/dateRange.js) marks a comparison of outcome metrics whose current period ended < 15 days ago. The model is
// told to start with "Not comparable yet"; if it did not, the line is added in code.
export function unsettledFix(text, unsettled) {
  const t = String(text);
  if (!unsettled || /\bnot comparable yet\b/i.test(t)) return t;
  const ago = unsettled.ago === 0 ? 'today' : unsettled.ago === 1 ? '1 day ago' : `${unsettled.ago} days ago`;
  return `**Not comparable yet** — ${unsettled.label} ended ${ago}; returns, RTO and delivery outcomes keep arriving for about 15 days, so the figures below will still move.\n\n${t}`;
}

// ── 4f. P&L headline + table titles (21 Dec 2026, canary 00112 "Full D2C P&L") ─
// pnlFacts(toolTexts): one entry per pnl tool result: channel, period label and the display values of the headline lines.
const MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function periodLabel(start, end) {
  const [y1, m1, d1] = start.split('-').map(Number), [y2, m2, d2] = end.split('-').map(Number);
  const last = new Date(Date.UTC(y2, m2, 0)).getUTCDate();
  if (y1 === y2 && m1 === m2) return d1 === 1 && d2 === last ? `${MONS[m1 - 1]} ${y1}` : `${d1}–${d2} ${MONS[m1 - 1]} ${y1}`;
  return `${d1} ${MONS[m1 - 1]}${y1 !== y2 ? ` ${y1}` : ''} – ${d2} ${MONS[m2 - 1]} ${y2}`;
}
export function pnlFacts(toolTexts = []) {
  const out = [];
  for (const t of toolTexts) {
    const h = /^P&L → (.+?) · (\d{4}-\d{2}-\d{2}) to (\d{4}-\d{2}-\d{2})/m.exec(String(t));
    if (!h) continue;
    const v = k => { const m = new RegExp(`^${k}\\t([^\\t\\n]+)$`, 'm').exec(t); return m ? m[1].replace(/\s*\(raw [-\d.]+\)/, '').trim() : null; };
    const f = { channel: h[1], start: h[2], end: h[3], label: `${h[1]} P&L · ${periodLabel(h[2], h[3])}`, net: v('net_revenue'), cm1: v('cm1'), cm2: v('cm2'), cm1Pct: v('cm1_pct'), cm2Pct: v('cm2_pct') };
    if (!out.some(o => o.channel === f.channel && o.start === f.start && o.end === f.end)) out.push(f);
  }
  return out;
}
const labelsOf = b => b.data.map(r => plainCell(r[0]).toLowerCase());
const isWaterfall = t => { const l = labelsOf(t); return l.some(x => /^net revenue\b/.test(x)) && l.some(x => /^cm\s?[12]\b/.test(x)); };
// A one-channel P&L answer with a waterfall starts with "Net Revenue · CM1 · CM2" (from the tool), then the waterfall.
export function pnlHeadline(text, facts = []) {
  const t = String(text);
  if (facts.length !== 1) return t;
  const f = facts[0];
  if (!f.net || !f.cm1 || !f.cm2) return t;
  const lines = t.split('\n');
  const blocks = tableBlocks(lines);
  const wf = blocks.find(b => isWaterfall({ data: lines.slice(b.start + 2, b.end).map(cellsOf) }));
  if (!wf) return t;
  const first = lines.find(l => l.trim()) || '';
  if (/net\s+revenue/i.test(first) && /\bcm\s?1\b/i.test(first) && /\bcm\s?2\b/i.test(first)) return t;
  const pc = p => (p && p !== 'n/a' ? ` (${p})` : '');
  const head = `**Net Revenue ${f.net} · CM1 ${f.cm1}${pc(f.cm1Pct)} · CM2 ${f.cm2}${pc(f.cm2Pct)}** — ${f.label}`;
  // prose before the waterfall moves below it, so the answer reads: headline, waterfall, the rest
  const pre = lines.slice(0, wf.start).filter(l => l.trim() && !isRow(l));
  const preTables = lines.slice(0, wf.start).some(isRow);
  if (preTables) return [head, '', t].join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const rest = lines.slice(wf.end);
  return [head, '', ...lines.slice(wf.start, wf.end), '', ...pre.flatMap(l => [l, '']), ...rest].join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
const plural = w => { const x = plainCell(w); if (!x) return 'Rows'; if (/y$/i.test(x) && !/[aeiou]y$/i.test(x)) return `${x.slice(0, -1)}ies`; return /s$/i.test(x) ? x : `${x}s`; };
const signedVal = c => { const x = plainCell(c); const n = numsIn(x)[0]; if (!n) return null; return /^[-−]/.test(x) ? -Math.abs(n.v) : n.v; };
function titleFor(head, data) {
  if (isWaterfall({ data })) return '**Waterfall: gross revenue to CM2**';
  const name = plural(head[0]);
  const c2 = head.findIndex((h, j) => j > 0 && /^cm\s?2$/i.test(plainCell(h)));
  if (c2 > 0) {
    const v = data.map(r => signedVal(r[c2] || '')).filter(x => x != null);
    if (v.length && v.every(x => x < 0)) return `**${name} with negative CM2 — most negative first**`;
    if (v.length && v.every(x => x > 0)) return `**${name} with the highest CM2**`;
  }
  if (/^metrics?$/i.test(plainCell(head[0])) && head.length > 2) return `**${head.slice(1).map(plainCell).join(' vs ')}**`;
  const sorted = head.findIndex((h, j) => j > 0 && data.length > 1 && data.every(r => signedVal(r[j] || '') != null) && data.every((r, i) => i === 0 || signedVal(r[j]) <= signedVal(data[i - 1][j])));
  if (sorted > 0) return `**${name} by ${plainCell(head[sorted])}**`;
  return `**${name}: ${head.slice(1).map(plainCell).join(' · ')}**`;
}
// Every table of an answer with two or more tables gets a one-line title above it, unless it has one already (a short line
// right above it). The first line (the headline) and another table do not count as a title.
export function tableTitles(text) {
  const lines = String(text).split('\n');
  const blocks = tableBlocks(lines);
  if (blocks.length < 2) return String(text);
  const firstIdx = lines.findIndex(l => l.trim());
  const inserts = [];
  for (const b of blocks) {
    let p = b.start - 1;
    while (p >= 0 && !lines[p].trim()) p--;
    const prev = p >= 0 ? lines[p] : null;
    const titled = prev !== null && !isRow(prev) && p !== firstIdx && prev.trim().length <= 120;
    if (titled) continue;
    const head = cellsOf(lines[b.start]);
    const data = lines.slice(b.start + 2, b.end).map(cellsOf).filter(r => !isTotalCell(r[0]));
    inserts.push([b.start, titleFor(head, data)]);
  }
  for (const [at, title] of inserts.reverse()) lines.splice(at, 0, ...(at > 0 && lines[at - 1].trim() ? [''] : []), title, '');
  return lines.join('\n').replace(/\n{3,}/g, '\n\n');
}

// ── 5. length ────────────────────────────────────────────────────────────────
export function trimToLimit(text, limit) {
  const t = String(text);
  if (!limit || t.length <= limit) return t;
  // prose goes first, from the end; table rows, the headline, "N more", the Source / COGS / Not-comparable lines stay
  const paras = t.split(/\n{2,}/);
  const keep = paras.map(() => true);
  const essential = (p, i) => i === 0 || p.split('\n').some(isRow) || /\bmore — ask for the full list\b/.test(p)
    || /^\W*(?:source|data as of|as of|cogs basis|not comparable yet)\b/i.test(p.replace(/[*_>]/g, ''));
  for (let i = paras.length - 1; i > 0 && keep.reduce((n, k, j) => n + (k ? paras[j].length + 2 : 0), 0) > limit; i--) if (!essential(paras[i], i)) keep[i] = false;
  return paras.filter((_, i) => keep[i]).join('\n\n');
}

// ── 6. a quantity question gets a quantity (item 23) ──────────────────────────
// "How much FR-OPC-M1 should we send to BLR?" must end with a number of units, or one line saying what is missing.
export const QUANTITY_Q = /\b(?:how\s+(?:much|many)|what\s+(?:qty|quantity)|quantity|qty)\b[^?]*\b(?:send|transfer|move|ship|dispatch|allocate|replenish|reorder|order|stock\s+up)\b|\b(?:send|transfer|move|replenish)\b[^?]*\bto\s+[A-Z]{3}\b/i;
const QTY_IN = /\b\d[\d,]*\s*(?:units?|pcs|pieces|qty)\b|\b(?:send|transfer|move|ship|order)\s+\**\d[\d,]*\b/i;
export function quantityBackstop(question, text, missing = []) {
  if (!QUANTITY_Q.test(String(question || '')) || QTY_IN.test(String(text || ''))) return String(text || '');
  const why = missing.length ? missing.slice(0, 2).join('; ') : 'a stock and sales figure for this SKU at the destination warehouse';
  return `**Quantity not computed yet** — missing: ${why}.\n\n${String(text || '')}`.trim();
}

// ── all ──────────────────────────────────────────────────────────────────────

// ── 5. answer-shape guards for every answer (23 Dec 2026) ───────────────────
// (a) a heading that promises N items ("Top 5 drivers", "3 reasons:") carries the number of items actually under it.
// (b) tables never keep an all-empty / all-"—" column, nor a row without a label.
// (c) no raw decimals: 1602.98 → 1,603; 19.502375% → 19.5%; 3.62981x → 3.63x.
const WORD_N = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const ITEM_NOUN = '(?:drivers?|reasons?|factors?|causes?|things|items|points|takeaways|insights?|actions?|steps|checks?|products?|skus?|categories|couriers?|states?|channels?|campaigns?|risks?|changes|movers|highlights|issues|fixes|suggestions|recommendations)';
const PROMISE = new RegExp(`^(\\s*(?:#{1,6}\\s+|\\*\\*)?[^|\\n]{0,60}?\\b(?:top\\s+)?)(\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)(\\s+(?:[A-Za-z&-]+\\s+){0,2}${ITEM_NOUN}\\b)`, 'i');
const isItem = l => /^\s*(?:[-*•]|\d{1,2}[.)])\s+\S/.test(l);
export function headingCounts(text) {
  const L = String(text).split('\n');
  for (let i = 0; i < L.length; i++) {
    const line = L[i];
    if (isRow(line) || isItem(line)) continue;
    const isHead = /^\s*#{1,6}\s/.test(line) || /^\s*\*\*[^*]+\*\*:?\s*$/.test(line) || /:\s*\**\s*$/.test(line);
    if (!isHead) continue;
    const m = PROMISE.exec(line); if (!m) continue;
    const promised = WORD_N[m[2].toLowerCase()] ?? Number(m[2]);
    let j = i + 1; while (j < L.length && !L[j].trim()) j++;
    let n = 0;
    if (isRow(L[j] || '') && isSep(L[j + 1] || '')) { let k = j + 2; while (k < L.length && isRow(L[k])) { if (!isTotalCell(cellsOf(L[k])[0])) n++; k++; } }
    else { let k = j; while (k < L.length && (isItem(L[k]) || (L[k].trim() && /^\s{2,}\S/.test(L[k])))) { if (isItem(L[k]) && !/^\s{2,}/.test(L[k])) n++; k++; } }
    if (!n || n === promised) continue;
    const num = /^\d/.test(m[2]) ? String(n) : (Object.keys(WORD_N).find(w => WORD_N[w] === n) || String(n));
    const word = /^[A-Z]/.test(m[2]) ? num[0].toUpperCase() + num.slice(1) : num;
    L[i] = line.replace(PROMISE, (all, a, _n, c) => `${a}${word}${n === 1 ? c.replace(/s\b(?!.*\bs\b)/, '') : c}`);
  }
  return L.join('\n');
}
const EMPTY_CELL = c => /^(?:|—|–|-|n\/a|na|null|undefined)$/i.test(plainCell(c));
export function tableLabels(text) {
  const L = String(text).split('\n');
  const blocks = tableBlocks(L).reverse();
  for (const b of blocks) {
    const head = cellsOf(L[b.start]);
    const rows = L.slice(b.start + 2, b.end).map(cellsOf);
    if (!rows.length) continue;
    const keep = head.map((h, ci) => !(rows.every(r => EMPTY_CELL(r[ci] ?? '')) && (EMPTY_CELL(h) || ci === 0 || rows.length > 0)));
    if (keep.every(k => !k)) continue;
    const cut = r => r.filter((_, ci) => keep[ci]);
    const kept = rows.filter(r => !EMPTY_CELL(cut(r)[0] ?? ''));
    if (!kept.length) continue;
    const out = [cut(head), cut(head).map(() => '---'), ...kept.map(cut)].map(r => `| ${r.join(' | ')} |`);
    if (keep.every(Boolean) && kept.length === rows.length) continue;
    L.splice(b.start, b.end - b.start, ...out);
  }
  return L.join('\n');
}
export function rawDecimals(text) {
  return String(text).split('\n').map(line => {
    if (/^\s*\|[\s:|-]+\|\s*$/.test(line) || /https?:\/\//.test(line)) return line;
    return line
      // 19.502375% → 19.5%
      .replace(/(?<![\w.])(-?\d+\.\d{2,})(\s?%)/g, (m, v, p) => `${Number(v).toFixed(1)}${p}`)
      // 3.62981x / ×
      .replace(/(?<![\w.])(\d+\.\d{3,})(\s?[x×])(?![A-Za-z])/g, (m, v, p) => `${Number(v).toFixed(2)}${p}`)
      // bare 1602.98 / 1602.9834 (no unit, not a date or version, not after ₹ which is handled elsewhere)
      .replace(/(?<![\w.,₹\/:-])(\d{3,})\.(\d{1,})(?![\d.]|\s?(?:%|[x×]|Cr|L|K|cr|lakh|crore)\b)/g, (m, a, b) => indianInt(Math.round(Number(`${a}.${b}`))))
      // bare 0.53821 / 12.34567 (3+ decimals, no unit) → 2 decimals
      .replace(/(?<![\w.,₹\/:-])(\d{1,2})\.(\d{3,})(?![\d.%]|\s?(?:%|Cr|L|K)\b)/g, (m, a, b) => Number(`${a}.${b}`).toFixed(2));
  }).join('\n');
}

export function finishAnswer(text, opts = {}) {
  const fixes = [];
  let t = String(text);
  const step = (name, next) => { if (next !== t) { fixes.push(name); t = next; } };
  step('format', fixFormats(t));
  const askedTop = Number((/\btop\s+(\d{1,3})\b/i.exec(opts.question || '') || [])[1] || 0);
  step('list_cap', capTables(t, { full: WANTS_FULL.test(opts.question || ''), top: Math.max(opts.top ?? LIST_TOP, askedTop) }));
  step('bucket_pct', bucketShares(t));
  step('hedge', dropHedges(t));
  step('count', fixCounts(t));
  const c = claimCheck(t, { totals: opts.totals });
  if (c.fixes.length) { fixes.push('claim'); t = c.text; }
  step('derived', derivedFix(t).text);
  step('pnl_headline', pnlHeadline(t, opts.pnlFacts || []));
  step('headline', headlineFirst(t));
  step('change_pct', changeHeadline(opts.question, t));
  step('cogs_note', cogsNoteFix(t, opts.cogsNote));
  step('unsettled', unsettledFix(t, opts.unsettled));
  step('length', trimToLimit(t, opts.limit));
  step('table_titles', tableTitles(t));
  step('raw_decimals', rawDecimals(t));
  step('table_labels', tableLabels(t));
  step('heading_count', headingCounts(t));
  return { text: t, fixes, claims: c.fixes };
}
