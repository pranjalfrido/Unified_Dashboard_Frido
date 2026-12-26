// Formats query results in the Indian system BEFORE the model sees them, so the model copies the
// formatted value and never converts units itself (the 12,330,000 = "₹12.33 L" bug).
//   ₹ amounts: >= 1 Cr -> ₹x.xx Cr, >= 1 L -> ₹x.xx L, >= 1 K -> ₹x.xx K, below 1,000 -> whole ₹ (the one ₹ formatter;
//   an answer never shows a bare 7-digit rupee figure, see lib/answerGuard.js)
//   counts: Indian commas (1,53,451)     percentages: 1 decimal
// Every formatted cell carries the raw value:  ₹1.23 Cr (raw 12330000)

// Money columns are recognised by the words in the column name (split on _ , spaces and camelCase):
// rev, revenue, gross, net, amount, value, cost, sales, asp, aov, price (and names ending in them, e.g. cir_rev,
// totalrevenue, invoicevalue), plus loss / spend / cogs / margin / mrp / freight / refund. CLAUDE.md tells the
// model to ALWAYS alias money columns with one of these words.
const MONEY_WORDS = /^(rev|revenue|gross|net|amount|value|cost|sales|asp|aov|price|loss|spend|cogs|margin|cm1|mrp|freight|refund|gmv|cac|cpo|cpa)$/;
const MONEY_SUFFIX = /(rev|revenue|amount|value|cost|sales|price|loss|spend|cogs|margin|freight|refund|gmv)$/;
const COUNT = /(units|qty|quantity|orders|count|shipments|stock|inventory|skus|customers|tickets|^n$|_n$|total_rows|rows|num_|stuck|pending|delivered|rto$|cir$)/i;
const PCT = /(pct|percent|_percentage)/i;
const NOT_MONEY = /(pct|percent|rate$|ratio|share|qty|units|orders|count|days|doi|lakhs|crores|per_day|daily|_cr$|_l$)/i;

function isMoneyName(header) {
  const tokens = header.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return tokens.some(t => t !== 'prev' && (MONEY_WORDS.test(t) || MONEY_SUFFIX.test(t)));
}

export function indianInt(n) {
  const neg = n < 0;
  const s = String(Math.round(Math.abs(n)));
  let out;
  if (s.length <= 3) out = s;
  else out = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + s.slice(-3);
  return (neg ? '-' : '') + out;
}

// Per-order / per-unit / per-customer values (AOV, ASP, CAC, price, cost per order or shipment, ₹/day averages) stay in whole
// rupees with Indian commas below ₹1 L, as on the dashboard tiles (Suraj, 20 Dec 2026: AOV ₹1,694, CAC ₹641). Only totals
// and aggregates use Cr / L / K.
const PER_UNIT_TOKENS = new Set(['asp', 'aov', 'cac', 'cpo', 'cpc', 'cpm', 'cpa', 'cps', 'mrp', 'price', 'avg', 'average', 'daily', 'per', 'unit', 'perday']);
export function isPerUnitName(header) {
  const tokens = String(header).replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return tokens.some(t => PER_UNIT_TOKENS.has(t));
}
export function formatRupees(n, opts = {}) {
  const a = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (opts.perUnit && a < 1e5) return a < 100 && a % 1 !== 0 ? `${sign}₹${a.toFixed(2)}` : `${sign}₹${indianInt(a)}`;
  if (a >= 1e7) return `${sign}₹${(a / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `${sign}₹${(a / 1e5).toFixed(2)} L`;
  if (a >= 1e3) return `${sign}₹${(a / 1e3).toFixed(2)} K`;
  if (a < 100 && a % 1 !== 0) return `${sign}₹${a.toFixed(2)}`;
  return `${sign}₹${indianInt(a)}`;
}

function kindOf(header) {
  if (PCT.test(header)) return 'pct';
  if (isMoneyName(header) && !NOT_MONEY.test(header)) return 'money';
  if (COUNT.test(header) && !NOT_MONEY.test(header.replace(/(units|qty|orders|count)/i, ''))) return 'count';
  return null;
}

// Columns that are never added up (a per-unit price, an average, a rate): no TOTAL is shown for them.
const NOT_SUMMED = /(asp|aov|price|mrp|avg|average|per_|_per|cogs_unit|unit_cogs|rate|ratio|doi|share)/i;

// Input: tab-separated text (header line first) as produced by lib/bigquery.js / lib/supabase.js.
// A TOTAL row (counts and money only, calculated here so the model never adds numbers itself) is appended when there are
// at least 2 data rows. opts.totals = { header: sum } overrides the sums with ones over ALL rows when the table shown is cut.
export const MAX_TOOL_ROWS = 50;      // rows the model sees; the TOTAL row still covers every row
const MAX_CELL = 160;                 // longer text cells are cut (names, notes, JSON blobs)
export function formatTsv(text, seen, opts = {}) {
  const lines = String(text).split('\n');
  if (lines.length < 2 || !lines[0].includes('\t')) return text;
  const headers = lines[0].split('\t');
  const kinds = headers.map(kindOf);
  if (kinds.every(k => !k)) return text;
  const out = [lines[0]];
  const sums = headers.map(() => 0), seenNum = headers.map(() => 0);
  let dataRows = 0, hasTotal = false;
  for (let i = 1; i < lines.length; i++) {
    const cells = lines[i].split('\t');
    if (cells.length !== headers.length) { out.push(lines[i]); continue; }
    const isTotalRow = /^\s*(grand\s+)?total\b/i.test(cells[0]);
    if (isTotalRow) hasTotal = true; else dataRows++;
    const hidden = !isTotalRow && dataRows > (opts.maxRows ?? MAX_TOOL_ROWS); // counted and summed, but not sent to the model
    const line = cells.map((c, j) => {
      const k = kinds[j];
      if (!k || c === '' || c === 'NULL' || !/^-?\d+(\.\d+)?$/.test(c.trim())) return c;
      const n = Number(c);
      if (!isTotalRow) { sums[j] += n; seenNum[j]++; }
      if (k === 'money') { const f = formatRupees(n, { perUnit: isPerUnitName(headers[j]) }); if (seen) seen.add(f); return `${f} (raw ${c})`; }
      if (k === 'count') { const f = indianInt(n); if (seen) seen.add(f); return f; }
      return `${n.toFixed(1)}% (raw ${c})`;
    }).join('\t');
    if (!hidden) out.push(line);
  }
  if (!hasTotal && dataRows >= 2) {
    const cells = headers.map((h, j) => {
      if (j === 0) return opts.totalLabel || `TOTAL of the ${dataRows} rows shown (calculated by the connector)`;
      const k = kinds[j];
      if (!(k === 'money' || k === 'count') || NOT_SUMMED.test(h) || !seenNum[j]) return '';
      const n = opts.totals && h in opts.totals ? opts.totals[h] : sums[j];
      if (k === 'money') { const f = formatRupees(n, { perUnit: isPerUnitName(h) }); if (seen) seen.add(f); return `${f} (raw ${Math.round(n * 100) / 100})`; }
      const f = indianInt(n); if (seen) seen.add(f); return f;
    });
    if (cells.some((c, j) => j > 0 && c)) out.push(cells.join('\t'));
  }
  const cap = opts.maxRows ?? MAX_TOOL_ROWS;
  if (dataRows > cap) out.push(`(Showing the first ${cap} of ${dataRows} rows to keep the answer short; the TOTAL row covers all ${dataRows}. Say so, and offer a filter for the rest.)`);
  return slim(out, headers.length);
}

// Smaller tool result: columns that are empty in every row are dropped, long text cells are cut.
function slim(lines, ncol) {
  const rows = lines.map(l => l.split('\t'));
  const dataIdx = rows.map((r, i) => (i > 0 && r.length === ncol ? i : -1)).filter(i => i > 0);
  const keep = [];
  for (let j = 0; j < ncol; j++) {
    const empty = dataIdx.length > 0 && dataIdx.every(i => { const c = rows[i][j].trim(); return c === '' || c === 'NULL' || c === 'null'; });
    if (j === 0 || !empty) keep.push(j);
  }
  const cut = c => (c.length > MAX_CELL ? c.slice(0, MAX_CELL) + '…' : c);
  return rows.map((r, i) => (i === 0 || r.length === ncol ? (keep.length === ncol ? r : keep.map(j => r[j])).map(cut).join('\t') : r.join('\t'))).join('\n');
}

// Numbers in a model answer that did not come from the formatted results: any rupee amount, or a bare
// number >= 1,00,000, that is not one of the values the connector formatted. Used to send an answer back once.
export function unformattedNumbers(answer, seen) {
  const bad = [];
  const text = String(answer);
  for (const m of text.matchAll(/₹\s?-?[\d,]+(?:\.\d+)?(?:\s?(?:Cr|L|K)(?![A-Za-z]))?/g)) {
    const v = m[0].replace(/\s+/g, ' ').replace('₹ ', '₹').trim();
    if (![...seen].some(f => f === v || f.replace(/\s/g, '') === v.replace(/\s/g, ''))) bad.push(v);
  }
  for (const m of text.matchAll(/(?<![\d,.₹])(\d{1,3}(?:,\d{2,3})+|\d{6,})(?![\d,]*\.\d)(?!\s?(?:Cr|L|K)(?![A-Za-z]))/g)) {
    const raw = m[1];
    const n = Number(raw.replace(/,/g, ''));
    if (n >= 100000 && !/^(19|20)\d{2}$/.test(raw) && ![...seen].includes(raw) && ![...seen].includes(indianInt(n))) bad.push(raw);
  }
  return [...new Set(bad)];
}

// One value formatted by its field name (used by dashboard_api for scalar fields): money -> ₹ Cr/L, count -> Indian commas,
// percent -> 1 decimal. Unrecognised names stay as they are.
export function formatValueByName(name, value, seen) {
  const k = kindOf(String(name));
  if (k === 'money') { const f = formatRupees(value, { perUnit: isPerUnitName(name) }); if (seen) seen.add(f); return `${f} (raw ${value})`; }
  if (k === 'count') { const f = indianInt(value); if (seen) seen.add(f); return f; }
  if (k === 'pct') return `${Number(value).toFixed(1)}% (raw ${value})`;
  return String(value);
}

// One COGS-basis sentence, one clause per month (21 Dec 2026). product_cogs_monthly can hold both actual and carried-forward
// rows for the same month (SKUs with an uploaded cost and SKUs reusing an older month's), which printed the month twice:
// "Nov 2026 uses its own per-SKU cost (actual); Nov 2026 uses Sep 2026 per-SKU cost (carried forward)". Merged here into
// "Nov 2026 uses its own per-SKU cost (actual) where available, else Sep 2026 per-SKU cost (carried forward)".
export function cogsSentence(note) {
  const clauses = String(note || '').split(/;\s*/).map(c => c.trim().replace(/\.$/, '')).filter(Boolean);
  const months = new Map();
  const other = [];
  for (const c of clauses) {
    const own = /^([A-Z][a-z]{2} \d{4}) uses its own per-SKU cost \(actual\)$/.exec(c);
    const car = /^([A-Z][a-z]{2} \d{4}) uses ([A-Z][a-z]{2} \d{4}) per-SKU cost \(carried forward\)$/.exec(c);
    const m = own?.[1] || car?.[1];
    if (!m) { if (!other.includes(c)) other.push(c); continue; }
    const e = months.get(m) || { own: false, from: null };
    if (own) e.own = true; else e.from = car[2];
    months.set(m, e);
  }
  const out = [...months].map(([m, e]) => (e.own && e.from ? `${m} uses its own per-SKU cost (actual) where available, else ${e.from} per-SKU cost (carried forward)`
    : e.own ? `${m} uses its own per-SKU cost (actual)` : `${m} uses ${e.from} per-SKU cost (carried forward)`));
  return [...out, ...other].join('; ');
}

// One ₹ unit rule for every answer on every channel (Batch A item 7, 24 Dec 2026): a ₹ total written with a unit that is not
// formatRupees' own ("₹901.2 L", "₹0.9 Cr", "₹1,250 K", "₹9 crore", "₹12 lakh") is re-written in the canonical unit
// ("₹9.01 Cr", "₹90.00 L", "₹1.25 L"). Already-canonical values are left exactly as written. Applied where every answer
// leaves the server (dashboard and WhatsApp alike), so the same number never shows in two formats.
const UNIT_MULT = { cr: 1e7, crore: 1e7, crores: 1e7, l: 1e5, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, k: 1e3 };
export function canonicalRupees(text) {
  return String(text ?? '').replace(/₹\s?(\d[\d,]*(?:\.\d+)?)\s?(Cr|crores?|L|lakhs?|lacs?|K|k)\b(?![\w])/g, (m, num, unit) => {
    const u = unit.toLowerCase(), v = Number(num.replace(/,/g, ''));
    if (!Number.isFinite(v)) return m;
    const canon = u === 'cr' || u === 'l' || u === 'k';
    const inRange = u === 'cr' ? v >= 1 : u === 'l' ? v >= 1 && v < 100 : u === 'k' ? v >= 1 && v < 100 : false;
    if (canon && inRange && unit !== 'k') return m;
    return formatRupees(v * UNIT_MULT[u]);
  });
}
